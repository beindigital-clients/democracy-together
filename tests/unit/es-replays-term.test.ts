import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import es from '@/messages/es.json';

// ONE SPANISH WORD FOR "REPLAY" (QA INT-108).
//
// The footer and the replays page said "Repeticiones" (rehearsals,
// repetitions), while the back office and the event pages already said
// "Grabaciones" (recordings). The public site now uses "grabación" everywhere,
// and no longer mixes in the English "replay".

function strings(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]];
  if (node && typeof node === 'object')
    return Object.entries(node).flatMap(([k, v]) =>
      strings(v, path ? `${path}.${k}` : k),
    );
  return [];
}

// "/replays/…" is a URL path shown as an example: it stays as is.
const WRONG = /repetici[oó]n|\breplays?\b(?!\/)/i;

describe('Espagnol — terme pour les replays', () => {
  it('le catalogue espagnol dit « grabación », ni « repetición » ni « replay »', () => {
    const offenders = strings(es)
      .filter(([, value]) => WRONG.test(value.replace(/\/replays\//g, '')))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it('les contenus espagnols des événements disent aussi « grabación »', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/lib/events-content.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/repetici[oó]n/i);
  });
});
