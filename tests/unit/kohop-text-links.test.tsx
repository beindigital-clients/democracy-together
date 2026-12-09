// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import type { ParsedText } from '@convex/lib/kohopText';

afterEach(cleanup);

// QA SEC-007 — defence in depth at render time. The parser no longer emits a
// link node for a refused address, but the renderer must not trust the tree:
// it only draws an <a> for an https address, whatever the tree says.
const tree: { current: ParsedText } = {
  current: { blocks: [], errors: [] },
};

vi.mock('@convex/lib/kohopText', async (importOriginal) => {
  const real = await importOriginal<typeof import('@convex/lib/kohopText')>();
  return { ...real, parseText: () => tree.current };
});

const { KohopText } = await import('@/components/kohop/kohop-text');

function linkTree(href: string): ParsedText {
  return {
    blocks: [
      {
        type: 'paragraph',
        children: [
          { type: 'link', href, children: [{ type: 'text', text: 'cliquer' }] },
        ],
      },
    ],
    errors: [],
  };
}

describe('KohopText — liens', () => {
  it.each(['javascript:alert(1)', 'http://exemple.org', '/page', 'data:x'])(
    'ne rend pas de lien pour %s : le libellé reste en texte',
    (href) => {
      tree.current = linkTree(href);
      const { container } = render(<KohopText markdown="ignored" />);
      expect(container.querySelector('a')).toBeNull();
      expect(screen.getByText('cliquer')).toBeTruthy();
    },
  );

  it('rend un lien https externe', () => {
    tree.current = linkTree('https://exemple.org/page');
    render(<KohopText markdown="ignored" />);
    const a = screen.getByRole('link', { name: 'cliquer' });
    expect(a.getAttribute('href')).toBe('https://exemple.org/page');
    expect(a.getAttribute('rel')).toContain('nofollow');
  });
});
