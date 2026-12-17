-- Expand still-active broadcasts only on downgrade.
INSERT INTO event_participants (event_id, student_id)
SELECT e.id, m.student_id FROM events e JOIN student_membership m
ON e.roster_revision >= m.joined AND (m.departed IS NULL OR e.roster_revision < m.departed)
ON CONFLICT DO NOTHING;
DELETE FROM event_participants WHERE declined;
DROP INDEX event_registered_idx;
ALTER TABLE event_participants DROP COLUMN declined;
ALTER TABLE events DROP COLUMN roster_revision, DROP COLUMN invited_count;
DROP TRIGGER student_role_changed ON auth_users;
DROP FUNCTION track_student_membership();
DROP TABLE student_membership, student_roster;
