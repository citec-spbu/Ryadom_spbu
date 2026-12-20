'use client';

import { useEffect, useState } from 'react';

type Counts = Record<string, number>;

export function badgeText(count: number) {
  return count > 99 ? '99+' : count > 0 ? String(count) : '';
}

export function useMenuCounts(userId: string | undefined, pathname: string | null) {
  const [result, setResult] = useState<{ owner: string; counts: Counts }>();
  useEffect(() => {
    if (!userId) return;
    const owner = userId;
    const pending = new Set<string>();
    const sent = new Set<string>();
    let running = false;
    let refreshRequested = false;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(sync, 120);
    }
    async function sync() {
      if (disposed || running) return;
      running = true;
      refreshRequested = false;
      const seen = [...pending].slice(0, 50);
      let success = false;
      try {
        const response = await fetch('/api/menu', {
          cache: 'no-store', credentials: 'same-origin',
          ...(seen.length ? { method: 'POST', keepalive: true,
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seen }) } : {}),
        });
        if (!response.ok) return;
        const counts: Counts = await response.json();
        if (!disposed) setResult({ owner, counts });
        for (const key of seen) { sent.add(key); pending.delete(key); }
        success = true;
      } catch {
        // Keep the last counts and retry pending keys on the next refresh.
      } finally {
        running = false;
        if (!disposed && (refreshRequested || (success && pending.size))) schedule();
      }
    }
    function refresh() {
      if (document.hidden) return;
      refreshRequested = true;
      schedule();
    }
    const visible = new Set<Element>();
    function markVisible() {
      if (document.hidden) return;
      for (const el of visible) {
        const key = el.getAttribute('data-notice');
        if (key && !sent.has(key) && !pending.has(key)) {
          pending.add(key);
          schedule();
        }
      }
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.1) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      markVisible();
    }, { threshold: 0.1 });
    const observe = (node: Element) => {
      if (node.matches('[data-notice]')) observer.observe(node);
      node.querySelectorAll('[data-notice]').forEach(el => observer.observe(el));
    };
    const changes = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.removedNodes) {
          if (!(node instanceof Element)) continue;
          for (const el of visible) if (node.contains(el)) visible.delete(el);
        }
        for (const node of record.addedNodes) if (node instanceof Element) observe(node);
        if (record.type === 'attributes' && record.target instanceof Element) {
          visible.delete(record.target);
          observer.unobserve(record.target);
          observe(record.target);
        }
      }
    });
    observe(document.body);
    changes.observe(document.body, { childList: true, subtree: true, attributeFilter: ['data-notice'] });
    function resume() { markVisible(); refresh(); }
    const interval = setInterval(refresh, 30000);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('ryadom:refresh', refresh);
    refresh();
    return () => {
      clearInterval(interval);
      clearTimeout(timer);
      changes.disconnect();
      observer.disconnect();
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('ryadom:refresh', refresh);
      if (!running && pending.size) void sync();
      disposed = true;
    };
  }, [userId, pathname]);
  return result && result.owner === userId ? result.counts : {};
}
