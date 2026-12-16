export const maxVideoUrlLength = 2048;

type VideoSource = {
  kind: 'file' | 'embed';
  src: string;
  href: string;
};

export function getVideoSource(value: string): VideoSource | null {
  const href = value.trim();
  if (new TextEncoder().encode(href).length > maxVideoUrlLength ||
      !/^https:\/\/[^/]/.test(href) || /[\\\s\u0000-\u001f\u007f-\u009f]/u.test(href)) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (/\.mp4$/i.test(url.pathname)) return { kind: 'file', src: href, href };

  const embed = getEmbedUrl(url);
  return embed ? { kind: 'embed', src: embed, href } : null;
}

export function isOptionalVideoUrl(value: unknown): value is string | null | undefined {
  return value == null || (typeof value === 'string' && (!value.trim() || getVideoSource(value) !== null));
}

function getEmbedUrl(url: URL): string | null {
  const host = url.host;
  const path = url.pathname.replace(/\/$/, '');
  if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(host)) {
    const id = host === 'youtu.be' ? path.slice(1) : path === '/watch'
      ? url.searchParams.get('v')
      : path.match(/^\/(?:embed|shorts)\/([^/]+)$/)?.[1];
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? `https://www.youtube.com/embed/${id}` : null;
  }

  if (host === 'rutube.ru' || host === 'www.rutube.ru') {
    const id = path.match(/^\/(?:video|play\/embed)\/([0-9a-f]{32})$/)?.[1];
    if (!id) return null;
    const key = url.searchParams.get('p');
    const access = key && /^[A-Za-z0-9_-]+$/.test(key) ? `/?p=${key}` : '';
    return `https://rutube.ru/play/embed/${id}${access}`;
  }

  if (['vk.com', 'www.vk.com', 'vk.ru', 'vkvideo.ru', 'www.vkvideo.ru'].includes(host)) {
    const ids = path.match(/^\/video(-?[0-9]+)_([0-9]+)$/);
    const ownerId = path === '/video_ext.php' ? url.searchParams.get('oid') : ids?.[1];
    const videoId = path === '/video_ext.php' ? url.searchParams.get('id') : ids?.[2];
    if (!ownerId || !videoId || !/^-?\d+$/.test(ownerId) || !/^\d+$/.test(videoId)) return null;

    const hash = url.searchParams.get('hash');
    const access = hash && /^[A-Za-z0-9_-]+$/.test(hash) ? `&hash=${hash}` : '';
    return `https://vkvideo.ru/video_ext.php?oid=${ownerId}&id=${videoId}${access}`;
  }
  return null;
}
