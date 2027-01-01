<?php
/**
 * Backup API.
 *   status, save_settings, download, confirm, inspect, restore  -> Secretariat only
 */
require_once __DIR__ . '/session.php';
header('Content-Type: application/json');
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/backup_lib.php';
@ini_set('memory_limit', '512M');
@set_time_limit(120);

const PYMB_MAX_DOWNLOAD = 4400000;   // Vercel functions cannot send/receive more than ~4.5 MB

$action = $_GET['action'] ?? '';

function respond($success, $message = '', $data = null) {
    echo json_encode(['success' => $success, 'message' => $message, 'data' => $data]);
    exit;
}
function requireSecretariat() {
    if (!isset($_SESSION['user_id'])) respond(false, 'Your session has expired. Please log in again.');
    if (($_SESSION['role'] ?? '') !== 'secretariat') respond(false, 'You do not have permission to perform this action.');
}
function audit($pdo, $action, $target, $details = '') {
    try {
        require_once __DIR__ . '/security.php';
        if (function_exists('createActivityTable')) createActivityTable($pdo);
        if (function_exists('logActivity')) logActivity($pdo, $action, $target, $details);
    } catch (Throwable $e) { error_log('PYM backup audit: ' . $e->getMessage()); }
}
function who() { return ($_SESSION['full_name'] ?? 'user') ; }
function mb($n) { return round($n / 1048576, 2) . ' MB'; }

requireSecretariat();

switch ($action) {

    case 'status': {
        $s = pymb_all($pdo);
        $last = $s['last_ok_at'] !== '' ? strtotime($s['last_ok_at']) : 0;
        $due = $s['auto_enabled'] === '1' && (!$last || match ($s['frequency']) {
            'test'   => time() - $last >= 120,
            'weekly' => time() - $last >= 7 * 86400,
            default  => date('Y-m-d', $last) !== date('Y-m-d'),
        });
        $history = json_decode($s['history'] ?? '', true) ?: [];
        unset($s['history']);
        respond(true, '', ['settings' => $s, 'due' => $due, 'history' => $history, 'today' => date('Y-m-d')]);
    }

    case 'save_settings': {
        $in = json_decode(file_get_contents('php://input'), true);
        if (!is_array($in)) $in = [];
        $freq = in_array($in['frequency'] ?? '', ['weekly', 'test'], true) ? $in['frequency'] : 'daily';
        pymb_set($pdo, 'auto_enabled', !empty($in['auto_enabled']) ? '1' : '0');
        pymb_set($pdo, 'frequency', $freq);
        audit($pdo, 'backup_settings', 'Auto backup', (!empty($in['auto_enabled']) ? 'ON' : 'OFF') . ", $freq");
        respond(true, 'Auto backup settings saved.');
    }

    case 'download': {
        $bin = pymb_build($pdo, who());
        $name = 'pym-backup-' . date('Y-m-d_His') . '.zip';
        if (strlen($bin) > PYMB_MAX_DOWNLOAD) {
            respond(false, 'This backup is ' . mb(strlen($bin)) . ', which is too big to download directly from the server (limit about 4.4 MB).');
        }
        audit($pdo, 'backup_download', 'Manual backup', mb(strlen($bin)));
        header('Content-Type: application/zip');
        header('Content-Disposition: attachment; filename="' . $name . '"');
        header('Content-Length: ' . strlen($bin));
        header('Cache-Control: no-store');
        echo $bin;
        exit;
    }

    /* Called by the browser only after the whole ZIP has arrived, so failed downloads are never counted */
    case 'confirm': {
        $in = json_decode(file_get_contents('php://input'), true);
        $name = (string)($in['name'] ?? '');
        if (!preg_match('/^pym-(backup|BEFORE-RESTORE)-[0-9_-]+\.zip$/', $name)) respond(false, 'Invalid file name.');
        $now = date('Y-m-d H:i:s');
        $history = json_decode(pymb_all($pdo)['history'] ?? '', true) ?: [];
        array_unshift($history, ['at' => $now, 'file' => $name, 'size' => max(0, (int)($in['size'] ?? 0)), 'by' => who()]);
        // At most 5 per day, so 2-minute testing cannot push older days out of the list
        $seen = [];
        $history = array_values(array_filter($history, function ($h) use (&$seen) {
            $d = substr($h['at'], 0, 10);
            $seen[$d] = ($seen[$d] ?? 0) + 1;
            return $seen[$d] <= 5;
        }));
        pymb_set($pdo, 'history', json_encode(array_slice($history, 0, 100)));
        pymb_set($pdo, 'last_ok_at', $now);
        pymb_set($pdo, 'last_file', $name);
        respond(true, 'Backup recorded.');
    }

    case 'inspect': {
        $bin = file_get_contents('php://input');
        try { $m = pymb_inspect($bin); }
        catch (Throwable $e) { respond(false, $e->getMessage()); }
        respond(true, '', $m);
    }

    case 'restore': {
        if (($_GET['confirm'] ?? '') !== 'RESTORE') respond(false, 'Restore was not confirmed.');
        $bin = file_get_contents('php://input');
        try { $r = pymb_restore($pdo, $bin); }
        catch (Throwable $e) { error_log('PYM restore: ' . $e->getMessage()); respond(false, $e->getMessage()); }
        audit($pdo, 'backup_restore', 'Restore', 'Backup from ' . ($r['created_at'] ?? '?') . ', ' . $r['total_rows'] . ' rows');
        respond(true, 'Restore complete: ' . $r['total_rows'] . ' rows restored.', $r);
    }

    default:
        respond(false, 'Unknown action.');
}
