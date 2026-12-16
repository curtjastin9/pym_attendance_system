<?php
/* One serverless function for all bulk actions (Vercel Hobby plan allows max 12 functions).
   Forwards to the existing bulk files, so their code is unchanged. */
$__a = $_GET['action'] ?? '';
$__map = [
    'bulk_delete_events' => 'api_bulkdelete.php',
    'locked_ids'         => 'api_bulkyouth.php',
    'bulk_delete_youth'  => 'api_bulkyouth.php',
    'bulk_delete_users'  => 'api_bulkusers.php',
    'get_slot_assignments' => 'api_timeslot.php',
    'assign_time_slot'     => 'api_timeslot.php',
    'reset_time_slot'      => 'api_timeslot.php',
    'get_ns_slots'       => 'api_normalserve.php',
    'bulk_add_slots'     => 'api_normalserve.php',
    'delete_ns_slot'     => 'api_normalserve.php',
    'clean_normal_serve' => 'api_normalserve.php',
    'get_group'            => 'api_eventgroup.php',
    'apply_group_people'   => 'api_eventgroup.php',
    'apply_group_flags'    => 'api_eventgroup.php',
    'save_group_details'   => 'api_eventgroup.php',
    'get_att_flags'        => 'api_attendees.php',
    'set_att_flag'         => 'api_attendees.php',
    'get_event_roles'      => 'api_attendees.php',
    'get_event_search'     => 'api_attendees.php',
    'list_skips'           => 'api_slotskip.php',
    'add_skip'             => 'api_slotskip.php',
    'delete_skip'          => 'api_slotskip.php',
];
if (!isset($__map[$__a])) {
    header('Content-Type: application/json');
    echo json_encode(['success' => false, 'message' => 'Unknown action.', 'data' => null]);
    exit;
}
require __DIR__ . '/' . $__map[$__a];
