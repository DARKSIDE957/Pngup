import { useCallback, useRef } from "react";
import { setPointerActive } from "../lib/window";

export type ResizeCorner = "nw" | "ne" | "sw" | "se";

export interface RectGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ResizeState {
  startX: number;
  startY: number;
  startRect: RectGeometry;
  corner: ResizeCorner;
  lastRect: RectGeometry;
}

interface UseResizeOptions {
  x: number;
  y: number;
  width: number;
  height: number;
  minSize?: number;
  maxSize?: number;
  onResize: (rect: RectGeometry) => void;
  onResizeEnd?: (rect: RectGeometry) => void;
}

export function useResize({
  x,
  y,
  width,
  height,
  minSize = 64,
  maxSize = 3000,
  onResize,
  onResizeEnd,
}: UseResizeOptions) {
  const stateRef = useRef<ResizeState | null>(null);

  const clamp = useCallback(
    (value: number) => Math.min(maxSize, Math.max(minSize, value)),
    [maxSize, minSize],
  );

  const onPointerMove = useCallback(
    (event: PointerEvent) => {
      const state = stateRef.current;
      if (!state) return;

      const deltaX = event.clientX - state.startX;
      const deltaY = event.clientY - state.startY;
      const { startRect, corner } = state;
      const aspect = startRect.width / Math.max(1, startRect.height);

      // Use whichever axis moved further proportionally so dragging vertically or horizontally feels natural.
      const signX = corner === "se" || corner === "ne" ? 1 : -1;
      const signY = corner === "se" || corner === "sw" ? 1 : -1;
      const candidateWFromX = startRect.width + signX * deltaX;
      const candidateWFromY = (startRect.height + signY * deltaY) * aspect;
      const rawWidth =
        Math.abs(deltaX) >= Math.abs(deltaY * aspect)
          ? candidateWFromX
          : candidateWFromY;

      let nextWidth = clamp(rawWidth);
      let nextHeight = nextWidth / aspect;

      if (nextHeight > maxSize) {
        nextHeight = maxSize;
        nextWidth = nextHeight * aspect;
      }
      if (nextHeight < minSize) {
        nextHeight = minSize;
        nextWidth = nextHeight * aspect;
      }

      nextWidth = Math.round(nextWidth);
      nextHeight = Math.round(nextHeight);

      let nextX = startRect.x;
      let nextY = startRect.y;

      if (corner === "nw" || corner === "sw") {
        nextX = Math.round(startRect.x + (startRect.width - nextWidth));
      }
      if (corner === "nw" || corner === "ne") {
        nextY = Math.round(startRect.y + (startRect.height - nextHeight));
      }

      const nextRect: RectGeometry = {
        x: nextX,
        y: nextY,
        width: nextWidth,
        height: nextHeight,
      };
      state.lastRect = nextRect;
      onResize(nextRect);
    },
    [clamp, maxSize, minSize, onResize],
  );

  const onPointerUp = useCallback(() => {
    const state = stateRef.current;
    stateRef.current = null;
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    void setPointerActive(false);
    if (state) {
      onResizeEnd?.(state.lastRect);
    }
  }, [onPointerMove, onResizeEnd]);

  const startResize = useCallback(
    (corner: ResizeCorner, event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();

      const startRect: RectGeometry = { x, y, width, height };
      stateRef.current = {
        startX: event.clientX,
        startY: event.clientY,
        startRect,
        corner,
        lastRect: startRect,
      };

      void setPointerActive(true);
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    },
    [height, onPointerMove, onPointerUp, width, x, y],
  );

  return { startResize };
}
