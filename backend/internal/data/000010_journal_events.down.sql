-- Never reopen a targeted request to the old shared inbox.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM wall_entries WHERE recipient_id IS NOT NULL AND comment IS NULL)
        OR EXISTS (SELECT 1 FROM event_participants WHERE registered) THEN
        RAISE EXCEPTION 'Resolve targeted requests and registrations before downgrading';
    END IF;
END $$;
ALTER TABLE event_participants DROP COLUMN registered;
DROP INDEX wall_recipient_idx;
ALTER TABLE wall_entries DROP COLUMN recipient_id;
CREATE INDEX wall_inbox_idx ON wall_entries(sent_at) WHERE sent_at IS NOT NULL AND comment IS NULL;
