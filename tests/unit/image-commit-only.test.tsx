// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, startTransition, use } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { Image } from '@/components/ui/image';

// PERF-005 (QA 09/12): React discards transition renders during client
// navigation, and Chromium pins every never-inserted <img> carrying `srcset`
// or `sizes` (a viewport listener on the document), together with the whole
// discarded page reachable from its fiber. The contract guarded here: the
// shared `Image` never creates an <img> in a render that is not committed,
// yet keeps the server-rendered image as is on hydration.

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const never = new Promise<never>(() => {});
function SuspendsForever(): null {
  use(never);
  return null;
}

const cover = (
  <Image
    src="/library/paris.jpg"
    alt=""
    fill
    sizes="(max-width: 640px) 100vw, 33vw"
  />
);

let root: Root | null = null;
let host: HTMLElement;

function mountHost(html = '') {
  host = document.createElement('div');
  host.innerHTML = html;
  document.body.appendChild(host);
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.restoreAllMocks();
});

function countCreatedImages() {
  const create = document.createElement.bind(document);
  let images = 0;
  vi.spyOn(document, 'createElement').mockImplementation(
    (tag: string, options?: ElementCreationOptions) => {
      if (tag.toLowerCase() === 'img') images++;
      return create(tag, options);
    },
  );
  return () => images;
}

describe('Image : pas de <img> dans un rendu abandonné (PERF-005)', () => {
  it("ne crée aucune <img> tant que le rendu de navigation n'est pas validé", async () => {
    mountHost();
    const created = countCreatedImages();
    root = createRoot(host);
    await act(async () => {
      startTransition(() =>
        root!.render(
          <>
            {cover}
            <SuspendsForever />
          </>,
        ),
      );
    });
    // The transition is still suspended: nothing reached the document.
    expect(host.querySelector('img')).toBeNull();
    expect(created()).toBe(0);
  });

  it('affiche l’image dès que son rendu est validé', async () => {
    mountHost();
    root = createRoot(host);
    await act(async () => root!.render(cover));
    const img = host.querySelector('img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('srcset')).toContain('/_next/image');
    expect(img!.getAttribute('sizes')).toBe('(max-width: 640px) 100vw, 33vw');
  });

  it('garde l’image du HTML servi à l’hydratation, sans écart', async () => {
    mountHost(renderToString(cover));
    const served = host.querySelector('img');
    expect(served).not.toBeNull();
    const onRecoverableError = vi.fn();
    await act(async () => {
      root = hydrateRoot(host, cover, { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(host.querySelector('img')).toBe(served);
  });
});
