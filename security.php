<?php
/**
 * Security helpers: login/public rate limiting + safe automatic schema fixes.
 * Every step is wrapped in try/catch so it can never break the app.
 */
function clientIp() { return $_SERVER['REMOTE_ADDR'] ?? 'unknown'; }

function createRateTable($pdo) {
    $pdo->exec("CREATE TABLE IF NOT EXISTS `rate_limits` (
        `id` int(11) NOT NULL AUTO_INCREMENT,
        `bucket` varchar(20) NOT NULL,
        `rkey` varchar(150) NOT NULL,
        `hit_at` int(11) NOT NULL,
        PRIMARY KEY (`id`),
        KEY `idx_rl` (`bucket`,`rkey`,`hit_at`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}
/** The table is created lazily (only if a query on it fails) — no extra queries per request. */
function ensureRateTable($pdo) { }
function rlCount($pdo, $bucket, $key, $window) {
    try {
        $s = $pdo->prepare("SELECT COUNT(*) FROM rate_limits WHERE bucket = ? AND rkey = ? AND hit_at > ?");
        $s->execute([$bucket, substr($key, 0, 150), time() - $window]);
        return (int)$s->fetchColumn();
    } catch (Throwable $e) { try { createRateTable($pdo); } catch (Throwable $e2) {} return 0; }
}
function rlHit($pdo, $bucket, $key) {
    try {
        $nid = (int)$pdo->query("SELECT COALESCE(MAX(id),0) FROM rate_limits")->fetchColumn() + 1;
        $pdo->prepare("INSERT INTO rate_limits (id, bucket, rkey, hit_at) VALUES (?,?,?,?)")
            ->execute([$nid, $bucket, substr($key, 0, 150), time()]);
        if (random_int(1, 50) === 1) $pdo->prepare("DELETE FROM rate_limits WHERE hit_at < ?")->execute([time() - 86400]);
    } catch (Throwable $e) { try { createRateTable($pdo); } catch (Throwable $e2) {} }
}
function rlClear($pdo, $bucket, $key) {
    try { $pdo->prepare("DELETE FROM rate_limits WHERE bucket = ? AND rkey = ?")->execute([$bucket, substr($key, 0, 150)]); }
    catch (Throwable $e) { /* ignore */ }
}

function hasUniqueIndex($pdo, $table, array $cols) {
    $rows = $pdo->query("SHOW INDEX FROM `$table`")->fetchAll();
    $by = [];
    foreach ($rows as $r) if ((int)$r['Non_unique'] === 0) $by[$r['Key_name']][(int)$r['Seq_in_index']] = $r['Column_name'];
    foreach ($by as $c) { ksort($c); if (array_values($c) == $cols) return true; }
    return false;
}

/** Runs once per session: rate table, drop plain-text passwords, guarantee unique attendance keys. */
function ensureSecuritySchema($pdo) {
    if (!empty($_SESSION['sec_schema_ok'])) return;

    // 1) Never store readable passwords
    try {
        if ($pdo->query("SHOW COLUMNS FROM `users` LIKE 'plain_password'")->fetch()) {
            try { $pdo->exec("ALTER TABLE `users` MODIFY `plain_password` VARCHAR(255) NULL DEFAULT NULL"); } catch (Throwable $e) {}
            try { $pdo->exec("UPDATE `users` SET `plain_password` = NULL"); } catch (Throwable $e) {}
            $pdo->exec("ALTER TABLE `users` DROP COLUMN `plain_password`");
        }
    } catch (Throwable $e) { error_log('drop plain_password: ' . $e->getMessage()); }

    // 2) One attendance row per member per session (prevents duplicates / wrong percentages)
    $keys = [
        ['attendance',       ['member_id', 'slot_id', 'att_date'], 'uniq_att'],
        ['event_attendance', ['member_id', 'event_id'],            'uniq_evatt'],
    ];
    foreach ($keys as [$t, $cols, $name]) {
        try {
            if (hasUniqueIndex($pdo, $t, $cols)) continue;
            $on = implode(' AND ', array_map(fn($c) => "a.`$c` = b.`$c`", $cols));
            try { $pdo->exec("DELETE a FROM `$t` a JOIN `$t` b ON $on AND a.`id` < b.`id`"); } catch (Throwable $e) {}
            $pdo->exec("ALTER TABLE `$t` ADD UNIQUE KEY `$name` (`" . implode('`,`', $cols) . "`)");
        } catch (Throwable $e) { error_log("unique key $t: " . $e->getMessage()); }
    }
    $_SESSION['sec_schema_ok'] = 1;
}

/* ---------- Activity log ---------- */
function createActivityTable($pdo) {
    $pdo->exec("CREATE TABLE IF NOT EXISTS `activity_log` (
        `id` int(11) NOT NULL,
        `user_id` int(11) NOT NULL DEFAULT 0,
        `user_name` varchar(100) DEFAULT NULL,
        `role` varchar(20) DEFAULT NULL,
        `action` varchar(40) NOT NULL,
        `target` varchar(150) DEFAULT NULL,
        `details` text DEFAULT NULL,
        `created_at` datetime NOT NULL,
        PRIMARY KEY (`id`),
        KEY `idx_created` (`created_at`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}
function actCut($s, $n) { $s = (string)$s; return function_exists('mb_substr') ? mb_substr($s, 0, $n) : substr($s, 0, $n); }
/** Never throws. Call AFTER a transaction is committed. */
function logActivity($pdo, $action, $target = '', $details = '') {
    $row = [(int)($_SESSION['user_id'] ?? 0), actCut($_SESSION['full_name'] ?? '', 100), actCut($_SESSION['role'] ?? '', 20),
            actCut($action, 40), actCut($target, 150), actCut($details, 2000), date('Y-m-d H:i:s')];
    for ($i = 0; $i < 2; $i++) {
        try {
            $id = (int)$pdo->query("SELECT COALESCE(MAX(id),0) FROM activity_log")->fetchColumn() + 1;
            $pdo->prepare("INSERT INTO activity_log (id,user_id,user_name,role,action,target,details,created_at) VALUES (?,?,?,?,?,?,?,?)")
                ->execute(array_merge([$id], $row));
            if (random_int(1, 50) === 1) $pdo->prepare("DELETE FROM activity_log WHERE created_at < ?")->execute([date('Y-m-d H:i:s', time() - 86400 * 180)]);
            return;
        } catch (Throwable $e) {
            if ($i === 0) { try { createActivityTable($pdo); } catch (Throwable $e2) { return; } }
        }
    }
}


/* ---------- Shared helpers ---------- */
/** null = secretariat, -1 = leader without slot, otherwise slot id */
function pymLeaderSlot($pdo) {
    if (($_SESSION['role'] ?? '') === 'secretariat') return null;
    $s = $pdo->prepare("SELECT slot_id FROM slot_leaders WHERE user_id = ? LIMIT 1");
    $s->execute([$_SESSION['user_id'] ?? 0]);
    $r = $s->fetch();
    if ($r && $r['slot_id']) return (int)$r['slot_id'];
    $s = $pdo->prepare("SELECT slot_id FROM users WHERE id = ?");
    $s->execute([$_SESSION['user_id'] ?? 0]);
    $r = $s->fetch();
    if ($r && $r['slot_id'] !== null) return (int)$r['slot_id'];
    return -1;
}
/** Secretariat or an account holding a Commission On Youth position. */
function isCoyOfficer($pdo) {
    if (!isset($_SESSION['user_id'])) return false;
    if (($_SESSION['role'] ?? '') === 'secretariat') return true;
    try {
        $s = $pdo->prepare("SELECT coy_position_id FROM users WHERE id = ?");
        $s->execute([$_SESSION['user_id']]);
        return (bool)$s->fetchColumn();
    } catch (Throwable $e) { return false; }
}
/** Creates attendance_submissions. Once per session. */
/** Adds youth_members.scholar_type: none (Non Scholar, default) | shs (Senior High School Scholar) | college (College Scholar). */
function ensureScholarSchema($pdo) {
    if (!empty($_SESSION['scholar_ok'])) return;
    try {
        if (!$pdo->query("SHOW COLUMNS FROM `youth_members` LIKE 'scholar_type'")->fetch())
            $pdo->exec("ALTER TABLE `youth_members` ADD COLUMN `scholar_type` VARCHAR(10) NOT NULL DEFAULT 'none'");
        $_SESSION['scholar_ok'] = 1;
    } catch (Throwable $e) { error_log('scholar schema: ' . $e->getMessage()); }
}
/** Adds youth_members.joined_pym_since (DATE, NULL = not yet joined / shows "None"). */
function ensureJoinedSchema($pdo) {
    if (!empty($_SESSION['joined_ok'])) return;
    try {
        if (!$pdo->query("SHOW COLUMNS FROM `youth_members` LIKE 'joined_pym_since'")->fetch())
            $pdo->exec("ALTER TABLE `youth_members` ADD COLUMN `joined_pym_since` DATE NULL DEFAULT NULL");
        $_SESSION['joined_ok'] = 1;
    } catch (Throwable $e) { error_log('joined schema: ' . $e->getMessage()); }
}
function ensureExtraSchema($pdo) {
    ensureScholarSchema($pdo);
    ensureJoinedSchema($pdo);
    if (!empty($_SESSION['extra_schema_ok'])) return;
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `attendance_submissions` (
            `id` int(11) NOT NULL,
            `slot_id` int(11) NOT NULL,
            `att_date` date NOT NULL,
            `submitted_by` int(11) NOT NULL DEFAULT 0,
            `submitted_at` datetime NOT NULL,
            PRIMARY KEY (`id`),
            UNIQUE KEY `uniq_sub` (`slot_id`,`att_date`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } catch (Throwable $e) { error_log('submissions table: ' . $e->getMessage()); }
    $_SESSION['extra_schema_ok'] = 1;
}
/** Sessions that were recorded: any attendance row OR a submission. Returns ["slot|date" => true]. */
function pymRecordedSessions($pdo, $from, $to) {
    $out = [];
    try {
        $st = $pdo->prepare("SELECT slot_id, att_date FROM attendance WHERE att_date BETWEEN ? AND ? UNION SELECT slot_id, att_date FROM attendance_submissions WHERE att_date BETWEEN ? AND ?");
        $st->execute([$from, $to, $from, $to]);
    } catch (Throwable $e) {
        $st = $pdo->prepare("SELECT DISTINCT slot_id, att_date FROM attendance WHERE att_date BETWEEN ? AND ?");
        $st->execute([$from, $to]);
    }
    foreach ($st->fetchAll() as $t) $out[$t['slot_id'] . '|' . $t['att_date']] = true;
    return $out;
}
function pymFirstDate($pdo) {
    $a = $pdo->query("SELECT MIN(att_date) FROM attendance")->fetchColumn();
    try { $b = $pdo->query("SELECT MIN(att_date) FROM attendance_submissions")->fetchColumn(); } catch (Throwable $e) { $b = null; }
    if (!$a) return $b ?: null;
    if (!$b) return $a;
    return min($a, $b);
}


/* ---------- Slot history: a member keeps old attendance under the old slot when they move ---------- */
function pymEnsureSlotHistory($pdo) {
    if (!empty($_SESSION['slothist_ok'])) return;
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `member_slot_history` (
            `id` int(11) NOT NULL,
            `member_id` int(11) NOT NULL,
            `slot_id` int(11) DEFAULT NULL,
            `effective_from` date NOT NULL,
            PRIMARY KEY (`id`),
            KEY `idx_msh` (`member_id`,`effective_from`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $_SESSION['slothist_ok'] = 1;
    } catch (Throwable $e) { error_log('slot history table: ' . $e->getMessage()); }
}
/** Call when a member's slot changes. Effective from today; earlier dates keep the old slot. */
function pymSlotChange($pdo, $memberId, $oldSlot, $newSlot) {
    $oldSlot = ($oldSlot === null || $oldSlot === false || $oldSlot === '') ? null : (int)$oldSlot;
    $newSlot = ($newSlot === null || $newSlot === false || $newSlot === '') ? null : (int)$newSlot;
    if ($oldSlot === $newSlot) return;
    try {
        pymEnsureSlotHistory($pdo);
        $memberId = (int)$memberId;
        $nid = function () use ($pdo) { return (int)$pdo->query("SELECT COALESCE(MAX(id),0) FROM member_slot_history")->fetchColumn() + 1; };
        $c = $pdo->prepare("SELECT COUNT(*) FROM member_slot_history WHERE member_id = ?");
        $c->execute([$memberId]);
        if ((int)$c->fetchColumn() === 0) {
            $pdo->prepare("INSERT INTO member_slot_history (id, member_id, slot_id, effective_from) VALUES (?,?,?,?)")
                ->execute([$nid(), $memberId, $oldSlot, '2026-10-01']);
        }
        $today = max(date('Y-m-d'), '2026-10-01');
        $s = $pdo->prepare("SELECT id FROM member_slot_history WHERE member_id = ? AND effective_from = ?");
        $s->execute([$memberId, $today]);
        $id = $s->fetchColumn();
        if ($id) $pdo->prepare("UPDATE member_slot_history SET slot_id = ? WHERE id = ?")->execute([$newSlot, $id]);
        else $pdo->prepare("INSERT INTO member_slot_history (id, member_id, slot_id, effective_from) VALUES (?,?,?,?)")
                ->execute([$nid(), $memberId, $newSlot, $today]);
    } catch (Throwable $e) { error_log('slot change: ' . $e->getMessage()); }
}
/** [member_id => [[from, slot_id], ...]] */
function pymSlotHistory($pdo) {
    $out = [];
    try {
        foreach ($pdo->query("SELECT member_id, slot_id, effective_from FROM member_slot_history ORDER BY member_id, effective_from, id")->fetchAll() as $r)
            $out[(int)$r['member_id']][] = [$r['effective_from'], $r['slot_id'] === null ? null : (int)$r['slot_id']];
    } catch (Throwable $e) { try { pymEnsureSlotHistory($pdo); } catch (Throwable $e2) {} }
    return $out;
}
/** The member's slot on a given date (falls back to current slot if no history). */
function pymSlotOn($hist, $m, $date) {
    $id = (int)$m['id'];
    if (!isset($hist[$id])) return $m['slot_id'] === null ? null : (int)$m['slot_id'];
    $r = null;
    foreach ($hist[$id] as [$from, $sid]) { if ($from <= $date) $r = $sid; else break; }
    return $r;
}


/* ---------- Every user account must also exist as a Youth Member (matched by full name) ---------- */
function pymSyncUserYouth($pdo) {
    try {
        $rows = $pdo->query("SELECT DISTINCT TRIM(u.full_name) AS n FROM users u WHERE TRIM(u.full_name) <> '' AND NOT EXISTS (SELECT 1 FROM youth_members y WHERE LOWER(TRIM(y.full_name)) = LOWER(TRIM(u.full_name)))")->fetchAll(PDO::FETCH_COLUMN);
        if (!$rows) return;
        $nid = (int)$pdo->query("SELECT COALESCE(MAX(id),0) FROM youth_members")->fetchColumn() + 1;
        $ins = $pdo->prepare("INSERT INTO youth_members (id, full_name, status) VALUES (?,?,'active')");
        foreach ($rows as $n) { pymClearStaleRefs($pdo, 'member', $nid); $ins->execute([$nid++, substr($n, 0, 100)]); }
    } catch (Throwable $e) { error_log('sync user youth: ' . $e->getMessage()); }
}


/* ---------- Slot leaders show as "Slot Leader · <slot>" in the Group/Slot column ---------- */
function pymLeaderLabels($pdo) {
    $out = [];
    try {
        foreach ($pdo->query("SELECT y.id, g.name FROM youth_members y
            JOIN users u ON LOWER(TRIM(u.full_name)) = LOWER(TRIM(y.full_name))
            JOIN slot_leaders sl ON sl.user_id = u.id
            JOIN groups_slots g ON g.id = sl.slot_id")->fetchAll() as $r) $out[(int)$r['id']] = 'Slot Leader · ' . $r['name'];
    } catch (Throwable $e) { error_log('leader labels: ' . $e->getMessage()); }
    return $out;
}
function pymApplyLeaderSlot(&$rows, $labels, $idKey, $slotKey) {
    if (!$labels) return;
    foreach ($rows as &$r) { $k = (int)($r[$idKey] ?? 0); if (isset($labels[$k])) $r[$slotKey] = $labels[$k]; }
    unset($r);
}

/** [member_id => slot_id] for youth members whose user account is a slot leader (matched by full name). */
function pymLeaderSlotMap($pdo) {
    $out = [];
    try {
        foreach ($pdo->query("SELECT y.id, sl.slot_id FROM youth_members y
            JOIN users u ON LOWER(TRIM(u.full_name)) = LOWER(TRIM(y.full_name))
            JOIN slot_leaders sl ON sl.user_id = u.id")->fetchAll() as $r) $out[(int)$r['id']] = (int)$r['slot_id'];
    } catch (Throwable $e) { error_log('leader slot map: ' . $e->getMessage()); }
    return $out;
}


/* ---------- Event servers (events that need servers) ---------- */
function ensureEventServerSchema($pdo) {
    if (!empty($_SESSION['evsrv_ok'])) return;
    try {
        if (!$pdo->query("SHOW COLUMNS FROM `events` LIKE 'has_servers'")->fetch())
            $pdo->exec("ALTER TABLE `events` ADD COLUMN `has_servers` TINYINT(1) NOT NULL DEFAULT 0");
        $pdo->exec("CREATE TABLE IF NOT EXISTS `event_servers` (
            `id` int(11) NOT NULL,
            `event_id` int(11) NOT NULL,
            `member_id` int(11) NOT NULL,
            PRIMARY KEY (`id`),
            UNIQUE KEY `uniq_evsrv` (`event_id`,`member_id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $_SESSION['evsrv_ok'] = 1;
    } catch (Throwable $e) { error_log('event servers schema: ' . $e->getMessage()); }
}
/** [event_id => [[member_id, full_name], ...]] */
function pymEventServers($pdo) {
    $out = [];
    try {
        foreach ($pdo->query("SELECT s.event_id, y.id AS member_id, y.full_name FROM event_servers s JOIN youth_members y ON y.id = s.member_id ORDER BY y.full_name ASC")->fetchAll() as $r)
            $out[(int)$r['event_id']][] = ['member_id' => (int)$r['member_id'], 'full_name' => $r['full_name']];
    } catch (Throwable $e) { error_log('event servers: ' . $e->getMessage()); }
    return $out;
}

/* ---------- Data safety helpers ---------- */

/** Ids are MAX(id)+1, so a deleted id gets used again. Remove leftover rows of the old owner
 *  before a NEW member / user / event takes that id. Call only with a brand new id. */
function pymClearStaleRefs($pdo, $kind, $id) {
    $id = (int)$id;
    $map = [
        'member' => ['attendance' => 'member_id', 'event_attendance' => 'member_id', 'event_servers' => 'member_id',
                     'event_slot_servers' => 'member_id', 'event_leader_youth' => 'member_id', 'member_slot_history' => 'member_id',
                     'coy_holders' => 'member_id', 'coy_committee_members' => 'member_id', 'slot_change_requests' => 'member_id'],
        'user'   => ['slot_leaders' => 'user_id', 'event_leader_users' => 'user_id', 'leader_slot_requests' => 'user_id'],
        'event'  => ['event_attendance' => 'event_id', 'event_servers' => 'event_id', 'event_leader_users' => 'event_id',
                     'event_leader_youth' => 'event_id'],
    ];
    foreach ($map[$kind] ?? [] as $t => $col) {
        try { $pdo->prepare("DELETE FROM `$t` WHERE `$col` = ?")->execute([$id]); }
        catch (Throwable $e) { /* table not created yet */ }
    }
    $extra = [
        'member' => "DELETE FROM slot_change_requests WHERE swap_member_id = ?",
        'user'   => "DELETE FROM leader_slot_requests WHERE with_user_id = ?",
        'event'  => "DELETE FROM event_slots WHERE event_id = ?",
    ];
    if (isset($extra[$kind])) {
        try { $pdo->prepare($extra[$kind])->execute([$id]); } catch (Throwable $e) {}
    }
}

/** Fixes members whose slot was changed without a history entry (they were hidden from the
 *  attendance list and their attendance was silently not saved). Effective from today. */
function pymRepairSlotHistory($pdo) {
    try {
        $hist = pymSlotHistory($pdo);
        if (!$hist) return;
        foreach ($pdo->query("SELECT id, slot_id FROM youth_members")->fetchAll() as $m) {
            $mid = (int)$m['id'];
            if (!isset($hist[$mid])) continue;
            $last = end($hist[$mid])[1];
            $cur = $m['slot_id'] === null ? null : (int)$m['slot_id'];
            if ($last !== $cur) pymSlotChange($pdo, $mid, $last, $cur);
        }
    } catch (Throwable $e) { error_log('slot history repair: ' . $e->getMessage()); }
}

/** Use when a slot is changed outside of Edit Member. Only needed if the member already has history. */
function pymTrackSlotMove($pdo, $memberId, $oldSlot, $newSlot) {
    $oldSlot = ($oldSlot === false || $oldSlot === '') ? null : $oldSlot;
    if ($oldSlot === null) {
        $hist = pymSlotHistory($pdo);
        if (!isset($hist[(int)$memberId])) return; // first assignment: the current slot applies
    }
    pymSlotChange($pdo, $memberId, $oldSlot, $newSlot);
}

/** A user account and its youth record are linked by full name, so both must be renamed together. */
function pymCountName($pdo, $table, $name) {
    $s = $pdo->prepare("SELECT COUNT(*) FROM `$table` WHERE LOWER(TRIM(full_name)) = LOWER(TRIM(?))");
    $s->execute([$name]);
    return (int)$s->fetchColumn();
}

/** Writes attendance rows safely. $key = ['slot_id' => 1, 'att_date' => '...'] or ['event_id' => 5].
 *  Each row is [member_id, status, time_in, reason]. Absent = no row.
 *  Never overwrites another member's row when two people save at the same time. */
function pymWriteAttendance($pdo, $table, array $key, array $rows) {
    $rows = array_values(array_column($rows, null, 0)); // one row per member (last one wins)
    $cols = array_keys($key);
    $where = implode(' AND ', array_map(fn($c) => "`$c` = ?", $cols));
    for ($try = 1; ; $try++) {
        try {
            $pdo->beginTransaction();
            $del = $pdo->prepare("DELETE FROM `$table` WHERE member_id = ? AND $where");
            foreach ($rows as $r) $del->execute(array_merge([$r[0]], array_values($key)));
            $id = (int)$pdo->query("SELECT COALESCE(MAX(id),0) FROM `$table`")->fetchColumn() + 1;
            $ins = $pdo->prepare("INSERT INTO `$table` (id, member_id, `" . implode('`,`', $cols) . "`, status, time_in, reason) VALUES (?,?,"
                . str_repeat('?,', count($cols)) . "?,?,?)");
            foreach ($rows as [$mid, $status, $time, $reason]) {
                if ($status !== 'absent') $ins->execute(array_merge([$id++, $mid], array_values($key), [$status, $time, $reason]));
            }
            $pdo->commit();
            return;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            $code = (string)$e->getCode();
            if ($try >= 5 || ($code !== '23000' && $code !== '40001' && $code !== 'HY000')) throw $e;
            usleep(random_int(30000, 150000));
        }
    }
}

/* ---------- Recycle Bin: complete backup + safe restore ---------- */
function pymYouthExtraTables() { return ['event_servers', 'event_slot_servers', 'event_leader_youth', 'member_slot_history']; }

/** Inserts a backed-up row. Child rows get a fresh id. Throws if the row cannot be saved. */
function pymRestoreRow($pdo, $table, array $row) {
    $cols = array_keys($row);
    $pdo->prepare("INSERT INTO `$table` (`" . implode('`,`', $cols) . "`) VALUES (" . implode(',', array_fill(0, count($cols), '?')) . ")")
        ->execute(array_values($row));
}
function pymRestoreChildren($pdo, $table, $rows, $col = null, $value = null) {
    foreach ((array)$rows as $r) {
        if (!is_array($r) || !$r) continue;
        if ($col !== null) $r[$col] = $value;
        for ($try = 1; ; $try++) {
            if (array_key_exists('id', $r)) $r['id'] = (int)$pdo->query("SELECT COALESCE(MAX(id),0) FROM `$table`")->fetchColumn() + 1;
            try { pymRestoreRow($pdo, $table, $r); break; }
            catch (PDOException $e) {
                // 23000 = already there, or its position / committee no longer exists: skip that row only.
                // Anything else aborts the whole restore so the backup is NOT thrown away.
                if ((string)$e->getCode() !== '23000') throw $e;
                break;
            }
        }
    }
}
/** Restores one youth member with all records. Gets a new id if the old one is now used by someone else. */
function pymRestoreYouth($pdo, array $p) {
    $m = $p['member'];
    $s = $pdo->prepare("SELECT full_name FROM youth_members WHERE id = ?");
    $s->execute([(int)$m['id']]);
    if ($s->fetch()) $m['id'] = (int)$pdo->query("SELECT COALESCE(MAX(id),0) FROM youth_members")->fetchColumn() + 1;
    pymClearStaleRefs($pdo, 'member', $m['id']);
    pymRestoreRow($pdo, 'youth_members', $m);
    foreach (array_merge(['attendance', 'event_attendance', 'coy_holders', 'coy_committee_members'], pymYouthExtraTables()) as $t) {
        pymRestoreChildren($pdo, $t, $p[$t] ?? [], 'member_id', (int)$m['id']);
    }
}
