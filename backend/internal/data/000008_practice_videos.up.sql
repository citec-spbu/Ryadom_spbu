ALTER TABLE practices ADD COLUMN video_urls JSONB
    CHECK (jsonb_typeof(video_urls) = 'array');

UPDATE practices SET video_urls = jsonb_build_array(video_url)
WHERE video_url IS NOT NULL;
