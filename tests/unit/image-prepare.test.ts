import { describe, it, expect } from 'vitest';
import { fitWithin } from '@/lib/image-prepare';

// The geometry of the browser-side preparation of a KOHOP photograph: the
// longest side is brought down to 2000 px, never up, and the ratio is kept.
describe('image-prepare — fitWithin', () => {
  it('réduit le plus grand côté à 2000 px en gardant les proportions', () => {
    expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(3000, 4000, 2000)).toEqual({ width: 1500, height: 2000 });
  });

  it('n’agrandit jamais une petite image', () => {
    expect(fitWithin(800, 600, 2000)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(2000, 2000, 2000)).toEqual({ width: 2000, height: 2000 });
  });

  it('garde au moins un pixel sur le petit côté', () => {
    expect(fitWithin(20000, 3, 2000)).toEqual({ width: 2000, height: 1 });
  });

  it('refuse des dimensions absurdes', () => {
    expect(fitWithin(0, 100, 2000)).toBeNull();
    expect(fitWithin(100, -5, 2000)).toBeNull();
    expect(fitWithin(Number.NaN, 100, 2000)).toBeNull();
  });
});
