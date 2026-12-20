export function normalizeArticleTags(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 8) return null;
  const tags = new Map<string, string>();
  for (const raw of value) {
    if (typeof raw !== 'string') return null;
    const name = raw.trim();
    if (!name || name.length > 32 || /[,\r\n\0]/.test(name)) return null;
    const key = name.toLowerCase();
    if (!tags.has(key)) tags.set(key, name);
  }
  return [...tags.values()];
}

export function parseArticleTags(input: string) {
  return normalizeArticleTags(input.split(',').map(name => name.trim()).filter(Boolean));
}
