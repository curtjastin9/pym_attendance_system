<?php
/**
 * Backup helpers (include-only): pure-PHP ZIP writer/reader, database dump + restore,
 * and settings storage.
 *
 * No PHP zip extension is needed (Vercel's PHP runtime may not have it) - only zlib.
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
        'auto_enabled' => '0', 'frequency' => 'daily', 'last_ok_at' => '', 'last_file' => '',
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
