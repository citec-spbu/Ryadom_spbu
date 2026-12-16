package submissions

import (
	"regexp"
	"strings"

	"github.com/mshipilov5/Ryadom_spbu/backend/internal/core"
	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

var articleMarkup = regexp.MustCompile(`(?i)</?[a-z][a-z0-9:-]*[\s/>]`)

func articleText(body string) string {
	body, _ = core.SplitArticleVideos(body)
	if !articleMarkup.MatchString(body) {
		return body
	}

	context := &html.Node{Type: html.ElementNode, DataAtom: atom.Div, Data: "div"}
	nodes, err := html.ParseFragment(strings.NewReader(body), context)
	if err != nil {
		return body
	}
	var text strings.Builder
	var extract func(*html.Node)
	extract = func(node *html.Node) {
		if node.Type == html.TextNode {
			text.WriteString(node.Data)
			return
		}
		if node.Type != html.ElementNode || node.Namespace != "" {
			return
		}
		switch node.DataAtom {
		case atom.Script, atom.Style, atom.Template, atom.Iframe, atom.Object, atom.Noscript:
			return
		case atom.Img:
			for _, attribute := range node.Attr {
				if attribute.Key == "alt" {
					text.WriteString(attribute.Val)
				}
			}
			return
		case atom.Br:
			text.WriteByte(' ')
			return
		case atom.P, atom.Div, atom.Li, atom.H1, atom.H2, atom.H3, atom.H4, atom.H5, atom.H6, atom.Blockquote:
			text.WriteByte(' ')
			defer text.WriteByte(' ')
		}
		for child := node.FirstChild; child != nil; child = child.NextSibling {
			extract(child)
		}
	}
	for _, node := range nodes {
		extract(node)
	}
	return text.String()
}
