<?php
/**
 * Shared bootstrap — included first by every page and API file.
 * Philippine time zone, hidden PHP errors, hardened session cookie,
 * DB-backed sessions on Vercel, TiDB Cloud (SSL) support with automatic fallbacks.
 */
date_default_timezone_set('Asia/Manila');
ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);

function pym_env($k) {
    $v = getenv($k);
    if ($v === false || $v === '') $v = $_ENV[$k] ?? $_SERVER[$k] ?? false;
    return ($v === false || $v === '') ? null : (string)$v;
}

/* API files must ALWAYS answer with JSON (never an empty 500 page) */
(function () {
    $f = basename($_SERVER['SCRIPT_FILENAME'] ?? '');
    if (strpos($f, 'api') !== 0) return;
    $out = function ($m) {
        if (!headers_sent()) { header('Content-Type: application/json'); http_response_code(200); }
        $msg = 'Something went wrong on the server. Please try again.';
        if (pym_env('DB_HIDE_ERRORS') !== '1') $msg .= ' [' . $m . ']';
        echo json_encode(['success' => false, 'message' => $msg, 'data' => null]);
    };
    set_exception_handler(function ($e) use ($out) { error_log('PYM uncaught: ' . $e->getMessage()); $out($e->getMessage()); });
    register_shutdown_function(function () use ($out) {
        $e = error_get_last();
        if ($e && in_array($e['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) $out($e['message']);
    });
})();

/** Database credentials: defaults -> config.local.php -> environment variables. */
function pym_db_creds() {
    $DB_HOST = 'localhost'; $DB_NAME = 'pym_attendance'; $DB_USER = 'root'; $DB_PASS = ''; $DB_CHARSET = 'utf8mb4'; $DB_PORT = '3306';
    if (file_exists(__DIR__ . '/config.local.php')) require __DIR__ . '/config.local.php';
    foreach (['DB_HOST','DB_NAME','DB_USER','DB_PASS','DB_PORT'] as $k) {
        $v = pym_env($k);
        if ($v !== null) $$k = ($k === 'DB_PASS') ? rtrim($v, "\r\n") : trim($v);
    }
    // Clean a host pasted as "mysql://host:4000" or "host:4000"
    $DB_HOST = preg_replace('#^[a-z]+://#i', '', $DB_HOST);
    if (preg_match('/^(.*):(\d+)$/', $DB_HOST, $m)) { $DB_HOST = $m[1]; $DB_PORT = $m[2]; }
    $DB_HOST = rtrim($DB_HOST, '/');
    return [$DB_HOST, $DB_NAME, $DB_USER, $DB_PASS, $DB_CHARSET, $DB_PORT];
}

/** True when the connection must use TLS. */
function pym_ssl_required($host) {
    if (stripos($host, 'tidbcloud') !== false) return true;
    $env = pym_env('DB_SSL');
    $remote = !in_array($host, ['localhost', '127.0.0.1', '::1'], true);
    return ($env === null) ? $remote : !in_array(strtolower($env), ['0', 'false', 'off', 'no'], true);
}

/** List of SSL option sets to try, in order. */
function pym_ssl_attempts($host) {
    if (!pym_ssl_required($host)) return [[]];

    $attempts = [];
    $files = [];
    // Bundled CA first (works on Vercel where no system CA exists)
    $bundled = __DIR__ . '/cacert.pem';
    if (@is_readable($bundled)) {
        $attempts[] = [PDO::MYSQL_ATTR_SSL_CA => $bundled, PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => true];
        $attempts[] = [PDO::MYSQL_ATTR_SSL_CA => $bundled, PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => false];
    }
    $tmp = sys_get_temp_dir() . '/cacert.pem';
    if (@is_readable($bundled) && !@is_file($tmp)) @copy($bundled, $tmp);
    if (@is_readable($tmp)) $attempts[] = [PDO::MYSQL_ATTR_SSL_CA => $tmp, PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => false];
    $custom = pym_env('DB_SSL_CA');
    if ($custom) { $files[] = $custom; $files[] = __DIR__ . '/' . ltrim($custom, '/'); }
    $files[] = __DIR__ . '/cacert.pem';
    if (function_exists('openssl_get_cert_locations')) {
        $loc = @openssl_get_cert_locations();
        if (is_array($loc)) {
            if (!empty($loc['default_cert_file'])) $files[] = $loc['default_cert_file'];
            if (!empty($loc['default_cert_dir']))  $dirs[] = $loc['default_cert_dir'];
        }
    }
    $files = array_merge($files, [
        '/etc/pki/tls/certs/ca-bundle.crt',
        '/etc/ssl/certs/ca-certificates.crt',
        '/etc/pki/tls/cert.pem',
        '/etc/ssl/cert.pem',
        '/etc/ssl/ca-bundle.pem',
        '/opt/lib/ca-bundle.crt',
        '/var/task/ca-bundle.crt',
    ]);
    foreach ($files as $f) {
        if (@is_readable($f) && @is_file($f)) {
            $attempts[] = [PDO::MYSQL_ATTR_SSL_CA => $f, PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => false];
        }
    }
    foreach (['/etc/ssl/certs', '/etc/pki/tls/certs'] as $d) {
        if (@is_dir($d)) {
            $attempts[] = [PDO::MYSQL_ATTR_SSL_CAPATH => $d, PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => false];
            break;
        }
    }
    // Forces TLS on even when no CA bundle exists on the server (encrypted, no certificate check)
    $attempts[] = [PDO::MYSQL_ATTR_SSL_CIPHER => 'DEFAULT', PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => false];
    $attempts[] = [PDO::MYSQL_ATTR_SSL_CIPHER => 'ECDHE-RSA-AES128-GCM-SHA256', PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => false];
    return $attempts;
}

/** Opens the database connection (tries every SSL strategy). Throws on failure. */
function pym_connect() {
    if (!empty($GLOBALS['PYM_PDO'])) return $GLOBALS['PYM_PDO'];
    [$h, $n, $u, $p, $c, $port] = pym_db_creds();
    $dsn = "mysql:host={$h};port={$port};dbname={$n};charset={$c}";
    $base = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
        PDO::ATTR_TIMEOUT            => 10,
        PDO::MYSQL_ATTR_INIT_COMMAND => "SET time_zone = '+08:00'",
    ];
    $last = null;
    $errs = [];
    foreach (pym_ssl_attempts($h) as $i => $ssl) {
        try {
            $pdo = new PDO($dsn, $u, $p, $ssl + $base);
            $GLOBALS['PYM_PDO'] = $pdo;
            return $pdo;
        } catch (Throwable $e) {
            $last = $e;
            $errs[] = '#' . ($i + 1) . ' ' . $e->getMessage();
            error_log('PYM DB attempt failed: ' . $e->getMessage());
        }
    }
    if (count($errs) > 1) throw new RuntimeException(implode(' || ', $errs));
    throw $last ?: new RuntimeException('Database connection failed.');
}

class PymDbSessionHandler implements SessionHandlerInterface {
    private $pdo; private $old = null; private $oldId = null; private $oldTs = 0;
    public function __construct() { $this->pdo = pym_connect(); }
    public function open($path, $name): bool { return true; }
    public function close(): bool { return true; }
    private function make() {
        $this->pdo->exec("CREATE TABLE IF NOT EXISTS `php_sessions` (
            `id` varchar(128) NOT NULL, `data` mediumtext NOT NULL, `ts` int(11) NOT NULL,
            PRIMARY KEY (`id`), KEY `ts` (`ts`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }
    public function read($id): string|false {
        $r = false;
        try {
            $s = $this->pdo->prepare("SELECT data, ts FROM php_sessions WHERE id = ?");
            $s->execute([$id]);
            $r = $s->fetch();
        } catch (Throwable $e) { try { $this->make(); } catch (Throwable $e2) {} }
        $this->oldId = $id;
        if ($r) { $this->old = $r['data']; $this->oldTs = (int)$r['ts']; return $r['data']; }
        $this->old = null;
        return '';
    }
    public function write($id, $data): bool {
        // Keeps the database small + cheap: no row for empty visitors, no rewrite when nothing changed
        if ($this->old === null && $data === '') return true;
        if ($id === $this->oldId && $this->old !== null && $data === $this->old && time() - $this->oldTs < 300) return true;
        $this->pdo->prepare("REPLACE INTO php_sessions (id, data, ts) VALUES (?,?,?)")->execute([$id, $data, time()]);
        return true;
    }
    public function destroy($id): bool {
        $this->pdo->prepare("DELETE FROM php_sessions WHERE id = ?")->execute([$id]);
        return true;
    }
    public function gc($max): int|false {
        return $this->pdo->prepare("DELETE FROM php_sessions WHERE ts < ?")->execute([time() - max((int)$max, 86400 * 7)]) ? 1 : 0;
    }
}

if (session_status() === PHP_SESSION_NONE) {
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
          || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/',
        'secure'   => $https,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    if (getenv('VERCEL') || getenv('NOW_REGION') || pym_env('VERCEL')) {
        try { session_set_save_handler(new PymDbSessionHandler(), true); }
        catch (Throwable $e) { error_log('session handler: ' . $e->getMessage()); }
    }
    session_start();
}

/* ---- VIEWER role: can read everything, cannot change anything ----
 * Read requests run as a read-only "secretariat" (session is NOT saved back); every other API action is refused. */
(function () {
    if (($_SESSION['role'] ?? '') !== 'viewer') return;
    $f = basename($_SERVER['SCRIPT_FILENAME'] ?? '');
    if (strpos($f, 'api') !== 0) return;
    $a = (string)($_GET['action'] ?? $_POST['action'] ?? '');
    $read = '/^(get_[a-z_0-9]+|list|get|users|options|find_event|locked_ids|check_session|admin_accounts|list_skips)$/';
    $self = '/^(login|logout|change_password|my_account|forgot_[a-z_]+|email_change_[a-z_]+)$/';
    if (preg_match($read, $a)) {
        $_SESSION['role'] = 'secretariat';
        $_SESSION['viewer_mode'] = 1;
        if (session_status() === PHP_SESSION_ACTIVE) session_abort();   // never persist the temporary role
        return;
    }
    if (preg_match($self, $a)) return;
    header('Content-Type: application/json');
    echo json_encode(['success' => false, 'message' => 'View-only account: you cannot make changes.', 'data' => null]);
    exit;
})();

/* ---- Account features ----
 * 1) Old one-step self-registration is closed (registration now needs the emailed code).
 * 2) The Admin "Manage User Accounts" script is added to the dashboard page.
 * 3) Speed: the dashboard page gets early connection hints + starts the first data requests
 *    while scripts are still downloading, and the heavy Excel library is no longer loaded up front
 *    (mobile.js downloads it only when someone exports). */
(function () {
    $path = parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) ?: '';
    $file = basename($_SERVER['SCRIPT_FILENAME'] ?? '') ?: basename($path);
    if (($file === 'api.php' || substr($path, -8) === '/api.php') && (($_GET['action'] ?? '') === 'register')) {
        header('Content-Type: application/json');
        echo json_encode(['success' => false, 'message' => 'Please register from the login page (email verification is required).', 'data' => null]);
        exit;
    }
    if ($file === 'index.php' || substr($path, -10) === '/index.php') {
        ob_start(function ($html) {
            $early = <<<'HTML'
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="preconnect" href="https://cdnjs.cloudflare.com" crossorigin>
<script>(function(){try{var P=window.__pre={};['api.php?action=check_session','api.php?action=get_dashboard_stats','api.php?action=get_alerts','api_slotchange.php?action=list','api_coy.php?action=get_my_position'].forEach(function(u){P[u+'|{}']={t0:Date.now(),p:fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(function(r){return r.text().then(function(t){return{text:t,status:r.status}})}).catch(function(){return null})}})}catch(e){}})();</script>
HTML;
            $html = preg_replace_callback('~<head>~i', function () use ($early) { return '<head>' . $early; }, $html, 1);
            $html = preg_replace('~<script[^>]*xlsx\.full\.min\.js[^>]*></script>\s*~i', '', $html, 1);
            return preg_replace('~</body>~i', '<script src="admin_accounts.js"></script><script src="slot_assign.js?v=1"></script><script src="slotchange.js"></script></body>', $html, 1);
        });
    }
})();
