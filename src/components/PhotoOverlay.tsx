import { convertFileSrc } from "@tauri-apps/api/core";
import { useCallback, useRef, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { useResize, type RectGeometry } from "../hooks/useResize";
import { setPointerActive } from "../lib/window";

interface PhotoOverlayProps {
  photoPath: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  canInteract: boolean;
  resizeLocked: boolean;
  frameRef: RefObject<HTMLDivElement | null>;
  onMove: (x: number, y: number) => void;
  onMoveEnd: (x: number, y: number) => void;
  onResize: (rect: RectGeometry) => void;
  onResizeEnd: (rect: RectGeometry) => void;
  onPickPhoto: () => void;
}

export function PhotoOverlay({
  photoPath,
  x,
  y,
  width,
  height,
  opacity,
  canInteract,
  resizeLocked,
  frameRef,
  onMove,
  onMoveEnd,
  onResize,
  onResizeEnd,
  onPickPhoto,
}: PhotoOverlayProps) {
  const { t } = useTranslation();
  const dragRef = useRef<{
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    lastX: number;
    lastY: number;
  } | null>(null);

  const { startResize } = useResize({
    x,
    y,
    width,
    height,
    onResize,
    onResizeEnd,
  });

  const startDrag = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      if ((event.target as HTMLElement).closest(".resize-handle, button")) return;

      event.preventDefault();
      dragRef.current = {
        startClientX: event.clientX,
        startClientY: event.clientY,
        originX: x,
        originY: y,
        lastX: x,
        lastY: y,
      };
      void setPointerActive(true);

      const handleMove = (moveEvent: PointerEvent) => {
        const drag = dragRef.current;
        if (!drag) return;
        const nextX = Math.round(drag.originX + (moveEvent.clientX - drag.startClientX));
        const nextY = Math.round(drag.originY + (moveEvent.clientY - drag.startClientY));
        drag.lastX = nextX;
        drag.lastY = nextY;
        onMove(nextX, nextY);
      };

      const handleUp = () => {
        const drag = dragRef.current;
        dragRef.current = null;
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        void setPointerActive(false);
        if (drag) {
          onMoveEnd(drag.lastX, drag.lastY);
        }
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    },
    [onMove, onMoveEnd, x, y],
  );

  if (!photoPath) {
    return (
      <div
        ref={frameRef}
        className="empty-card overlay-item"
        style={{ left: x, top: y }}
        onPointerDown={startDrag}
      >
        <h1>{t("noPhotoTitle")}</h1>
        <p>{t("noPhotoBody")}</p>
        <button className="primary" type="button" onClick={onPickPhoto}>
          {t("pickPhoto")}
        </button>
      </div>
    );
  }

  const showResizeHandles = canInteract && !resizeLocked;

  return (
    <div
      ref={frameRef}
      className={`photo-frame overlay-item ${canInteract ? "is-draggable" : "is-passthrough"} ${showResizeHandles ? "is-resizing" : ""}`}
      style={{ left: x, top: y, width, height }}
    >
      <img
        className="photo-image"
        src={convertFileSrc(photoPath)}
        alt=""
        style={{ opacity }}
        draggable={false}
      />

      {canInteract && (
        <div className="photo-hit-layer" onPointerDown={startDrag} />
      )}

      {showResizeHandles && (
        <>
          <button
            type="button"
            className="resize-handle nw"
            aria-label="Resize top left"
            onPointerDown={(event) => startResize("nw", event)}
          />
          <button
            type="button"
            className="resize-handle ne"
            aria-label="Resize top right"
            onPointerDown={(event) => startResize("ne", event)}
          />
          <button
            type="button"
            className="resize-handle sw"
            aria-label="Resize bottom left"
            onPointerDown={(event) => startResize("sw", event)}
          />
          <button
            type="button"
            className="resize-handle se"
            aria-label="Resize bottom right"
            onPointerDown={(event) => startResize("se", event)}
          />
        </>
      )}
    </div>
  );
}
