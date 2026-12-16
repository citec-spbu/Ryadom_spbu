package core

import "strings"

// SplitArticleVideos removes video directives from article text and returns their URLs in order.
// Directives inside fenced code blocks are ordinary article text.
func SplitArticleVideos(body string) (string, []string) {
	lines := strings.Split(body, "\n")
	var urls []string
	inCode := false
	for index, line := range lines {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "```") {
			inCode = !inCode
		}
		if inCode {
			continue
		}
		value, ok := strings.CutPrefix(line, "::video")
		if ok && (value == "" || value[0] == ' ' || value[0] == '\t') {
			urls = append(urls, strings.TrimSpace(value))
			lines[index] = ""
		}
	}
	return strings.Join(lines, "\n"), urls
}
