import { describe, expect, it } from 'vitest';
import { photoLength, photoScale } from '@/engine/photoScale';

describe('reference photos', () => {
  it('have no scale without a known length', () => {
    expect(photoScale({ a: [0, 0], b: [1000, 0], mm: 0 })).toBeNull();
    expect(photoScale({ a: [0, 0], b: [20, 0], mm: 5 })).toBeNull(); // too short to calibrate with
  });
  it('measure in proportion to it, in every direction, with an uncertainty that grows with the length', () => {
    const s = photoScale({ a: [100, 100], b: [100, 1600], mm: 150 })!;
    expect(photoLength({ a: [0, 0], b: [300, 0] }, s).mm).toBeCloseTo(30, 6);
    expect(photoLength({ a: [0, 0], b: [300, 400] }, s).mm).toBeCloseTo(50, 6);
    expect(photoLength({ a: [0, 0], b: [700, 0] }, s).uncertainty).toBeGreaterThan(photoLength({ a: [0, 0], b: [100, 0] }, s).uncertainty);
    expect(photoLength({ a: [0, 0], b: [100, 0] }, s).uncertainty).toBeGreaterThan(0.3);
  });
});
