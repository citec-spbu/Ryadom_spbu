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
		testAuthAccount{"second.psy", "Второй психолог", []string{"psychologist"}},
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
	studentSession, otherStudent := login("new.student")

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
	wallID := submit(wall, map[string]string{"body": "Личная запись"}, studentSession)
	path := wall + "/" + wallID
	check(http.MethodGet, wall+"?view=queue", nil, 400)
	check(http.MethodPatch, path, approval, 400)
	authRequest(t, server, "GET", wall, nil, nil, 401).Body.Close()
	inbox := func(expected int) {
		var result struct {
			Items []struct{ ID, AuthorID, Comment string }
		}
		decodeResponse(t, authRequest(t, server, "GET", wall+"?view=inbox", nil, session, 200), &result)
		if len(result.Items) != expected || (expected > 0 && (result.Items[0].AuthorID != "" || result.Items[0].ID != wallID)) {
			t.Fatalf("inbox: %+v", result)
		}
	}
	inbox(0)
	reply := map[string]string{"comment": "Ответ"}
	check("PATCH", path, reply, 404)
	share := map[string]string{"psychologistId": user.ID}
	check("PATCH", path, share, 404)
	authRequest(t, server, "PATCH", path, share, studentSession, 200).Body.Close()
	inbox(1)
	revoke := map[string]string{"action": "revoke"}
	check("PATCH", path, revoke, 404)
	secondSession, second := login("second.psy")
	sendTo := func(recipient string, code int) {
		t.Helper()
		authRequest(t, server, "PATCH", path, map[string]string{"psychologistId": recipient}, studentSession, code).Body.Close()
	}
	sendTo(otherStudent.ID, 404)
	inbox(1)
	sendTo(second.ID, 200)
	inbox(0)
	check("PATCH", path, reply, 404)
	authRequest(t, server, "PATCH", path, revoke, studentSession, 200).Body.Close()
	authRequest(t, server, "PATCH", path, reply, secondSession, 404).Body.Close()
	var private struct {
		Items []struct{ Body, PsychologistID, Status string }
	}
	decodeResponse(t, authRequest(t, server, "GET", wall, nil, studentSession, 200), &private)
	if len(private.Items) != 1 || private.Items[0].Body != "Личная запись" || private.Items[0].PsychologistID != "" || private.Items[0].Status != "private" {
		t.Fatalf("withdrawn entry: %+v", private)
	}
	sendTo(user.ID, 200)
	check("PATCH", path, reply, 200)
	sendTo(second.ID, 404)
	authRequest(t, server, "PATCH", path, revoke, studentSession, 404).Body.Close()
	var mine struct{ Items []struct{ Comment string } }
	decodeResponse(t, authRequest(t, server, "GET", wall, nil, studentSession, 200), &mine)
	if len(mine.Items) != 1 || mine.Items[0].Comment != "Ответ" {
		t.Fatal("missing reply")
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
	check("POST", event+"/participation", nil, 200)
	decodeResponse(t, authRequest(t, server, http.MethodDelete, event+"/participation", nil, session, http.StatusOK), &result)
	if result.Action != "unassigned" {
		t.Fatalf("cancel participation returned %q", result.Action)
	}
	assigned(1)
	var owned struct{ Events []core.CreatedEvent }
	decodeResponse(t, authRequest(t, server, http.MethodGet, events+"?scope=created", nil, session, http.StatusOK), &owned)
	if len(owned.Events) != 1 || owned.Events[0].ID != created.Event.ID || owned.Events[0].InvitedCount != 2 || owned.Events[0].RegisteredCount != 0 {
		t.Fatalf("cancel participation changed the event for other attendees: %+v", owned)
	}
	decodeResponse(t, authRequest(t, server, http.MethodDelete, event, nil, session, http.StatusOK), &result)
	if result.Action != "deleted" {
		t.Fatalf("delete event returned %q", result.Action)
	}
}
