CREATE TABLE wall_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id BIGINT NOT NULL REFERENCES auth_users(id),
    body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ,
    psychologist_id BIGINT REFERENCES auth_users(id),
    comment TEXT CHECK (char_length(comment) BETWEEN 1 AND 5000),
    CHECK ((comment IS NULL AND psychologist_id IS NULL) OR
           (comment IS NOT NULL AND psychologist_id IS NOT NULL AND sent_at IS NOT NULL
            AND psychologist_id <> author_id))
);

-- A previous moderation decision never implies consent to share.
WITH previous AS (
    DELETE FROM content_submissions WHERE kind = 'wall'
    RETURNING id, author_id, body, created_at
)
INSERT INTO wall_entries (id, author_id, body, created_at)
SELECT id, author_id, body, created_at FROM previous;

ALTER TABLE content_submissions ADD CONSTRAINT article_only CHECK (kind = 'article');
CREATE INDEX wall_author_idx ON wall_entries(author_id, created_at DESC);
CREATE INDEX wall_inbox_idx ON wall_entries(sent_at)
    WHERE sent_at IS NOT NULL AND comment IS NULL;
