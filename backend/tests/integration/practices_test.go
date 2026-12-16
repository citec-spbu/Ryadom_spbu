package integration_test

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"
	httpcontroller "github.com/mshipilov5/Ryadom_spbu/backend/internal/controller/http"
	educationservice "github.com/mshipilov5/Ryadom_spbu/backend/internal/service/education"
	practicesservice "github.com/mshipilov5/Ryadom_spbu/backend/internal/service/practices"
	educationstore "github.com/mshipilov5/Ryadom_spbu/backend/internal/store/education"
	practicesstore "github.com/mshipilov5/Ryadom_spbu/backend/internal/store/practices"
)

func newPracticesTestServer() *fiber.App {
	educationSvc := educationservice.New(educationstore.NewMemoryStore())
	practicesSvc := practicesservice.New(practicesstore.NewMemoryStore())
	app := fiber.New(fiber.Config{DisableStartupMessage: true})
	httpcontroller.NewRouter(app, educationSvc, "http://localhost:3000", slog.Default(), httpcontroller.WithPractices(practicesSvc, nil))
	return app
}

func TestPracticesEndpointFiltersByKind(t *testing.T) {
	server := newPracticesTestServer()
	request := httptest.NewRequest(http.MethodGet, "/api/v1/practices?kind=breathing", nil)
	response := executeRequest(t, server, request)

	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want %d", response.StatusCode, http.StatusOK)
	}

	var body struct {
		Items []struct {
			Slug string `json:"slug"`
			Kind string `json:"kind"`
		} `json:"items"`
	}
	decodeResponse(t, response, &body)

	if len(body.Items) == 0 {
		t.Fatalf("items = %#v, want breathing practices", body.Items)
	}
	for _, item := range body.Items {
		if item.Kind != "breathing" {
			t.Fatalf("item kind = %q, want breathing", item.Kind)
		}
	}
}

func TestPracticesEndpointRejectsUnknownKind(t *testing.T) {
	server := newPracticesTestServer()
	request := httptest.NewRequest(http.MethodGet, "/api/v1/practices?kind=unknown", nil)
	response := executeRequest(t, server, request)

	if response.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", response.StatusCode, http.StatusBadRequest)
	}
}

func TestPracticeDetailExposesStepsAndBoundaries(t *testing.T) {
	server := newPracticesTestServer()
	request := httptest.NewRequest(http.MethodGet, "/api/v1/practices/long-exhale", nil)
	response := executeRequest(t, server, request)

	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want %d", response.StatusCode, http.StatusOK)
	}

	var body map[string]any
	decodeResponse(t, response, &body)

	if _, ok := body["steps"]; !ok {
		t.Fatalf("detail must contain steps: %#v", body)
	}
	if _, ok := body["boundaries"]; !ok {
		t.Fatalf("detail must contain boundaries: %#v", body)
	}
}

func TestPracticeDraftIsNotAvailableThroughPublicAPI(t *testing.T) {
	server := newPracticesTestServer()
	request := httptest.NewRequest(http.MethodGet, "/api/v1/practices/editorial-draft", nil)
	response := executeRequest(t, server, request)

	if response.StatusCode != http.StatusNotFound {
		t.Fatalf("status = %d, want %d", response.StatusCode, http.StatusNotFound)
	}
}

func TestPracticesQueryValidation(t *testing.T) {
	server := newPracticesTestServer()
	for _, query := range []struct {
		path   string
		status int
	}{
		{"?kind=", http.StatusBadRequest},
		{"?q=" + url.QueryEscape(strings.Repeat("ё", 100)), http.StatusOK},
		{"?q=" + url.QueryEscape(strings.Repeat("ё", 101)), http.StatusBadRequest},
	} {
		authRequest(t, server, http.MethodGet, "/api/v1/practices"+query.path, nil, nil, query.status).Body.Close()
	}
}

func TestPracticePublicationWorkflow(t *testing.T) {
	server := newAuthTestServer(t,
		testAuthAccount{"practice.author", "Консультант", []string{"consultant"}},
		testAuthAccount{"practice.reviewer", "Рецензент", []string{"reviewer"}},
	)
	login := func(username string) *http.Cookie {
		response := authRequest(t, server, http.MethodPost, "/api/v1/auth/session",
			map[string]string{"username": username, "password": testStudentPassword}, nil, http.StatusOK)
		defer response.Body.Close()
		return sessionCookie(t, response)
	}
	const catalog = "/api/v1/practices"
	const queue = catalog + "?view=queue"
	author, reviewer := login("practice.author"), login("practice.reviewer")
	authRequest(t, server, http.MethodGet, queue, nil, nil, http.StatusUnauthorized).Body.Close()
	authRequest(t, server, http.MethodGet, queue, nil, author, http.StatusForbidden).Body.Close()

	draft := map[string]any{
		"title": "Новая практика", "summary": strings.Repeat("я", 600),
		"kind": "breathing", "durationMinutes": 2,
		"tags": []string{"учёба", "тест", "учёба"}, "steps": []string{"Мягкий выдох"},
		"beforeStart": "Перед началом", "important": "Остановитесь при дискомфорте",
		"videoUrls": []string{"https://media.example.org/practice.mp4", "https://youtu.be/abcdefghijk"},
	}
	authRequest(t, server, http.MethodPost, catalog, draft, reviewer, http.StatusForbidden).Body.Close()
	wantVideos := draft["videoUrls"].([]string)
	draft["videoUrls"] = []string{wantVideos[0], "https://media.example.org/unsupported.pdf"}
	authRequest(t, server, http.MethodPost, catalog, draft, author, http.StatusBadRequest).Body.Close()
	draft["videoUrls"] = wantVideos
	for _, status := range []string{"approved", "rejected"} {
		var submission struct{ ID, Status string }
		response := authRequest(t, server, http.MethodPost, catalog, draft, author, http.StatusCreated)
		if err := json.NewDecoder(response.Body).Decode(&submission); err != nil {
			t.Fatal(err)
		}
		response.Body.Close()
		if submission.ID == "" || submission.Status != "pending" {
			t.Fatalf("unexpected create response: %+v", submission)
		}
		var pending struct {
			Items []struct {
				ID, CreatedAt string
				Practice      struct {
					Slug, BeforeStart, Important string
					VideoURLs                    []string
				}
			}
		}
		response = authRequest(t, server, http.MethodGet, queue, nil, reviewer, http.StatusOK)
		if err := json.NewDecoder(response.Body).Decode(&pending); err != nil {
			t.Fatal(err)
		}
		response.Body.Close()
		if len(pending.Items) != 1 || pending.Items[0].ID != submission.ID ||
			pending.Items[0].CreatedAt == "" || pending.Items[0].Practice.BeforeStart != draft["beforeStart"] ||
			pending.Items[0].Practice.Important != draft["important"] || !slices.Equal(pending.Items[0].Practice.VideoURLs, wantVideos) {
			t.Fatalf("unexpected review queue: %+v", pending)
		}
		detail := catalog + "/" + pending.Items[0].Practice.Slug
		authRequest(t, server, http.MethodGet, detail, nil, nil, http.StatusNotFound).Body.Close()
		decision := map[string]string{"status": status}
		target := catalog + "/" + submission.ID
		authRequest(t, server, http.MethodPatch, target, decision, author, http.StatusForbidden).Body.Close()
		authRequest(t, server, http.MethodPatch, target, decision, reviewer, http.StatusOK).Body.Close()
		authRequest(t, server, http.MethodPatch, target, decision, reviewer, http.StatusNotFound).Body.Close()
		want := http.StatusNotFound
		if status == "approved" {
			want = http.StatusOK
		}
		response = authRequest(t, server, http.MethodGet, detail, nil, nil, want)
		if status == "approved" {
			var published struct{ VideoURLs []string }
			if err := json.NewDecoder(response.Body).Decode(&published); err != nil || !slices.Equal(published.VideoURLs, wantVideos) {
				t.Errorf("unexpected practice video: %+v (%v)", published, err)
			}
		}
		response.Body.Close()
	}

	filters := url.Values{"q": {"учеба выдох"}, "kind": {"breathing"}, "tags": {"учёба", "тест"}}
	response := authRequest(t, server, http.MethodGet, catalog+"?"+filters.Encode(), nil, nil, http.StatusOK)
	defer response.Body.Close()
	var list struct {
		Items []struct {
			Title string
			Tags  []string
		}
	}
	if err := json.NewDecoder(response.Body).Decode(&list); err != nil {
		t.Fatal(err)
	}
	if len(list.Items) != 1 || list.Items[0].Title != draft["title"] || len(list.Items[0].Tags) != 2 {
		t.Fatalf("unexpected filtered catalog: %+v", list)
	}
}
