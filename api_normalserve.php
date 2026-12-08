<?php
/* Edit Normal Serve: bulk add time slots, delete empty slots, clean all Normal Serve attendance.
   Reached through api_bulk.php (so no extra Vercel function is used). Secretariat only. */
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
if (($_SESSION['role'] ?? '') !== 'secretariat') respond(false, 'You do not have permission to perform this action.');

$DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
$COLORS = ['#2563EB', '#10B981', '#F59E0B', '#7C3AED', '#EF4444', '#06B6D4', '#EC4899', '#84CC16'];

switch ($action) {

    case 'get_ns_slots': {
        $slots = $pdo->query("SELECT id, name, color, dow, slot_time FROM groups_slots ORDER BY dow ASC, slot_time ASC")->fetchAll();
        $mem = []; $att = []; $lead = [];
        foreach ($pdo->query("SELECT slot_id, COUNT(*) c FROM youth_members WHERE slot_id IS NOT NULL GROUP BY slot_id")->fetchAll() as $r) $mem[(int)$r['slot_id']] = (int)$r['c'];
        foreach ($pdo->query("SELECT slot_id, COUNT(*) c FROM attendance GROUP BY slot_id")->fetchAll() as $r) $att[(int)$r['slot_id']] = (int)$r['c'];
        foreach ($pdo->query("SELECT slot_id, COUNT(*) c FROM slot_leaders GROUP BY slot_id")->fetchAll() as $r) $lead[(int)$r['slot_id']] = (int)$r['c'];
        foreach ($slots as &$s) {
            $id = (int)$s['id'];
            $s['members'] = $mem[$id] ?? 0;
            $s['attendance'] = $att[$id] ?? 0;
            $s['leaders'] = $lead[$id] ?? 0;
        }
        unset($s);
        $total = (int)$pdo->query("SELECT COUNT(*) FROM attendance")->fetchColumn();
        respond(true, '', ['slots' => $slots, 'attendance_total' => $total]);
    }

    case 'bulk_add_slots': {
        $days = $input['days'] ?? [];
        $times = $input['times'] ?? [];
        if (!is_array($days)) $days = [];
        if (!is_array($times)) $times = [];
        $days = array_values(array_unique(array_filter(array_map('intval', $days), fn($d) => $d >= 0 && $d <= 6)));
        $clean = [];
        foreach ($times as $t) {
            $t = trim((string)$t);
            if (preg_match('/^([01]\d|2[0-3]):[0-5]\d(:\d\d)?$/', $t)) $clean[substr($t, 0, 5) . ':00'] = true;
        }
        $times = array_keys($clean);
        if (!$days) respond(false, 'Select at least one day.');
        if (!$times) respond(false, 'Add at least one time.');
        if (count($days) * count($times) > 60) respond(false, 'Too many slots at once (max 60).');

        $have = [];
        foreach ($pdo->query("SELECT dow, slot_time FROM groups_slots")->fetchAll() as $r) $have[(int)$r['dow'] . '|' . substr($r['slot_time'], 0, 5)] = true;
        $names = [];
        foreach ($pdo->query("SELECT LOWER(name) FROM groups_slots")->fetchAll(PDO::FETCH_COLUMN) as $n) $names[$n] = true;
        $ci = (int)$pdo->query("SELECT COUNT(*) FROM groups_slots")->fetchColumn();

        sort($days); sort($times);
        $added = []; $skipped = 0;
        try {
            $pdo->beginTransaction();
            $ins = $pdo->prepare("INSERT INTO groups_slots (id, name, color, dow, slot_time, leader_id) VALUES (?,?,?,?,?,NULL)");
            $id = nextId($pdo, 'groups_slots');
            foreach ($days as $d) {
                foreach ($times as $t) {
                    $key = $d . '|' . substr($t, 0, 5);
                    $name = $GLOBALS['DAYS'][$d] . ' ' . date('g:i A', strtotime($t));
                    if (isset($have[$key]) || isset($names[strtolower($name)])) { $skipped++; continue; }
                    $ins->execute([$id++, $name, $GLOBALS['COLORS'][$ci++ % count($GLOBALS['COLORS'])], $d, $t]);
                    $added[] = $name;
                    $have[$key] = true;
                }
            }
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            respond(false, 'Failed to add time slots: ' . $e->getMessage());
        }
        if ($added) logActivity($pdo, 'bulk_add_slots', count($added) . ' time slot(s)', 'Added: ' . implode('; ', $added));
        if (!$added) respond(false, 'All selected time slots already exist. Nothing was added.');
        respond(true, count($added) . ' time slot(s) added' . ($skipped ? ', ' . $skipped . ' already existed and were skipped' : '') . '.', ['added' => $added, 'skipped' => $skipped]);
    }

    case 'delete_ns_slot': {
        $id = (int)($input['id'] ?? 0);
        $s = $pdo->prepare("SELECT name FROM groups_slots WHERE id = ?");
        $s->execute([$id]);
        $name = $s->fetchColumn();
        if ($name === false) respond(false, 'Time slot not found.');
        $c = $pdo->prepare("SELECT COUNT(*) FROM youth_members WHERE slot_id = ?");
        $c->execute([$id]);
        if ((int)$c->fetchColumn() > 0) respond(false, 'This slot still has members. Move them to another slot first.');
        $c = $pdo->prepare("SELECT COUNT(*) FROM attendance WHERE slot_id = ?");
        $c->execute([$id]);
        if ((int)$c->fetchColumn() > 0) respond(false, 'This slot already has attendance records. Use "Clean Normal Serve" to wipe them first.');
        try {
            $pdo->beginTransaction();
            $pdo->prepare("DELETE FROM slot_leaders WHERE slot_id = ?")->execute([$id]);
            $pdo->prepare("UPDATE users SET slot_id = NULL WHERE slot_id = ?")->execute([$id]);
            foreach (["DELETE FROM member_slot_history WHERE slot_id = ?", "DELETE FROM attendance_submissions WHERE slot_id = ?"] as $q) {
                try { $pdo->prepare($q)->execute([$id]); } catch (Throwable $e) {}
            }
            $pdo->prepare("DELETE FROM groups_slots WHERE id = ?")->execute([$id]);
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            respond(false, 'Failed to delete the slot: ' . $e->getMessage());
        }
        logActivity($pdo, 'delete_slot', $name, 'Empty time slot deleted');
        respond(true, '"' . $name . '" deleted.');
    }

    // Wipes ALL Normal Serve attendance. Optionally also removes every time slot (full reset).
    case 'clean_normal_serve': {
        if (strtoupper(trim((string)($input['confirm'] ?? ''))) !== 'CLEAN') respond(false, 'Type CLEAN to confirm.');
        $all = !empty($input['delete_slots']);
        $att = 0; $slots = 0;
        try {
            $pdo->beginTransaction();
            $att = (int)$pdo->exec("DELETE FROM attendance");
            try { $pdo->exec("DELETE FROM attendance_submissions"); } catch (Throwable $e) {}
            if ($all) {
                $slots = (int)$pdo->query("SELECT COUNT(*) FROM groups_slots")->fetchColumn();
                $pdo->exec("DELETE FROM slot_leaders");
                $pdo->exec("UPDATE users SET slot_id = NULL");
                $pdo->exec("UPDATE youth_members SET slot_id = NULL");
                foreach (["DELETE FROM member_slot_history", "DELETE FROM slot_change_requests", "DELETE FROM leader_slot_requests"] as $q) {
                    try { $pdo->exec($q); } catch (Throwable $e) {}
                }
                $pdo->exec("DELETE FROM groups_slots");
            }
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            respond(false, 'Failed to clean Normal Serve: ' . $e->getMessage());
        }
        logActivity($pdo, 'clean_normal_serve', 'Normal Serve', $att . ' attendance record(s) deleted' . ($all ? ' and ' . $slots . ' time slot(s) removed (full reset)' : ''));
        respond(true, 'Normal Serve cleaned: ' . $att . ' attendance record(s) deleted' . ($all ? ', ' . $slots . ' time slot(s) removed.' : '. Time slots and members were kept.'));
    }

    default:
        respond(false, 'Unknown action.');
}
