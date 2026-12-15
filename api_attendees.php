<?php
/* Event attendees flag (events.has_attendees, default 1) + event leaders on top + event volunteers. Reached through api_bulk.php. */
require_once __DIR__ . '/session.php';
header('Content-Type: application/json');
require_once 'config.php';
require_once 'security.php';
require_once 'eventleaders_lib.php';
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
    case 'get_event_roles': {
        $eid = (int)($in['event_id'] ?? 0);
        $ids = pymEventLeaderYouthIds($pdo, $eid);
        try {
            $s = $pdo->prepare("SELECT y.id FROM event_leader_users l
                JOIN users u ON u.id = l.user_id
                JOIN youth_members y ON LOWER(TRIM(y.full_name)) = LOWER(TRIM(u.full_name))
                WHERE l.event_id = ?");
            $s->execute([$eid]);
            foreach ($s->fetchAll(PDO::FETCH_COLUMN) as $id) $ids[] = (int)$id;
        } catch (Throwable $e) { error_log('event roles: ' . $e->getMessage()); }
        respond(true, '', array_values(array_unique($ids)));
    }
    case 'get_event_search': {
        $eid = (int)($in['event_id'] ?? 0);
        if (!$eid) respond(false, 'Please open an event first.');
        if (!isCoyOfficer($pdo) && pymEventLeaderState($pdo, $eid) !== 'open') respond(false, 'Only the Secretariat, Commission On Youth officers or the leaders of this event can add volunteers.');
        $q = trim((string)($in['q'] ?? ''));
        $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $q) . '%';
        $ex = array_values(array_filter(array_map('intval', is_array($in['exclude'] ?? null) ? $in['exclude'] : []), fn($x) => $x > 0));
        $sql = "SELECT y.id, y.full_name, g.name AS slot_name FROM youth_members y LEFT JOIN groups_slots g ON g.id = y.slot_id
            WHERE y.status = 'active' AND y.full_name LIKE ?" . ($ex ? " AND y.id NOT IN (" . implode(',', array_fill(0, count($ex), '?')) . ")" : "") . " ORDER BY y.full_name ASC LIMIT 40";
        $st = $pdo->prepare($sql);
        $st->execute(array_merge([$like], $ex));
        respond(true, '', $st->fetchAll());
    }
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
