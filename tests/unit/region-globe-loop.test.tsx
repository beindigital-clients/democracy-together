// @vitest-environment happy-dom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { RegionGlobe } from '@/components/map/region-globe';
import type { RegionMapItem } from '@/components/map/types';

// PERF-004 (QA 09/12): the home globe ran a requestAnimationFrame loop
// forever — off-screen, in a hidden tab and even when the rotation was
// stopped (hover, reduced motion). The loop must only schedule frames while
// something actually moves.

const items: RegionMapItem[] = [
  {
    name: 'Senegal',
    region: 'afrique',
    fill: '#123456',
    title: 'Sénégal',
    rows: [{ label: 'Indice', value: '0,62' }],
  },
];

// Manual frame queue: each test decides when frames run.
let frames = new Map<number, FrameRequestCallback>();
let nextId = 1;
function runFrames(max = 20): number {
  let ran = 0;
  while (frames.size && ran < max) {
    const pending = [...frames.values()];
    frames = new Map();
    for (const cb of pending) cb(performance.now());
    ran += 1;
  }
  return ran;
}

let ioCallback: IntersectionObserverCallback | null = null;
const ioDisconnect = vi.fn();
let reducedMotion = false;

beforeEach(() => {
  frames = new Map();
  nextId = 1;
  ioCallback = null;
  ioDisconnect.mockClear();
  reducedMotion = false;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextId++;
    frames.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id);
  });
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: IntersectionObserverCallback) {
        ioCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect = ioDisconnect;
      takeRecords() {
        return [];
      }
    },
  );
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduce') ? reducedMotion : false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  // happy-dom has no 2D canvas: a context whose every method is a no-op is
  // enough, the test only looks at frame scheduling.
  const gradient = { addColorStop() {} };
  const ctx = new Proxy(
    {},
    {
      get: (_t, key) =>
        key === 'createRadialGradient' ? () => gradient : () => undefined,
      set: () => true,
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D,
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: 'visible',
  });
});

function mountGlobe() {
  return render(
    <RegionGlobe
      items={items}
      hint="Survolez un pays"
      ariaLabel="Régions"
      variant="compact"
    />,
  );
}

function setIntersecting(isIntersecting: boolean) {
  act(() => {
    ioCallback?.(
      [{ isIntersecting } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
  });
}

function setPageVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: state,
  });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

describe('globe : la boucle d’animation s’arrête quand rien ne bouge (PERF-004)', () => {
  it('en mouvement réduit, le globe se dessine une fois puis ne planifie plus d’image', () => {
    reducedMotion = true;
    mountGlobe();
    setIntersecting(true);
    runFrames();
    expect(frames.size).toBe(0);
  });

  it('la rotation tourne quand le globe est visible, et s’arrête hors écran', () => {
    mountGlobe();
    setIntersecting(true);
    // Rotating: every frame schedules the next one.
    expect(runFrames(5)).toBe(5);
    expect(frames.size).toBe(1);

    setIntersecting(false);
    runFrames();
    expect(frames.size).toBe(0);

    // Back on screen: the rotation resumes.
    setIntersecting(true);
    expect(runFrames(3)).toBe(3);
    expect(frames.size).toBe(1);
  });

  it('aucune image n’est planifiée tant que le globe n’est pas entré à l’écran', () => {
    mountGlobe();
    setIntersecting(false);
    runFrames();
    expect(frames.size).toBe(0);
  });

  it('l’onglet masqué arrête la boucle, qui reprend au retour', () => {
    mountGlobe();
    setIntersecting(true);
    runFrames(2);
    setPageVisibility('hidden');
    runFrames();
    expect(frames.size).toBe(0);

    setPageVisibility('visible');
    expect(runFrames(3)).toBe(3);
    expect(frames.size).toBe(1);
  });

  it('le démontage annule l’image en attente et déconnecte l’observateur', () => {
    const view = mountGlobe();
    setIntersecting(true);
    runFrames(2);
    view.unmount();
    expect(frames.size).toBe(0);
    expect(ioDisconnect).toHaveBeenCalled();
  });
});
