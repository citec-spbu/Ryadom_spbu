-- No previous moderation decision grants access to a diary entry.
ALTER TABLE content_submissions
    ADD COLUMN psychologist_id BIGINT REFERENCES auth_users(id),
    ADD COLUMN psychologist_comment TEXT CHECK (char_length(psychologist_comment) BETWEEN 1 AND 5000),
    ADD CHECK (psychologist_id IS NULL OR (kind = 'wall' AND psychologist_id <> author_id)),
    ADD CHECK (psychologist_comment IS NULL OR psychologist_id IS NOT NULL);
CREATE INDEX journal_inbox_idx ON content_submissions(psychologist_id, created_at DESC)
    WHERE psychologist_id IS NOT NULL;
CREATE INDEX journal_author_idx ON content_submissions(author_id, created_at DESC) WHERE kind = 'wall';

ALTER TABLE event_participants ADD COLUMN registered BOOLEAN NOT NULL DEFAULT FALSE;
