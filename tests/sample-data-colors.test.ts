import { describe, it, expect } from 'vitest';
import { DataSourceFactory } from '../src/data/DataSourceFactory.js';

/** WCAG relative luminance of a `#rrggbb` color. */
function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

describe('DataSourceFactory.createSampleData', () => {
  it('colors every sample bar so its white label reads (WCAG 1.4.3, 4.5:1)', () => {
    const tasks = DataSourceFactory.createSampleData({ count: 400, dimensions: { worker: ['A', 'B'] } });
    const colors = [...new Set(tasks.map((t) => t.color as string))];
    // Every palette entry is drawn by 400 random picks with near certainty — a short palette would hide a bad entry.
    expect(colors.length).toBeGreaterThanOrEqual(8);
    for (const color of colors) {
      const ratio = (1 + 0.05) / (luminance(color) + 0.05);
      expect(ratio, `${color} against white is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
