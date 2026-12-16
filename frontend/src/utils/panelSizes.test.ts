import { describe, expect, it } from 'vitest';
import { clampNumber, DEFAULT_PANEL_SIZES, sanitizePanelSizes } from './panelSizes';

describe('panelSizes', () => {
  it('clamps numeric bounds cleanly', () => {
    expect(clampNumber(100, 176, 440)).toBe(176);
    expect(clampNumber(600, 176, 440)).toBe(440);
    expect(clampNumber(250.4, 176, 440)).toBe(250);
    expect(clampNumber(Number.NaN, 176, 440)).toBe(176);
  });

  it('sanitizes persisted partial panel sizes within safe bounds', () => {
    const clean = sanitizePanelSizes({
      watchlistWidth: 999,
      bottomDockHeight: 10,
      gridColPct: 95,
    });

    expect(clean.watchlistWidth).toBe(440);
    expect(clean.bottomDockHeight).toBe(120);
    expect(clean.gridColPct).toBe(80);
    expect(clean.orderTicketWidth).toBe(DEFAULT_PANEL_SIZES.orderTicketWidth);
    expect(clean.inspectorWidth).toBe(DEFAULT_PANEL_SIZES.inspectorWidth);
  });
});
