-- A pending request from the old shared queue has no designated recipient.
-- Return it to the author. Preserve answered entries and their original replies.
ALTER TABLE wall_entries ADD COLUMN recipient_id BIGINT REFERENCES auth_users(id);
UPDATE wall_entries SET recipient_id = psychologist_id,
    sent_at = CASE WHEN psychologist_id IS NOT NULL THEN sent_at END
WHERE sent_at IS NOT NULL;
ALTER TABLE wall_entries ADD CONSTRAINT wall_recipient CHECK (
    (recipient_id IS NULL) = (sent_at IS NULL)
    AND recipient_id IS DISTINCT FROM author_id
    AND (psychologist_id IS NULL OR psychologist_id = recipient_id)
);
DROP INDEX wall_inbox_idx;
CREATE INDEX wall_recipient_idx ON wall_entries(recipient_id, sent_at) WHERE recipient_id IS NOT NULL;

ALTER TABLE event_participants ADD COLUMN IF NOT EXISTS registered BOOLEAN NOT NULL DEFAULT FALSE;

-- Only databases that ran the alternative version 9 have this temporary table.
DO $$
BEGIN
    IF to_regclass('pg_temp.preview_shares') IS NOT NULL THEN
        UPDATE wall_entries w SET sent_at = NOW(), recipient_id = p.psychologist_id,
            psychologist_id = CASE WHEN p.psychologist_comment IS NOT NULL THEN p.psychologist_id END,
            comment = p.psychologist_comment
        FROM pg_temp.preview_shares p WHERE w.id = p.id;
    END IF;
END $$;
