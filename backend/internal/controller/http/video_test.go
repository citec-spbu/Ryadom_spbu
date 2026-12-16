package http

import "testing"

func TestOptionalVideoURL(t *testing.T) {
	for _, test := range []struct {
		name  string
		input any
		want  string
		valid bool
	}{
		{"omitted", nil, "", true},
		{"blank", " ", "", true},
		{"mp4", "  https://media.example.org/exercise.MP4?download=1  ", "https://media.example.org/exercise.MP4?download=1", true},
		{"youtube", "https://www.youtube.com/watch?v=abcdefghijk", "https://www.youtube.com/watch?v=abcdefghijk", true},
		{"rutube", "https://rutube.ru/video/7716bd3e665725c3c008ae7ab4ff02e2/", "https://rutube.ru/video/7716bd3e665725c3c008ae7ab4ff02e2/", true},
		{"vk", "https://vkvideo.ru/video_ext.php?oid=-123&id=456", "https://vkvideo.ru/video_ext.php?oid=-123&id=456", true},
		{"lookalike host", "https://www.youtube.com.example.org/watch?v=abcdefghijk", "", false},
		{"credentials", "https://user@media.example.org/exercise.mp4", "", false},
		{"insecure", "http://media.example.org/exercise.mp4", "", false},
		{"unsupported content", "https://example.org/exercise.html", "", false},
		{"non-string", 4, "", false},
	} {
		t.Run(test.name, func(t *testing.T) {
			url, valid := optionalVideoURL(test.input)
			var got string
			if url != nil {
				got = *url
			}
			if valid != test.valid || got != test.want {
				t.Fatalf("video URL = %q (valid: %v), want %q (valid: %v)", got, valid, test.want, test.valid)
			}
		})
	}
}

func TestArticleVideoDirectives(t *testing.T) {
	body := "Начало\n::video https://media.example.org/intro.mp4\n" +
		"Середина\n::video https://youtu.be/abcdefghijk\n" +
		"```markdown\n::video пример\n```\nКонец"
	if !validArticleVideos(body) {
		t.Fatal("valid video blocks and code examples must be accepted")
	}
	if validArticleVideos(body + "\n::video https://media.example.org/intro.pdf") {
		t.Fatal("an unsupported video block must be rejected")
	}
	if validArticleVideos("::video") {
		t.Fatal("an empty video block must be rejected")
	}
}
