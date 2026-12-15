'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';
import { KohopMark, KohopWordmark } from '@/components/kohop/kohop-logo';
import { cn } from '@/lib/utils';

export type NavItem = { href: string; key: string };
export type NavGroup = { key: string; items: readonly NavItem[] };

// The site's pages in three sections, the same on desktop and in the phone
// menu (proposal A, 12/12): who we are, what the network publishes, what is
// happening. Eight links in the bar read as crowded, and KOHOP drowned among
// them; it now has its own pill (`KOHOP_NAV`), outside the sections.
export const NAV_GROUPS: readonly NavGroup[] = [
  {
    key: 'groupAbout',
    items: [
      { href: '/a-propos', key: 'about' },
      // "Le réseau" after its page, not "Membres" (QA INT-005).
      { href: '/le-reseau', key: 'network' },
      { href: '/jeunes', key: 'youth' },
    ],
  },
  {
    key: 'groupPublications',
    items: [
      { href: '/bibliotheque', key: 'analyses' },
      { href: '/barometre', key: 'barometer' },
    ],
  },
  {
    key: 'groupNetworkLife',
    items: [
      { href: '/actualites', key: 'news' },
      { href: '/evenements', key: 'events' },
    ],
  },
];

export const KOHOP_NAV: NavItem = { href: '/kohop', key: 'kohop' };

// An entry is active on its page AND its sub-pages (e.g. /bibliotheque/<slug>
// keeps "Bibliothèque" active). `usePathname` (next-intl) is already stripped
// of the locale.
export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

// Main nav (desktop). Three section buttons open ONE panel that holds every
// page, whichever section was clicked (its button is highlighted), plus
// a KOHOP card. Disclosure pattern: `aria-expanded` + `aria-controls`, the
// panel follows the buttons in the tab order, Escape closes it and gives the
// focus back to its button, a click or a focus outside closes it.
//
// `kohopLead` is the KOHOP card's text (`kohopPublic.listLead`), read by the
// server header: that namespace does not cross to the client.
export function NavLinks({ kohopLead }: { kohopLead: string }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const [open, setOpen] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const panelId = useId();

  // Any navigation closes the panel, including back/forward, which bypasses
  // the links' onClick. State adjusted during render, not in an effect.
  const [shownFor, setShownFor] = useState(pathname);
  if (shownFor !== pathname) {
    setShownFor(pathname);
    setOpen(null);
  }

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!navRef.current?.contains(e.target as Node)) setOpen(null);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  // Escape closes the panel. The focus goes back to the section button only
  // when it was in the panel or on a section button: on the KOHOP pill, it
  // stays where it is. An Escape already handled by an inner layer is left
  // alone (same rule as `mobile-nav.tsx`).
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== 'Escape' || !open || e.defaultPrevented) return;
    const active = document.activeElement;
    const inPanel = document.getElementById(panelId)?.contains(active);
    const onTrigger = [...triggers.current.values()].some((b) => b === active);
    if (inPanel || onTrigger) triggers.current.get(open)?.focus();
    setOpen(null);
  }

  // Tabbing past the panel closes it. A null `relatedTarget` (a click on the
  // panel's background) does not: the pointerdown listener handles clicks.
  function onBlur(e: React.FocusEvent) {
    const next = e.relatedTarget as Node | null;
    if (open && next && !navRef.current?.contains(next)) setOpen(null);
  }

  const kohopActive = isNavActive(pathname, KOHOP_NAV.href);

  return (
    <nav
      ref={navRef}
      aria-label={t('menu')}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      className="ms-1 hidden items-center gap-3 min-[1120px]:flex"
    >
      <div className="flex items-center gap-0.5">
        {NAV_GROUPS.map((group) => {
          const expanded = open === group.key;
          const current = group.items.some((i) =>
            isNavActive(pathname, i.href),
          );
          return (
            <button
              key={group.key}
              ref={(el) => {
                if (el) triggers.current.set(group.key, el);
                else triggers.current.delete(group.key);
              }}
              type="button"
              aria-expanded={expanded}
              aria-controls={panelId}
              data-current={current ? 'true' : undefined}
              onClick={() => setOpen(expanded ? null : group.key)}
              className={cn(
                'relative inline-flex items-center gap-1 whitespace-nowrap rounded-[4px] px-2.5 py-1.5 text-sm transition-colors',
                // The section of the current page keeps the accent underline
                // the links used to carry.
                'after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2px] after:rounded-full',
                current ? 'after:bg-accent' : 'after:bg-transparent',
                expanded
                  ? 'bg-surface-2 font-medium text-ink'
                  : current
                    ? 'font-medium text-ink hover:bg-surface-2'
                    : 'text-ink-soft hover:bg-surface-2 hover:text-ink',
              )}
            >
              {t(group.key)}
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  'size-3.5 transition-transform',
                  expanded && 'rotate-180',
                )}
              />
            </button>
          );
        })}
      </div>

      {/* Absolute, under the whole header (the sticky header is its
          containing block), but right after the buttons in the DOM so that
          Tab reaches the pages before the rest of the bar. */}
      <div
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full border-b border-line bg-paper shadow-[var(--shadow-2)]"
      >
        {open ? (
          <div className="mx-auto grid max-w-[1200px] grid-cols-[1fr_1fr_1fr_1.5fr] gap-8 px-6 pb-8 pt-7">
            {NAV_GROUPS.map((group) => (
              <div key={group.key}>
                <p
                  id={`${panelId}-${group.key}`}
                  className="mb-2.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted"
                >
                  {t(group.key)}
                </p>
                <ul aria-labelledby={`${panelId}-${group.key}`}>
                  {group.items.map((item) => {
                    const active = isNavActive(pathname, item.href);
                    return (
                      <li key={item.key}>
                        <Link
                          href={item.href}
                          aria-current={active ? 'page' : undefined}
                          onClick={() => setOpen(null)}
                          className={cn(
                            'block py-1.5 text-[15px] transition-colors hover:text-accent-text',
                            active
                              ? 'font-medium text-accent-text'
                              : 'text-ink',
                          )}
                        >
                          {t(item.key)}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            <div className="flex flex-col gap-2.5 rounded-md border border-accent-edge bg-surface px-5 py-[18px]">
              <KohopWordmark className="self-start [&_img]:h-[30px]" />
              <p className="text-[13.5px] leading-normal text-ink-soft">
                {kohopLead}
              </p>
              <Link
                href={KOHOP_NAV.href}
                aria-current={kohopActive ? 'page' : undefined}
                onClick={() => setOpen(null)}
                className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-accent-text hover:underline"
              >
                {t('kohop')}
                <ArrowRight
                  aria-hidden="true"
                  className="size-4 rtl:rotate-180"
                />
              </Link>
            </div>
          </div>
        ) : null}
      </div>

      <span aria-hidden="true" className="h-6 w-px bg-line-strong" />

      <Link
        href={KOHOP_NAV.href}
        aria-current={kohopActive ? 'page' : undefined}
        className={cn(
          'inline-flex items-center gap-2 whitespace-nowrap rounded-full border bg-accent-tint py-1 pe-3 ps-1.5 text-sm font-medium text-ink transition-colors hover:border-accent',
          kohopActive ? 'border-accent' : 'border-accent-edge',
        )}
      >
        <KohopMark className="size-6" />
        {t('kohop')}
      </Link>
    </nav>
  );
}
