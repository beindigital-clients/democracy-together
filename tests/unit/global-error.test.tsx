// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import GlobalError from '@/app/global-error';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// QA 09/12, QC-021: an error thrown by the root layout reached Next's default
// screen, in English and off-brand. `global-error.tsx` replaces the whole
// document, outside every provider (no next-intl, no Convex, no globals.css):
// it must render on its own, in French with an English fallback.

const error = Object.assign(new Error('boom'), { digest: 'abc123' });

describe('global-error', () => {
  it('renders its own document, French first with an English fallback, without any provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const html = renderToStaticMarkup(
      <GlobalError error={error} retry={() => {}} />,
    );
    expect(html).toMatch(/^<html lang="fr"/);
    expect(html).toContain('<body');
    expect(html).toContain('Une erreur est survenue');
    expect(html).toContain('lang="en"');
    expect(html).toContain('Something went wrong');
    expect(html).toContain('href="/fr"');
    expect(html).toContain('href="/en"');
    expect(html).toContain('abc123');
  });

  it('offers a retry that calls Next back', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const retry = vi.fn();
    render(<GlobalError error={error} retry={retry} />);
    fireEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
