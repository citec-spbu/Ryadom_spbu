import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { badgeText } from '../src/modules/navigation/components/useMenuCounts.ts';

test('menu hides zero and caps counts above 99', () => {
  assert.deepEqual([0, 1, 99, 100, 145].map(badgeText), ['', '1', '99', '99+', '99+']);
});

test('only visible items are marked for this account, staff counts reflect outstanding work', async () => {
  const previous = process.cwd();
  const directory = await mkdtemp(join(tmpdir(), 'ryadom-menu-'));
  const user = { id: 'one', roles: ['student', 'psychologist', 'reviewer'] };
  const mocks = {
    'next/server': { NextResponse: { json: value => value } },
    '@/modules/auth/server/backend-auth': { backendAuthEnabled: () => false },
    '@/modules/auth/server/demo-auth': { demoEnabled: () => true, getDemoUser: () => user },
    '@/modules/auth/server/demo-content': {
      listApprovedArticles: () => [],
      listForReview: () => [{}, {}],
      listJournal: () => [{ id: 'a', comment: 'Ответ' }, { id: 'b' }],
    },
    '@/modules/events/server/demo-events': { listAssignedMeetings: () => [
      { id: 'open', start: 5 }, { id: 'past', start: 1 }, { id: 'booked', start: 5, registered: true },
    ] },
    '@/modules/events/model/types': { meetingSortKey: e => e.start, nowInSpbuTimeZone: () => 3 },
    '@/modules/education/mock/bundled-articles': { bundledArticles: [{ slug: 'x' }, { slug: 'y' }] },
    '@/modules/practices/mock/practices': { practices: [{ slug: 'x' }] },
    '@/modules/practices/server/demo-practices': { listPublishedPractices: () => [], listPendingPractices: () => [{}] },
  };
  const source = await readFile(new URL('../src/app/api/menu/route.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const api = {};
  const require = createRequire(import.meta.url);
  new Function('exports', 'require', js)(api, id => mocks[id] ?? require(id));
  try {
    process.chdir(directory);
    const all = { '/psychoeducation': 2, '/practices': 1, '/events': 1, '/wall': 1, '/moderation': 1, '/reviews': 3 };
    assert.deepEqual(await api.GET({ method: 'GET' }), all);
    const request = { method: 'POST', json: () => Promise.resolve({ seen: ['article:x', 'reply:a', 'event:open'] }) };
    const remaining = { ...all, '/psychoeducation': 1, '/events': 0, '/wall': 0 };
    assert.deepEqual(await api.POST(request), remaining);
    assert.deepEqual(await api.POST(request), remaining);
    assert.deepEqual(await api.GET({ method: 'GET' }), remaining);
    user.id = 'two';
    assert.deepEqual(await api.GET({ method: 'GET' }), all);
    user.roles = [];
    assert.deepEqual(await api.GET({ method: 'GET' }), { ...all, '/wall': 0, '/events': 0, '/moderation': 0, '/reviews': 0 });
  } finally {
    process.chdir(previous);
    await rm(directory, { recursive: true, force: true });
  }
});
