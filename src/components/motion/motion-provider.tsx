'use client';

import type { ReactNode } from 'react';
import { LazyMotion, MotionConfig } from 'framer-motion';

// Animation features loaded on demand (QA PERF-006). The components use
// `m` (a bare shell) instead of `motion` (which bundles every feature):
// the features arrive in their own chunk once the page has hydrated. The
// content does not wait for them — every primitive renders its final state
// first (`initial={false}`, see reveal.tsx) — so the only effect of the
// delay is that an entrance cannot start before the chunk is there.
//
// `strict`: a `motion` component rendered inside would throw in
// development, which keeps the full feature set from creeping back into
// the first load (tests/unit/motion-bundle.test.ts holds the same rule).
const loadFeatures = () => import('./motion-features').then((m) => m.default);

// reducedMotion="user": if the user has enabled prefers-reduced-motion,
// framer disables transform/layout animations but KEEPS opacity —
// so the content always stays visible (it appears without sliding).
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
