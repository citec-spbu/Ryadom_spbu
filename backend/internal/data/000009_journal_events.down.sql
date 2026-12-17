ALTER TABLE event_participants DROP COLUMN registered;
DROP INDEX journal_author_idx;
DROP INDEX journal_inbox_idx;
ALTER TABLE content_submissions DROP COLUMN psychologist_comment, DROP COLUMN psychologist_id;
