import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Public pages are cached, so their served header cannot know who is signed
// in: the sign-in link and the join button are laid out invisibly until the
// browser resolves the session. Without JavaScript that never happens, so the
// <noscript> style must show them again, or a crawler that does not run
// scripts (and a visitor whose scripts failed) has no way into the site.
const read = (...p: string[]) =>
  readFileSync(join(process.cwd(), ...p), 'utf8');

describe('header auth placeholders without JavaScript', () => {
  it('the noscript style reveals [data-auth-pending]', () => {
    const layout = read('src', 'app', '[locale]', 'layout.tsx');
    expect(layout).toMatch(
      /noScriptReveal\s*=\s*`[^`]*\[data-auth-pending\]\{visibility:visible !important\}/,
    );
  });

  it('the join button placeholder carries the marker', () => {
    expect(read('src', 'components', 'layout', 'join-button.tsx')).toContain(
      'data-auth-pending',
    );
  });

  it('the unresolved account placeholder is a real sign-in link carrying the marker', () => {
    const src = read('src', 'components', 'layout', 'account-menu.tsx');
    const block = src.slice(src.indexOf('connecte === undefined'));
    expect(block.slice(0, 700)).toMatch(/href="\/connexion"/);
    expect(block.slice(0, 700)).toContain('data-auth-pending');
  });
});
