package migrate

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"slices"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/stdlib"
)

func TestPracticeVideosMigration(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_URL to verify the practice video migration against PostgreSQL")
	}
	ctx := context.Background()
	config, err := pgx.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	admin := stdlib.OpenDB(*config)
	defer admin.Close()

	for _, scenario := range []string{"fresh", "upgrade_and_rollback"} {
		t.Run(scenario, func(t *testing.T) {
			schema := "practice_video_test_" + uuid.NewString()
			identifier := pgx.Identifier{schema}.Sanitize()
			if _, err := admin.ExecContext(ctx, "CREATE SCHEMA "+identifier); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() {
				if _, err := admin.ExecContext(ctx, "DROP SCHEMA "+identifier+" CASCADE"); err != nil {
					t.Error(err)
				}
			})

			testConfig := config.Copy()
			testConfig.RuntimeParams["search_path"] = identifier
			db := stdlib.OpenDB(*testConfig)
			t.Cleanup(func() { _ = db.Close() })
			exec := func(query string, args ...any) {
				t.Helper()
				if _, err := db.ExecContext(ctx, query, args...); err != nil {
					t.Fatal(err)
				}
			}
			apply := func() {
				t.Helper()
				if err := Up(ctx, db); err != nil {
					t.Fatal(err)
				}
			}
			assertVideos := func(slug string, want []string) {
				t.Helper()
				var raw []byte
				if err := db.QueryRowContext(ctx, "SELECT video_urls FROM practices WHERE slug = $1", slug).Scan(&raw); err != nil {
					t.Fatal(err)
				}
				var got []string
				if raw != nil {
					if err := json.Unmarshal(raw, &got); err != nil {
						t.Fatal(err)
					}
				}
				if !slices.Equal(got, want) || (raw == nil) != (want == nil) {
					t.Fatalf("%s: video_urls = %s, want %v", slug, raw, want)
				}
			}

			const withoutVideo = "long-exhale"
			if scenario == "fresh" {
				apply()
				assertVideos(withoutVideo, nil)
				return
			}

			exec("CREATE TABLE schema_migrations (version VARCHAR(64) PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())")
			for _, migration := range migrations {
				if migration.version == "000008" {
					break
				}
				exec(migration.upSQL)
				exec("INSERT INTO schema_migrations (version) VALUES ($1)", migration.version)
			}
			const withVideo = "grounding-5-4-3-2-1"
			const first = "https://media.example.org/first.mp4"
			const second = "https://youtu.be/abcdefghijk"
			exec("UPDATE practices SET video_url = $1 WHERE slug = $2", first, withVideo)

			apply()
			assertVideos(withVideo, []string{first})
			assertVideos(withoutVideo, nil)
			exec("UPDATE practices SET video_urls = jsonb_build_array($1::text, $2::text) WHERE slug = $3", first, second, withVideo)
			apply()
			assertVideos(withVideo, []string{first, second})
			_, err := db.ExecContext(ctx, "UPDATE practices SET video_urls = '{}'::jsonb WHERE slug = $1", withVideo)
			var pgError *pgconn.PgError
			if !errors.As(err, &pgError) || pgError.Code != "23514" {
				t.Fatalf("want a check constraint error for a JSON object, got %v", err)
			}

			down, err := os.ReadFile("../data/000008_practice_videos.down.sql")
			if err != nil {
				t.Fatal(err)
			}
			exec(string(down))
			var legacyURL sql.NullString
			if err := db.QueryRowContext(ctx, "SELECT video_url FROM practices WHERE slug = $1", withVideo).Scan(&legacyURL); err != nil {
				t.Fatal(err)
			}
			if !legacyURL.Valid || legacyURL.String != first {
				t.Fatalf("legacy video_url after rollback = %v, want %q", legacyURL, first)
			}
			_, err = db.ExecContext(ctx, "SELECT video_urls FROM practices LIMIT 0")
			if !errors.As(err, &pgError) || pgError.Code != "42703" {
				t.Fatalf("want an undefined column after rollback, got %v", err)
			}
		})
	}
}
