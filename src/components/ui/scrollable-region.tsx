'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/utils';

// An area that SCROLLS horizontally, reachable other than with the mouse.
//
// A bare `<div class="overflow-x-auto">` is a reverse trap: the mouse
// scrolls, the keyboard doesn't. What overflows the screen then becomes
// literally unreachable for anyone not using a mouse — and on a
// table, that means entire columns of data (axe
// `scrollable-region-focusable`, WCAG 2.1.1). Measured on /fr/barometre and
// /fr/adhesion on mobile, where the tables overflow; on desktop they fit,
// which is why the defect only showed on small screens.
//
// `tabIndex` makes the area focusable, hence scrollable with the arrow keys. And since
// this creates a tab stop, it needs a NAME: landing on an anonymous
// box is hardly better than not being able to enter it at all. The label
// is therefore REQUIRED, and we pass it the title the section already carries —
// no hard-coded string, no new translation key.
//
// The table itself is rendered server-side and stays reachable without
// JavaScript. JavaScript only adds the two hints below.
//
// The focus ring comes from the global `:focus-visible` rule in
// globals.css — no need to repeat it here.
//
// SCROLL HINTS (QA 09/12, VIS-004). A reachable area is not enough if nobody
// knows it scrolls: on a phone, "Télécharger" buttons were cut to "Télé…" and
// whole columns ("Jeune", "Statut") sat off screen with nothing to say so. A
// shaded edge now shows on each side where more content waits, and goes away
// once that side is reached. The edges are placed with logical properties
// (`start` / `end`), and the scroll position is read as a distance from the
// start (`Math.abs`): in Arabic the area scrolls the other way and
// `scrollLeft` is negative.
//
// WHOLE WORDS (QA 09/12, VIS-003). Inside an area that scrolls, a cell's
// `wrap-anywhere` let a column shrink to one letter ("IA géné rativ e"): the
// table fitted the screen by breaking words instead of scrolling. Here it is
// turned into `wrap-break-word`, which still breaks an over-long word but no
// longer lowers the column's minimum width — the area scrolls instead.

// Below one pixel, a scroll position is rounding, not content.
const EPSILON = 1;

export function ScrollableRegion({
  label,
  className,
  children,
}: {
  /** Name announced on entering the area. Usually the table's title. */
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const pos = Math.abs(el.scrollLeft);
    const next = {
      start: max > EPSILON && pos > EPSILON,
      end: max > EPSILON && pos < max - EPSILON,
    };
    setEdges((prev) =>
      prev.start === next.start && prev.end === next.end ? prev : next,
    );
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    // The table can change width after the first paint (data arriving, a
    // font loading, the screen rotating): re-measure then too.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <div className={cn('relative', className)}>
      <div
        ref={ref}
        role="region"
        aria-label={label}
        tabIndex={0}
        onScroll={measure}
        // `relative`: an absolutely positioned descendant (an `sr-only`, for
        // example) is placed relative to the FIRST positioned ancestor, and an
        // unpositioned `overflow-x-auto` ancestor does not clip it. Measured on
        // 27/09 on /barometre on mobile: the "Télécharger et citer" table
        // widened the whole document (585 px for 412) through such an element,
        // and the entire page scrolled horizontally.
        className="relative overflow-x-auto [&_.wrap-anywhere]:wrap-break-word"
      >
        {children}
      </div>
      <span
        aria-hidden="true"
        data-scroll-hint="start"
        data-visible={edges.start}
        className={cn(
          'pointer-events-none absolute inset-y-0 start-0 w-6 bg-linear-to-r from-ink/15 to-transparent transition-opacity rtl:bg-linear-to-l',
          edges.start ? 'opacity-100' : 'opacity-0',
        )}
      />
      <span
        aria-hidden="true"
        data-scroll-hint="end"
        data-visible={edges.end}
        className={cn(
          'pointer-events-none absolute inset-y-0 end-0 w-6 bg-linear-to-l from-ink/15 to-transparent transition-opacity rtl:bg-linear-to-r',
          edges.end ? 'opacity-100' : 'opacity-0',
        )}
      />
    </div>
  );
}
