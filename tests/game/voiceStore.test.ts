import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { fillVoiceStore, VOICE_CACHE } from '../../src/voiceStore';

function setUp(files: string[], stored: string[], room = Infinity) {
  const kept = new Set(stored.map(f => `/block-pals/voice/${f}`));
  const asked: string[] = [];
  const cache = {
    keys: async () => [...kept].map(p => ({ url: `https://example.test${p}` })),
    delete: async (r: { url: string }) => kept.delete(new URL(r.url).pathname),
    match: async (url: string) => (kept.has(url) ? new Response('x') : undefined),
  };
  const run = () => fillVoiceStore({
    base: '/block-pals/', ready: () => true, wait: async () => {},
    caches: { open: async () => cache as unknown as Cache },
    fetch: async url => {
      if (url.endsWith('manifest.json')) return new Response(JSON.stringify(Object.fromEntries(files.map(file => [file, { file }]))));
      asked.push(url);
      if (kept.size < room) kept.add(url); // what the service worker does on the way through
      return new Response('x');
    },
  });
  return { run, kept, asked };
}

it('fetches only the clips that are missing and drops ones no longer used', async () => {
  const s = setUp(['pip/a.ogg', 'pip/b.ogg', 'fern/c.ogg'], ['pip/a.ogg', 'pip/old.ogg']);
  expect(await s.run()).toBe(2);
  expect(s.asked).toEqual(['/block-pals/voice/pip/b.ogg', '/block-pals/voice/fern/c.ogg']);
  expect([...s.kept].sort()).toEqual(['/block-pals/voice/fern/c.ogg', '/block-pals/voice/pip/a.ogg', '/block-pals/voice/pip/b.ogg']);
});

it('gives up quietly on a full tablet instead of trying every clip', async () => {
  const s = setUp(Array.from({ length: 50 }, (_, i) => `pip/${i}.ogg`), [], 2);
  expect(await s.run()).toBe(2);
  expect(s.asked).toHaveLength(5);
});

it('an update never waits for the voice clips, and both sides use the same cache', () => {
  const config = readFileSync('vite.config.ts', 'utf8');
  expect(config).toContain(`cacheName: '${VOICE_CACHE}'`);
  expect(config.match(/globPatterns: \[.*\]/)![0]).not.toContain('ogg');
});
