ALTER TABLE content_submissions ADD COLUMN tags JSONB NOT NULL DEFAULT '[]'
    CHECK (jsonb_typeof(tags) = 'array');
UPDATE content_submissions s SET tags = (
    SELECT jsonb_agg(t.name ORDER BY t.name)
    FROM material_tag_links l JOIN material_tags t ON t.id = l.tag_id
    WHERE l.material_id = s.material_id
) WHERE EXISTS (SELECT 1 FROM material_tag_links WHERE material_id = s.material_id);
