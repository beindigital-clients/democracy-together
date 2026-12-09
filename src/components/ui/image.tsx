'use client';

import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import NextImage, { type ImageProps } from 'next/image';

// `next/image` that only creates its <img> once its tree is COMMITTED (QA
// PERF-005).
//
// During a client navigation, React renders the next page in a transition and
// throws that render away when another update lands before it commits (the
// router sends several). The DOM built by the discarded render is normally
// garbage. Chromium, however, keeps every <img> that received `srcset` or
// `sizes` without ever being inserted in the document: it registers a
// viewport listener on the document (to re-pick the source on resize) and only
// removes it when the image leaves the document, which a never-inserted image
// never does. Through the element's React fiber, that pinned <img> kept the
// whole discarded page alive: +280 DOM nodes per library <-> events round
// trip, never collected (heap snapshot: Document -> MediaQueryMatcher ->
// HTMLImageElement::ViewportChangeListener -> <img> -> fiber -> page).
//
// So the <img> is not part of the render that may be discarded:
// - server render and hydration: rendered at once (`useSyncExternalStore`
//   returns the server snapshot in both), the served HTML is unchanged and
//   hydration matches;
// - fresh client mount (navigation): rendered by a layout effect, that is
//   after the commit and before paint, so nothing flashes.
const noSubscribe = () => () => {};

export function Image(props: ImageProps) {
  const serverOrHydrating = useSyncExternalStore(
    noSubscribe,
    () => false,
    () => true,
  );
  const [committed, setCommitted] = useState(serverOrHydrating);
  useLayoutEffect(() => setCommitted(true), []);
  return committed ? <NextImage {...props} /> : null;
}
