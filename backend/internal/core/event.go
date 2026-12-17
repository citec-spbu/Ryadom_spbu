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

type Invitation struct {
	EventUser
	Registered bool `json:"registered"`
}

type CreatedEvent struct {
	Event
	Participants []Invitation `json:"participants"`
}

type CreateEventInput struct {
	Title      string   `json:"title"`
	Date       string   `json:"date"`
	Time       string   `json:"time"`
	Address    string   `json:"address"`
	SendToAll  bool     `json:"sendToAll"`
	StudentIDs []string `json:"studentIds"`
}
