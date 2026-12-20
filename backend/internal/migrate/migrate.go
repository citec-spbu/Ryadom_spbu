package migrate

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/mshipilov5/Ryadom_spbu/backend/internal/data"
)

type migration struct {
	version string
	upSQL   string
}

var migrations = []migration{
	{version: "000001", upSQL: data.InitialUp},
	{version: "000002", upSQL: data.PracticesUp},
	{version: "000003", upSQL: data.AuthUp},
	{version: "000004", upSQL: data.SubmissionsUp},
	{version: "000005", upSQL: data.EventsUp},
	{version: "000006", upSQL: data.PracticeWorkflowUp},
	{version: "000007", upSQL: data.ContentVideoUp},
	{version: "000008", upSQL: data.PracticeVideosUp},
	{version: "000009", upSQL: data.PrivateWallUp},
	{version: "000010", upSQL: data.JournalEventsUp},
	{version: "000011", upSQL: data.EventAudienceUp},
	{version: "000012", upSQL: data.ArticleTagsUp},
	{version: "000013", upSQL: data.MenuViewsUp},
}

func Up(ctx context.Context, db *sql.DB) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("start migrations: %w", err)
	}
	defer tx.Rollback()

	// Simultaneous application starts must read and update the same ledger serially.
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(82943055)`); err != nil {
		return fmt.Errorf("lock migrations: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS schema_migrations (
			version VARCHAR(64) PRIMARY KEY,
			applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)
	`); err != nil {
		return fmt.Errorf("create migrations table: %w", err)
	}

	for _, migration := range migrations {
		var applied bool
		if err := tx.QueryRowContext(ctx,
			`SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = $1)`, migration.version,
		).Scan(&applied); err != nil {
			return fmt.Errorf("check migration %s: %w", migration.version, err)
		}
		if applied {
			continue
		}
		if migration.version == "000002" {
			if err := restoreLegacyEducationSchema(ctx, tx); err != nil {
				return err
			}
		}
		if migration.version == "000010" {
			if err := restoreJournalPreview(ctx, tx); err != nil {
				return fmt.Errorf("upgrade journal preview: %w", err)
			}
		}
		if _, err := tx.ExecContext(ctx, migration.upSQL); err != nil {
			return fmt.Errorf("apply migration %s: %w", migration.version, err)
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO schema_migrations (version) VALUES ($1)`, migration.version); err != nil {
			return fmt.Errorf("mark migration %s as applied: %w", migration.version, err)
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit migrations: %w", err)
	}
	return nil
}

// Earlier standalone practices builds used version 000001 for their own table.
func restoreLegacyEducationSchema(ctx context.Context, tx *sql.Tx) error {
	var needsEducation bool
	if err := tx.QueryRowContext(ctx, `
		SELECT to_regclass('practices') IS NOT NULL AND to_regclass('materials') IS NULL
	`).Scan(&needsEducation); err != nil {
		return fmt.Errorf("identify legacy practices schema: %w", err)
	}
	if needsEducation {
		if _, err := tx.ExecContext(ctx, data.InitialUp); err != nil {
			return fmt.Errorf("restore initial education migration: %w", err)
		}
	}
	return nil
}

// The PR preview also used version 9, but kept journal entries in content_submissions.
// Stage only the delivery metadata while the canonical migration moves the entries.
func restoreJournalPreview(ctx context.Context, tx *sql.Tx) error {
	var hasWall bool
	if err := tx.QueryRowContext(ctx, "SELECT to_regclass('wall_entries') IS NOT NULL").Scan(&hasWall); err != nil || hasWall {
		return err
	}
	_, err := tx.ExecContext(ctx, `
        CREATE TEMP TABLE preview_shares ON COMMIT DROP AS
        SELECT id, psychologist_id, psychologist_comment FROM content_submissions
        WHERE kind = 'wall' AND psychologist_id IS NOT NULL;
        ALTER TABLE content_submissions DROP COLUMN psychologist_id, DROP COLUMN psychologist_comment;
    `+data.PrivateWallUp)
	return err
}
