package data

import _ "embed"

// InitialUp contains the initial schema and deterministic local development data.
//
//go:embed 000001_initial.up.sql
var InitialUp string

// PracticesUp contains practices schema and seed data.
//
//go:embed 000002_practices.up.sql
var PracticesUp string

//go:embed 000003_auth.up.sql
var AuthUp string

//go:embed 000004_submissions.up.sql
var SubmissionsUp string

//go:embed 000005_events.up.sql
var EventsUp string

//go:embed 000006_practice_workflow.up.sql
var PracticeWorkflowUp string

//go:embed 000007_content_video.up.sql
var ContentVideoUp string

//go:embed 000008_practice_videos.up.sql
var PracticeVideosUp string

//go:embed 000009_private_wall.up.sql
var PrivateWallUp string

//go:embed 000010_journal_events.up.sql
var JournalEventsUp string

//go:embed 000011_event_audience.up.sql
var EventAudienceUp string

//go:embed 000012_article_tags.up.sql
var ArticleTagsUp string

//go:embed 000013_menu_views.up.sql
var MenuViewsUp string
