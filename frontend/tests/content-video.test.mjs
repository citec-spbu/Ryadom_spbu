import assert from 'node:assert/strict';
import test from 'node:test';
import { getVideoSource } from '../src/modules/video/source.ts';

test('Direct MP4 links preserve the query string and use the native player', () => {
  const href = 'https://media.example.org/intro.MP4?download=1';
  assert.deepEqual(getVideoSource(href), { kind: 'file', src: href, href });
});

test('Provider URLs resolve to their own embeds and only forward access keys', () => {
  const rutubeId = '7716bd3e665725c3c008ae7ab4ff02e2';
  for (const [href, src] of [
    ['https://youtu.be/abcdefghijk?autoplay=1', 'https://www.youtube.com/embed/abcdefghijk'],
    ['https://www.youtube.com/shorts/abcdefghijk', 'https://www.youtube.com/embed/abcdefghijk'],
    [`https://rutube.ru/video/${rutubeId}/?p=key&autostartmute=true`, `https://rutube.ru/play/embed/${rutubeId}/?p=key`],
    ['https://vkvideo.ru/video-123_456', 'https://vkvideo.ru/video_ext.php?oid=-123&id=456'],
    ['https://vk.com/video_ext.php?oid=-123&id=456&hash=token', 'https://vkvideo.ru/video_ext.php?oid=-123&id=456&hash=token'],
  ]) {
    assert.deepEqual(getVideoSource(href), { kind: 'embed', src, href });
  }
});

test('Unsupported or malformed links produce no player', () => {
  for (const value of [
    '', 'javascript:alert(1)', '//example.org/intro.mp4', 'http://example.org/intro.mp4',
    'https://www.youtube.com.example.org/watch?v=abcdefghijk',
    'https://user@example.org/intro.mp4', 'https://vkvideo.ru/video_ext.php?oid=-123&id=invalid',
  ]) {
    assert.equal(getVideoSource(value), null, value);
  }
});
