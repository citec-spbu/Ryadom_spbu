-- A broadcast stores one roster revision. Membership changes, not broadcasts,
-- create history rows. A student added tomorrow cannot see today's invitation.
CREATE TABLE student_roster (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    revision BIGINT NOT NULL,
    size BIGINT NOT NULL CHECK (size >= 0)
);
CREATE TABLE student_membership (
    student_id BIGINT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    joined BIGINT NOT NULL,
    departed BIGINT,
    PRIMARY KEY (student_id, joined),
    CHECK (departed > joined)
);
CREATE UNIQUE INDEX student_current_idx ON student_membership(student_id) WHERE departed IS NULL;

LOCK TABLE auth_users IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO student_membership (student_id, joined) SELECT id, 1 FROM auth_users WHERE roles ? 'student';
INSERT INTO student_roster (revision, size) SELECT 1, COUNT(*) FROM student_membership;

CREATE FUNCTION track_student_membership() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
    was_student BOOLEAN := FALSE;
    is_student BOOLEAN := FALSE;
    rev BIGINT;
BEGIN
    IF TG_OP <> 'INSERT' THEN was_student := OLD.roles ? 'student'; END IF;
    IF TG_OP <> 'DELETE' THEN is_student := NEW.roles ? 'student'; END IF;
    IF was_student = is_student THEN RETURN NULL; END IF;
    UPDATE student_roster SET revision = revision + 1,
        size = size + CASE WHEN is_student THEN 1 ELSE -1 END RETURNING revision INTO rev;
    IF is_student THEN
        INSERT INTO student_membership (student_id, joined) VALUES (NEW.id, rev);
    ELSIF TG_OP = 'UPDATE' THEN
        UPDATE student_membership SET departed = rev WHERE student_id = OLD.id AND departed IS NULL;
    END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER student_role_changed AFTER INSERT OR UPDATE OF roles OR DELETE ON auth_users
FOR EACH ROW EXECUTE FUNCTION track_student_membership();

ALTER TABLE events ADD COLUMN roster_revision BIGINT, ADD COLUMN invited_count BIGINT NOT NULL DEFAULT 0;
UPDATE events e SET invited_count = (SELECT COUNT(*) FROM event_participants WHERE event_id = e.id);
ALTER TABLE event_participants ADD COLUMN declined BOOLEAN NOT NULL DEFAULT FALSE,
    ADD CHECK (NOT (registered AND declined));
CREATE INDEX event_registered_idx ON event_participants(event_id, student_id) WHERE registered;
