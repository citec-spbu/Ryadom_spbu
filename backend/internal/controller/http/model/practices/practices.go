package practices

type PracticeListResponse struct {
	Items []PracticeDetailResponse `json:"items"`
	Total int                      `json:"total"`
}

type PracticePreviewResponse struct {
	Slug              string   `json:"slug"`
	Kind              string   `json:"kind"`
	Title             string   `json:"title"`
	Summary           string   `json:"summary"`
	DurationMinutes   int      `json:"durationMinutes"`
	DurationEstimated bool     `json:"durationEstimated,omitempty"`
	Tags              []string `json:"tags"`
}

type PracticeDetailResponse struct {
	PracticePreviewResponse
	VideoURL    *string  `json:"videoUrl,omitempty"`
	VideoURLs   []string `json:"videoUrls,omitempty"`
	Steps       []string `json:"steps"`
	Boundaries  []string `json:"boundaries"`
	BeforeStart string   `json:"beforeStart,omitempty"`
	Important   string   `json:"important,omitempty"`
}
