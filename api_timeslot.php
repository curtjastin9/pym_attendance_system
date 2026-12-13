<?php
/* Admin Panel → "Assigned Time Slot": assign and reset Youth Members' weekend time slots. Secretariat only.
   Reached through api_bulk.php (so no extra Vercel function is used).
   A youth member has ONE slot (youth_members.slot_id), the same column the rest of the system reads.
   Every change is also written to member_slot_history, so past attendance stays in the old slot.
   Nothing here deletes accounts, member details or attendance. */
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
if (!isset($_SESSION['user_id'])) respond(false, 'Your session has expired. Please log in again.');
if (($_SESSION['role'] ?? '') !== 'secretariat') respond(false, 'You do not have permission to perform this action.');
if ($action !== 'get_slot_assignments') {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') respond(false, 'Invalid request.');
    if (empty($input['confirm'])) respond(false, 'Please confirm the change first.');
}

const TS_STALE = 'The list has changed since you opened it, so nothing was saved. Please check the refreshed list and try again.';

/** Weekend slots, Saturday first, then Sunday. */
function tsSlots($pdo) {
    return $pdo->query("SELECT id, name, color, dow, slot_time FROM groups_slots WHERE dow IN (0,6) ORDER BY dow DESC, slot_time ASC")->fetchAll();
}
function tsSlot($pdo, $id) {
    foreach (tsSlots($pdo) as $s) if ((int)$s['id'] === (int)$id) return $s;
    respond(false, 'Please choose a valid Saturday or Sunday time slot.');
}
/** Lowercased full name => slot name, for accounts that lead a slot. */
function tsLeaderNames($pdo) {
    $out = [];
    foreach ($pdo->query("SELECT LOWER(TRIM(u.full_name)) AS n, g.name FROM slot_leaders sl
        JOIN users u ON u.id = sl.user_id LEFT JOIN groups_slots g ON g.id = sl.slot_id")->fetchAll() as $r) $out[$r['n']] = (string)$r['name'];
    return $out;
}
/** Member ids in the Commission On Youth (its tables may not exist yet). */
function tsCoyIds($pdo) {
    $out = [];
    foreach (['coy_holders', 'coy_committee_members'] as $t) {
        try { foreach ($pdo->query("SELECT member_id FROM `$t`")->fetchAll(PDO::FETCH_COLUMN) as $id) $out[(int)$id] = true; }
        catch (Throwable $e) { /* table not created yet */ }
    }
    return $out;
}
/** Why a member cannot be given a slot here ('' = can). Same rules as "Add member to slot". */
function tsBlocked(array $m, array $leaders, array $coy) {
    if ($m['status'] !== 'active') return 'Inactive';
    if (isset($leaders[strtolower(trim($m['full_name']))])) return 'Slot leader';
    if (isset($coy[(int)$m['id']])) return 'Commission On Youth';
    return '';
}

/**
 * Writes slot history for many members at once. $moves = [[member_id, old_slot|null, new_slot|null], ...]
 * Same rules as pymTrackSlotMove(), but errors are thrown so the transaction rolls back.
 */
function tsWriteHistory($pdo, array $moves) {
    if (!$moves) return;
    $today = max(date('Y-m-d'), '2026-10-01');
    $has = [];
    foreach (array_chunk(array_column($moves, 0), 500) as $ids) {
        $ph = implode(',', array_fill(0, count($ids), '?'));
        $s = $pdo->prepare("SELECT DISTINCT member_id FROM member_slot_history WHERE member_id IN ($ph)");
        $s->execute($ids);
        foreach ($s->fetchAll(PDO::FETCH_COLUMN) as $id) $has[(int)$id] = true;
    }
    $rows = []; $replace = [];
    foreach ($moves as [$mid, $old, $new]) {
        if ($old === null && !isset($has[$mid])) continue; // first ever assignment: the current slot applies
        if (!isset($has[$mid])) $rows[] = [$mid, $old, '2026-10-01'];
        $rows[] = [$mid, $new, $today];
        $replace[] = $mid;
    }
    foreach (array_chunk($replace, 500) as $ids) {
        $ph = implode(',', array_fill(0, count($ids), '?'));
        $pdo->prepare("DELETE FROM member_slot_history WHERE effective_from = ? AND member_id IN ($ph)")
            ->execute(array_merge([$today], $ids));
    }
    $next = (int)$pdo->query("SELECT COALESCE(MAX(id),0) FROM member_slot_history")->fetchColumn() + 1;
    foreach (array_chunk($rows, 200) as $chunk) {
        $args = [];
        foreach ($chunk as [$mid, $slot, $from]) array_push($args, $next++, $mid, $slot, $from);
        $pdo->prepare("INSERT INTO member_slot_history (id, member_id, slot_id, effective_from) VALUES "
            . implode(',', array_fill(0, count($chunk), '(?,?,?,?)')))->execute($args);
    }
}

/** Cancels pending "change slot" requests that no longer match reality. */
function tsCancelRequests($pdo, array $memberIds) {
    try { $pdo->query("SELECT 1 FROM slot_change_requests LIMIT 1")->fetchAll(); }
    catch (Throwable $e) { return; } // feature never used: no table, nothing to cancel
    foreach (array_chunk($memberIds, 500) as $ids) {
        $ph = implode(',', array_fill(0, count($ids), '?'));
        $pdo->prepare("UPDATE slot_change_requests SET status='cancelled', decided_by=?, decided_at=?
            WHERE status='pending' AND (member_id IN ($ph) OR swap_member_id IN ($ph))")
            ->execute(array_merge([actCut($_SESSION['full_name'] ?? '', 100), date('Y-m-d H:i:s')], $ids, $ids));
    }
}

/** Runs $work inside a transaction. $work returns its result, or a string to abort with that message. */
function tsTransaction($pdo, $work) {
    pymEnsureSlotHistory($pdo); // may create the table, so it runs BEFORE the transaction
    try {
        $pdo->beginTransaction();
        $result = $work();
        if (is_string($result)) { $pdo->rollBack(); respond(false, $result); }
        $pdo->commit();
        return $result;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        error_log('time slot: ' . $e->getMessage());
        respond(false, 'Failed to save. Nothing was changed. Please try again.');
    }
}
function tsNames(array $names) {
    return implode('; ', array_slice($names, 0, 15)) . (count($names) > 15 ? '; +' . (count($names) - 15) . ' more' : '');
}
function tsIds($raw) {
    return array_values(array_unique(array_filter(array_map('intval', is_array($raw) ? $raw : []), fn($v) => $v > 0)));
}

switch ($action) {

    case 'get_slot_assignments': {
        ensureExtraSchema($pdo);
        pymSyncUserYouth($pdo); // same as the Youth Members page: every account has a youth record
        $slots = tsSlots($pdo);
        $leaders = tsLeaderNames($pdo);
        $coy = tsCoyIds($pdo);
        $out = [];
        foreach ($pdo->query("SELECT y.id, y.full_name, y.slot_id, y.status, g.name AS slot_name
            FROM youth_members y LEFT JOIN groups_slots g ON g.id = y.slot_id ORDER BY y.full_name ASC")->fetchAll() as $m) {
            $key = strtolower(trim($m['full_name']));
            $out[] = [
                'id'        => (int)$m['id'],
                'full_name' => $m['full_name'],
                'status'    => $m['status'],
                // a slot id pointing to a deleted slot counts as "no slot"
                'slot_id'   => $m['slot_name'] === null ? null : (int)$m['slot_id'],
                'slot_name' => $m['slot_name'],
                'leader_of' => $leaders[$key] ?? null,
                'blocked'   => tsBlocked($m, $leaders, $coy),
            ];
        }
        respond(true, '', ['slots' => $slots, 'members' => $out]);
    }

    /* mode "bulk": only members with NO slot (never overwrites).
       mode "single": one member; may move them, but only from the slot shown in the confirmation. */
    case 'assign_time_slot': {
        $mode = ($input['mode'] ?? '') === 'single' ? 'single' : 'bulk';
        $slot = tsSlot($pdo, $input['slot_id'] ?? 0);
        $to   = (int)$slot['id'];
        $ids  = tsIds($input['member_ids'] ?? []);
        if (!$ids) respond(false, 'Please select at least one member.');
        if ($mode === 'single' && count($ids) !== 1) respond(false, 'Please select one member.');
        if (count($ids) > 2000) respond(false, 'Too many members selected at once (max 2000).');
        $from = (int)($input['from_slot_id'] ?? 0); // single: the slot the Secretariat saw (0 = none)

        $names = tsTransaction($pdo, function () use ($pdo, $mode, $ids, $to, $from) {
            $leaders = tsLeaderNames($pdo);
            $coy = tsCoyIds($pdo);
            $ph = implode(',', array_fill(0, count($ids), '?'));
            $s = $pdo->prepare("SELECT y.id, y.full_name, y.slot_id, y.status, g.id AS real_slot
                FROM youth_members y LEFT JOIN groups_slots g ON g.id = y.slot_id WHERE y.id IN ($ph) FOR UPDATE");
            $s->execute($ids);
            $rows = $s->fetchAll();
            if (count($rows) !== count($ids)) return TS_STALE;

            $moves = []; $names = [];
            foreach ($rows as $m) {
                $current = (int)$m['real_slot'];
                if (tsBlocked($m, $leaders, $coy) !== '') return TS_STALE;
                if ($mode === 'bulk' && $current) return TS_STALE;
                if ($mode === 'single') {
                    if ($current !== $from) return TS_STALE;
                    if ($current === $to) return $m['full_name'] . ' is already assigned to this slot. Please choose a different one.';
                }
                $moves[] = [(int)$m['id'], $m['slot_id'] === null ? null : (int)$m['slot_id'], $to];
                $names[] = $m['full_name'];
            }
            tsWriteHistory($pdo, $moves);
            $pdo->prepare("UPDATE youth_members SET slot_id = ? WHERE id IN ($ph)")->execute(array_merge([$to], $ids));
            tsCancelRequests($pdo, $ids);
            return $names;
        });

        logActivity($pdo, 'assign_time_slot', $slot['name'], count($names) . ' member(s): ' . tsNames($names));
        respond(true, count($names) . ' member(s) assigned to ' . $slot['name'] . '.', ['count' => count($names)]);
    }

    /* scope "single" | "slot" | "all". "expected" = the number shown in the confirmation. */
    case 'reset_time_slot': {
        $scope = (string)($input['scope'] ?? '');
        $expected = (int)($input['expected'] ?? -1);
        $where = 'slot_id IS NOT NULL';
        $args = [];
        $label = 'All time slots';
        if ($scope === 'single') {
            $ids = tsIds([$input['member_id'] ?? 0]);
            if (!$ids) respond(false, 'Please select a member.');
            $where .= ' AND id = ?';
            $args = $ids;
            $label = 'One member';
        } elseif ($scope === 'slot') {
            $slot = tsSlot($pdo, $input['slot_id'] ?? 0);
            $where = 'slot_id = ?';
            $args = [(int)$slot['id']];
            $label = $slot['name'];
        } elseif ($scope !== 'all') {
            respond(false, 'Invalid reset option.');
        }

        $names = tsTransaction($pdo, function () use ($pdo, $where, $args, $expected) {
            $s = $pdo->prepare("SELECT id, full_name, slot_id FROM youth_members WHERE $where FOR UPDATE");
            $s->execute($args);
            $rows = $s->fetchAll();
            if (!$rows) return 'There are no assigned members to reset. Please refresh and check.';
            if (count($rows) !== $expected) return TS_STALE;
            $ids = array_map(fn($r) => (int)$r['id'], $rows);
            tsWriteHistory($pdo, array_map(fn($r) => [(int)$r['id'], (int)$r['slot_id'], null], $rows));
            foreach (array_chunk($ids, 500) as $chunk) {
                $ph = implode(',', array_fill(0, count($chunk), '?'));
                $pdo->prepare("UPDATE youth_members SET slot_id = NULL WHERE id IN ($ph)")->execute($chunk);
            }
            tsCancelRequests($pdo, $ids);
            return array_column($rows, 'full_name');
        });

        logActivity($pdo, 'reset_time_slot', $scope === 'single' ? $names[0] : $label, count($names) . ' member(s) cleared: ' . tsNames($names));
        respond(true, 'Time slot cleared for ' . count($names) . ' member(s). Attendance records were kept.', ['count' => count($names)]);
    }

    default:
        respond(false, 'Unknown action.');
}
