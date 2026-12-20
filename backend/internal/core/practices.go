package core

import "context"

// PracticesStore — контракт слоя хранения. Реализуется в internal/store/practices.
type PracticesStore interface {
	ListPublished(ctx context.Context) ([]Practice, error)
	GetPublishedBySlug(ctx context.Context, slug string) (Practice, error)
}

// PracticesService — контракт слоя бизнес-логики. Реализуется в internal/service/practices.
type PracticesService interface {
	ListPublished(ctx context.Context, options PracticeListOptions) ([]Practice, error)
	GetPublishedBySlug(ctx context.Context, slug string) (Practice, error)
}

// PracticeWorkflowStore хранит отправленные практики и публикует их при одобрении.
type PracticeWorkflowStore interface {
	ListMine(ctx context.Context, authorID string) ([]PracticeSubmission, error)
	Revise(ctx context.Context, id, authorID string, practice Practice) error
	DeleteMine(ctx context.Context, id, authorID string) error
	ListPending(ctx context.Context) ([]PracticeSubmission, error)
	Submit(ctx context.Context, authorID string, practice Practice) (string, error)
	Decide(ctx context.Context, id, reviewerID, status string) error
}
