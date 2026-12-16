<?php
/* Cancelled time slots (a slot is skipped on ONE specific date). Include-only file. */
function pymSkipEnsure($pdo) {
    if (!empty($_SESSION['slotskip_ok'])) return;
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `slot_cancellations` (
            `id` int(11) NOT NULL,
            `slot_id` int(11) NOT NULL,
            `cancel_date` date NOT NULL,
            `reason` varchar(255) NOT NULL,
            `created_by` int(11) DEFAULT NULL,
            `created_at` datetime DEFAULT NULL,
            PRIMARY KEY (`id`),
            UNIQUE KEY `uniq_slot_date` (`slot_id`,`cancel_date`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $_SESSION['slotskip_ok'] = 1;
    } catch (Throwable $e) { error_log('slot skip schema: ' . $e->getMessage()); }
}

/** ['slotId|Y-m-d' => reason] for every cancelled slot/date. */
function pymSkipMap($pdo) {
    static $map = null;
    if ($map !== null) return $map;
    $map = [];
    pymSkipEnsure($pdo);
    try {
        foreach ($pdo->query("SELECT slot_id, cancel_date, reason FROM slot_cancellations")->fetchAll() as $r)
            $map[(int)$r['slot_id'] . '|' . substr((string)$r['cancel_date'], 0, 10)] = (string)$r['reason'];
    } catch (Throwable $e) { error_log('slot skip map: ' . $e->getMessage()); }
    return $map;
}

/** Reason string if the slot is cancelled on that date, otherwise null. */
function pymSkipReason($pdo, $slotId, $date) {
    $m = pymSkipMap($pdo);
    $k = (int)$slotId . '|' . substr((string)$date, 0, 10);
    return array_key_exists($k, $m) ? $m[$k] : null;
}
