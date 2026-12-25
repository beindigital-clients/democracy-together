// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { EventFallbackImage } from '@/components/events/event-fallback-image';

// VIS-012 (QA 09/12): the featured card of the events LIST still showed the
// Paris photo for an ONLINE featured event, while its detail page already
// drew a neutral panel. Both now draw the same illustration.

afterEach(cleanup);

describe('Événement — illustration de repli partagée (VIS-012)', () => {
  it('sans source (en ligne) : un panneau neutre, sans photo', () => {
    const { container } = render(
      <div className="relative">
        <EventFallbackImage src={null} sizes="100vw" />
      </div>,
    );
    expect(container.querySelector('img')).toBeNull();
    const panel = container.querySelector('[aria-hidden="true"]');
    expect(panel).not.toBeNull();
    expect(panel!.querySelector('svg')).not.toBeNull();
  });

  it('avec une source (présentiel) : la photo, décorative', () => {
    const { container } = render(
      <div className="relative">
        <EventFallbackImage src="/library/paris.jpg" sizes="100vw" />
      </div>,
    );
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('alt')).toBe('');
  });

  it('la carte à la une de la liste passe par la même image de repli', () => {
    const page = readFileSync(
      join(process.cwd(), 'src/app/[locale]/(site)/evenements/page.tsx'),
      'utf8',
    );
    expect(page).toContain('eventFallbackVisual(featured.format');
    expect(page).toContain('<EventFallbackImage');
    expect(page).not.toContain('src="/library/paris.jpg"');
  });
});
