<?php
/**
 * Backup helpers (include-only): pure-PHP ZIP writer/reader, database dump + restore,
 * settings storage and Google Drive upload.
 *
 * No PHP zip extension is needed (Vercel's PHP runtime may not have it) - only zlib + curl/openssl.
 * Google Drive env vars: GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN
 */

const PYMB_APP  = 'pym-attendance-backup';
/** Tables that are never backed up / restored (temporary or internal). */
const PYMB_SKIP = ['php_sessions', 'rate_limits', 'email_codes', 'backup_settings'];

/* ============================== settings ============================== */

function pymb_settings_table($pdo) {
    $pdo->exec("CREATE TABLE IF NOT EXISTS `backup_settings` (
        `k` varchar(40) NOT NULL, `v` text DEFAULT NULL, PRIMARY KEY (`k`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}
function pymb_all($pdo) {
    pymb_settings_table($pdo);
    $d = [
        'auto_enabled' => '0', 'frequency' => 'daily', 'keep' => '14',
        'last_run_at' => '', 'last_ok_at' => '', 'last_status' => '', 'last_message' => '', 'last_file' => '',
        'drive_folder_id' => '',
    ];
    foreach ($pdo->query("SELECT k, v FROM backup_settings")->fetchAll() as $r) $d[$r['k']] = (string)$r['v'];
    return $d;
}
function pymb_set($pdo, $k, $v) {
    pymb_settings_table($pdo);
    $pdo->prepare("REPLACE INTO backup_settings (k, v) VALUES (?, ?)")->execute([$k, (string)$v]);
}

/* ============================== ZIP (pure PHP) ============================== */

class PymbZip {
    private $out = '';
    private $cd  = '';
    private $n   = 0;

    public function add($name, $data) {
        $crc  = crc32($data);
        $size = strlen($data);
        $method = 0; $comp = $data;
        if ($size > 0 && function_exists('gzdeflate')) {
            $def = gzdeflate($data, 6);
            if ($def !== false && strlen($def) < $size) { $method = 8; $comp = $def; }
        }
        $d = getdate();
        $dosTime = ($d['hours'] << 11) | ($d['minutes'] << 5) | intdiv($d['seconds'], 2);
        $dosDate = (($d['year'] - 1980) << 9) | ($d['mon'] << 5) | $d['mday'];
        $off = strlen($this->out);
        $this->out .= pack('VvvvvvVVVvv', 0x04034b50, 20, 0x0800, $method, $dosTime, $dosDate, $crc, strlen($comp), $size, strlen($name), 0)
                    . $name . $comp;
        $this->cd  .= pack('VvvvvvvVVVvvvvvVV', 0x02014b50, 20, 20, 0x0800, $method, $dosTime, $dosDate, $crc, strlen($comp), $size, strlen($name), 0, 0, 0, 0, 0, $off)
                    . $name;
        $this->n++;
    }
    public function bytes() {
        return $this->out . $this->cd
             . pack('VvvvvVVv', 0x06054b50, 0, 0, $this->n, $this->n, strlen($this->cd), strlen($this->out), 0);
    }
}

/** Reads a ZIP held in memory. Returns [name => contents]. Throws RuntimeException if it is not a valid ZIP. */
function pymb_unzip($bin, $maxEntry = 150 * 1048576) {
    $bad = 'That file is not a valid backup ZIP.';
    if (strlen($bin) < 22) throw new RuntimeException($bad);
    $pos = strrpos($bin, "PK\x05\x06");
    if ($pos === false || $pos + 22 > strlen($bin)) throw new RuntimeException($bad);
    $e = unpack('vdisk/vcddisk/ventries/vtotal/Vcdsize/Vcdoff/vclen', substr($bin, $pos + 4, 18));
    $p = $e['cdoff'];
    $out = [];
    for ($i = 0; $i < $e['total']; $i++) {
        if (substr($bin, $p, 4) !== "PK\x01\x02") throw new RuntimeException($bad);
        $h = unpack('vmade/vneed/vflags/vmethod/vtime/vdate/Vcrc/Vcsize/Vusize/vnlen/velen/vclen/vdisk/viattr/Vxattr/Voff', substr($bin, $p + 4, 42));
        $name = substr($bin, $p + 46, $h['nlen']);
        $p += 46 + $h['nlen'] + $h['elen'] + $h['clen'];
        if (substr($name, -1) === '/') continue;
        if ($h['flags'] & 1) throw new RuntimeException('Encrypted ZIP files are not supported.');
        if ($h['usize'] > $maxEntry) throw new RuntimeException('The backup contains a file that is too large.');
        $lo = $h['off'];
        if (substr($bin, $lo, 4) !== "PK\x03\x04") throw new RuntimeException($bad);
        $l = unpack('vnlen/velen', substr($bin, $lo + 26, 4));
        $data = substr($bin, $lo + 30 + $l['nlen'] + $l['elen'], $h['csize']);
        if ($h['usize'] === 0) {
            $data = '';
        } elseif ($h['method'] === 8) {
            $data = @gzinflate($data, $h['usize']);          // output capped to the declared size
            if ($data === false) throw new RuntimeException('The backup ZIP is damaged (could not unpack).');
        } elseif ($h['method'] !== 0) {
            throw new RuntimeException('Unsupported ZIP compression.');
        }
        if (strlen($data) !== $h['usize'] || (crc32($data) & 0xFFFFFFFF) !== $h['crc']) {
            throw new RuntimeException('The backup ZIP is damaged (checksum mismatch).');
        }
        $out[$name] = $data;
    }
    return $out;
}

/* ============================== dump ============================== */

function pymb_tables($pdo) {
    $t = [];
    foreach ($pdo->query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'")->fetchAll(PDO::FETCH_NUM) as $r) $t[] = $r[0];
    return array_values(array_diff($t, PYMB_SKIP));
}

/** Builds the whole backup and returns the ZIP bytes. */
function pymb_build($pdo, $by = 'auto') {
    $zip = new PymbZip();
    $summary = []; $total = 0;
    foreach (pymb_tables($pdo) as $t) {
        $row = $pdo->query("SHOW CREATE TABLE `$t`")->fetch(PDO::FETCH_NUM);
        $create = $row[1] ?? '';
        $st = $pdo->query("SELECT * FROM `$t`");
        $cols = [];
        for ($i = 0, $n = $st->columnCount(); $i < $n; $i++) $cols[] = $st->getColumnMeta($i)['name'];
        $rows = [];
        while ($r = $st->fetch(PDO::FETCH_NUM)) {
            foreach ($r as $i => $v) {
                if (is_string($v) && !preg_match('//u', $v)) $r[$i] = ['$b64' => base64_encode($v)];   // binary-safe
            }
            $rows[] = $r;
        }
        $json = json_encode(['table' => $t, 'create' => $create, 'columns' => $cols, 'rows' => $rows], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false) throw new RuntimeException("Could not encode table $t: " . json_last_error_msg());
        $zip->add("tables/$t.json", $json);
        $summary[$t] = count($rows);
        $total += count($rows);
        unset($rows, $json);
    }
    $manifest = [
        'app' => PYMB_APP, 'format' => 1,
        'created_at' => date('Y-m-d H:i:s'), 'timezone' => 'Asia/Manila',
        'created_by' => $by, 'total_rows' => $total, 'tables' => $summary,
    ];
    $zip->add('manifest.json', json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    return $zip->bytes();
}

/* ============================== inspect + restore ============================== */

function pymb_read_manifest(array $files) {
    $m = isset($files['manifest.json']) ? json_decode($files['manifest.json'], true) : null;
    if (!is_array($m) || ($m['app'] ?? '') !== PYMB_APP || !isset($m['tables']) || !is_array($m['tables'])) {
        throw new RuntimeException('This ZIP is not a PYM backup (manifest missing or wrong).');
    }
    return $m;
}

/** Looks inside a backup without changing anything. */
function pymb_inspect($bin) {
    $files = pymb_unzip($bin);
    $m = pymb_read_manifest($files);
    foreach ($m['tables'] as $t => $c) {
        if (!isset($files["tables/$t.json"])) throw new RuntimeException("Backup is incomplete: table file for '$t' is missing.");
    }
    return $m;
}

/**
 * Replaces the data of every table in the backup. All row changes run in ONE transaction:
 * if anything fails, nothing is changed. Tables not in the backup are left untouched.
 */
function pymb_restore($pdo, $bin) {
    @set_time_limit(180);
    $files = pymb_unzip($bin);
    $m = pymb_read_manifest($files);

    // 1) Parse + validate everything BEFORE touching the database
    $plan = [];
    foreach ($m['tables'] as $t => $_) {
        if (!is_string($t) || !preg_match('/^[A-Za-z0-9_]{1,64}$/', $t)) throw new RuntimeException('Backup contains an invalid table name.');
        if (in_array($t, PYMB_SKIP, true)) continue;
        if (!isset($files["tables/$t.json"])) throw new RuntimeException("Backup is incomplete: table '$t' is missing.");
        $d = json_decode($files["tables/$t.json"], true);
        if (!is_array($d) || ($d['table'] ?? '') !== $t || !is_array($d['columns'] ?? null) || !is_array($d['rows'] ?? null)) {
            throw new RuntimeException("Table '$t' in the backup is damaged.");
        }
        $nc = count($d['columns']);
        foreach ($d['rows'] as $r) if (!is_array($r) || count($r) !== $nc) throw new RuntimeException("Table '$t' in the backup is damaged (row size).");
        $plan[$t] = $d;
    }
    if (!$plan) throw new RuntimeException('The backup has no tables to restore.');

    // 2) Create tables that do not exist yet (DDL cannot be rolled back, so it is done first)
    $existing = [];
    foreach ($pdo->query("SHOW TABLES")->fetchAll(PDO::FETCH_NUM) as $r) $existing[$r[0]] = true;
    foreach ($plan as $t => $d) {
        if (isset($existing[$t])) continue;
        $sql = (string)($d['create'] ?? '');
        if (!preg_match('/^CREATE TABLE `' . preg_quote($t, '/') . '` \(/', $sql) || strpos($sql, ';') !== false) {
            throw new RuntimeException("Table '$t' does not exist and its definition in the backup could not be trusted.");
        }
        $pdo->exec(preg_replace('/^CREATE TABLE/', 'CREATE TABLE IF NOT EXISTS', $sql, 1));
    }

    // 3) Replace the data
    $restored = [];
    try { $pdo->exec("SET FOREIGN_KEY_CHECKS = 0"); } catch (Throwable $e) {}
    $pdo->beginTransaction();
    try {
        foreach ($plan as $t => $d) {
            $have = [];
            foreach ($pdo->query("SHOW COLUMNS FROM `$t`")->fetchAll() as $c) $have[$c['Field']] = true;
            $keep = [];                                            // backup column index => column name that still exists
            foreach ($d['columns'] as $i => $name) if (is_string($name) && isset($have[$name])) $keep[$i] = $name;
            if (!$keep && $d['rows']) throw new RuntimeException("Table '$t': no matching columns.");

            $pdo->exec("DELETE FROM `$t`");
            if (!$d['rows']) { $restored[$t] = 0; continue; }

            $colSql = '`' . implode('`,`', array_values($keep)) . '`';
            $per    = max(1, intdiv(4000, count($keep)));
            $rowPh  = '(' . implode(',', array_fill(0, count($keep), '?')) . ')';
            foreach (array_chunk($d['rows'], $per) as $chunk) {
                $args = [];
                foreach ($chunk as $r) {
                    foreach ($keep as $i => $_n) {
                        $v = $r[$i];
                        if (is_array($v) && isset($v['$b64'])) $v = base64_decode($v['$b64'], true);
                        elseif (is_bool($v)) $v = $v ? 1 : 0;
                        $args[] = $v;
                    }
                }
                $pdo->prepare("INSERT INTO `$t` ($colSql) VALUES " . implode(',', array_fill(0, count($chunk), $rowPh)))->execute($args);
            }
            $restored[$t] = count($d['rows']);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        try { $pdo->exec("SET FOREIGN_KEY_CHECKS = 1"); } catch (Throwable $e2) {}
        throw new RuntimeException('Restore failed and was rolled back (no data was changed): ' . $e->getMessage());
    }
    try { $pdo->exec("SET FOREIGN_KEY_CHECKS = 1"); } catch (Throwable $e) {}
    return ['created_at' => $m['created_at'] ?? null, 'tables' => $restored, 'total_rows' => array_sum($restored)];
}

/* ============================== Google Drive ============================== */

function pymb_drive_cfg() {
    $id = pym_env('GDRIVE_CLIENT_ID'); $sec = pym_env('GDRIVE_CLIENT_SECRET'); $rt = pym_env('GDRIVE_REFRESH_TOKEN');
    return ($id && $sec && $rt) ? ['id' => trim($id), 'secret' => trim($sec), 'refresh' => trim($rt)] : null;
}

function pymb_http($method, $url, $headers = [], $body = null, $timeout = 45) {
    $ca = __DIR__ . '/cacert.pem';
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $headers,
            CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 10]);
        if (is_readable($ca)) curl_setopt($ch, CURLOPT_CAINFO, $ca);
        if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        $res = curl_exec($ch); $err = curl_error($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($res === false) throw new RuntimeException('Could not reach Google: ' . $err);
        return [$code, (string)$res];
    }
    $ssl = is_readable($ca) ? ['cafile' => $ca] : [];
    $ctx = stream_context_create(['http' => ['method' => $method, 'header' => implode("\r\n", $headers), 'content' => $body ?? '',
        'timeout' => $timeout, 'ignore_errors' => true], 'ssl' => $ssl]);
    $res = @file_get_contents($url, false, $ctx);
    if ($res === false) throw new RuntimeException('Could not reach Google.');
    preg_match('#HTTP/\S+\s+(\d+)#', $http_response_header[0] ?? '', $m);
    return [(int)($m[1] ?? 0), $res];
}

function pymb_token() {
    $c = pymb_drive_cfg();
    if (!$c) throw new RuntimeException('Google Drive is not set up yet: add GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET and GDRIVE_REFRESH_TOKEN in Vercel, then redeploy.');
    [$code, $res] = pymb_http('POST', 'https://oauth2.googleapis.com/token', ['Content-Type: application/x-www-form-urlencoded'],
        http_build_query(['client_id' => $c['id'], 'client_secret' => $c['secret'], 'refresh_token' => $c['refresh'], 'grant_type' => 'refresh_token']));
    $j = json_decode($res, true);
    if ($code !== 200 || empty($j['access_token'])) {
        $why = $j['error_description'] ?? $j['error'] ?? "HTTP $code";
        if (($j['error'] ?? '') === 'invalid_grant') $why .= ' (the refresh token expired or was revoked: make a new one, and make sure the Google app is set to "In production")';
        throw new RuntimeException('Google refused the login: ' . $why);
    }
    return $j['access_token'];
}

function pymb_gapi($tok, $method, $url, $json = null) {
    $h = ['Authorization: Bearer ' . $tok];
    $body = null;
    if ($json !== null) { $h[] = 'Content-Type: application/json'; $body = json_encode($json); }
    [$code, $res] = pymb_http($method, $url, $h, $body);
    $j = json_decode($res, true);
    return [$code, is_array($j) ? $j : []];
}
function pymb_gerr($code, $j, $what) {
    $m = $j['error']['message'] ?? ('HTTP ' . $code);
    return new RuntimeException("Google Drive: could not $what ($m)");
}

function pymb_folder($pdo, $tok) {
    $id = pymb_get_one($pdo, 'drive_folder_id');
    if ($id) {
        [$c, $j] = pymb_gapi($tok, 'GET', 'https://www.googleapis.com/drive/v3/files/' . rawurlencode($id) . '?fields=id,trashed');
        if ($c === 200 && empty($j['trashed'])) return $id;
    }
    [$c, $j] = pymb_gapi($tok, 'POST', 'https://www.googleapis.com/drive/v3/files?fields=id',
        ['name' => 'PYM Backups', 'mimeType' => 'application/vnd.google-apps.folder']);
    if ($c !== 200 || empty($j['id'])) throw pymb_gerr($c, $j, 'create the backup folder');
    pymb_set($pdo, 'drive_folder_id', $j['id']);
    return $j['id'];
}
function pymb_get_one($pdo, $k) {
    pymb_settings_table($pdo);
    $s = $pdo->prepare("SELECT v FROM backup_settings WHERE k = ?"); $s->execute([$k]);
    $v = $s->fetchColumn();
    return $v === false ? '' : (string)$v;
}

function pymb_upload($tok, $folderId, $name, $bin) {
    $b = 'pymb' . bin2hex(random_bytes(8));
    $body = "--$b\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"
          . json_encode(['name' => $name, 'parents' => [$folderId]])
          . "\r\n--$b\r\nContent-Type: application/zip\r\n\r\n" . $bin . "\r\n--$b--";
    [$code, $res] = pymb_http('POST', 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size',
        ['Authorization: Bearer ' . $tok, 'Content-Type: multipart/related; boundary=' . $b], $body, 90);
    $j = json_decode($res, true) ?: [];
    if ($code !== 200 || empty($j['id'])) throw pymb_gerr($code, $j, 'upload the backup');
    return $j;
}

function pymb_drive_list($tok, $folderId, $limit = 100) {
    $q = "'" . $folderId . "' in parents and trashed = false and name contains 'pym-backup-'";
    [$c, $j] = pymb_gapi($tok, 'GET', 'https://www.googleapis.com/drive/v3/files?q=' . rawurlencode($q)
        . '&orderBy=createdTime%20desc&pageSize=' . (int)$limit . '&fields=files(id,name,size,createdTime)');
    if ($c !== 200) throw pymb_gerr($c, $j, 'list backups');
    return $j['files'] ?? [];
}

/** Deletes the oldest backups so only $keep remain. Returns how many were deleted. */
function pymb_prune($tok, $folderId, $keep) {
    $keep = max(1, $keep);
    $files = pymb_drive_list($tok, $folderId, 200);
    $n = 0;
    foreach (array_slice($files, $keep) as $f) {
        [$c] = pymb_gapi($tok, 'DELETE', 'https://www.googleapis.com/drive/v3/files/' . rawurlencode($f['id']));
        if ($c === 204 || $c === 200) $n++;
    }
    return $n;
}

/** Builds a backup and uploads it to Drive; records the result in the settings table. */
function pymb_run_drive($pdo, $by) {
    $s = pymb_all($pdo);
    $now = date('Y-m-d H:i:s');
    try {
        $bin = pymb_build($pdo, $by);
        $tok = pymb_token();
        $folder = pymb_folder($pdo, $tok);
        $name = 'pym-backup-' . date('Y-m-d_His') . '.zip';
        $up = pymb_upload($tok, $folder, $name, $bin);
        $pruned = 0;
        try { $pruned = pymb_prune($tok, $folder, (int)$s['keep']); } catch (Throwable $e) { error_log('PYM prune: ' . $e->getMessage()); }
        $kb = round(strlen($bin) / 1024);
        $msg = "Saved $name ($kb KB)" . ($pruned ? ", removed $pruned old backup(s)" : '');
        pymb_set($pdo, 'last_run_at', $now); pymb_set($pdo, 'last_ok_at', $now);
        pymb_set($pdo, 'last_status', 'ok'); pymb_set($pdo, 'last_message', $msg); pymb_set($pdo, 'last_file', $name);
        return ['file' => $name, 'size' => strlen($bin), 'pruned' => $pruned, 'message' => $msg];
    } catch (Throwable $e) {
        try {
            pymb_set($pdo, 'last_run_at', $now); pymb_set($pdo, 'last_status', 'failed');
            pymb_set($pdo, 'last_message', substr($e->getMessage(), 0, 400));
        } catch (Throwable $e2) {}
        throw $e;
    }
}
