package http

import "github.com/gofiber/fiber/v2"

func (c *submissionsController) listWall(ctx *fiber.Ctx) error {
	ctx.Set("Cache-Control", "private, no-store")
	view := ctx.Query("view", "mine")
	role := "student"
	if view == "inbox" {
		role = "psychologist"
	} else if view != "mine" && view != "psychologists" {
		return writeError(ctx, fiber.StatusBadRequest, "invalid_view", "Недопустимое представление списка")
	}
	user, err := c.router.requireRole(ctx, role)
	if user == nil || err != nil {
		return err
	}
	if view == "psychologists" {
		items, err := c.store.Psychologists(ctx.UserContext(), user.ID)
		if err != nil {
			return c.router.writeServiceError(ctx, err)
		}
		return ctx.JSON(fiber.Map{"items": items})
	}
	items, err := c.store.WallEntries(ctx.UserContext(), user.ID, view == "inbox")
	if err != nil {
		return c.router.writeServiceError(ctx, err)
	}
	return ctx.JSON(fiber.Map{"items": items})
}

func (c *submissionsController) updateWall(ctx *fiber.Ctx) error {
	id := ctx.Params("id")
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
	if len(input) == 1 && input["action"] == "revoke" {
		if !user.HasRole("student") {
			return submissionForbidden(ctx)
		}
		return c.changeResponse(ctx, id, "private", c.store.RevokeWall(ctx.UserContext(), id, user.ID))
	}
	if recipient, ok := input["psychologistId"].(string); ok && recipient != "" && len(input) == 1 {
		if !user.HasRole("student") {
			return submissionForbidden(ctx)
		}
		return c.changeResponse(ctx, id, "shared", c.store.SendWall(ctx.UserContext(), id, user.ID, recipient))
	}
	if comment, ok := input["comment"]; ok && len(input) == 1 {
		if !user.HasRole("psychologist") {
			return submissionForbidden(ctx)
		}
		_, body, valid := submissionContent("wall", map[string]any{"body": comment})
		if !valid {
			return invalidSubmissionContent(ctx)
		}
		return c.changeResponse(ctx, id, "answered", c.store.AnswerWall(ctx.UserContext(), id, user.ID, body))
	}
	return writeError(ctx, fiber.StatusBadRequest, "invalid_request", "Укажите психолога, отзыв записи или комментарий")
}
