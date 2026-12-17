package submissions

import (
	"context"
	"time"
)

type WallEntry struct {
	PsychologistID string    `json:"psychologistId,omitempty"`
	Psychologist   string    `json:"psychologist,omitempty"`
	ID             string    `json:"id"`
	Body           string    `json:"body"`
	CreatedAt      time.Time `json:"createdAt"`
	Status         string    `json:"status"`
	Comment        string    `json:"comment,omitempty"`
}

func (s *Store) WallEntries(ctx context.Context, userID string, inbox bool) ([]WallEntry, error) {
	query := `
		SELECT w.id::text, body, created_at, COALESCE(recipient_id::text,''), COALESCE(p.display_name,''), COALESCE(comment, ''),
		       CASE WHEN comment IS NOT NULL THEN 'answered'
		            WHEN sent_at IS NOT NULL THEN 'sent' ELSE 'private' END
		FROM wall_entries w LEFT JOIN auth_users p ON p.id = w.recipient_id WHERE `
	if inbox {
		query += "recipient_id = $1::bigint ORDER BY sent_at DESC, w.id"
	} else {
		query += "author_id = $1::bigint ORDER BY created_at DESC, w.id"
	}
	rows, err := s.db.QueryContext(ctx, query, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]WallEntry, 0)
	for rows.Next() {
		var item WallEntry
		if err := rows.Scan(&item.ID, &item.Body, &item.CreatedAt, &item.PsychologistID, &item.Psychologist, &item.Comment, &item.Status); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Store) CreateWall(ctx context.Context, authorID, body string) (string, error) {
	var id string
	err := s.db.QueryRowContext(ctx, `
		INSERT INTO wall_entries (author_id, body) VALUES ($1::bigint, $2) RETURNING id::text`,
		authorID, body).Scan(&id)
	return id, err
}

func (s *Store) SendWall(ctx context.Context, id, authorID, recipient string) error {
	return s.db.QueryRowContext(ctx, `
		UPDATE wall_entries w SET sent_at = NOW(), recipient_id = p.id
        FROM auth_users p
        WHERE w.id = $1::uuid AND w.author_id = $2::bigint AND w.comment IS NULL
          AND w.recipient_id IS DISTINCT FROM p.id
          AND p.id::text = $3 AND p.id <> w.author_id AND p.roles ? 'psychologist'
        RETURNING w.id::text`, id, authorID, recipient).Scan(&id)
}

func (s *Store) RevokeWall(ctx context.Context, id, authorID string) error {
	return s.db.QueryRowContext(ctx, `
        UPDATE wall_entries SET recipient_id = NULL, sent_at = NULL
        WHERE id = $1::uuid AND author_id = $2::bigint AND recipient_id IS NOT NULL AND comment IS NULL
        RETURNING id::text`, id, authorID).Scan(&id)
}

func (s *Store) AnswerWall(ctx context.Context, id, psychologistID, comment string) error {
	return s.db.QueryRowContext(ctx, `
		UPDATE wall_entries SET psychologist_id = $2::bigint, comment = $3
		WHERE id = $1::uuid AND recipient_id = $2::bigint AND comment IS NULL
		RETURNING id::text`, id, psychologistID, comment).Scan(&id)
}

type Psychologist struct {
	ID          string `json:"id"`
	DisplayName string `json:"displayName"`
}

func (s *Store) Psychologists(ctx context.Context, author string) ([]Psychologist, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id,display_name FROM auth_users WHERE roles ? 'psychologist' AND id <> $1 ORDER BY display_name,id`, author)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []Psychologist{}
	for rows.Next() {
		var item Psychologist
		if err := rows.Scan(&item.ID, &item.DisplayName); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}
