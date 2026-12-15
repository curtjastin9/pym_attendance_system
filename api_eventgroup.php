<?php
/* Grouped events: change people/details on selected dates only. Reached through api_bulk.php. */
require_once __DIR__ . '/session.php';
header('Content-Type: application/json');
require_once 'config.php';
require_once 'security.php';
require_once 'eventleaders_lib.php';

$action = $_GET['action'] ?? '';
$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) $in = [];
function respond($ok, $msg = '', $data = null) { echo json_encode(['success' => $ok, 'message' => $msg, 'data' => $data]); exit; }
function ints($a) { return array_values(array_unique(array_filter(array_map('intval', is_array($a) ? $a : []), fn($v) => $v > 0))); }
function marks($a) { return implode(',', array_fill(0, count($a), '?')); }

if (($_SESSION['role'] ?? '') !== 'secretariat') respond(false, 'You do not have permission to perform this action.');
ensureEventServerSchema($pdo);
ensureEventLeaderSchema($pdo);

$ids = ints($in['ids'] ?? []);
if (!$ids) respond(false, 'Select at least one date.');
$ph = marks($ids);
$q = $pdo->prepare("SELECT id, title FROM events WHERE category_id IS NOT NULL AND id IN ($ph)");
$q->execute($ids);
$events = $q->fetchAll();
if (count($events) !== count($ids)) respond(false, 'These dates changed. Reload the page and try again.');

$T = ['server' => ['event_servers', 'member_id'], 'youth' => ['event_leader_youth', 'member_id'], 'account' => ['event_leader_users', 'user_id']];

switch ($action) {
    case 'get_group': {
        $out = [];
        foreach ($T as $role => [$t, $col]) {
            $s = $pdo->prepare("SELECT event_id, `$col` AS pid FROM `$t` WHERE event_id IN ($ph)");
            $s->execute($ids);
            $out[$role] = $s->fetchAll();
        }
        $out['youthList'] = $pdo->query("SELECT id, full_name, status FROM youth_members ORDER BY full_name")->fetchAll();
        $out['accountList'] = $pdo->query("SELECT id, full_name FROM users WHERE status = 'approved' ORDER BY full_name")->fetchAll();
        respond(true, '', $out);
    }

    // Adds or removes ONLY the chosen people on ONLY the chosen dates. Nobody else is touched.
    case 'apply_group_people': {
        $role = $in['role'] ?? '';
        $op = $in['op'] ?? '';
        $people = ints($in['people'] ?? []);
        if (!isset($T[$role]) || !in_array($op, ['add', 'remove'], true) || !$people) respond(false, 'Choose at least one person.');
        [$t, $col] = $T[$role];
        try {
            $pdo->beginTransaction();
            if ($op === 'remove') {
                $pdo->prepare("DELETE FROM `$t` WHERE event_id IN ($ph) AND `$col` IN (" . marks($people) . ")")
                    ->execute(array_merge($ids, $people));
            } else {
                $src = $role === 'account' ? "users WHERE status='approved' AND" : "youth_members WHERE";
                $v = $pdo->prepare("SELECT id FROM $src id IN (" . marks($people) . ")");
                $v->execute($people);
                $valid = array_map('intval', $v->fetchAll(PDO::FETCH_COLUMN));
                $has = $pdo->prepare("SELECT 1 FROM `$t` WHERE event_id = ? AND `$col` = ?");
                $ins = $pdo->prepare("INSERT INTO `$t` (id, event_id, `$col`) VALUES (?,?,?)");
                $next = (int)$pdo->query("SELECT COALESCE(MAX(id),0) FROM `$t`")->fetchColumn() + 1;
                foreach ($ids as $e) foreach ($valid as $p) {
                    $has->execute([$e, $p]);
                    if (!$has->fetchColumn()) $ins->execute([$next++, $e, $p]);
                }
            }
            if ($role === 'server') {
                $pdo->prepare("UPDATE events SET has_servers = IF(EXISTS(SELECT 1 FROM event_servers s WHERE s.event_id = events.id),1,0) WHERE id IN ($ph)")->execute($ids);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            respond(false, 'Nothing was saved: ' . $e->getMessage());
        }
        logActivity($pdo, 'event_group', $events[0]['title'], "$op $role: " . count($people) . ' person(s) on ' . count($ids) . ' date(s)');
        respond(true, 'Saved on ' . count($ids) . ' date(s).');
    }

    case 'save_group_details': {
        $title = trim($in['title'] ?? '');
        $time = ($in['event_time'] ?? '') ?: null;
        $loc = trim($in['location'] ?? '');
        if ($title === '') respond(false, 'Title is required.');
        $pdo->prepare("UPDATE events SET title = ?, event_time = ?, location = ? WHERE id IN ($ph)")
            ->execute(array_merge([$title, $time, $loc], $ids));
        logActivity($pdo, 'event_group', $title, 'Details updated on ' . count($ids) . ' date(s)');
        respond(true, 'Details saved on ' . count($ids) . ' date(s).');
    }

    default:
        respond(false, 'Unknown action.');
}
