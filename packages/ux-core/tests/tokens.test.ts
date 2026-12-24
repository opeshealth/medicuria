/**
 * The shared colours have enough contrast for reading, and the touch sizes keep their minimum.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import { describe, expect, it } from 'vitest';
import {
  approvedTextPairs,
  breakpoints,
  colors,
  contrastRatio,
  geometry,
  typography,
} from '../src/tokens';

describe('ux-core design tokens & contrast', () => {
  it('computes exact WCAG contrast ratios symmetrically and rejects invalid hex values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#073656', '#073656')).toBeCloseTo(1, 5);

    expect(() => contrastRatio('#FFF', '#000000')).toThrow('Invalid hex colour');
    expect(() => contrastRatio('073656', '#FFFFFF')).toThrow('Invalid hex colour');
    expect(() => contrastRatio('#GGGGGG', '#FFFFFF')).toThrow('Invalid hex colour');
  });

  it('guarantees every approved foreground/background pair meets WCAG AA (>= 4.5:1)', () => {
    for (const [fg, bg] of approvedTextPairs) {
      expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('freezes canonical tokens and preserves clinical touch target minimums', () => {
    expect(Object.isFrozen(colors)).toBe(true);
    expect(Object.isFrozen(typography)).toBe(true);
    expect(Object.isFrozen(breakpoints)).toBe(true);
    expect(Object.isFrozen(geometry)).toBe(true);

    expect(typography.minimumTouchPx).toBeGreaterThanOrEqual(44);
    expect(typography.bedsideTouchPx).toBeGreaterThanOrEqual(48);
    expect(breakpoints.mobileMax).toBeLessThan(breakpoints.tabletMax);
  });
});
