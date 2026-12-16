import test from 'node:test';
import assert from 'node:assert/strict';
import { splitArticleVideos, hasValidArticleVideos } from '../src/modules/education/lib/article-video.ts';
import { articleText, isArticleUrl } from '../src/modules/education/lib/article-markup.ts';

test('article summaries retain formatted text and image descriptions', () => {
  const text = articleText('Текст <strong>жирным</strong><br><img alt="Дерево &amp; сад"><style>p { color: red }</style>');
  assert.equal(text, 'Текст жирным Дерево & сад');
  assert.equal(articleText('## Старый Markdown'), '## Старый Markdown');
});

test('article URLs accept web images and the existing Markdown link types', () => {
  assert.ok(isArticleUrl('https://example.org/image.png', true));
  assert.ok(isArticleUrl('/images/tree.png', true));
  assert.ok(isArticleUrl('#section'));
  assert.ok(isArticleUrl('mailto:editor@example.org'));
  assert.equal(isArticleUrl('mailto:editor@example.org', true), false);
  assert.equal(isArticleUrl('//example.org/tree.png', true), false);
  assert.equal(isArticleUrl('data:image/png;base64,abc', true), false);
});

test('articles keep video blocks in order and exclude player URLs from summaries', () => {
  const urls = ['https://example.org/intro.mp4', 'https://youtu.be/abcdefghijk'];
  const body = `До\n::video ${urls[0]}\n<strong>Между</strong>\n::video ${urls[1]}\nПосле`;
  assert.deepEqual(splitArticleVideos(body).urls, urls);
  assert.equal(articleText(body).replace(/\s+/g, ' '), 'До Между После');
  assert.equal(hasValidArticleVideos(body), true);
  assert.equal(hasValidArticleVideos(body + '\n::video https://example.org/doc.pdf'), false);
  assert.equal(hasValidArticleVideos(body + '\n```markdown\n::video пример\n```'), true);
});
