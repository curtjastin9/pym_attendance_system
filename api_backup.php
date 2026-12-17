<?php
/**
 * Backup API.
 *   status, save_settings, download, inspect, restore, drive_test, drive_now, drive_list  -> Secretariat only
 *   cron                                                                                   -> Vercel Cron (Bearer CRON_SECRET)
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

/* ---------------- Vercel Cron (no login: protected by CRON_SECRET) ---------------- */
if ($action === 'cron') {
    $secret = pym_env('CRON_SECRET');
    $hdr = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (!$secret || !hash_equals('Bearer ' . $secret, $hdr)) {
        http_response_code(401);
        respond(false, 'Unauthorized.');
    }
    $s = pymb_all($pdo);
    if ($s['auto_enabled'] !== '1') respond(true, 'Auto backup is turned off.', ['skipped' => true]);
    if ($s['frequency'] === 'weekly' && date('w') !== '0') respond(true, 'Weekly backup runs on Sundays.', ['skipped' => true]);
    if ($s['last_ok_at'] !== '' && time() - strtotime($s['last_ok_at']) < 20 * 3600) respond(true, 'A backup already ran in the last 20 hours.', ['skipped' => true]);
    try {
        $r = pymb_run_drive($pdo, 'auto (scheduled)');
        respond(true, $r['message'], $r);
    } catch (Throwable $e) {
        error_log('PYM auto backup failed: ' . $e->getMessage());
        http_response_code(500);
        respond(false, $e->getMessage());
    }
}

requireSecretariat();

switch ($action) {

    case 'status': {
        $s = pymb_all($pdo);
        unset($s['drive_folder_id']);
        respond(true, '', [
            'settings' => $s,
            'drive_configured' => pymb_drive_cfg() !== null,
            'cron_secret_set' => pym_env('CRON_SECRET') !== null,
            'server_time' => date('Y-m-d H:i:s'),
        ]);
    }

    case 'save_settings': {
        $in = json_decode(file_get_contents('php://input'), true);
        if (!is_array($in)) $in = [];
        $freq = ($in['frequency'] ?? 'daily') === 'weekly' ? 'weekly' : 'daily';
        $keep = max(1, min(60, (int)($in['keep'] ?? 14)));
        pymb_set($pdo, 'auto_enabled', !empty($in['auto_enabled']) ? '1' : '0');
        pymb_set($pdo, 'frequency', $freq);
        pymb_set($pdo, 'keep', (string)$keep);
        audit($pdo, 'backup_settings', 'Auto backup', (!empty($in['auto_enabled']) ? 'ON' : 'OFF') . ", $freq, keep $keep");
        respond(true, 'Auto backup settings saved.');
    }

    case 'download': {
        $bin = pymb_build($pdo, who());
        if (strlen($bin) > PYMB_MAX_DOWNLOAD) {
            respond(false, 'This backup is ' . mb(strlen($bin)) . ', which is too big to download directly from the server (limit about 4.4 MB). Use "Save to Google Drive now" on the Auto Backup page instead.');
        }
        audit($pdo, 'backup_download', 'Manual backup', mb(strlen($bin)));
        header('Content-Type: application/zip');
        header('Content-Disposition: attachment; filename="pym-backup-' . date('Y-m-d_His') . '.zip"');
        header('Content-Length: ' . strlen($bin));
        header('Cache-Control: no-store');
        echo $bin;
        exit;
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

    case 'drive_test': {
        try {
            $tok = pymb_token();
            $folder = pymb_folder($pdo, $tok);
            $n = count(pymb_drive_list($tok, $folder));
        } catch (Throwable $e) { respond(false, $e->getMessage()); }
        respond(true, "Connected to Google Drive. Found $n backup(s) in the \"PYM Backups\" folder.");
    }

    case 'drive_now': {
        try { $r = pymb_run_drive($pdo, who() . ' (manual)'); }
        catch (Throwable $e) { error_log('PYM drive backup: ' . $e->getMessage()); respond(false, $e->getMessage()); }
        audit($pdo, 'backup_drive', $r['file'], mb($r['size']));
        respond(true, $r['message'], $r);
    }

    case 'drive_list': {
        try {
            $tok = pymb_token();
            $folder = pymb_folder($pdo, $tok);
            $files = pymb_drive_list($tok, $folder, 30);
        } catch (Throwable $e) { respond(false, $e->getMessage()); }
        respond(true, '', $files);
    }

    default:
        respond(false, 'Unknown action.');
}
