package submissions

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/mshipilov5/Ryadom_spbu/backend/internal/migrate"
)

func TestPostgresPublicationLifecycle(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set TEST_DATABASE_URL to test the submissions store against PostgreSQL")
	}
	ctx := context.Background()
	config, err := pgx.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	adminDB := stdlib.OpenDB(*config)
	t.Cleanup(func() { _ = adminDB.Close() })

	schema := "submissions_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	schemaSQL := pgx.Identifier{schema}.Sanitize()
	if _, err := adminDB.ExecContext(ctx, "CREATE SCHEMA "+schemaSQL); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := adminDB.ExecContext(ctx, "DROP SCHEMA "+schemaSQL+" CASCADE"); err != nil {
			t.Error(err)
		}
	})

	config.RuntimeParams["search_path"] = schema
	db := stdlib.OpenDB(*config)
	t.Cleanup(func() { _ = db.Close() })
	if err := migrate.Up(ctx, db); err != nil {
		t.Fatal(err)
	}
	createUser := func(username string) string {
		t.Helper()
		var id string
		if err := db.QueryRowContext(ctx, `
			INSERT INTO auth_users (username, display_name, password_hash)
			VALUES ($1, $1, 'test') RETURNING id::text`, username).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	author := createUser("test-author")
	reviewer := createUser("test-reviewer")
	if _, err := db.ExecContext(ctx, `UPDATE auth_users SET roles='["psychologist"]' WHERE id=$1`, reviewer); err != nil {
		t.Fatal(err)
	}
	store := New(db)

	wall, err := store.CreateWall(ctx, author, "Сообщение")
	if err != nil {
		t.Fatal(err)
	}
	assertEntries := func(user string, inbox bool, count int, status, comment string) {
		t.Helper()
		items, err := store.WallEntries(ctx, user, inbox)
		if err != nil || len(items) != count || (count > 0 &&
			(items[0].ID != wall || items[0].Status != status || items[0].Comment != comment)) {
			t.Fatalf("unexpected wall entries: %+v (%v)", items, err)
		}
	}
	assertEntries(author, false, 1, "private", "")
	assertEntries(reviewer, false, 0, "", "")
	assertEntries(reviewer, true, 0, "", "")
	if err := store.SendWall(ctx, wall, reviewer, reviewer); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("non-owner send: %v", err)
	}
	if err := store.AnswerWall(ctx, wall, reviewer, "Ответ"); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("private answer: %v", err)
	}
	if err := store.SendWall(ctx, wall, author, reviewer); err != nil {
		t.Fatal(err)
	}
	assertEntries(reviewer, true, 1, "sent", "")
	assertEntries(author, true, 0, "", "")
	if err := store.AnswerWall(ctx, wall, reviewer, "Ответ"); err != nil {
		t.Fatal(err)
	}
	if err := store.AnswerWall(ctx, wall, reviewer, "Замена"); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("duplicate answer: %v", err)
	}
	assertEntries(author, false, 1, "answered", "Ответ")
	assertEntries(reviewer, true, 1, "answered", "Ответ")

	videoURL := "https://media.example.org/intro.mp4"
	id, err := store.Create(ctx, "article", author, "Заголовок", "Первая редакция", &videoURL, []string{"Стресс", "Мой тег"})
	if err != nil {
		t.Fatal(err)
	}
	assertPublicArticle := func(expectedBody, expectedReviewer, expectedVideo string) {
		t.Helper()
		var body, reviewedBy, video string
		err := db.QueryRowContext(ctx, `
			SELECT body, reviewer, COALESCE(video_url, '') FROM materials
			WHERE slug = $1 AND status = 'published'`, "article-"+id).Scan(&body, &reviewedBy, &video)
		if expectedBody == "" {
			if !errors.Is(err, sql.ErrNoRows) {
				t.Fatalf("unapproved article is public: %q (%v)", body, err)
			}
			return
		}
		if err != nil || body != expectedBody || reviewedBy != expectedReviewer || video != expectedVideo {
			t.Fatalf("public article body=%q reviewer=%q video=%q (%v)", body, reviewedBy, video, err)
		}
	}

	assertPublicArticle("", "", "")
	if err := store.Review(ctx, "article", id, author, "approved", 1); err != nil {
		t.Fatalf("self-approval returned %v", err)
	}
	assertTags := func(want string) {
		t.Helper()
		var got string
		err := db.QueryRowContext(ctx, `SELECT COALESCE(string_agg(t.slug,',' ORDER BY t.slug),'') FROM material_tags t JOIN material_tag_links l ON l.tag_id=t.id JOIN materials m ON m.id=l.material_id WHERE m.slug=$1`, "article-"+id).Scan(&got)
		if err != nil || got != want {
			t.Fatalf("tags %q, want %q (%v)", got, want, err)
		}
	}
	assertTags("stress,tag-e657765ed13943ce382019c7d508c704")
	assertPublicArticle("Первая редакция", "test-author", videoURL)
	if err := store.Review(ctx, "article", id, reviewer, "rejected", 1); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("repeat review returned %v", err)
	}
	if err := store.ReviseArticle(ctx, id, reviewer, "Чужая статья", "Чужая редакция", nil, false, nil); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("edit by non-owner returned %v", err)
	}
	if err := store.ReviseArticle(ctx, id, author, "Новый заголовок", "Новая редакция", nil, false, nil); err != nil {
		t.Fatal(err)
	}
	assertPublicArticle("", "", "")
	if err := store.Review(ctx, "article", id, reviewer, "approved", 1); !errors.Is(err, ErrStaleRevision) {
		t.Fatalf("stale review returned %v", err)
	}
	assertPublicArticle("", "", "")
	queue, err := store.List(ctx, "article", "queue", "")
	if err != nil || len(queue) != 1 || queue[0].Revision != 2 || queue[0].VideoURL == nil || *queue[0].VideoURL != videoURL {
		t.Fatalf("revised entry missing from queue: %+v (%v)", queue, err)
	}
	if err := store.Review(ctx, "article", id, reviewer, "approved", queue[0].Revision); err != nil {
		t.Fatal(err)
	}
	assertTags("stress,tag-e657765ed13943ce382019c7d508c704")
	assertPublicArticle("Новая редакция", "test-reviewer", videoURL)
	if err := store.ReviseArticle(ctx, id, author, "Новый заголовок", "Новая редакция", nil, true, []string{}); err != nil {
		t.Fatal(err)
	}
	if err := store.Review(ctx, "article", id, reviewer, "approved", 3); err != nil {
		t.Fatal(err)
	}
	assertTags("")
	assertPublicArticle("Новая редакция", "test-reviewer", "")
	if err := store.DeleteArticle(ctx, id, author); err != nil {
		t.Fatal(err)
	}
	assertPublicArticle("", "", "")
}
