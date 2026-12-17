package core

import "time"

type EventUser struct {
	ID          string `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"displayName"`
}

type Event struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Date      string    `json:"date"`
	Time      string    `json:"time"`
	Address   string    `json:"address"`
	Organizer EventUser `json:"organizer"`
	CreatedAt time.Time `json:"createdAt"`
}

type AssignedEvent struct {
	Event
	Registered bool `json:"registered"`
}

type CreatedEvent struct {
	Event
	InvitedCount    int64 `json:"invitedCount"`
	RegisteredCount int64 `json:"registeredCount"`
}

type CreateEventInput struct {
	Title      string   `json:"title"`
	Date       string   `json:"date"`
	Time       string   `json:"time"`
	Address    string   `json:"address"`
	SendToAll  bool     `json:"sendToAll"`
	StudentIDs []string `json:"studentIds"`
}
