import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5';
import { splitArticleVideos } from './article-video.ts';

type Node = DefaultTreeAdapterTypes.ChildNode;
const hidden = new Set(['script', 'style', 'template', 'iframe', 'object', 'noscript']);

export const hasArticleMarkup = (text: string) => /<\/?[a-z][a-z0-9:-]*(?=[\s/>])/i.test(text);

export function articleMarkupNodes(text: string): Node[] {
  return parseFragment(text, { scriptingEnabled: true }).childNodes;
}

export function isHiddenArticleNode(node: DefaultTreeAdapterTypes.Element): boolean {
  return node.namespaceURI !== 'http://www.w3.org/1999/xhtml' || hidden.has(node.tagName);
}

export function articleText(body: string): string {
  const { text } = splitArticleVideos(body);
  if (!hasArticleMarkup(text)) return text;
  function extract(node: Node): string {
    if ('value' in node) return node.value;
    if (!('tagName' in node) || isHiddenArticleNode(node)) return '';
    if (node.tagName === 'img') return node.attrs.find(attribute => attribute.name === 'alt')?.value ?? '';
    if (node.tagName === 'br') return ' ';
    const text = node.childNodes.map(extract).join('');
    return /^(p|div|li|h[1-6]|blockquote)$/.test(node.tagName) ? ` ${text} ` : text;
  }
  return articleMarkupNodes(text).map(extract).join('');
}

export function isArticleUrl(value: string, image = false): boolean {
  if (/[\u0000-\u0020\u007f\\]/.test(value)) return false;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  if (!image && (value.startsWith('#') || /^mailto:/i.test(value))) return true;
  if (!/^https?:\/\//i.test(value)) return false;
  return URL.canParse(value);
}
