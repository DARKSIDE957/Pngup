export type Theme = "dark" | "light";

export type Language = "en" | "ar" | "es" | "fr" | "de" | "ru";

export interface OverlaySettings {
  photoPath: string | null;
  width: number;
  height: number;
  x: number | null;
  y: number | null;
  opacity: number;
  scale: number;
  clickThrough: boolean;
  resizeLocked: boolean;
  theme: Theme;
  language: Language;
  controlsX: number | null;
  controlsY: number | null;
  controlsExpanded: boolean;
  controlsHidden: boolean;
}

export const DEFAULT_SETTINGS: OverlaySettings = {
  photoPath: null,
  width: 360,
  height: 360,
  x: null,
  y: null,
  opacity: 1,
  scale: 1,
  clickThrough: false,
  resizeLocked: true,
  theme: "dark",
  language: "en",
  controlsX: null,
  controlsY: null,
  controlsExpanded: true,
  controlsHidden: false,
};

export const EMPTY_STATE_WIDTH = 280;
export const EMPTY_STATE_HEIGHT = 216;

export const BALL_SIZE = 46;
export const PANEL_WIDTH = 292;
export const PANEL_HEIGHT = 332;
