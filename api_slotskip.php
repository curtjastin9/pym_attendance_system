<?php
/* Cancelled time slots admin API. Reached through api_bulk.php (no extra Vercel function). */
require_once __DIR__ . '/session.php';
header('Content-Type: application/json');
require_once 'config.php';
require_once 'security.php';
require_once 'slotskip_lib.php';
$action = $_GET['action'] ?? '';
$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) $in = [];
function respond($ok, $msg = '', $data = null) { echo json_encode(['success' => $ok, 'message' => $msg, 'data' => $data]); exit; }
if (!isset($_SESSION['user_id'])) respond(false, 'Your session has expired. Please log in again.');
pymSkipEnsure($pdo);

switch ($action) {
    case 'list_skips': {
        $rows = $pdo->query("SELECT c.id, c.slot_id, c.cancel_date, c.reason, g.name AS slot_name, g.dow, u.full_name AS added_by
            FROM slot_cancellations c
            LEFT JOIN groups_slots g ON g.id = c.slot_id
            LEFT JOIN users u ON u.id = c.created_by
            ORDER BY c.cancel_date DESC, g.slot_time ASC")->fetchAll();
        respond(true, '', $rows);
    }

    case 'add_skip': {
        if (($_SESSION['role'] ?? '') !== 'secretariat') respond(false, 'You do not have permission to perform this action.');
        $slot = (int)($in['slot_id'] ?? 0);
        $date = trim((string)($in['cancel_date'] ?? ''));
        $reason = trim((string)($in['reason'] ?? ''));
        if (function_exists('mb_substr')) $reason = mb_substr($reason, 0, 255); else $reason = substr($reason, 0, 255);
        if (!$slot) respond(false, 'Please select a time slot.');
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) || !strtotime($date)) respond(false, 'Please pick a valid date.');
        if ($reason === '') respond(false, 'Please type the reason.');
        $s = $pdo->prepare("SELECT name, dow FROM groups_slots WHERE id = ?");
        $s->execute([$slot]);
        $sl = $s->fetch();
        if (!$sl) respond(false, 'Time slot not found.');
        if ((int)$sl['dow'] !== (int)date('w', strtotime($date))) respond(false, $sl['name'] . ' is not scheduled on that date. Pick a ' . ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][(int)$sl['dow']] . '.');
        $a = $pdo->prepare("SELECT COUNT(*) FROM attendance WHERE slot_id = ? AND att_date = ?");
        $a->execute([$slot, $date]);
        if ((int)$a->fetchColumn() > 0) respond(false, 'Attendance was already saved for ' . $sl['name'] . ' on ' . $date . '. It cannot be cancelled anymore.');
        $x = $pdo->prepare("SELECT id FROM slot_cancellations WHERE slot_id = ? AND cancel_date = ?");
        $x->execute([$slot, $date]);
        if ($x->fetch()) respond(false, 'That slot is already cancelled on that date.');
        $id = (int)$pdo->query("SELECT COALESCE(MAX(id),0) FROM slot_cancellations")->fetchColumn() + 1;
        $pdo->prepare("INSERT INTO slot_cancellations (id, slot_id, cancel_date, reason, created_by, created_at) VALUES (?,?,?,?,?,?)")
            ->execute([$id, $slot, $date, $reason, (int)$_SESSION['user_id'], date('Y-m-d H:i:s')]);
        try { logActivity($pdo, 'slot_cancel', $sl['name'] . ' · ' . $date, 'Cancelled: ' . $reason); } catch (Throwable $e) {}
        respond(true, 'Saved. ' . $sl['name'] . ' will not show in Attendance on ' . $date . '.');
    }

    case 'delete_skip': {
        if (($_SESSION['role'] ?? '') !== 'secretariat') respond(false, 'You do not have permission to perform this action.');
        $id = (int)($in['id'] ?? 0);
        $s = $pdo->prepare("SELECT c.cancel_date, g.name FROM slot_cancellations c LEFT JOIN groups_slots g ON g.id = c.slot_id WHERE c.id = ?");
        $s->execute([$id]);
        $r = $s->fetch();
        if (!$r) respond(false, 'Not found.');
        $pdo->prepare("DELETE FROM slot_cancellations WHERE id = ?")->execute([$id]);
        try { logActivity($pdo, 'slot_cancel', ($r['name'] ?? 'Slot') . ' · ' . $r['cancel_date'], 'Cancellation removed (slot is back in Attendance)'); } catch (Throwable $e) {}
        respond(true, 'Removed. The slot will show in Attendance again.');
    }

    default: respond(false, 'Unknown action.');
}
