// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import messages from '@/messages/fr.json';

// No global setupFiles in this project: without this cleanup, renders
// accumulate from one test to the next.
afterEach(cleanup);

vi.mock('@/i18n/navigation', () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => '/kohop',
}));

const { NavLinks } = await import('@/components/layout/nav-links');
const { KohopWordmark } = await import('@/components/kohop/kohop-logo');

function renderNav() {
  render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <NavLinks
        items={[
          { href: '/a-propos', key: 'about' },
          { href: '/kohop', key: 'kohop', mark: 'kohop' },
        ]}
      />
    </NextIntlClientProvider>,
  );
}

// The next/image `src` is the optimizer URL with the real path URL-encoded
// inside it: decode it to compare paths.
function sourceOf(img: Element | null): string {
  return decodeURIComponent(img?.getAttribute('src') ?? '');
}

// KOHOP LOGO. The round "K" sits next to the KOHOP entry of the navigation
// and nowhere else; the word mark opens the public KOHOP pages. Both come in
// a light and a dark variant and are decorative (empty alt): the text next to
// them already names KOHOP.
describe('KOHOP mark in the navigation', () => {
  it('puts the round K (light + dark) on the marked entry only', () => {
    renderNav();
    const kohop = screen.getByRole('link', { name: messages.nav.kohop });
    expect(kohop.querySelectorAll('img')).toHaveLength(2);
    const about = screen.getByRole('link', { name: messages.nav.about });
    expect(about.querySelectorAll('img')).toHaveLength(0);
  });

  it('keeps the link name to the label and the active state', () => {
    renderNav();
    const kohop = screen.getByRole('link', { name: messages.nav.kohop });
    expect(kohop.getAttribute('aria-current')).toBe('page');
    kohop
      .querySelectorAll('img')
      .forEach((img) => expect(img.getAttribute('alt')).toBe(''));
  });

  it('points each theme class at its own file', () => {
    renderNav();
    const kohop = screen.getByRole('link', { name: messages.nav.kohop });
    expect(sourceOf(kohop.querySelector('.kohop-logo-light'))).toContain(
      '/brand/kohop/kohop-mark.png',
    );
    expect(sourceOf(kohop.querySelector('.kohop-logo-dark'))).toContain(
      '/brand/kohop/kohop-mark-dark.png',
    );
  });
});

describe('KOHOP word mark', () => {
  it('renders a light and a dark variant, both decorative', () => {
    const { container } = render(<KohopWordmark />);
    const imgs = container.querySelectorAll('img');
    expect(imgs).toHaveLength(2);
    imgs.forEach((img) => expect(img.getAttribute('alt')).toBe(''));
    expect(container.querySelector('.kohop-logo-light')).not.toBeNull();
    expect(container.querySelector('.kohop-logo-dark')).not.toBeNull();
  });

  it('points each theme class at its own file', () => {
    const { container } = render(<KohopWordmark />);
    expect(sourceOf(container.querySelector('.kohop-logo-light'))).toContain(
      '/brand/kohop/kohop-logo.png',
    );
    expect(sourceOf(container.querySelector('.kohop-logo-dark'))).toContain(
      '/brand/kohop/kohop-logo-dark.png',
    );
  });
});
