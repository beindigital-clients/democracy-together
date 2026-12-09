// @vitest-environment happy-dom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { MotionGlobalConfig } from 'framer-motion';
import { Reveal, RevealGroup, RevealItem } from '@/components/motion/reveal';

// happy-dom rejects cancelled Web Animations as unhandled errors: the test
// looks at observers, not at the fade itself.
MotionGlobalConfig.skipAnimations = true;

// PERF-005 (QA 09/12): detached `li[data-reveal]` cards piled up across
// client navigations. `Reveal` was the first suspect: an IntersectionObserver
// still watching a card after its page is gone keeps the whole detached page
// alive. This guards the contract: once unmounted, no observer still watches
// any element of the page.

type Watcher = { targets: Set<Element>; disconnected: boolean };
let watchers: Watcher[] = [];

beforeEach(() => {
  watchers = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private w: Watcher = { targets: new Set(), disconnected: false };
      constructor() {
        watchers.push(this.w);
      }
      observe(el: Element) {
        this.w.targets.add(el);
      }
      unobserve(el: Element) {
        this.w.targets.delete(el);
      }
      disconnect() {
        this.w.targets.clear();
        this.w.disconnected = true;
      }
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

const watched = () => watchers.reduce((n, w) => n + w.targets.size, 0);

describe('Reveal : aucun observateur ne survit au démontage (PERF-005)', () => {
  it('les blocs et les cartes ne sont plus observés une fois la page démontée', async () => {
    const view = render(
      <main>
        <Reveal>
          <h1>Bibliothèque</h1>
        </Reveal>
        <RevealGroup as="ul">
          {[1, 2, 3].map((i) => (
            <RevealItem as="li" key={i}>
              carte {i}
            </RevealItem>
          ))}
        </RevealGroup>
      </main>,
    );
    await act(async () => {});
    // One observer per animated block, alive while the page is shown…
    expect(watchers.length).toBeGreaterThan(0);
    expect(watchers.some((w) => w.disconnected)).toBe(false);

    view.unmount();
    // …and nothing keeps a reference to them once it is gone.
    expect(watched()).toBe(0);
    expect(watchers.every((w) => w.disconnected)).toBe(true);
  });
});
