import { getVideoSource } from '../../video/source.ts';

export function articleVideoUrl(line: string): string | undefined {
  const text = line.trim();
  if (text === '::video') return '';
  return /^::video[ \t]/.test(text) ? text.slice('::video'.length).trim() : undefined;
}

export function splitArticleVideos(body: string): { text: string; urls: string[] } {
  const urls: string[] = [];
  let inCode = false;
  const text = body.split('\n').map(line => {
    if (line.trim().startsWith('```')) inCode = !inCode;
    if (inCode) return line;
    const url = articleVideoUrl(line);
    if (url === undefined) return line;
    urls.push(url);
    return '';
  }).join('\n');
  return { text, urls };
}

export function hasValidArticleVideos(body: string): boolean {
  return splitArticleVideos(body).urls.every(url => getVideoSource(url) !== null);
}
