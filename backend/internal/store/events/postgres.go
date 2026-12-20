package events

import (
	"context"
	"database/sql"
	"errors"
	"sort"

	"github.com/mshipilov5/Ryadom_spbu/backend/internal/core"
	"golang.org/x/text/collate"
	"golang.org/x/text/language"
)

var ErrInvalidStudents = errors.New("selected accounts must have the student role")

const (
	ActionDeleted    = "deleted"
	ActionUnassigned = "unassigned"
)

type Store struct {
	db *sql.DB
}

func New(db *sql.DB) *Store {
	return &Store{db: db}
}

const (
	eventFields = `
		e.id, e.title, to_char(e.scheduled_date, 'YYYY-MM-DD'),
		left(e.scheduled_time::text, 5), e.address, e.created_at,
		organizer.id, organizer.username, organizer.display_name`
	participantFields = `
        e.invited_count, (SELECT count(*) FROM event_participants r WHERE r.event_id = e.id AND r.registered)`
	// Explicit invitations have a participant row. Broadcasts use the historical
	// roster until a student responds. Never expose a declined invitation again.
	invitationJoin = `
        LEFT JOIN event_participants p ON p.event_id = e.id AND p.student_id = $1
        WHERE NOT COALESCE(p.declined, FALSE) AND (p.student_id IS NOT NULL OR EXISTS (
            SELECT 1 FROM student_membership m WHERE m.student_id = $1
            AND m.joined <= e.roster_revision AND (m.departed IS NULL OR e.roster_revision < m.departed)
        ))`
	eventSource = `
		FROM events e JOIN auth_users organizer ON organizer.id = e.creator_id`
	eventOrder = ` ORDER BY e.scheduled_date, e.scheduled_time, e.id`
)

func (s *Store) ListCreated(ctx context.Context, userID string) ([]core.CreatedEvent, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT "+eventFields+", "+participantFields+eventSource+
		" WHERE e.creator_id = $1"+eventOrder, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []core.CreatedEvent{}
	for rows.Next() {
		item, err := scanCreated(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Store) ListAssigned(ctx context.Context, userID string) ([]core.AssignedEvent, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT "+eventFields+", COALESCE(p.registered, FALSE)"+eventSource+invitationJoin+eventOrder, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []core.AssignedEvent{}
	for rows.Next() {
		var item core.AssignedEvent
		if err := rows.Scan(append(eventDestinations(&item.Event), &item.Registered)...); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Store) ListStudents(ctx context.Context) ([]core.EventUser, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, username, display_name FROM auth_users WHERE roles ? 'student' ORDER BY id
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	students := []core.EventUser{}
	for rows.Next() {
		var student core.EventUser
		if err := rows.Scan(&student.ID, &student.Username, &student.DisplayName); err != nil {
			return nil, err
		}
		students = append(students, student)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	russianOrder := collate.New(language.Russian)
	sort.SliceStable(students, func(i, j int) bool {
		return russianOrder.CompareString(students[i].DisplayName, students[j].DisplayName) < 0
	})
	return students, nil
}

func (s *Store) Create(ctx context.Context, creatorID string, input core.CreateEventInput, studentIDs []int64) (core.CreatedEvent, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return core.CreatedEvent{}, err
	}
	defer tx.Rollback()

	var id string
	err = tx.QueryRowContext(ctx, `
        INSERT INTO events (creator_id, title, scheduled_date, scheduled_time, address, roster_revision, invited_count)
        SELECT $1, $2, $3::date, $4::time, $5, CASE WHEN $6 THEN revision END,
            CASE WHEN $6 THEN size ELSE $7::bigint END
        FROM student_roster WHERE NOT $6 OR size > 0 RETURNING id
    `, creatorID, input.Title, input.Date, input.Time, input.Address, input.SendToAll, len(studentIDs)).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return core.CreatedEvent{}, ErrInvalidStudents
	}
	if err != nil {
		return core.CreatedEvent{}, err
	}
	if !input.SendToAll {
		result, err := tx.ExecContext(ctx, `
            INSERT INTO event_participants (event_id, student_id)
            SELECT $1,id FROM auth_users WHERE roles ? 'student' AND id = ANY($2::bigint[]) ORDER BY id FOR SHARE
        `, id, studentIDs)
		if err != nil {
			return core.CreatedEvent{}, err
		}
		count, err := result.RowsAffected()
		if err != nil {
			return core.CreatedEvent{}, err
		}
		if count == 0 || count != int64(len(studentIDs)) {
			return core.CreatedEvent{}, ErrInvalidStudents
		}
	}

	item, err := scanCreated(tx.QueryRowContext(ctx, "SELECT "+eventFields+", "+participantFields+eventSource+
		" WHERE e.id = $1", id))
	if err != nil {
		return core.CreatedEvent{}, err
	}
	return item, tx.Commit()
}

func (s *Store) Remove(ctx context.Context, eventID, actorID string, manage, student, decline bool) (string, error) {
	if !manage && !student {
		return "", sql.ErrNoRows
	}

	if manage {
		var deleted string
		err := s.db.QueryRowContext(ctx, "DELETE FROM events WHERE id=$1 AND creator_id=$2 RETURNING id", eventID, actorID).Scan(&deleted)
		if !errors.Is(err, sql.ErrNoRows) {
			return ActionDeleted, err
		}
	}
	if !student {
		return "", sql.ErrNoRows
	}
	if decline {
		return ActionUnassigned, s.respond(ctx, eventID, actorID, false)
	}
	// A repeated cancellation is never a decline.
	err := s.db.QueryRowContext(ctx, `
        UPDATE event_participants SET registered = FALSE
        WHERE event_id = $1 AND student_id = $2 AND registered RETURNING event_id`, eventID, actorID).Scan(&eventID)
	return ActionUnassigned, err
}

func scanCreated(row interface{ Scan(...any) error }) (core.CreatedEvent, error) {
	var item core.CreatedEvent
	err := row.Scan(append(eventDestinations(&item.Event), &item.InvitedCount, &item.RegisteredCount)...)
	return item, err
}

func eventDestinations(item *core.Event) []any {
	return []any{
		&item.ID, &item.Title, &item.Date, &item.Time, &item.Address, &item.CreatedAt,
		&item.Organizer.ID, &item.Organizer.Username, &item.Organizer.DisplayName,
	}
}

func (s *Store) Register(ctx context.Context, id, student string) error {
	return s.respond(ctx, id, student, true)
}

func (s *Store) respond(ctx context.Context, id, student string, register bool) error {
	return s.db.QueryRowContext(ctx, `
        INSERT INTO event_participants AS target (event_id, student_id, registered, declined)
        SELECT e.id, $1::bigint, $3::boolean, NOT $3 FROM events e`+invitationJoin+`
        AND e.id = $2 AND (NOT $3 OR e.scheduled_date + e.scheduled_time > (NOW() AT TIME ZONE 'Europe/Moscow'))
        ON CONFLICT (event_id,student_id) DO UPDATE SET registered = EXCLUDED.registered, declined = EXCLUDED.declined
        WHERE NOT target.declined AND ($3 OR NOT target.registered)
        RETURNING event_id`, student, id, register).Scan(&id)
}

// Attendees returns only confirmed students, scoped to the creator, in stable pages.
func (s *Store) Attendees(ctx context.Context, id, creator string, offset int) ([]core.EventUser, error) {
	rows, err := s.db.QueryContext(ctx, `
        SELECT u.id, u.username, u.display_name
        FROM events e LEFT JOIN LATERAL (
            SELECT student_id FROM event_participants
            WHERE event_id=e.id AND registered ORDER BY student_id LIMIT 50 OFFSET $3
        ) r ON TRUE LEFT JOIN auth_users u ON u.id=r.student_id
        WHERE e.id=$1 AND e.creator_id=$2 ORDER BY u.id`, id, creator, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []core.EventUser{}
	found := false
	for rows.Next() {
		found = true
		var item core.EventUser
		var studentID, username, displayName sql.NullString
		if err := rows.Scan(&studentID, &username, &displayName); err != nil {
			return nil, err
		}
		if studentID.Valid {
			item.ID, item.Username, item.DisplayName = studentID.String, username.String, displayName.String
			items = append(items, item)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if !found {
		return nil, sql.ErrNoRows
	}
	return items, nil
}

// OpenInvitationKeys uses the same direct and broadcast audience as ListAssigned.
// The caller binds the student ID as $1.
const OpenInvitationKeys = `SELECT 'event:' || e.id::text AS item_key FROM events e` + invitationJoin + `
	AND NOT COALESCE(p.registered, FALSE)
	AND e.scheduled_date + e.scheduled_time > (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Moscow')`
