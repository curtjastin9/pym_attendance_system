<?php
/* Event attendees flag (events.has_attendees, default 1). Reached through api_bulk.php. */
require_once __DIR__ . '/session.php';
header('Content-Type: application/json');
require_once 'config.php';
require_once 'security.php';
$action = $_GET['action'] ?? '';
$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) $in = [];
function respond($ok, $msg = '', $data = null) { echo json_encode(['success' => $ok, 'message' => $msg, 'data' => $data]); exit; }
if (!isset($_SESSION['user_id'])) respond(false, 'Your session has expired. Please log in again.');
if (empty($_SESSION['att_flag_ok'])) {
    try {
        if (!$pdo->query("SHOW COLUMNS FROM `events` LIKE 'has_attendees'")->fetch())
            $pdo->exec("ALTER TABLE `events` ADD COLUMN `has_attendees` TINYINT(1) NOT NULL DEFAULT 1");
        $_SESSION['att_flag_ok'] = 1;
    } catch (Throwable $e) { error_log('has_attendees: ' . $e->getMessage()); }
}
switch ($action) {
    case 'get_att_flags':
        respond(true, '', array_map('intval', $pdo->query("SELECT id FROM events WHERE has_attendees = 0")->fetchAll(PDO::FETCH_COLUMN)));
    case 'set_att_flag': {
        if (($_SESSION['role'] ?? '') !== 'secretariat') respond(false, 'You do not have permission to perform this action.');
        $v = empty($in['value']) ? 0 : 1;
        $ids = array_values(array_unique(array_filter(array_map('intval', is_array($in['ids'] ?? null) ? $in['ids'] : [$in['event_id'] ?? 0]), fn($x) => $x > 0)));
        if (!$ids) {
            $q = $pdo->prepare("SELECT id FROM events WHERE category_id = ? AND title = ? AND event_date = ? ORDER BY id DESC LIMIT 1");
            $q->execute([(int)($in['category_id'] ?? 0), trim((string)($in['title'] ?? '')), (string)($in['event_date'] ?? '')]);
            $id = (int)$q->fetchColumn();
            if ($id) $ids = [$id];
        }
        if (!$ids) respond(false, 'Event not found.');
        $pdo->prepare("UPDATE events SET has_attendees = ? WHERE category_id IS NOT NULL AND id IN (" . implode(',', array_fill(0, count($ids), '?')) . ")")->execute(array_merge([$v], $ids));
        respond(true, 'Saved.');
    }
    default: respond(false, 'Unknown action.');
}
