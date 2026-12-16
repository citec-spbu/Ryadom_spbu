package http

import (
	"net/url"
	"regexp"
	"strings"
	"unicode"

	"github.com/gofiber/fiber/v2"
	"github.com/mshipilov5/Ryadom_spbu/backend/internal/core"
)

var (
	youtubeID   = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)
	rutubePath  = regexp.MustCompile(`^/(?:video|play/embed)/[0-9a-f]{32}$`)
	vkVideoPath = regexp.MustCompile(`^/video-?[0-9]+_[0-9]+$`)
	vkOwnerID   = regexp.MustCompile(`^-?[0-9]+$`)
	vkVideoID   = regexp.MustCompile(`^[0-9]+$`)
)

func optionalVideoURL(value any) (*string, bool) {
	if value == nil {
		return nil, true
	}
	raw, ok := value.(string)
	if !ok {
		return nil, false
	}
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, true
	}
	if len(raw) > 2048 || !strings.HasPrefix(raw, "https://") ||
		strings.ContainsRune(raw, '\\') || strings.ContainsFunc(raw, func(r rune) bool {
		return unicode.IsSpace(r) || unicode.IsControl(r)
	}) {
		return nil, false
	}

	parsed, err := url.Parse(raw)
	if err != nil || parsed.Hostname() == "" || parsed.User != nil || !supportedVideoURL(parsed) {
		return nil, false
	}
	return &raw, true
}

func supportedVideoURL(parsed *url.URL) bool {
	if strings.HasSuffix(strings.ToLower(parsed.EscapedPath()), ".mp4") {
		return true
	}
	path := strings.TrimSuffix(parsed.EscapedPath(), "/")
	switch strings.ToLower(parsed.Host) {
	case "youtu.be":
		return youtubeID.MatchString(strings.TrimPrefix(path, "/"))
	case "youtube.com", "www.youtube.com", "m.youtube.com":
		if path == "/watch" {
			return youtubeID.MatchString(parsed.Query().Get("v"))
		}
		for _, prefix := range []string{"/embed/", "/shorts/"} {
			if suffix, ok := strings.CutPrefix(path, prefix); ok {
				return youtubeID.MatchString(suffix)
			}
		}
	case "rutube.ru", "www.rutube.ru":
		return rutubePath.MatchString(path)
	case "vk.com", "www.vk.com", "vk.ru", "vkvideo.ru", "www.vkvideo.ru":
		if path == "/video_ext.php" {
			query := parsed.Query()
			return vkOwnerID.MatchString(query.Get("oid")) && vkVideoID.MatchString(query.Get("id"))
		}
		return vkVideoPath.MatchString(path)
	}
	return false
}

func validArticleVideos(body string) bool {
	_, urls := core.SplitArticleVideos(body)
	for _, raw := range urls {
		if videoURL, valid := optionalVideoURL(raw); !valid || videoURL == nil {
			return false
		}
	}
	return true
}

func invalidVideoURL(ctx *fiber.Ctx) error {
	return writeError(ctx, fiber.StatusBadRequest, "invalid_video_url", "Укажите HTTPS-ссылку на MP4, YouTube, VK Видео или RUTUBE")
}
