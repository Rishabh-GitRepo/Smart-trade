export interface PanelSizes {
  watchlistWidth: number;
  orderTicketWidth: number;
  inspectorWidth: number;
  bottomDockHeight: number;
  gridColPct: number;
  gridRowPct: number;
  gridRightRowPct: number;
}

export const DEFAULT_PANEL_SIZES: PanelSizes = {
  watchlistWidth: 224,
  orderTicketWidth: 276,
  inspectorWidth: 320,
  bottomDockHeight: 210,
  gridColPct: 50,
  gridRowPct: 50,
  gridRightRowPct: 50,
};

const STORAGE_KEY = 'tv_panel_layout_sizes_v1';

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function sanitizePanelSizes(partial: Partial<PanelSizes> | null | undefined): PanelSizes {
  return {
    watchlistWidth: clampNumber(
      partial?.watchlistWidth ?? DEFAULT_PANEL_SIZES.watchlistWidth,
      176,
      440,
    ),
    orderTicketWidth: clampNumber(
      partial?.orderTicketWidth ?? DEFAULT_PANEL_SIZES.orderTicketWidth,
      230,
      480,
    ),
    inspectorWidth: clampNumber(
      partial?.inspectorWidth ?? DEFAULT_PANEL_SIZES.inspectorWidth,
      240,
      540,
    ),
    bottomDockHeight: clampNumber(
      partial?.bottomDockHeight ?? DEFAULT_PANEL_SIZES.bottomDockHeight,
      120,
      460,
    ),
    gridColPct: clampNumber(partial?.gridColPct ?? DEFAULT_PANEL_SIZES.gridColPct, 20, 80),
    gridRowPct: clampNumber(partial?.gridRowPct ?? DEFAULT_PANEL_SIZES.gridRowPct, 20, 80),
    gridRightRowPct: clampNumber(
      partial?.gridRightRowPct ?? DEFAULT_PANEL_SIZES.gridRightRowPct,
      20,
      80,
    ),
  };
}

export function loadPanelSizes(): PanelSizes {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PANEL_SIZES;
    return sanitizePanelSizes(JSON.parse(raw) as Partial<PanelSizes>);
  } catch {
    return DEFAULT_PANEL_SIZES;
  }
}

export function savePanelSizes(sizes: PanelSizes): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizePanelSizes(sizes)));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}
