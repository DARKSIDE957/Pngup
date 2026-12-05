import { convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { register, unregister } from "@tauri-apps/plugin-global-shortcut";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { ControlPanel } from "./components/ControlPanel";
import { PhotoOverlay } from "./components/PhotoOverlay";
import type { RectGeometry } from "./hooks/useResize";
import { applyDocumentLanguage } from "./i18n";
import { loadSettings, patchSettings } from "./lib/settings";
import {
  setInteractiveRects,
  setPointerActive,
  type HitRect,
} from "./lib/window";
import {
  BALL_SIZE,
  DEFAULT_SETTINGS,
  EMPTY_STATE_HEIGHT,
  EMPTY_STATE_WIDTH,
  PANEL_HEIGHT,
  PANEL_WIDTH,
  type Language,
  type Theme,
} from "./types/settings";

const DRAG_THRESHOLD = 5;
const EDGE_MARGIN = 12;

function clampPosition(
  x: number,
  y: number,
  width: number,
  height: number,
): { x: number; y: number } {
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - width - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - height - EDGE_MARGIN);
  return {
    x: Math.round(Math.min(maxX, Math.max(EDGE_MARGIN, x))),
    y: Math.round(Math.min(maxY, Math.max(EDGE_MARGIN, y))),
  };
}

function loadImageDimensions(path: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxInitial = 380;
      const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
      if (ratio >= 1) {
        resolve({
          width: maxInitial,
          height: Math.max(96, Math.round(maxInitial / ratio)),
        });
      } else {
        resolve({
          width: Math.max(96, Math.round(maxInitial * ratio)),
          height: maxInitial,
        });
      }
    };
    img.onerror = () =>
      resolve({ width: DEFAULT_SETTINGS.width, height: DEFAULT_SETTINGS.height });
    img.src = convertFileSrc(path);
  });
}

export function App() {
  const { i18n, t } = useTranslation();
  const [ready, setReady] = useState(false);

  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [photoX, setPhotoX] = useState(120);
  const [photoY, setPhotoY] = useState(120);
  const [photoWidth, setPhotoWidth] = useState(DEFAULT_SETTINGS.width);
  const [photoHeight, setPhotoHeight] = useState(DEFAULT_SETTINGS.height);

  const [opacity, setOpacity] = useState(1);
  const [clickThrough, setClickThrough] = useState(false);
  const [resizeLocked, setResizeLocked] = useState(true);
  const [theme, setTheme] = useState<Theme>("dark");
  const [language, setLanguage] = useState<Language>("en");

  const [controlsExpanded, setControlsExpanded] = useState(true);
  const [controlsX, setControlsX] = useState(32);
  const [controlsY, setControlsY] = useState(32);

  const photoRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const controlsPosRef = useRef({ x: 32, y: 32 });

  useEffect(() => {
    controlsPosRef.current = { x: controlsX, y: controlsY };
  }, [controlsX, controlsY]);

  const applyTheme = useCallback((nextTheme: Theme) => {
    document.documentElement.dataset.theme = nextTheme;
  }, []);

  const syncHitRects = useCallback(() => {
    const rects: HitRect[] = [];
    const dpr = window.devicePixelRatio || 1;

    const controlsEl = controlsRef.current;
    if (controlsEl) {
      const r = controlsEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        rects.push({
          x: r.left * dpr,
          y: r.top * dpr,
          width: r.width * dpr,
          height: r.height * dpr,
        });
      }
    }

    const photoInteractive = !photoPath || !clickThrough;
    const photoEl = photoRef.current;
    if (photoInteractive && photoEl) {
      const r = photoEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        // Add extra padding when resize handles are visible so corner edges are effortless to grab.
        const pad = !resizeLocked ? 10 : 0;
        rects.push({
          x: (r.left - pad) * dpr,
          y: (r.top - pad) * dpr,
          width: (r.width + pad * 2) * dpr,
          height: (r.height + pad * 2) * dpr,
        });
      }
    }

    void setInteractiveRects(rects);
  }, [clickThrough, photoPath, resizeLocked]);

  useLayoutEffect(() => {
    if (!ready) return;
    syncHitRects();
  }, [
    ready,
    photoPath,
    photoX,
    photoY,
    photoWidth,
    photoHeight,
    clickThrough,
    resizeLocked,
    controlsExpanded,
    controlsX,
    controlsY,
    syncHitRects,
  ]);

  useEffect(() => {
    if (!ready) return;
    const observer = new ResizeObserver(() => syncHitRects());
    if (controlsRef.current) observer.observe(controlsRef.current);
    if (photoRef.current) observer.observe(photoRef.current);
    window.addEventListener("resize", syncHitRects);
    const timer = window.setTimeout(syncHitRects, 250);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener("resize", syncHitRects);
    };
  }, [ready, controlsExpanded, photoPath, syncHitRects]);

  const pickPhoto = useCallback(async () => {
    void setPointerActive(true);
    let selected: string | string[] | null = null;
    try {
      selected = await open({
        multiple: false,
        filters: [
          {
            name: "Images",
            extensions: ["png", "jpg", "jpeg", "webp", "bmp"],
          },
        ],
      });
    } finally {
      void setPointerActive(false);
    }

    if (!selected || Array.isArray(selected)) return;

    const dims = await loadImageDimensions(selected);
    const centered = clampPosition(
      Math.round((window.innerWidth - dims.width) / 2),
      Math.round((window.innerHeight - dims.height) / 2),
      dims.width,
      dims.height,
    );

    setPhotoPath(selected);
    setPhotoWidth(dims.width);
    setPhotoHeight(dims.height);
    setPhotoX(centered.x);
    setPhotoY(centered.y);
    setResizeLocked(true);

    patchSettings({
      photoPath: selected,
      width: dims.width,
      height: dims.height,
      scale: 1,
      x: centered.x,
      y: centered.y,
      resizeLocked: true,
    });
  }, []);

  const handleOpacityChange = useCallback((value: number) => {
    setOpacity(value);
    patchSettings({ opacity: value });
  }, []);

  const handleToggleResizeLock = useCallback(() => {
    setResizeLocked((current) => {
      const nextLocked = !current;
      patchSettings({ resizeLocked: nextLocked });
      if (!nextLocked) {
        // Ensure the photo can actually be grabbed when unlocking resize.
        setClickThrough(false);
        patchSettings({ clickThrough: false });
      }
      return nextLocked;
    });
  }, []);

  const handleToggleClickThrough = useCallback(() => {
    setClickThrough((current) => {
      const next = !current;
      patchSettings({ clickThrough: next });
      if (next) {
        setResizeLocked(true);
        patchSettings({ resizeLocked: true });
      }
      return next;
    });
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((current) => {
      const next: Theme = current === "dark" ? "light" : "dark";
      applyTheme(next);
      patchSettings({ theme: next });
      return next;
    });
  }, [applyTheme]);

  const handleLanguageChange = useCallback(
    (nextLanguage: Language) => {
      setLanguage(nextLanguage);
      applyDocumentLanguage(nextLanguage);
      void i18n.changeLanguage(nextLanguage);
      patchSettings({ language: nextLanguage });
    },
    [i18n],
  );

  const expandControls = useCallback(() => {
    setControlsExpanded(true);
    const clamped = clampPosition(
      controlsPosRef.current.x,
      controlsPosRef.current.y,
      PANEL_WIDTH,
      PANEL_HEIGHT,
    );
    setControlsX(clamped.x);
    setControlsY(clamped.y);
    patchSettings({
      controlsExpanded: true,
      controlsHidden: false,
      controlsX: clamped.x,
      controlsY: clamped.y,
    });
  }, []);

  const collapseControls = useCallback(() => {
    setControlsExpanded(false);
    const clamped = clampPosition(
      controlsPosRef.current.x,
      controlsPosRef.current.y,
      BALL_SIZE,
      BALL_SIZE,
    );
    setControlsX(clamped.x);
    setControlsY(clamped.y);
    patchSettings({
      controlsExpanded: false,
      controlsHidden: false,
      controlsX: clamped.x,
      controlsY: clamped.y,
    });
  }, []);

  const toggleControlsExpanded = useCallback(() => {
    setControlsExpanded((current) => {
      const next = !current;
      const clamped = clampPosition(
        controlsPosRef.current.x,
        controlsPosRef.current.y,
        next ? PANEL_WIDTH : BALL_SIZE,
        next ? PANEL_HEIGHT : BALL_SIZE,
      );
      setControlsX(clamped.x);
      setControlsY(clamped.y);
      patchSettings({
        controlsExpanded: next,
        controlsHidden: false,
        controlsX: clamped.x,
        controlsY: clamped.y,
      });
      return next;
    });
  }, []);

  const startPanelDrag = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();

      const startClientX = event.clientX;
      const startClientY = event.clientY;
      const originX = controlsPosRef.current.x;
      const originY = controlsPosRef.current.y;
      let lastX = originX;
      let lastY = originY;

      void setPointerActive(true);

      const handleMove = (moveEvent: PointerEvent) => {
        const panelRect = controlsRef.current?.getBoundingClientRect();
        const w = panelRect?.width ?? PANEL_WIDTH;
        const h = panelRect?.height ?? PANEL_HEIGHT;
        const clamped = clampPosition(
          originX + (moveEvent.clientX - startClientX),
          originY + (moveEvent.clientY - startClientY),
          w,
          h,
        );
        lastX = clamped.x;
        lastY = clamped.y;
        setControlsX(clamped.x);
        setControlsY(clamped.y);
      };

      const handleUp = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        void setPointerActive(false);
        patchSettings({ controlsX: lastX, controlsY: lastY });
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    },
    [],
  );

  const handleBallPointerDown = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();

      const startClientX = event.clientX;
      const startClientY = event.clientY;
      const originX = controlsPosRef.current.x;
      const originY = controlsPosRef.current.y;
      let moved = false;
      let lastX = originX;
      let lastY = originY;

      void setPointerActive(true);

      const handleMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startClientX;
        const dy = moveEvent.clientY - startClientY;
        if (!moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
          moved = true;
        }
        if (moved) {
          const clamped = clampPosition(
            originX + dx,
            originY + dy,
            BALL_SIZE,
            BALL_SIZE,
          );
          lastX = clamped.x;
          lastY = clamped.y;
          setControlsX(clamped.x);
          setControlsY(clamped.y);
        }
      };

      const handleUp = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        void setPointerActive(false);
        if (moved) {
          patchSettings({ controlsX: lastX, controlsY: lastY });
        } else {
          expandControls();
        }
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    },
    [expandControls],
  );

  const handlePhotoMove = useCallback((nextX: number, nextY: number) => {
    setPhotoX(nextX);
    setPhotoY(nextY);
  }, []);

  const handlePhotoMoveEnd = useCallback((nextX: number, nextY: number) => {
    patchSettings({ x: nextX, y: nextY });
  }, []);

  const handlePhotoResize = useCallback((rect: RectGeometry) => {
    setPhotoX(rect.x);
    setPhotoY(rect.y);
    setPhotoWidth(rect.width);
    setPhotoHeight(rect.height);
  }, []);

  const handlePhotoResizeEnd = useCallback((rect: RectGeometry) => {
    patchSettings({
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      scale: 1,
    });
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const settings = await loadSettings();
      if (cancelled) return;

      const restoredWidth = Math.round(settings.width * (settings.scale || 1));
      const restoredHeight = Math.round(settings.height * (settings.scale || 1));

      const frameW = settings.photoPath ? restoredWidth : EMPTY_STATE_WIDTH;
      const frameH = settings.photoPath ? restoredHeight : EMPTY_STATE_HEIGHT;
      const initialPhotoPos = clampPosition(
        settings.x ?? Math.round((window.innerWidth - frameW) / 2),
        settings.y ?? Math.round((window.innerHeight - frameH) / 2),
        frameW,
        frameH,
      );

      const expanded = settings.controlsExpanded;
      const ctrlW = expanded ? PANEL_WIDTH : BALL_SIZE;
      const ctrlH = expanded ? PANEL_HEIGHT : BALL_SIZE;
      const initialControlsPos = clampPosition(
        settings.controlsX ?? window.innerWidth - ctrlW - 24,
        settings.controlsY ?? 24,
        ctrlW,
        ctrlH,
      );

      setPhotoPath(settings.photoPath);
      setPhotoWidth(restoredWidth);
      setPhotoHeight(restoredHeight);
      setPhotoX(initialPhotoPos.x);
      setPhotoY(initialPhotoPos.y);
      setOpacity(settings.opacity);
      setClickThrough(settings.clickThrough);
      setResizeLocked(settings.resizeLocked ?? true);
      setTheme(settings.theme);
      setLanguage(settings.language);
      setControlsExpanded(expanded);
      setControlsX(initialControlsPos.x);
      setControlsY(initialControlsPos.y);

      applyTheme(settings.theme);
      applyDocumentLanguage(settings.language);
      void i18n.changeLanguage(settings.language);
      setReady(true);
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, [applyTheme, i18n]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;

    void listen<string>("tray-action", (event) => {
      switch (event.payload) {
        case "pick-photo":
          void pickPhoto();
          break;
        case "toggle-click-through":
          handleToggleClickThrough();
          break;
        case "toggle-theme":
          handleToggleTheme();
          break;
        case "show-controls":
          expandControls();
          break;
        case "show":
          setClickThrough(false);
          patchSettings({ clickThrough: false });
          break;
        default:
          break;
      }
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      unlisten?.();
    };
  }, [
    expandControls,
    handleToggleClickThrough,
    handleToggleTheme,
    pickPhoto,
  ]);

  useEffect(() => {
    async function setupShortcuts() {
      try {
        await register("Control+Shift+H", () => {
          toggleControlsExpanded();
        });
        await register("Control+Shift+O", () => {
          void pickPhoto();
        });
        await register("Control+Shift+P", () => {
          handleToggleClickThrough();
        });
      } catch {
        // Shortcuts may already be registered during hot reload.
      }
    }

    void setupShortcuts();

    return () => {
      void unregister("Control+Shift+H");
      void unregister("Control+Shift+O");
      void unregister("Control+Shift+P");
    };
  }, [handleToggleClickThrough, pickPhoto, toggleControlsExpanded]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.shiftKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "o") {
        event.preventDefault();
        void pickPhoto();
      } else if (key === "t") {
        event.preventDefault();
        handleToggleClickThrough();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleToggleClickThrough, pickPhoto]);

  if (!ready) return null;

  return (
    <div className="overlay-canvas">
      <PhotoOverlay
        photoPath={photoPath}
        x={photoX}
        y={photoY}
        width={photoWidth}
        height={photoHeight}
        opacity={opacity}
        canInteract={!clickThrough}
        resizeLocked={resizeLocked}
        frameRef={photoRef}
        onMove={handlePhotoMove}
        onMoveEnd={handlePhotoMoveEnd}
        onResize={handlePhotoResize}
        onResizeEnd={handlePhotoResizeEnd}
        onPickPhoto={() => void pickPhoto()}
      />

      <div
        ref={controlsRef}
        className={`controls-floating overlay-item ${controlsExpanded ? "is-expanded" : "is-collapsed"}`}
        style={{ left: controlsX, top: controlsY }}
      >
        {controlsExpanded ? (
          <ControlPanel
            hasPhoto={Boolean(photoPath)}
            opacity={opacity}
            clickThrough={clickThrough}
            resizeLocked={resizeLocked}
            theme={theme}
            language={language}
            onOpacityChange={handleOpacityChange}
            onToggleResizeLock={handleToggleResizeLock}
            onToggleClickThrough={handleToggleClickThrough}
            onToggleTheme={handleToggleTheme}
            onLanguageChange={handleLanguageChange}
            onPickPhoto={() => void pickPhoto()}
            onHide={collapseControls}
            onDragStart={startPanelDrag}
          />
        ) : (
          <button
            type="button"
            className="settings-ball"
            title={t("showUi")}
            aria-label={t("showUi")}
            onPointerDown={handleBallPointerDown}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M3 5.5h12M3 9h12M3 12.5h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="6.5" cy="5.5" r="1.4" fill="currentColor" />
              <circle cx="11.5" cy="9" r="1.4" fill="currentColor" />
              <circle cx="7.5" cy="12.5" r="1.4" fill="currentColor" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
