import { laplacianVariance, photoProblems, MIN_SHARPNESS } from './photoQuality';

const grid = (w, h, f) => Float32Array.from({ length: w * h }, (_, i) => f(i % w, Math.floor(i / w)));

describe('laplacianVariance', () => {
  it('is zero for a flat image and high for sharp edges', () => {
    expect(laplacianVariance(grid(20, 20, () => 128), 20, 20)).toBe(0);
    expect(laplacianVariance(grid(20, 20, (x) => (x % 2 ? 255 : 0)), 20, 20)).toBeGreaterThan(MIN_SHARPNESS);
  });

  it('is lower for a soft ramp than for a hard edge', () => {
    const soft = laplacianVariance(grid(40, 40, (x) => x * 6), 40, 40);
    const hard = laplacianVariance(grid(40, 40, (x) => (x < 20 ? 0 : 255)), 40, 40);
    expect(soft).toBeLessThan(hard);
  });

  it('copes with images too small to measure', () => {
    expect(laplacianVariance([1, 2], 2, 1)).toBe(0);
  });
});

describe('photoProblems', () => {
  it('passes a large sharp photo', () => {
    expect(photoProblems({ width: 2000, height: 1300, sharpness: 800 })).toEqual([]);
  });
  it('flags a blurry photo (the real failing one scored 18)', () => {
    expect(photoProblems({ width: 1312, height: 1199, sharpness: 18 }).map((p) => p.code)).toEqual(['BLURRY']);
  });
  it('flags a small one and both together', () => {
    expect(photoProblems({ width: 640, height: 480, sharpness: 500 }).map((p) => p.code)).toEqual(['SMALL']);
    expect(photoProblems({ width: 640, height: 480, sharpness: 5 }).map((p) => p.code)).toEqual(['SMALL', 'BLURRY']);
  });
});

describe('pickSharpest', () => {
  const { pickSharpest } = require('./photoQuality');
  it('keeps the sharpest of a burst, the first on a tie, and nothing for no frames', () => {
    expect(pickSharpest([{ sharpness: 40 }, { sharpness: 310 }, { sharpness: 120 }])).toBe(1);
    expect(pickSharpest([{ sharpness: 90 }, { sharpness: 90 }])).toBe(0);
    expect(pickSharpest([])).toBe(-1);
  });
});
