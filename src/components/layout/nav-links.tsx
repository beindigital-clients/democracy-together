'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { KohopMark } from '@/components/kohop/kohop-logo';
import { cn } from '@/lib/utils';

// `mark` puts the KOHOP round "K" before the label of that entry.
export type NavItem = { href: string; key: string; mark?: 'kohop' };

// An entry is active on its page AND its sub-pages (e.g. /bibliotheque/<slug>
// keeps "Analyses" active). `usePathname` (next-intl) is already stripped of
// the locale.
export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

// Main nav (desktop) — client island for the active page indicator
// (accent underline + `aria-current="page"`).
export function NavLinks({ items }: { items: readonly NavItem[] }) {
  const t = useTranslations('nav');
  const pathname = usePathname();

  return (
    <nav className="ms-2 hidden items-center gap-4 min-[1120px]:flex xl:gap-3">
      {items.map(({ href, key, mark }) => {
        const active = isNavActive(pathname, href);
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'relative whitespace-nowrap text-sm transition-colors after:absolute after:inset-x-0 after:-bottom-1 after:h-[2px] after:rounded-full after:transition-colors',
              mark && 'inline-flex items-center gap-1.5',
              active
                ? 'font-medium text-ink after:bg-accent'
                : 'text-ink-soft after:bg-transparent hover:text-ink',
            )}
          >
            {mark === 'kohop' ? (
              // Wrapper, not a class on the image: the image's own light/dark
              // `display` rule (globals.css) would win over a utility.
              // Measured: from 1120px the header is already ~35px wider than
              // the viewport, and the mark adds 26px, so it only shows from
              // 1240px, where the whole header fits.
              <span className="hidden min-[1240px]:inline-flex">
                <KohopMark />
              </span>
            ) : null}
            {t(key)}
          </Link>
        );
      })}
    </nav>
  );
}
