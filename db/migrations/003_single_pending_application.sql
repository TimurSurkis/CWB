CREATE UNIQUE INDEX one_pending_application_per_event ON applications (event_id)
  WHERE status = 'pending';
