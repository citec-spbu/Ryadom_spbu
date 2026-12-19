import { createElement, type CSSProperties, type ReactNode } from 'react';
import { VideoPlayer } from '@/modules/video/VideoPlayer';
import { articleVideoUrl } from '../lib/article-video';
import { articleMarkupNodes, hasArticleMarkup, isArticleUrl, isHiddenArticleNode } from '../lib/article-markup';

type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'unordered-list'; items: string[] }
  | { type: 'ordered-list'; items: string[] }
  | { type: 'blockquote'; text: string }
  | { type: 'code'; text: string }
  | { type: 'video'; url: string };

function renderMarkdownInline(text: string): ReactNode[] {
  const tokenPattern = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  const parts = text.split(tokenPattern).filter(Boolean);

  return parts.map((part, index) => {
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (link) {
      const [, label, href] = link;
      if (!isArticleUrl(href)) {
        return <span key={index}>{label}</span>;
      }

      const external = /^https?:\/\//i.test(href);
      return (
        <a key={index} href={href} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined}>
          {label}
        </a>
      );
    }

    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }

    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={index}>{part.slice(1, -1)}</code>;
    }

    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }

    return part;
  });
}

const inlineTags = new Set(['strong', 'b', 'em', 'i', 'u', 'span', 'code', 'sub', 'sup', 's', 'br']);

function safeTextStyle(source: string | undefined): CSSProperties {
  const style: CSSProperties = {};
  for (const declaration of source?.toLowerCase().split(';') ?? []) {
    const [property, value] = declaration.split(':').map(part => part.trim());
    if (property === 'font-weight' && (value === 'bold' || value === 'normal')) style.fontWeight = value;
    if (property === 'font-style' && (value === 'italic' || value === 'normal')) style.fontStyle = value;
    if (property === 'text-decoration' && (value === 'underline' || value === 'line-through')) style.textDecoration = value;
  }
  return style;
}

function renderInline(text: string): ReactNode {
  if (!hasArticleMarkup(text)) return renderMarkdownInline(text);

  function render(node: ReturnType<typeof articleMarkupNodes>[number], key: number): ReactNode {
    if ('value' in node) return node.value;
    if (!('tagName' in node) || isHiddenArticleNode(node)) return null;

    const attribute = (name: string) => node.attrs.find(item => item.name === name)?.value;
    const children = node.childNodes.map(render);
    if (node.tagName === 'img') {
      const src = attribute('src');
      return src && isArticleUrl(src, true)
        ? <img key={key} src={src} alt={attribute('alt') ?? ''} loading="lazy"
            referrerPolicy="no-referrer" style={{ maxWidth: '100%', height: 'auto' }} />
        : null;
    }
    if (node.tagName === 'a') {
      const href = attribute('href');
      return href && isArticleUrl(href) ? <a key={key} href={href}>{children}</a> : <span key={key}>{children}</span>;
    }
    if (node.tagName === 'br') return <br key={key} />;
    if (!inlineTags.has(node.tagName)) return <span key={key}>{children}</span>;
    return createElement(node.tagName, { key, style: safeTextStyle(attribute('style')) }, children);
  }

  return articleMarkupNodes(text).map((node, key) => 'value' in node ? renderMarkdownInline(node.value) : render(node, key));
}

function parseMarkdown(body: string): Block[] {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (!line.trim()) {
      index += 1;
      continue;
    }

    if (line.trim().startsWith('```')) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith('```')) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({ type: 'code', text: code.join('\n') });
      continue;
    }

    const videoUrl = articleVideoUrl(line);
    if (videoUrl !== undefined) {
      blocks.push({ type: 'video', url: videoUrl });
      index += 1;
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] });
      index += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        quote.push(lines[index].replace(/^>\s?/, ''));
        index += 1;
      }
      blocks.push({ type: 'blockquote', text: quote.join(' ') });
      continue;
    }

    if (/^[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^[-*+]\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^[-*+]\s+/, ''));
        index += 1;
      }
      blocks.push({ type: 'unordered-list', items });
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\d+\.\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^\d+\.\s+/, ''));
        index += 1;
      }
      blocks.push({ type: 'ordered-list', items });
      continue;
    }

    const paragraph: string[] = [line.trim()];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,6})\s+/.test(lines[index]) &&
      !/^>\s?/.test(lines[index]) &&
      !/^[-*+]\s+/.test(lines[index]) &&
      !/^\d+\.\s+/.test(lines[index]) &&
      articleVideoUrl(lines[index]) === undefined &&
      !lines[index].trim().startsWith('```')
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
  }

  return blocks;
}

export function ArticleContent({ body, title = 'Статья' }: { body: string; title?: string }) {
  const blocks = parseMarkdown(body);

  return (
    <div className="articleBody">
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          if (block.level <= 2) return <h2 key={index}>{renderInline(block.text)}</h2>;
          return <h3 key={index}>{renderInline(block.text)}</h3>;
        }

        if (block.type === 'unordered-list') {
          return <ul key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}</ul>;
        }

        if (block.type === 'ordered-list') {
          return <ol key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}</ol>;
        }

        if (block.type === 'blockquote') {
          return <blockquote key={index}><p>{renderInline(block.text)}</p></blockquote>;
        }

        if (block.type === 'code') {
          return <pre key={index}><code>{block.text}</code></pre>;
        }

        if (block.type === 'video') {
          return <VideoPlayer key={index} url={block.url} title={title} />;
        }

        return (
          <p key={index}>
            {block.text.split('\n').map((line, lineIndex) => (
              <span key={lineIndex}>
                {lineIndex > 0 && <br />}
                {renderInline(line)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
