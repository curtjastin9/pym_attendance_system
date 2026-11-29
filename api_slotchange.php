<?php
require_once __DIR__ . '/session.php';
header('Content-Type: application/json');
require_once 'config.php';
require_once 'security.php';

$action = $_GET['action'] ?? '';
$input  = json_decode(file_get_contents('php://input'), true);
if (!is_array($input)) $input = [];

function respond($success, $message = '', $data = null) {
    echo json_encode(['success' => $success, 'message' => $message, 'data' => $data]);
    exit;
}
function nextId($pdo, $table) {
    return (int)$pdo->query("SELECT COALESCE(MAX(id),0) FROM `$table`")->fetchColumn() + 1;
}
if (!isset($_SESSION['user_id'])) respond(false, 'Your session has expired. Please log in again.');

if (empty($_SESSION['sc_ok'])) {
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `slot_change_requests` (
            `id` int(11) NOT NULL,
            `member_id` int(11) NOT NULL,
            `from_slot` int(11) NOT NULL,
            `to_slot` int(11) NOT NULL,
            `swap_member_id` int(11) DEFAULT NULL,
            `requested_by` int(11) NOT NULL DEFAULT 0,
            `requested_name` varchar(100) DEFAULT NULL,
            `status` varchar(12) NOT NULL DEFAULT 'pending',
            `created_at` datetime NOT NULL,
            `decided_by` varchar(100) DEFAULT NULL,
            `decided_at` datetime DEFAULT NULL,
            PRIMARY KEY (`id`),
            KEY `idx_scr` (`status`,`to_slot`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        pymEnsureSlotHistory($pdo);
        $_SESSION['sc_ok'] = 1;
    } catch (Throwable $e) { error_log('sc schema: ' . $e->getMessage()); }
}

if (empty($_SESSION['lsc_ok'])) {
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `leader_slot_requests` (
            `id` int(11) NOT NULL,
            `user_id` int(11) NOT NULL,
            `from_slot` int(11) NOT NULL,
            `with_user_id` int(11) NOT NULL,
            `to_slot` int(11) NOT NULL,
            `status` varchar(12) NOT NULL DEFAULT 'pending',
            `created_at` datetime NOT NULL,
            `decided_by` varchar(100) DEFAULT NULL,
            `decided_at` datetime DEFAULT NULL,
            PRIMARY KEY (`id`),
            KEY `idx_lsr` (`status`,`with_user_id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $_SESSION['lsc_ok'] = 1;
    } catch (Throwable $e) { error_log('lsc schema: ' . $e->getMessage()); }
}

$ME  = pymLeaderSlot($pdo);   // null = secretariat, -1 = no slot, else slot id
$SEC = ($ME === null);
$UID = (int)$_SESSION['user_id'];

function canDecide($r) { global $SEC, $ME; return $SEC || ($ME > 0 && (int)$ME === (int)$r['to_slot']); }
function getReq($pdo, $id) {
    $s = $pdo->prepare("SELECT * FROM slot_change_requests WHERE id = ?");
    $s->execute([$id]);
    return $s->fetch();
}
function getLReq($pdo, $id) {
    $s = $pdo->prepare("SELECT * FROM leader_slot_requests WHERE id = ?");
    $s->execute([$id]);
    return $s->fetch();
}
function leaderSlotOf($pdo, $uid) {
    $s = $pdo->prepare("SELECT slot_id FROM slot_leaders WHERE user_id = ? LIMIT 1");
    $s->execute([$uid]);
    $v = $s->fetchColumn();
    return $v ? (int)$v : 0;
}
function uFullName($pdo, $uid) {
    $s = $pdo->prepare("SELECT full_name FROM users WHERE id = ?");
    $s->execute([$uid]);
    return (string)($s->fetchColumn() ?: ('User #' . $uid));
}

switch ($action) {

    case 'options': {
        $slots = $pdo->query("SELECT id, name, dow, slot_time FROM groups_slots ORDER BY dow ASC, slot_time ASC")->fetchAll();
        $lead = [];
        foreach ($pdo->query("SELECT sl.slot_id, u.full_name FROM slot_leaders sl JOIN users u ON u.id = sl.user_id")->fetchAll() as $r) $lead[$r['slot_id']][] = $r['full_name'];
        foreach ($slots as &$s) $s['leaders'] = $lead[$s['id']] ?? [];
        unset($s);
        $mem = $pdo->query("SELECT id, full_name, slot_id FROM youth_members WHERE status='active' AND slot_id IS NOT NULL ORDER BY full_name ASC")->fetchAll();
        respond(true, '', ['slots' => $slots, 'members' => $mem]);
    }

    case 'create': {
        $mid  = (int)($input['member_id'] ?? 0);
        $to   = (int)($input['to_slot'] ?? 0);
        $swap = (int)($input['swap_member_id'] ?? 0);
        $s = $pdo->prepare("SELECT id, full_name, slot_id, status FROM youth_members WHERE id = ?");
        $s->execute([$mid]);
        $m = $s->fetch();
        if (!$m) respond(false, 'Member not found.');
        if ($m['status'] !== 'active') respond(false, 'Only active members can change slot.');
        if (!$m['slot_id']) respond(false, 'This member has no slot yet.');
        $from = (int)$m['slot_id'];
        if (!$SEC && (int)$ME !== $from) respond(false, 'You can only request a change for members of your own slot.');
        $g = $pdo->prepare("SELECT id FROM groups_slots WHERE id = ?");
        $g->execute([$to]);
        if (!$g->fetch()) respond(false, 'Please choose the new slot.');
        if ($to === $from) respond(false, 'The member is already in that slot.');
        if ($swap) {
            $s->execute([$swap]);
            $w = $s->fetch();
            if (!$w || $w['status'] !== 'active' || (int)$w['slot_id'] !== $to) respond(false, 'The swap member must be an active member of the new slot.');
        }
        $ids = $swap ? [$mid, $swap] : [$mid];
        $ph = implode(',', array_fill(0, count($ids), '?'));
        $d = $pdo->prepare("SELECT id FROM slot_change_requests WHERE status='pending' AND (member_id IN ($ph) OR swap_member_id IN ($ph)) LIMIT 1");
        $d->execute(array_merge($ids, $ids));
        if ($d->fetch()) respond(false, 'There is already a pending request for this member.');
        $pdo->prepare("INSERT INTO slot_change_requests (id, member_id, from_slot, to_slot, swap_member_id, requested_by, requested_name, status, created_at) VALUES (?,?,?,?,?,?,?,'pending',?)")
            ->execute([nextId($pdo, 'slot_change_requests'), $mid, $from, $to, $swap ?: null, $UID, $_SESSION['full_name'] ?? '', date('Y-m-d H:i:s')]);
        logActivity($pdo, 'slot_request', $m['full_name'], 'Requested slot change #' . $from . ' → #' . $to . ($swap ? ' (swap)' : ''));
        respond(true, 'Request sent to the leader of the new slot. It will apply once they confirm.');
    }

    case 'list': {
        $rows = $pdo->query("SELECT r.*, y.full_name AS member_name, s.full_name AS swap_name, gf.name AS from_name, gt.name AS to_name
            FROM slot_change_requests r
            JOIN youth_members y ON y.id = r.member_id
            LEFT JOIN youth_members s ON s.id = r.swap_member_id
            LEFT JOIN groups_slots gf ON gf.id = r.from_slot
            LEFT JOIN groups_slots gt ON gt.id = r.to_slot
            ORDER BY r.id DESC LIMIT 150")->fetchAll();
        $pending = []; $hist = [];
        foreach ($rows as $r) {
            $involved = $SEC || (int)$r['requested_by'] === $UID || ($ME > 0 && ((int)$ME === (int)$r['to_slot'] || (int)$ME === (int)$r['from_slot']));
            if (!$involved) continue;
            if ($r['status'] === 'pending') {
                $r['can_decide'] = canDecide($r) ? 1 : 0;
                $r['can_cancel'] = ($SEC || (int)$r['requested_by'] === $UID) ? 1 : 0;
                $pending[] = $r;
            } elseif (count($hist) < 8) $hist[] = $r;
        }
        respond(true, '', ['pending' => $pending, 'history' => $hist]);
    }

    case 'approve': {
        $r = getReq($pdo, (int)($input['id'] ?? 0));
        if (!$r || $r['status'] !== 'pending') respond(false, 'This request is no longer pending.');
        if (!canDecide($r)) respond(false, 'Only the leader of the new slot can confirm this request.');
        $mid = (int)$r['member_id']; $from = (int)$r['from_slot']; $to = (int)$r['to_slot']; $swap = (int)$r['swap_member_id'];
        $q = $pdo->prepare("SELECT slot_id FROM youth_members WHERE id = ?");
        $q->execute([$mid]);
        if ((int)$q->fetchColumn() !== $from) respond(false, 'The member is no longer in the original slot. Please decline this request.');
        if ($swap) {
            $q->execute([$swap]);
            if ((int)$q->fetchColumn() !== $to) respond(false, 'The swap member is no longer in the new slot. Please decline this request.');
        }
        pymEnsureSlotHistory($pdo);
        try {
            $pdo->beginTransaction();
            // History keeps every old attendance under the old slot; the new slot applies from today
            pymSlotChange($pdo, $mid, $from, $to);
            $pdo->prepare("UPDATE youth_members SET slot_id = ? WHERE id = ?")->execute([$to, $mid]);
            if ($swap) {
                pymSlotChange($pdo, $swap, $to, $from);
                $pdo->prepare("UPDATE youth_members SET slot_id = ? WHERE id = ?")->execute([$from, $swap]);
            }
            $pdo->prepare("UPDATE slot_change_requests SET status='approved', decided_by=?, decided_at=? WHERE id=?")
                ->execute([$_SESSION['full_name'] ?? '', date('Y-m-d H:i:s'), $r['id']]);
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            respond(false, 'Failed to change slot: ' . $e->getMessage());
        }
        logActivity($pdo, 'slot_change', 'Member #' . $mid, 'Slot #' . $from . ' → #' . $to . ($swap ? ' (swapped with #' . $swap . ')' : '') . ' · past attendance kept');
        respond(true, 'Confirmed. The slot was changed; past attendance stays in the old slot.');
    }

    case 'reject': {
        $r = getReq($pdo, (int)($input['id'] ?? 0));
        if (!$r || $r['status'] !== 'pending') respond(false, 'This request is no longer pending.');
        if (!canDecide($r)) respond(false, 'Only the leader of the new slot can decline this request.');
        $pdo->prepare("UPDATE slot_change_requests SET status='rejected', decided_by=?, decided_at=? WHERE id=?")
            ->execute([$_SESSION['full_name'] ?? '', date('Y-m-d H:i:s'), $r['id']]);
        respond(true, 'Request declined.');
    }

    case 'cancel': {
        $r = getReq($pdo, (int)($input['id'] ?? 0));
        if (!$r || $r['status'] !== 'pending') respond(false, 'This request is no longer pending.');
        if (!$SEC && (int)$r['requested_by'] !== $UID) respond(false, 'Only the requester can cancel.');
        $pdo->prepare("UPDATE slot_change_requests SET status='cancelled', decided_by=?, decided_at=? WHERE id=?")
            ->execute([$_SESSION['full_name'] ?? '', date('Y-m-d H:i:s'), $r['id']]);
        respond(true, 'Request cancelled.');
    }

    /* =====================================================
       LEADER slot swap (two slot leaders agree → roles swap)
       Names start with get_ on purpose so the speed layer caches reads correctly.
       ===================================================== */

    // Slot leaders (as Youth Members rows). Secretariat: all leaders. Leader: leaders of their own slot (incl. themselves).
    case 'get_leaders_youth': {
        ensureExtraSchema($pdo);
        pymSyncUserYouth($pdo);
        $sql = "SELECT y.id, y.full_name, y.status, y.scholar_type, y.joined_pym_since,
                       u.id AS user_id, g.id AS slot_id, g.name AS slot_name, g.color AS slot_color
                FROM slot_leaders sl
                JOIN users u ON u.id = sl.user_id AND u.status = 'approved'
                JOIN youth_members y ON LOWER(TRIM(y.full_name)) = LOWER(TRIM(u.full_name))
                JOIN groups_slots g ON g.id = sl.slot_id";
        if (!$SEC) {
            if ($ME < 1) respond(true, '', ['rows' => [], 'me' => $UID, 'sec' => false]);
            $sql .= " WHERE sl.slot_id = " . (int)$ME;
        }
        $sql .= " ORDER BY y.full_name ASC";
        $seen = []; $out = [];
        foreach ($pdo->query($sql)->fetchAll() as $r) {
            if (isset($seen[$r['id']])) continue;
            $seen[$r['id']] = true;
            $out[] = $r;
        }
        respond(true, '', ['rows' => $out, 'me' => $UID, 'sec' => $SEC]);
    }

    case 'get_leader_options': {
        if ($SEC || $ME < 1) respond(false, 'Only slot leaders can request a leader slot change.');
        $slots = $pdo->query("SELECT id, name, dow, slot_time FROM groups_slots ORDER BY dow ASC, slot_time ASC")->fetchAll();
        $lead = [];
        foreach ($pdo->query("SELECT sl.slot_id, u.id, u.full_name FROM slot_leaders sl JOIN users u ON u.id = sl.user_id WHERE u.status = 'approved' ORDER BY u.full_name ASC")->fetchAll() as $r)
            $lead[(int)$r['slot_id']][] = ['user_id' => (int)$r['id'], 'full_name' => $r['full_name']];
        $out = []; $mine = null;
        foreach ($slots as $s) {
            if ((int)$s['id'] === (int)$ME) { $mine = ['id' => (int)$s['id'], 'name' => $s['name']]; continue; }
            if (empty($lead[(int)$s['id']])) continue;
            $out[] = ['id' => (int)$s['id'], 'name' => $s['name'], 'leaders' => $lead[(int)$s['id']]];
        }
        respond(true, '', ['my_slot' => $mine, 'slots' => $out]);
    }

    case 'leader_request': {
        if ($SEC || $ME < 1) respond(false, 'Only slot leaders can request a leader slot change.');
        $with = (int)($input['with_user_id'] ?? 0);
        if (!$with || $with === $UID) respond(false, 'Please choose the leader you want to swap with.');
        $from = (int)$ME;
        $to = leaderSlotOf($pdo, $with);
        if (!$to) respond(false, 'That user is not a slot leader.');
        if ($to === $from) respond(false, 'That leader is already in your slot.');
        $st = $pdo->prepare("SELECT status FROM users WHERE id = ?");
        $st->execute([$with]);
        if ($st->fetchColumn() !== 'approved') respond(false, 'That account is not active.');
        $d = $pdo->prepare("SELECT id FROM leader_slot_requests WHERE status='pending' AND (user_id IN (?,?) OR with_user_id IN (?,?)) LIMIT 1");
        $d->execute([$UID, $with, $UID, $with]);
        if ($d->fetch()) respond(false, 'There is already a pending leader request involving you or that leader.');
        $pdo->prepare("INSERT INTO leader_slot_requests (id, user_id, from_slot, with_user_id, to_slot, status, created_at) VALUES (?,?,?,?,?,'pending',?)")
            ->execute([nextId($pdo, 'leader_slot_requests'), $UID, $from, $with, $to, date('Y-m-d H:i:s')]);
        logActivity($pdo, 'leader_slot_request', uFullName($pdo, $UID), 'Requested to swap leader slot #' . $from . ' ↔ #' . $to . ' with ' . uFullName($pdo, $with));
        respond(true, 'Request sent. It applies right away once ' . uFullName($pdo, $with) . ' confirms.');
    }

    case 'get_leader_requests': {
        $rows = $pdo->query("SELECT r.*, ua.full_name AS user_name, ub.full_name AS with_name, gf.name AS from_name, gt.name AS to_name
            FROM leader_slot_requests r
            JOIN users ua ON ua.id = r.user_id
            JOIN users ub ON ub.id = r.with_user_id
            LEFT JOIN groups_slots gf ON gf.id = r.from_slot
            LEFT JOIN groups_slots gt ON gt.id = r.to_slot
            ORDER BY r.id DESC LIMIT 100")->fetchAll();
        $pending = []; $hist = [];
        foreach ($rows as $r) {
            $involved = $SEC || (int)$r['user_id'] === $UID || (int)$r['with_user_id'] === $UID;
            if (!$involved) continue;
            if ($r['status'] === 'pending') {
                $r['can_decide'] = ((int)$r['with_user_id'] === $UID) ? 1 : 0;
                $r['can_cancel'] = ($SEC || (int)$r['user_id'] === $UID) ? 1 : 0;
                $pending[] = $r;
            } elseif (count($hist) < 6) $hist[] = $r;
        }
        respond(true, '', ['pending' => $pending, 'history' => $hist]);
    }

    case 'leader_approve': {
        $r = getLReq($pdo, (int)($input['id'] ?? 0));
        if (!$r || $r['status'] !== 'pending') respond(false, 'This request is no longer pending.');
        if ((int)$r['with_user_id'] !== $UID) respond(false, 'Only the leader you were asked to swap with can confirm this request.');
        $A = (int)$r['user_id']; $B = (int)$r['with_user_id']; $from = (int)$r['from_slot']; $to = (int)$r['to_slot'];
        if (leaderSlotOf($pdo, $A) !== $from) respond(false, 'The requesting leader is no longer in the original slot. Please decline this request.');
        if (leaderSlotOf($pdo, $B) !== $to) respond(false, 'You are no longer a leader of that slot. Please decline this request.');
        try {
            $pdo->beginTransaction();
            $pdo->prepare("UPDATE slot_leaders SET slot_id = ? WHERE user_id = ?")->execute([$to, $A]);
            $pdo->prepare("UPDATE slot_leaders SET slot_id = ? WHERE user_id = ?")->execute([$from, $B]);
            $pdo->prepare("UPDATE users SET slot_id = ? WHERE id = ?")->execute([$to, $A]);
            $pdo->prepare("UPDATE users SET slot_id = ? WHERE id = ?")->execute([$from, $B]);
            $pdo->prepare("UPDATE leader_slot_requests SET status='approved', decided_by=?, decided_at=? WHERE id=?")
                ->execute([$_SESSION['full_name'] ?? '', date('Y-m-d H:i:s'), $r['id']]);
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            respond(false, 'Failed to swap slots: ' . $e->getMessage());
        }
        // keep the legacy groups_slots.leader_id column in sync (not critical)
        foreach ([$from, $to] as $sid) {
            try {
                $q = $pdo->prepare("SELECT user_id FROM slot_leaders WHERE slot_id = ? ORDER BY id ASC LIMIT 1");
                $q->execute([$sid]);
                $first = $q->fetchColumn();
                $pdo->prepare("UPDATE groups_slots SET leader_id = ? WHERE id = ?")->execute([$first ?: null, $sid]);
            } catch (Throwable $e) { error_log('leader_id sync: ' . $e->getMessage()); }
        }
        logActivity($pdo, 'leader_slot_change', uFullName($pdo, $A) . ' ↔ ' . uFullName($pdo, $B), 'Leaders swapped slots: #' . $from . ' ↔ #' . $to . ' (both agreed). Past attendance kept.');
        respond(true, 'Confirmed. You and ' . uFullName($pdo, $A) . ' swapped slots. Your leader role now applies to your new slot.');
    }

    case 'leader_reject': {
        $r = getLReq($pdo, (int)($input['id'] ?? 0));
        if (!$r || $r['status'] !== 'pending') respond(false, 'This request is no longer pending.');
        if ((int)$r['with_user_id'] !== $UID) respond(false, 'Only the leader you were asked to swap with can decline this request.');
        $pdo->prepare("UPDATE leader_slot_requests SET status='rejected', decided_by=?, decided_at=? WHERE id=?")
            ->execute([$_SESSION['full_name'] ?? '', date('Y-m-d H:i:s'), $r['id']]);
        respond(true, 'Request declined.');
    }

    case 'leader_cancel': {
        $r = getLReq($pdo, (int)($input['id'] ?? 0));
        if (!$r || $r['status'] !== 'pending') respond(false, 'This request is no longer pending.');
        if (!$SEC && (int)$r['user_id'] !== $UID) respond(false, 'Only the requester can cancel.');
        $pdo->prepare("UPDATE leader_slot_requests SET status='cancelled', decided_by=?, decided_at=? WHERE id=?")
            ->execute([$_SESSION['full_name'] ?? '', date('Y-m-d H:i:s'), $r['id']]);
        respond(true, 'Request cancelled.');
    }

    default:
        respond(false, 'Unknown action.');
}
