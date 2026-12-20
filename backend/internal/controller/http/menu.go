package http

import (
	"encoding/json"

	"github.com/gofiber/fiber/v2"
	"github.com/mshipilov5/Ryadom_spbu/backend/internal/store/events"
)

// Only keys visible to this account can be marked. The response never contains
// journal text, participant names, or the identities of other reviewers.
const menuQuery = `
	WITH visible(item_key) AS (
		SELECT 'article:' || slug FROM materials WHERE status = 'published'
		UNION ALL SELECT 'practice:' || slug FROM practices WHERE status = 'published'
		UNION ALL SELECT 'reply:' || id::text FROM wall_entries
			WHERE $2::boolean AND author_id = $1 AND comment IS NOT NULL
		UNION ALL ` + events.OpenInvitationKeys + ` AND $2::boolean
	), marked AS (
		INSERT INTO menu_views(user_id, item_key)
		SELECT $1, v.item_key FROM visible v
		JOIN jsonb_array_elements_text($5::jsonb) AS seen(key) ON seen.key = v.item_key
		ON CONFLICT DO NOTHING RETURNING item_key
	), unread AS (
		SELECT split_part(v.item_key, ':', 1) AS kind FROM visible v
		WHERE NOT EXISTS (SELECT 1 FROM menu_views m WHERE m.user_id = $1 AND m.item_key = v.item_key)
		AND NOT EXISTS (SELECT 1 FROM marked m WHERE m.item_key = v.item_key)
	)
	SELECT count(*) FILTER (WHERE kind = 'article'), count(*) FILTER (WHERE kind = 'practice'),
		count(*) FILTER (WHERE kind = 'reply'), count(*) FILTER (WHERE kind = 'event'),
		(SELECT count(*) FROM wall_entries WHERE $3::boolean AND recipient_id = $1 AND comment IS NULL),
		(SELECT count(*) FROM content_submissions WHERE $4::boolean AND kind = 'article' AND status = 'pending')
		+ (SELECT count(*) FROM practice_submissions WHERE $4::boolean AND status = 'pending')
	FROM unread`

func (r *Router) menuCounts(ctx *fiber.Ctx) error {
	user, err := r.requireRole(ctx, "")
	if user == nil || err != nil {
		return err
	}
	input := struct {
		Seen []string `json:"seen"`
	}{Seen: []string{}}
	if ctx.Method() == fiber.MethodPost {
		if status := readJSONBody(ctx, &input, 16384); status != 0 {
			return invalidAuthJSON(ctx, status)
		}
		if input.Seen == nil || len(input.Seen) > 50 {
			return writeError(ctx, fiber.StatusBadRequest, "invalid_seen", "Слишком много отметок")
		}
	}
	keys, err := json.Marshal(input.Seen)
	if err != nil {
		return r.writeServiceError(ctx, err)
	}
	var articles, practices, replies, invitations, inbox, reviews int
	err = r.authDB.QueryRowContext(ctx.UserContext(), menuQuery, user.ID,
		user.HasRole("student"), user.HasRole("psychologist"), user.HasRole("reviewer"), string(keys)).
		Scan(&articles, &practices, &replies, &invitations, &inbox, &reviews)
	if err != nil {
		return r.writeServiceError(ctx, err)
	}
	return ctx.JSON(fiber.Map{
		"/psychoeducation": articles, "/practices": practices, "/wall": replies,
		"/events": invitations, "/moderation": inbox, "/reviews": reviews,
	})
}
