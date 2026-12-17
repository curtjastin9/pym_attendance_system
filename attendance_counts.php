<?php
/* One counting rule for attendance percentages (calendar, dashboard, records). Include-only, needs security.php.
 *
 * TOTAL = the people who are expected. PRESENT = everyone who came, including inserted volunteers.
 * Volunteers are extra, so they raise PRESENT but not TOTAL: the rate can go above 100%.
 *
 * EVENT with "This event has attendees" ON  : expected = all active youth + the event's servers.
 * EVENT with it OFF                         : expected = chosen leaders + servers only.
 * NORMAL SERVE                              : expected = members of that slot on that date.
 *                                             A member who served in another slot that day is not counted as missing.
 */

/** [event_id => true] for events that do NOT have attendees. */
function pymNoAttendeeEvents($pdo) {
    try {
        return array_fill_keys(array_map('intval', $pdo->query("SELECT id FROM events WHERE has_attendees = 0")->fetchAll(PDO::FETCH_COLUMN)), true);
    } catch (Throwable $e) { return []; } // column not created yet = every event has attendees
}

/** [event_id => [member_id => true]] : chosen servers and leaders. */
function pymEventCrew($pdo) {
    $crew = [];
    $queries = [
        "SELECT event_id, member_id FROM event_servers",
        "SELECT event_id, member_id FROM event_leader_youth",
        "SELECT l.event_id, y.id AS member_id FROM event_leader_users l
            JOIN users u ON u.id = l.user_id
            JOIN youth_members y ON LOWER(TRIM(y.full_name)) = LOWER(TRIM(u.full_name))",
    ];
    foreach ($queries as $sql) {
        try { foreach ($pdo->query($sql)->fetchAll() as $r) $crew[(int)$r['event_id']][(int)$r['member_id']] = true; }
        catch (Throwable $e) { error_log('event crew: ' . $e->getMessage()); }
    }
    return $crew;
}

/** [event_id => ['present' => n, 'total' => n]] */
function pymEventCounts($pdo, $eventIds) {
    $eventIds = array_values(array_unique(array_map('intval', $eventIds)));
    if (!$eventIds) return [];
    $in = implode(',', $eventIds);

    $active = [];
    foreach ($pdo->query("SELECT id, status FROM youth_members")->fetchAll() as $m) $active[(int)$m['id']] = $m['status'] === 'active';
    $servers = [];
    try { foreach ($pdo->query("SELECT event_id, member_id FROM event_servers WHERE event_id IN ($in)")->fetchAll() as $r) $servers[(int)$r['event_id']][(int)$r['member_id']] = true; }
    catch (Throwable $e) {}
    $status = [];
    foreach ($pdo->query("SELECT event_id, member_id, status FROM event_attendance WHERE event_id IN ($in)")->fetchAll() as $r)
        $status[(int)$r['event_id']][(int)$r['member_id']] = $r['status'];
    $noAtt = pymNoAttendeeEvents($pdo);
    $crew = $noAtt ? pymEventCrew($pdo) : [];

    $out = [];
    foreach ($eventIds as $eid) {
        $present = 0; $total = 0;
        foreach ($active as $mid => $isActive) {
            if (!$isActive && empty($servers[$eid][$mid])) continue;
            $s = $status[$eid][$mid] ?? null;
            if ($s === 'present') $present++;                        // volunteers count here too
            if (isset($noAtt[$eid]) && empty($crew[$eid][$mid])) continue;
            $total++;
        }
        $out[$eid] = ['present' => $present, 'total' => $total];
    }
    return $out;
}

/** Loads what Normal Serve counting needs for a date range; pass the result to pymSlotCounts(). */
function pymSlotContext($pdo, $from, $to) {
    $status = []; $servedAt = [];
    $q = $pdo->prepare("SELECT member_id, slot_id, att_date, status FROM attendance WHERE att_date BETWEEN ? AND ?");
    $q->execute([$from, $to]);
    foreach ($q->fetchAll() as $r) {
        $mid = (int)$r['member_id']; $date = substr((string)$r['att_date'], 0, 10);
        $status[(int)$r['slot_id'] . '|' . $date][$mid] = $r['status'];
        if ($r['status'] === 'present') $servedAt[$date][$mid] = true;
    }
    return [
        'status'   => $status,
        'servedAt' => $servedAt,
        'members'  => $pdo->query("SELECT id, slot_id, status FROM youth_members")->fetchAll(),
        'history'  => pymSlotHistory($pdo),
        'leaders'  => pymLeaderSlotMap($pdo),
    ];
}

/** ['present', 'excused', 'absent', 'total'] for one slot on one date. */
function pymSlotCounts($ctx, $slotId, $date) {
    $slotId = (int)$slotId;
    $here = $ctx['status'][$slotId . '|' . $date] ?? [];
    $present = 0; $excused = 0; $total = 0; $cameAssigned = 0;
    foreach ($ctx['members'] as $m) {
        $mid = (int)$m['id'];
        $s = $here[$mid] ?? null;
        $home = (int)pymSlotOn($ctx['history'], $m, $date) === $slotId || (($ctx['leaders'][$mid] ?? 0) === $slotId);
        if ($home) {
            if ($m['status'] !== 'active' && $s === null) continue;
            if ($s !== 'present' && $s !== 'excused' && !empty($ctx['servedAt'][$date][$mid])) continue;
        } else {
            if ($s === 'present') $present++;                        // volunteer: extra, not part of the total
            continue;
        }
        $total++;
        if ($s === 'present') { $present++; $cameAssigned++; }
        if ($s === 'excused') $excused++;
    }
    return ['present' => $present, 'excused' => $excused, 'absent' => $total - $cameAssigned - $excused, 'total' => $total];
}
