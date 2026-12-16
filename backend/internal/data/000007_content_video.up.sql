ALTER TABLE materials ADD COLUMN video_url TEXT;
ALTER TABLE practices ADD COLUMN video_url TEXT;
ALTER TABLE content_submissions ADD COLUMN video_url TEXT
    CHECK (kind = 'article' OR video_url IS NULL);
