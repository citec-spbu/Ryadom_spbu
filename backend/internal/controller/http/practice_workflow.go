package http

import (
	"math"
	"strings"
	"time"
	"unicode/utf16"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	practicesmodel "github.com/mshipilov5/Ryadom_spbu/backend/internal/controller/http/model/practices"
	"github.com/mshipilov5/Ryadom_spbu/backend/internal/core"
)

type practiceQueueItem struct {
	ID        string                                `json:"id"`
	CreatedAt time.Time                             `json:"createdAt"`
	Practice  practicesmodel.PracticeDetailResponse `json:"practice"`
}

func (r *Router) getPracticeQueue(ctx *fiber.Ctx) error {
	if user, err := r.requireRole(ctx, "reviewer"); user == nil || err != nil {
		return err
	}
	if r.practiceWorkflow == nil {
		return writeError(ctx, fiber.StatusNotFound, "not_found", "Маршрут не найден")
	}
	pending, err := r.practiceWorkflow.ListPending(ctx.UserContext())
	if err != nil {
		return r.writeServiceError(ctx, err)
	}
	items := make([]practiceQueueItem, 0, len(pending))
	for _, item := range pending {
		items = append(items, practiceQueueItem{
			ID: item.ID, CreatedAt: item.CreatedAt, Practice: practicesmodel.DetailFromPractice(item.Practice),
		})
	}
	return ctx.JSON(fiber.Map{"items": items})
}

func (r *Router) getMyPractices(ctx *fiber.Ctx) error {
	user, err := r.requireRole(ctx, "consultant")
	if user == nil || err != nil {
		return err
	}
	if r.practiceWorkflow == nil {
		return writeError(ctx, fiber.StatusNotFound, "not_found", "Маршрут не найден")
	}
	rows, err := r.practiceWorkflow.ListMine(ctx.UserContext(), user.ID)
	if err != nil {
		return r.writeServiceError(ctx, err)
	}
	items := make([]fiber.Map, 0, len(rows))
	for _, row := range rows {
		items = append(items, fiber.Map{
			"id": row.ID, "createdAt": row.CreatedAt, "status": row.ReviewStatus,
			"practice": practicesmodel.DetailFromPractice(row.Practice),
		})
	}
	return ctx.JSON(fiber.Map{"items": items})
}

func (r *Router) deletePractice(ctx *fiber.Ctx) error {
	user, err := r.requireRole(ctx, "consultant")
	if user == nil || err != nil {
		return err
	}
	id, err := uuid.Parse(ctx.Params("id"))
	if err != nil || id.String() != ctx.Params("id") {
		return writeError(ctx, fiber.StatusBadRequest, "invalid_id", "Некорректный идентификатор практики")
	}
	if err := r.practiceWorkflow.DeleteMine(ctx.UserContext(), id.String(), user.ID); err != nil {
		return r.writeServiceError(ctx, err)
	}
	return ctx.JSON(fiber.Map{"id": id.String()})
}

type practiceDraft struct {
	VideoURL        *string  `json:"videoUrl"`
	VideoURLs       []string `json:"videoUrls"`
	Kind            string   `json:"kind"`
	Title           string   `json:"title"`
	Summary         string   `json:"summary"`
	DurationMinutes float64  `json:"durationMinutes"`
	Tags            []string `json:"tags"`
	Steps           []string `json:"steps"`
	Boundaries      []string `json:"boundaries"`
	BeforeStart     string   `json:"beforeStart"`
	Important       string   `json:"important"`
}

func (r *Router) submitPractice(ctx *fiber.Ctx) error {
	user, err := r.requireRole(ctx, "consultant")
	if user == nil || err != nil {
		return err
	}
	if len(ctx.Body()) > 30000 {
		return writeError(ctx, fiber.StatusRequestEntityTooLarge, "too_large", "Практика слишком большая")
	}
	var draft practiceDraft
	if status := readJSONBody(ctx, &draft, 30000); status != 0 {
		return invalidAuthJSON(ctx, status)
	}
	practice, valid := draft.toPractice()
	if !valid {
		return writeError(ctx, fiber.StatusBadRequest, "invalid_content", "Проверьте данные практики")
	}
	urls := draft.VideoURLs
	if urls == nil && draft.VideoURL != nil {
		urls = []string{*draft.VideoURL}
	}
	for _, raw := range urls {
		videoURL, valid := optionalVideoURL(raw)
		if !valid {
			return invalidVideoURL(ctx)
		}
		if videoURL != nil {
			practice.VideoURLs = append(practice.VideoURLs, *videoURL)
		}
	}
	if len(practice.VideoURLs) > 0 {
		practice.VideoURL = &practice.VideoURLs[0]
	}
	if ctx.Method() == fiber.MethodPatch {
		id := ctx.Params("id")
		if parsed, err := uuid.Parse(id); err != nil || parsed.String() != id {
			return writeError(ctx, fiber.StatusBadRequest, "invalid_id", "Некорректный идентификатор практики")
		}
		if err := r.practiceWorkflow.Revise(ctx.UserContext(), id, user.ID, practice); err != nil {
			return r.writeServiceError(ctx, err)
		}
		return ctx.JSON(fiber.Map{"status": "pending"})
	}
	id, err := r.practiceWorkflow.Submit(ctx.UserContext(), user.ID, practice)
	if err != nil {
		return r.writeServiceError(ctx, err)
	}
	return ctx.Status(fiber.StatusCreated).JSON(fiber.Map{"id": id, "status": "pending"})
}

func (r *Router) decidePractice(ctx *fiber.Ctx) error {
	user, err := r.requireRole(ctx, "reviewer")
	if user == nil || err != nil {
		return err
	}
	id, err := uuid.Parse(ctx.Params("id"))
	if err != nil || id.String() != ctx.Params("id") {
		return writeError(ctx, fiber.StatusBadRequest, "invalid_id", "Некорректный идентификатор практики")
	}
	var decision struct {
		Status string `json:"status"`
	}
	if status := readJSONBody(ctx, &decision, 4096); status != 0 {
		return invalidAuthJSON(ctx, status)
	}
	if decision.Status != "approved" && decision.Status != "rejected" {
		return writeError(ctx, fiber.StatusBadRequest, "invalid_status", "Укажите решение: approved или rejected")
	}
	if err := r.practiceWorkflow.Decide(ctx.UserContext(), id.String(), user.ID, decision.Status); err != nil {
		return r.writeServiceError(ctx, err)
	}
	return ctx.JSON(fiber.Map{"id": id.String(), "status": decision.Status})
}

func (draft practiceDraft) toPractice() (core.Practice, bool) {
	title, summary := strings.TrimSpace(draft.Title), strings.TrimSpace(draft.Summary)
	beforeStart, important := strings.TrimSpace(draft.BeforeStart), strings.TrimSpace(draft.Important)
	_, validKind := core.PracticeKinds[draft.Kind]
	duration := draft.DurationMinutes
	if !validKind || !practiceTextFits(title, 1, 120) || !practiceTextFits(summary, 1, 600) ||
		duration < 1 || duration > 60 || math.Trunc(duration) != duration ||
		!practiceTextFits(beforeStart, 0, 2000) || !practiceTextFits(important, 0, 2000) {
		return core.Practice{}, false
	}
	tags, tagsOK := practiceLines(draft.Tags, 0, 8, 32)
	steps, stepsOK := practiceLines(draft.Steps, 1, 16, 600)
	boundaries, boundariesOK := practiceLines(draft.Boundaries, 0, 8, 600)
	if draft.Tags == nil || !tagsOK || !stepsOK || !boundariesOK {
		return core.Practice{}, false
	}
	uniqueTags := make([]string, 0, len(tags))
	seenTags := make(map[string]struct{}, len(tags))
	for _, tag := range tags {
		tag = strings.ToLower(tag)
		if _, exists := seenTags[tag]; !exists {
			seenTags[tag] = struct{}{}
			uniqueTags = append(uniqueTags, tag)
		}
	}
	return core.Practice{
		Kind: draft.Kind, Title: title, Summary: summary, DurationMinutes: int(duration),
		Tags: uniqueTags, Steps: steps, Boundaries: boundaries, BeforeStart: beforeStart, Important: important,
	}, true
}

func practiceLines(values []string, min, max, maxLength int) ([]string, bool) {
	if len(values) < min || len(values) > max {
		return nil, false
	}
	result := make([]string, 0, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if !practiceTextFits(value, 1, maxLength) {
			return nil, false
		}
		result = append(result, value)
	}
	return result, true
}

func practiceTextFits(text string, min, max int) bool {
	// The form's length limits count JavaScript UTF-16 code units.
	length := len(utf16.Encode([]rune(text)))
	return length >= min && length <= max && !strings.ContainsRune(text, '\x00')
}
