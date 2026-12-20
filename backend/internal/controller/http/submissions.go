package http

import (
	"database/sql"
	"encoding/json"
	"errors"
	"math"
	"mime"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/mshipilov5/Ryadom_spbu/backend/internal/store/submissions"
)

type submissionsController struct {
	router *Router
	store  *submissions.Store
	kind   string
}

type submissionResponse struct {
	Tags       []string  `json:"tags,omitempty"`
	ID         string    `json:"id"`
	Kind       string    `json:"kind,omitempty"`
	AuthorID   string    `json:"authorId,omitempty"`
	AuthorName string    `json:"authorName,omitempty"`
	Title      string    `json:"title,omitempty"`
	VideoURL   *string   `json:"videoUrl,omitempty"`
	Body       string    `json:"body"`
	Status     string    `json:"status,omitempty"`
	CreatedAt  time.Time `json:"createdAt"`
	Revision   int       `json:"revision,omitempty"`
}

func (r *Router) mountSubmissions(v1 fiber.Router, db *sql.DB) {
	store := submissions.New(db)
	wall := &submissionsController{router: r, store: store, kind: "wall"}
	articles := &submissionsController{router: r, store: store, kind: "article"}

	v1.Get("/wall", r.authRequest, wall.listWall)
	v1.Post("/wall", r.authRequest, wall.create)
	v1.Patch("/wall/:id", r.authRequest, wall.updateWall)
	v1.Get("/psychoeducation/articles", r.authRequest, articles.list)
	v1.Post("/psychoeducation/articles", r.authRequest, articles.create)
	v1.Patch("/psychoeducation/articles/:id", r.authRequest, articles.update)
	v1.Delete("/psychoeducation/articles/:id", r.authRequest, articles.remove)
}

func (c *submissionsController) list(ctx *fiber.Ctx) error {
	kind := c.kind
	view := ctx.Query("view")
	if view == "" {
		view = "queue"
	}

	var userID string
	switch view {
	case "queue":
		user, err := c.router.requireRole(ctx, "reviewer")
		if user == nil || err != nil {
			return err
		}
	case "mine":
		user, err := c.router.requireRole(ctx, "consultant")
		if user == nil || err != nil {
			return err
		}
		userID = user.ID
	default:
		return writeError(ctx, fiber.StatusBadRequest, "invalid_view", "Недопустимое представление списка")
	}

	items, err := c.store.List(ctx.UserContext(), kind, view, userID)
	if err != nil {
		return c.router.writeServiceError(ctx, err)
	}
	result := make([]submissionResponse, 0, len(items))
	for _, item := range items {
		response := submissionResponse{ID: item.ID, Body: item.Body, CreatedAt: item.CreatedAt}
		response.Kind = item.Kind
		response.Status = item.Status
		if kind == "article" {
			response.Title = item.Title
			response.Tags = item.Tags
			response.VideoURL = item.VideoURL
			response.AuthorID = item.AuthorID
			response.AuthorName = item.AuthorName
			if view == "queue" {
				response.Revision = item.Revision
			}
		}
		result = append(result, response)
	}
	return ctx.JSON(fiber.Map{"items": result})
}

func (c *submissionsController) create(ctx *fiber.Ctx) error {
	kind := c.kind
	role := "student"
	if kind == "article" {
		role = "consultant"
	}
	user, err := c.router.requireRole(ctx, role)
	if user == nil || err != nil {
		return err
	}

	input, err := readSubmissionInput(ctx)
	if input == nil {
		return err
	}
	title, body, valid := submissionContent(kind, input)
	if !valid {
		return invalidSubmissionContent(ctx)
	}

	if kind == "wall" {
		id, err := c.store.CreateWall(ctx.UserContext(), user.ID, body)
		if err != nil {
			return c.router.writeServiceError(ctx, err)
		}
		return ctx.Status(fiber.StatusCreated).JSON(fiber.Map{"id": id, "status": "private"})
	}

	var videoURL *string
	if kind == "article" {
		videoURL, valid = optionalVideoURL(input["videoUrl"])
		if !valid || !validArticleVideos(body) {
			return invalidVideoURL(ctx)
		}
	}

	tags, valid := submissionTags(input)
	if !valid {
		return invalidSubmissionContent(ctx)
	}
	id, err := c.store.Create(ctx.UserContext(), kind, user.ID, title, body, videoURL, tags)
	if err != nil {
		return c.router.writeServiceError(ctx, err)
	}
	return ctx.Status(fiber.StatusCreated).JSON(fiber.Map{"id": id, "status": "pending"})
}

func (c *submissionsController) update(ctx *fiber.Ctx) error {
	kind, id := c.kind, ctx.Params("id")
	if !validSubmissionID(id) {
		return writeError(ctx, fiber.StatusBadRequest, "invalid_id", "Недопустимый идентификатор")
	}
	user, err := c.router.requireRole(ctx, "")
	if user == nil || err != nil {
		return err
	}

	input, err := readSubmissionInput(ctx)
	if input == nil {
		return err
	}
	_, editsTitle := input["title"]
	_, editsBody := input["body"]
	rawVideo, editsVideo := input["videoUrl"]
	_, editsTags := input["tags"]
	_, reviews := input["status"]
	editsContent := editsTitle || editsBody || (kind == "article" && (editsVideo || editsTags))
	if editsContent && reviews {
		return writeError(ctx, fiber.StatusBadRequest, "invalid_request", "Используйте отдельный запрос для редактирования или проверки")
	}
	if kind == "article" && editsContent {
		if !user.HasRole("consultant") {
			return submissionForbidden(ctx)
		}
		title, body, valid := submissionContent(kind, input)
		if !valid {
			return invalidSubmissionContent(ctx)
		}
		videoURL, valid := optionalVideoURL(rawVideo)
		if !valid || !validArticleVideos(body) {
			return invalidVideoURL(ctx)
		}
		tags, valid := submissionTags(input)
		if !valid {
			return invalidSubmissionContent(ctx)
		}
		err = c.store.ReviseArticle(ctx.UserContext(), id, user.ID, title, body, videoURL, editsVideo, tags)
		return c.changeResponse(ctx, id, "pending", err)
	}

	if !user.HasRole("reviewer") {
		return submissionForbidden(ctx)
	}
	status, _ := input["status"].(string)
	if status != "approved" && status != "rejected" {
		return writeError(ctx, fiber.StatusBadRequest, "invalid_status", "Укажите решение: approved или rejected")
	}
	var revision int
	if rawRevision, exists := input["revision"]; kind == "article" && exists {
		value, ok := rawRevision.(float64)
		if !ok || value < 1 || value > math.MaxInt32 || math.Trunc(value) != value {
			return writeError(ctx, fiber.StatusBadRequest, "invalid_revision", "Укажите версию статьи из очереди проверки")
		}
		revision = int(value)
	}
	err = c.store.Review(ctx.UserContext(), kind, id, user.ID, status, revision)
	return c.changeResponse(ctx, id, status, err)
}

func (c *submissionsController) changeResponse(ctx *fiber.Ctx, id, status string, err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return submissionNotFound(ctx)
	}
	if errors.Is(err, submissions.ErrStaleRevision) {
		return writeError(ctx, fiber.StatusConflict, "stale_revision", "Статья изменилась. Откройте новую версию и проверьте её")
	}
	if err != nil {
		return c.router.writeServiceError(ctx, err)
	}
	return ctx.JSON(fiber.Map{"id": id, "status": status})
}

func (c *submissionsController) remove(ctx *fiber.Ctx) error {
	id := ctx.Params("id")
	if !validSubmissionID(id) {
		return writeError(ctx, fiber.StatusBadRequest, "invalid_id", "Недопустимый идентификатор")
	}
	user, err := c.router.requireRole(ctx, "consultant")
	if user == nil || err != nil {
		return err
	}

	err = c.store.DeleteArticle(ctx.UserContext(), id, user.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return submissionNotFound(ctx)
	}
	if err != nil {
		return c.router.writeServiceError(ctx, err)
	}
	return ctx.JSON(fiber.Map{"deleted": true})
}

func validSubmissionID(id string) bool {
	parsed, err := uuid.Parse(id)
	return err == nil && parsed.String() == id
}

func readSubmissionInput(ctx *fiber.Ctx) (map[string]any, error) {
	contentType, _, err := mime.ParseMediaType(ctx.Get(fiber.HeaderContentType))
	if err != nil || contentType != fiber.MIMEApplicationJSON {
		return nil, invalidAuthJSON(ctx, fiber.StatusUnsupportedMediaType)
	}

	var input map[string]any
	if err := json.Unmarshal(ctx.Body(), &input); err != nil || input == nil {
		return nil, writeError(ctx, fiber.StatusBadRequest, "invalid_json", "Ожидается JSON-объект")
	}
	return input, nil
}

func submissionContent(kind string, input map[string]any) (title, body string, valid bool) {
	body, _ = input["body"].(string)
	body = strings.TrimSpace(body)
	if body == "" || utf8.RuneCountInString(body) > 5000 || strings.ContainsRune(body, 0) {
		return "", "", false
	}
	if kind == "wall" {
		return "", body, true
	}
	title, _ = input["title"].(string)
	title = strings.TrimSpace(title)
	if title == "" || utf8.RuneCountInString(title) > 160 || strings.ContainsRune(title, 0) {
		return "", "", false
	}
	return title, body, true
}

func submissionNotFound(ctx *fiber.Ctx) error {
	return writeError(ctx, fiber.StatusNotFound, "not_found", "Запись не найдена")
}

func submissionForbidden(ctx *fiber.Ctx) error {
	return writeError(ctx, fiber.StatusForbidden, "forbidden", "Недостаточно прав для этого действия")
}

func invalidSubmissionContent(ctx *fiber.Ctx) error {
	return writeError(ctx, fiber.StatusBadRequest, "invalid_content", "Проверьте заголовок и текст записи")
}

// nil means keep existing tags on PATCH. An empty array explicitly clears them.
func submissionTags(input map[string]any) ([]string, bool) {
	raw, exists := input["tags"]
	if !exists {
		return nil, true
	}
	values, ok := raw.([]any)
	if !ok || len(values) > 8 {
		return nil, false
	}
	tags := make([]string, 0, len(values))
	seen := map[string]bool{}
	for _, v := range values {
		name, ok := v.(string)
		name = strings.TrimSpace(name)
		if !ok || !practiceTextFits(name, 1, 32) || strings.ContainsAny(name, ",\r\n\x00") {
			return nil, false
		}
		key := strings.ToLower(name)
		if !seen[key] {
			tags = append(tags, name)
			seen[key] = true
		}
	}
	return tags, true
}
