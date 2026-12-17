package submissions

import (
	"context"
	"time"
)

type WallEntry struct {
	ID        string    `json:"id"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"createdAt"`
	Status    string    `json:"status"`
	Comment   string    `json:"comment,omitempty"`
}

func (s *Store) WallEntries(ctx context.Context, userID string, inbox bool) ([]WallEntry, error) {
	query := `
		SELECT id::text, body, created_at, COALESCE(comment, ''),
		       CASE WHEN comment IS NOT NULL THEN 'answered'
		            WHEN sent_at IS NOT NULL THEN 'sent' ELSE 'private' END
		FROM wall_entries WHERE `
	if inbox {
		query += "sent_at IS NOT NULL AND comment IS NULL AND author_id <> $1::bigint ORDER BY sent_at, id"
	} else {
		query += "author_id = $1::bigint ORDER BY created_at DESC, id"
	}
	rows, err := s.db.QueryContext(ctx, query, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]WallEntry, 0)
	for rows.Next() {
		var item WallEntry
		if err := rows.Scan(&item.ID, &item.Body, &item.CreatedAt, &item.Comment, &item.Status); err != nil {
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

func (s *Store) SendWall(ctx context.Context, id, authorID string) error {
	return s.db.QueryRowContext(ctx, `
		UPDATE wall_entries SET sent_at = NOW()
		WHERE id = $1::uuid AND author_id = $2::bigint AND sent_at IS NULL
		RETURNING id::text`, id, authorID).Scan(&id)
}

func (s *Store) AnswerWall(ctx context.Context, id, psychologistID, comment string) error {
	return s.db.QueryRowContext(ctx, `
		UPDATE wall_entries SET psychologist_id = $2::bigint, comment = $3
		WHERE id = $1::uuid AND author_id <> $2::bigint AND sent_at IS NOT NULL AND comment IS NULL
		RETURNING id::text`, id, psychologistID, comment).Scan(&id)
}
