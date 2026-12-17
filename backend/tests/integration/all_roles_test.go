package integration_test

import (
	"net/http"
	"testing"

	"github.com/mshipilov5/Ryadom_spbu/backend/internal/core"
)

func TestSingleAccountCanUseAllRoles(t *testing.T) {
	roles := []string{"student", "admin", "consultant", "moderator", "reviewer", "psychologist"}
	server := newAuthTestServer(t,
		testAuthAccount{"all.roles", "Все роли", roles},
		testAuthAccount{"mod.only", "Модератор", []string{"moderator"}},
		testAuthAccount{"author.only", "Консультант", []string{"consultant"}},
	)
	login := func(username string) (*http.Cookie, core.User) {
		t.Helper()
		response := authRequest(t, server, http.MethodPost, "/api/v1/auth/session",
			map[string]string{"username": username, "password": testStudentPassword}, nil, http.StatusOK)
		cookie := sessionCookie(t, response)
		var session struct{ User core.User }
		decodeResponse(t, response, &session)
		return cookie, session.User
	}
	session, user := login("all.roles")
	for _, role := range roles {
		if !user.HasRole(role) {
			t.Fatalf("session is missing role %q", role)
		}
	}
	check := func(method, path string, data any, status int) {
		t.Helper()
		authRequest(t, server, method, path, data, session, status).Body.Close()
	}
	submit := func(path string, data any, who *http.Cookie) string {
		t.Helper()
		var item struct{ ID string }
		decodeResponse(t, authRequest(t, server, http.MethodPost, path, data, who, http.StatusCreated), &item)
		if item.ID == "" {
			t.Fatalf("POST %s did not return an ID", path)
		}
		return item.ID
	}

	check(http.MethodGet, "/api/v1/users", nil, http.StatusOK)
	check(http.MethodPatch, "/api/v1/users",
		map[string]any{"username": "new.student", "roles": []string{"student"}}, http.StatusOK)
	student, otherStudent := login("new.student")

	approval := map[string]string{"status": "approved"}
	const articles = "/api/v1/psychoeducation/articles"
	const catalog = "/api/v1/psychoeducation/materials"
	article := map[string]string{"title": "Статья", "body": "Текст статьи."}
	articleID := submit(articles, article, session)
	check(http.MethodGet, catalog+"/article-"+articleID, nil, http.StatusNotFound)
	check(http.MethodGet, articles+"?view=mine", nil, http.StatusOK)
	check(http.MethodGet, articles+"?view=queue", nil, http.StatusOK)
	check(http.MethodPatch, articles+"/"+articleID, map[string]any{"status": "approved", "revision": 1}, http.StatusOK)
	check(http.MethodGet, catalog+"/article-"+articleID, nil, http.StatusOK)

	consultant, _ := login("author.only")
	unreviewed := submit(articles, article, consultant)
	authRequest(t, server, http.MethodPatch, articles+"/"+unreviewed, approval, consultant, http.StatusForbidden).Body.Close()

	const wall = "/api/v1/wall"
	wallID := submit(wall, map[string]string{"body": "Личная запись"}, student)
	entry := wall + "/" + wallID
	queue := wall + "?view=queue"
	send := map[string]string{"action": "send"}
	answer := map[string]string{"comment": "Ответ"}
	authRequest(t, server, http.MethodGet, wall, nil, nil, http.StatusUnauthorized).Body.Close()
	moderator, _ := login("mod.only")
	authRequest(t, server, http.MethodGet, queue, nil, moderator, http.StatusForbidden).Body.Close()
	check(http.MethodGet, wall+"?view=public", nil, http.StatusBadRequest)
	check(http.MethodPatch, entry, approval, http.StatusBadRequest)
	check(http.MethodPatch, entry, send, http.StatusNotFound)
	check(http.MethodPatch, entry, answer, http.StatusNotFound)
	authRequest(t, server, http.MethodPatch, entry, send, student, http.StatusOK).Body.Close()
	authRequest(t, server, http.MethodPatch, entry, answer, student, http.StatusForbidden).Body.Close()
	var inbox struct{ Items []map[string]any }
	decodeResponse(t, authRequest(t, server, http.MethodGet, queue, nil, session, http.StatusOK), &inbox)
	if len(inbox.Items) != 1 || inbox.Items[0]["id"] != wallID || inbox.Items[0]["authorId"] != nil || inbox.Items[0]["authorName"] != nil {
		t.Fatalf("unexpected inbox: %+v", inbox)
	}
	check(http.MethodPatch, entry, map[string]string{"comment": " "}, http.StatusBadRequest)
	check(http.MethodPatch, entry, answer, http.StatusOK)
	var mine struct{ Items []map[string]any }
	decodeResponse(t, authRequest(t, server, http.MethodGet, wall, nil, student, http.StatusOK), &mine)
	if len(mine.Items) != 1 || mine.Items[0]["comment"] != "Ответ" {
		t.Fatalf("missing private answer: %+v", mine)
	}

	const practices = "/api/v1/practices"
	practiceID := submit(practices, map[string]any{
		"kind": "grounding", "title": "Практика", "summary": "Краткое описание.",
		"durationMinutes": 2, "tags": []string{}, "steps": []string{"Шаг практики."},
	}, session)
	check(http.MethodGet, practices+"?view=queue", nil, http.StatusOK)
	check(http.MethodPatch, practices+"/"+practiceID, approval, http.StatusOK)
	check(http.MethodGet, practices+"/custom-"+practiceID, nil, http.StatusOK)

	const events = "/api/v1/events"
	check(http.MethodGet, events+"/students", nil, http.StatusOK)
	var created struct{ Event core.CreatedEvent }
	decodeResponse(t, authRequest(t, server, http.MethodPost, events, core.CreateEventInput{
		Title: "Своя встреча", Date: "2099-10-03", Time: "14:05", Address: "Онлайн",
		StudentIDs: []string{user.ID, otherStudent.ID},
	}, session, http.StatusCreated), &created)
	assigned := func(expected int) {
		t.Helper()
		var list struct{ Events []core.Event }
		decodeResponse(t, authRequest(t, server, http.MethodGet, events+"?scope=assigned", nil, session, http.StatusOK), &list)
		if len(list.Events) != expected || (expected != 0 && list.Events[0].ID != created.Event.ID) {
			t.Fatalf("unexpected assigned meetings: %+v", list)
		}
	}
	assigned(1)
	var result struct{ Action string }
	event := events + "/" + created.Event.ID
	decodeResponse(t, authRequest(t, server, http.MethodDelete, event+"/participation", nil, session, http.StatusOK), &result)
	if result.Action != "unassigned" {
		t.Fatalf("cancel participation returned %q", result.Action)
	}
	assigned(0)
	var owned struct{ Events []core.CreatedEvent }
	decodeResponse(t, authRequest(t, server, http.MethodGet, events+"?scope=created", nil, session, http.StatusOK), &owned)
	if len(owned.Events) != 1 || owned.Events[0].ID != created.Event.ID || len(owned.Events[0].Participants) != 1 ||
		owned.Events[0].Participants[0].ID != otherStudent.ID {
		t.Fatalf("cancel participation changed the event for other attendees: %+v", owned)
	}
	decodeResponse(t, authRequest(t, server, http.MethodDelete, event, nil, session, http.StatusOK), &result)
	if result.Action != "deleted" {
		t.Fatalf("delete event returned %q", result.Action)
	}
}
