// @vitest-environment happy-dom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';
import { MotionGlobalConfig } from 'framer-motion';
import { MotionProvider } from '@/components/motion/motion-provider';
import { Reveal } from '@/components/motion/reveal';

// PERF-006 — the animation features now arrive in a chunk loaded after
// hydration. This holds the behaviour that must survive the change: once
// the features are there, an off-screen block still gets its veil, so it
// has something to reveal on scroll. Animations are skipped (instant) so the
// test reads final states, not frames.
MotionGlobalConfig.skipAnimations = true;

beforeEach(() => {
  // Nothing is ever on screen: every block stays "off screen".
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Fonctionnalités d’animation chargées à la demande (PERF-006)', () => {
  it('un bloc hors écran reçoit son voile une fois les fonctionnalités chargées', async () => {
    const { getByText } = render(
      <MotionProvider>
        <Reveal>
          <p>Plus bas dans la page</p>
        </Reveal>
      </MotionProvider>,
    );
    const block = getByText('Plus bas dans la page').parentElement!;
    await waitFor(() => expect(block.style.opacity).toBe('0'));
  });
});
