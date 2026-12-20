export interface Point {
  x: number;
  y: number;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
  dpr: number;
  lasso?: Point[];
}

export type ExtensionMessage =
  | { action: 'CAPTURE_AND_SEARCH'; rect: CropRect }
  | { action: 'UPDATE_LENS'; dataUrl: string }
  | { action: 'SEARCH_TEXT'; query: string }
  | { action: 'OPEN_SIDEPANEL' }
  | { action: 'HUD_DOCKED' }
  | { action: 'HUD_SHOW' };
