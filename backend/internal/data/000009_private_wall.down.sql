-- The old queue exposes pending entries to moderators. Never put private data there.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM wall_entries) THEN
        RAISE EXCEPTION 'Archive private wall entries securely before downgrading';
    END IF;
END $$;
ALTER TABLE content_submissions DROP CONSTRAINT article_only;
DROP TABLE wall_entries;
