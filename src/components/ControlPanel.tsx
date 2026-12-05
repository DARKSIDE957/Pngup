import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { setPointerActive } from "../lib/window";
import type { Language, Theme } from "../types/settings";

const LANGUAGES: Array<{ code: Language; label: string }> = [
  { code: "en", label: "English" },
  { code: "ar", label: "العربية" },
  { code: "es", label: "Español" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
  { code: "ru", label: "Русский" },
];

interface ControlPanelProps {
  hasPhoto: boolean;
  opacity: number;
  clickThrough: boolean;
  resizeLocked: boolean;
  theme: Theme;
  language: Language;
  onOpacityChange: (value: number) => void;
  onToggleResizeLock: () => void;
  onToggleClickThrough: () => void;
  onToggleTheme: () => void;
  onLanguageChange: (language: Language) => void;
  onPickPhoto: () => void;
  onHide: () => void;
  onDragStart: (event: React.PointerEvent<HTMLElement>) => void;
}

function ResizeCornersIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
      <path d="M2.5 5.5v-3h3M12.5 5.5v-3h-3M2.5 9.5v3h3M12.5 9.5v3h-3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
      <rect x="3" y="6.8" width="9" height="6.2" rx="1.5" stroke="currentColor" strokeWidth="1.35" />
      <path d="M5 6.8V5a2.5 2.5 0 0 1 5 0v1.8" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}

export function ControlPanel({
  hasPhoto,
  opacity,
  clickThrough,
  resizeLocked,
  theme,
  language,
  onOpacityChange,
  onToggleResizeLock,
  onToggleClickThrough,
  onToggleTheme,
  onLanguageChange,
  onPickPhoto,
  onHide,
  onDragStart,
}: ControlPanelProps) {
  const { t } = useTranslation();
  const opacityPct = Math.round(opacity * 100);

  return (
    <div className="control-panel">
      <div
        className="panel-header"
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest(".panel-icon-btn")) return;
          onDragStart(event);
        }}
      >
        <span className="panel-grip" title={t("dragPanel")} aria-hidden="true">
          <span className="grip-bars" />
        </span>

        <div className="panel-brand">
          <span className="panel-title">{t("appName")}</span>
        </div>

        <div className="panel-header-actions">
          <button
            type="button"
            className="panel-icon-btn"
            onClick={(event) => {
              event.stopPropagation();
              onHide();
            }}
            title={t("hideUi")}
            aria-label={t("hideUi")}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M3.5 7h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      <button className="panel-cta" type="button" onClick={onPickPhoto}>
        <span>{t("pickPhoto")}</span>
      </button>

      <button
        type="button"
        className={`panel-resize-btn ${!resizeLocked ? "is-active" : ""}`}
        disabled={!hasPhoto}
        onClick={onToggleResizeLock}
        title={resizeLocked ? t("resizePhotoHint") : t("lockSizeHint")}
      >
        {resizeLocked ? <ResizeCornersIcon /> : <LockIcon />}
        <span>{resizeLocked ? t("resizePhoto") : t("lockSize")}</span>
      </button>

      <div className="panel-sliders">
        <label className="panel-slider">
          <div className="panel-slider-head">
            <span>{t("opacity")}</span>
            <span className="panel-slider-value">{opacityPct}%</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={1}
            step={0.01}
            value={opacity}
            style={{ "--range-progress": `${((opacity - 0.2) / 0.8) * 100}%` } as CSSProperties}
            onChange={(event) => onOpacityChange(Number(event.currentTarget.value))}
          />
        </label>
      </div>

      <label
        className={`panel-toggle ${clickThrough ? "is-on" : ""}`}
        title={clickThrough ? t("passClicksOnHint") : t("passClicksOffHint")}
      >
        <span className="panel-toggle-copy">
          <strong>{clickThrough ? t("passClicksOn") : t("passClicksOff")}</strong>
        </span>
        <input
          type="checkbox"
          checked={clickThrough}
          onChange={onToggleClickThrough}
          aria-label={t("passClicksOff")}
        />
        <span className="panel-switch" aria-hidden="true" />
      </label>

      <div className="panel-footer">
        <button
          type="button"
          className="panel-theme-btn"
          onClick={onToggleTheme}
          title={theme === "dark" ? t("themeLight") : t("themeDark")}
        >
          {theme === "dark" ? (
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
              <circle cx="7.5" cy="7.5" r="3.2" stroke="currentColor" strokeWidth="1.3" />
              <path
                d="M7.5 1.4v1.4M7.5 12.2v1.4M1.4 7.5h1.4M12.2 7.5h1.4M3 3l1 1M11 11l1 1M12 3l-1 1M3 12l-1 1"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
              <path
                d="M7.8 2.2a5.2 5.2 0 1 0 5.6 5.6A4.2 4.2 0 0 1 7.8 2.2Z"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </button>

        <select
          className="panel-select"
          value={language}
          onFocus={() => void setPointerActive(true)}
          onBlur={() => void setPointerActive(false)}
          onChange={(event) => {
            onLanguageChange(event.currentTarget.value as Language);
            event.currentTarget.blur();
          }}
          aria-label={t("language")}
        >
          {LANGUAGES.map((item) => (
            <option key={item.code} value={item.code}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
