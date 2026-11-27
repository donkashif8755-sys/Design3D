import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Eye,
  EyeOff,
  Italic,
  RotateCcw,
} from 'lucide-react';
import { TextStyle } from '../../types/workspace';
import { resolveLabelStyle } from '../../engine/labelLayout';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { ToggleSwitch } from '../common/ToggleSwitch';

/**
 * Coalesces continuous slider, color, or live text edits into a single undo snapshot
 * captured strictly BEFORE the first mutation in the edit session.
 */
export function useUndoEditSession() {
  const pushHistorySnapshot = useWorkspaceStore((s) => s.pushHistorySnapshot);
  const activeRef = useRef(false);

  const ensureSnapshot = useCallback(() => {
    if (!activeRef.current) {
      pushHistorySnapshot();
      activeRef.current = true;
    }
  }, [pushHistorySnapshot]);

  const endSession = useCallback(() => {
    activeRef.current = false;
  }, []);

  return { ensureSnapshot, endSession };
}

export function resolveTextStyle(
  partial?: Partial<TextStyle> | null,
  fallbackSize?: number
): TextStyle {
  return resolveLabelStyle(partial, fallbackSize);
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const a = Math.max(0, Math.min(1, alpha));
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${a})`;
    }
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${a})`;
    }
  }
  return `rgba(34, 32, 29, ${a})`;
}

interface TextStyleSectionProps {
  value: TextStyle;
  onChange: (patch: Partial<TextStyle>, recordHistory?: boolean) => void;
  showVisibilityToggle?: boolean;
  hasCustomPosition?: boolean;
  onResetPosition?: () => void;
  defaultSizeLabel?: string;
  defaultSizeValue?: number;
  onChangeDefaultSize?: (size: number) => void;
  applyToAllLabel?: string;
  onApplySizeToAll?: () => void;
  rightHeader?: React.ReactNode;
  extraRows?: React.ReactNode;
}

const SIZE_PRESETS = [10, 12, 14, 16, 18, 20, 22, 24, 28, 32];

const inputStyle: React.CSSProperties = {
  background: 'var(--bg-input)',
  color: 'var(--text-primary)',
  border: '1px solid var(--border-subtle)',
  borderRadius: '6px',
  padding: '3px 7px',
  fontSize: '11.5px',
  outline: 'none',
};

const VAlignTopIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3">
    <path d="M2 2h8M6 4v6M4 6l2-2 2 2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const VAlignMiddleIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3">
    <path d="M2 6h8M6 1.5v3M4.5 3L6 4.5 7.5 3M6 10.5v-3M4.5 9L6 7.5 7.5 9" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const VAlignBottomIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3">
    <path d="M2 10h8M6 2v6M4 6l2 2 2-2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * Shared "Text" section in the right sidebar matching Typography (size + alignment)
 * and Fill (color swatch, hex, opacity %, visibility toggle), plus box width,
 * padding/border, background, reset position, and separate node/path default sizing.
 */
export const TextStyleSection: React.FC<TextStyleSectionProps> = ({
  value,
  onChange,
  showVisibilityToggle = true,
  hasCustomPosition = false,
  onResetPosition,
  defaultSizeLabel,
  defaultSizeValue,
  onChangeDefaultSize,
  applyToAllLabel,
  onApplySizeToAll,
  rightHeader,
  extraRows,
}) => {
  const isVisible = value.visible !== false;
  const paddingVal = value.padding ?? 3;
  const showBorder = value.showBorder !== false;
  const isAutoWidth = value.boxWidth == null;
  const widthVal = value.boxWidth ?? 140;
  const textOpacityPct = Math.round((value.colorOpacity ?? 1) * 100);
  const hAlign = value.align ?? 'center';
  const vAlign = value.vAlign ?? 'middle';

  const colorSession = useUndoEditSession();
  const widthSession = useUndoEditSession();
  const bgColorSession = useUndoEditSession();
  const bgOpacitySession = useUndoEditSession();

  const [hexDraft, setHexDraft] = useState(value.color.replace('#', '').toUpperCase());
  useEffect(() => {
    setHexDraft(value.color.replace('#', '').toUpperCase());
  }, [value.color]);

  const commitHex = (raw: string) => {
    const clean = raw.replace(/[^0-9a-fA-F]/g, '').slice(0, 6);
    if (clean.length === 3) {
      const full = `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`;
      onChange({ color: full.toLowerCase() }, true);
    } else if (clean.length === 6) {
      onChange({ color: `#${clean.toLowerCase()}` }, true);
    } else {
      setHexDraft(value.color.replace('#', '').toUpperCase());
    }
  };

  return (
    <div
      className="rounded-[9px] p-2.5 space-y-2.5"
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border-subtle)',
      }}
    >
      <div
        className="flex items-center justify-between pb-1 border-b"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <span
          className="text-[10.5px] font-bold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          Text
        </span>
        <div className="flex items-center gap-2">
          {rightHeader}
          {showVisibilityToggle && (
            <ToggleSwitch
              size="sm"
              checked={isVisible}
              onChange={(checked) => onChange({ visible: checked }, true)}
              label="Show"
            />
          )}
        </div>
      </div>

      {/* Size (number + preset picker + B/I) */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[11px] font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
          Size
        </span>
        <div className="flex items-center gap-1 flex-shrink-0">
          <input
            type="number"
            min={10}
            max={32}
            aria-label="Text font size"
            value={value.size}
            onChange={(e) =>
              onChange(
                { size: Math.max(10, Math.min(32, parseInt(e.target.value, 10) || 12)) },
                true
              )
            }
            title="Font size (10-32 px)"
            className="text-center tabular-nums"
            style={{ ...inputStyle, width: '38px', padding: '3px 4px' }}
          />
          <select
            aria-label="Font size presets"
            value={SIZE_PRESETS.includes(value.size) ? String(value.size) : ''}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              if (Number.isFinite(n)) onChange({ size: n }, true);
            }}
            style={{ ...inputStyle, padding: '3px 4px', width: '44px' }}
            title="Size presets"
          >
            <option value="" disabled>
              px
            </option>
            {SIZE_PRESETS.map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onChange({ bold: !value.bold }, true)}
            title="Bold"
            aria-label="Bold text"
            className="p-1.5 rounded-[6px]"
            style={{
              background: value.bold ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
              border: `1px solid ${value.bold ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
              color: value.bold ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <Bold size={12} />
          </button>
          <button
            type="button"
            onClick={() => onChange({ italic: !value.italic }, true)}
            title="Italic"
            aria-label="Italic text"
            className="p-1.5 rounded-[6px]"
            style={{
              background: value.italic ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
              border: `1px solid ${value.italic ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
              color: value.italic ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <Italic size={12} />
          </button>
        </div>
      </div>

      {/* Alignment (Horizontal Left/Center/Right + Vertical Top/Middle/Bottom) */}
      <div className="space-y-1">
        <span className="block text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          Alignment
        </span>
        <div className="flex items-center justify-between gap-1.5">
          <div
            className="flex items-center rounded-[7px] p-0.5 flex-1 justify-between"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}
          >
            {(
              [
                ['left', <AlignLeft key="l" size={12} />, 'Align left'],
                ['center', <AlignCenter key="c" size={12} />, 'Align center'],
                ['right', <AlignRight key="r" size={12} />, 'Align right'],
              ] as const
            ).map(([id, icon, label]) => {
              const active = hAlign === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChange({ align: id }, true)}
                  title={label}
                  aria-label={label}
                  className="flex-1 flex items-center justify-center py-1 rounded-[5px]"
                  style={{
                    background: active ? 'var(--bg-pill-active)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  {icon}
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center rounded-[7px] p-0.5 flex-1 justify-between"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}
          >
            {(
              [
                ['top', <VAlignTopIcon key="t" />, 'Align top'],
                ['middle', <VAlignMiddleIcon key="m" />, 'Align middle'],
                ['bottom', <VAlignBottomIcon key="b" />, 'Align bottom'],
              ] as const
            ).map(([id, icon, label]) => {
              const active = vAlign === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChange({ vAlign: id }, true)}
                  title={label}
                  aria-label={label}
                  className="flex-1 flex items-center justify-center py-1 rounded-[5px]"
                  style={{
                    background: active ? 'var(--bg-pill-active)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  {icon}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Fill (Color swatch + Hex input + Opacity % + Visibility eye) */}
      <div className="space-y-1">
        <span className="block text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          Fill
        </span>
        <div className="flex items-center gap-1.5">
          <div
            className="flex items-center gap-1.5 px-1.5 py-0.5 rounded-[6px] flex-1 min-w-0"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}
          >
            <input
              type="color"
              value={value.color}
              onChange={(e) => {
                colorSession.ensureSnapshot();
                onChange({ color: e.target.value }, false);
              }}
              onBlur={colorSession.endSession}
              title="Text color"
              aria-label="Text fill color"
              className="w-5 h-5 bg-transparent border-0 cursor-pointer p-0 flex-shrink-0"
            />
            <input
              type="text"
              value={hexDraft}
              onChange={(e) => setHexDraft(e.target.value.toUpperCase())}
              onBlur={() => commitHex(hexDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitHex(hexDraft);
              }}
              maxLength={7}
              aria-label="Text hex color"
              className="w-full min-w-0 bg-transparent text-[11px] font-mono outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
          <div
            className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-[6px] flex-shrink-0"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}
          >
            <input
              type="number"
              min={0}
              max={100}
              aria-label="Text fill opacity percentage"
              value={textOpacityPct}
              onChange={(e) =>
                onChange(
                  {
                    colorOpacity: Math.max(
                      0,
                      Math.min(100, parseInt(e.target.value, 10) || 0)
                    ) / 100,
                  },
                  true
                )
              }
              className="w-8 bg-transparent text-[11px] text-right outline-none tabular-nums"
              style={{ color: 'var(--text-primary)' }}
            />
            <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
              %
            </span>
          </div>
          {showVisibilityToggle && (
            <button
              type="button"
              onClick={() => onChange({ visible: !isVisible }, true)}
              title={isVisible ? 'Hide label' : 'Show label'}
              aria-label={isVisible ? 'Hide label' : 'Show label'}
              className="p-1.5 rounded-[6px] flex-shrink-0"
              style={{
                background: 'var(--bg-pill)',
                border: '1px solid var(--border-subtle)',
                color: isVisible ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              {isVisible ? <Eye size={12} /> : <EyeOff size={12} />}
            </button>
          )}
        </div>
      </div>

      {/* Box Width (Auto/Fixed button stays pinned in-place on the right; Fixed row opens below) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="text-[11px] font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
            Box Width
          </span>
          <button
            type="button"
            aria-label={isAutoWidth ? 'Switch Box Width to Fixed' : 'Switch Box Width to Auto'}
            onClick={() =>
              onChange({ boxWidth: isAutoWidth ? 140 : null }, true)
            }
            className="px-2 py-0.5 min-w-[48px] text-center rounded text-[10px] font-bold flex-shrink-0"
            style={{
              background: isAutoWidth ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
              border: `1px solid ${isAutoWidth ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
              color: isAutoWidth ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            {isAutoWidth ? 'Auto' : 'Fixed'}
          </button>
        </div>
        {!isAutoWidth && (
          <div className="flex items-center gap-2 min-w-0">
            <input
              type="range"
              min={60}
              max={360}
              step={4}
              aria-label="Box width slider"
              value={widthVal}
              onChange={(e) => {
                widthSession.ensureSnapshot();
                onChange({ boxWidth: parseInt(e.target.value, 10) || 140 }, false);
              }}
              onPointerUp={widthSession.endSession}
              onKeyUp={widthSession.endSession}
              onBlur={widthSession.endSession}
              className="flex-1 min-w-0"
            />
            <div
              className="flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] flex-shrink-0"
              style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}
            >
              <input
                type="number"
                min={60}
                max={360}
                aria-label="Box width pixels"
                value={widthVal}
                onChange={(e) =>
                  onChange(
                    { boxWidth: Math.max(60, Math.min(360, parseInt(e.target.value, 10) || 140)) },
                    true
                  )
                }
                className="w-9 bg-transparent text-[11px] text-right outline-none tabular-nums"
                style={{ color: 'var(--text-primary)' }}
              />
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                px
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Label Padding */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[11px] font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
          Padding
        </span>
        <div
          className="flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] flex-shrink-0"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}
        >
          <input
            type="number"
            min={1}
            max={16}
            aria-label="Label padding"
            value={paddingVal}
            onChange={(e) =>
              onChange(
                { padding: Math.max(1, Math.min(16, parseInt(e.target.value, 10) || 3)) },
                true
              )
            }
            title="Padding (px)"
            className="w-7 bg-transparent text-[11px] text-right outline-none tabular-nums"
            style={{ color: 'var(--text-primary)' }}
          />
          <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
            px
          </span>
        </div>
      </div>

      {/* Label Box Border */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[11px] font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
          Box Border
        </span>
        <button
          type="button"
          aria-label="Toggle label border"
          onClick={() => onChange({ showBorder: !showBorder }, true)}
          className="px-2 py-0.5 rounded-[6px] text-[10.5px] font-bold whitespace-nowrap flex-shrink-0"
          style={{
            background: showBorder ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
            border: `1px solid ${showBorder ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
            color: showBorder ? 'var(--text-primary)' : 'var(--text-muted)',
          }}
        >
          {showBorder ? 'Border On' : 'Border Off'}
        </button>
      </div>

      {/* Background Color & Opacity */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[11px] font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
          Background
        </span>
        <div className="flex items-center justify-end gap-1.5 flex-1 min-w-0">
          <input
            type="color"
            value={value.bgColor}
            onChange={(e) => {
              bgColorSession.ensureSnapshot();
              onChange({ bgColor: e.target.value }, false);
            }}
            onBlur={bgColorSession.endSession}
            title="Background color"
            aria-label="Label background color"
            className="w-6 h-6 bg-transparent border-0 cursor-pointer p-0 flex-shrink-0"
          />
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            aria-label="Label background opacity"
            value={value.bgOpacity}
            onChange={(e) => {
              bgOpacitySession.ensureSnapshot();
              onChange({ bgOpacity: parseFloat(e.target.value) }, false);
            }}
            onPointerUp={bgOpacitySession.endSession}
            onKeyUp={bgOpacitySession.endSession}
            onBlur={bgOpacitySession.endSession}
            title="Background opacity"
            className="flex-1 min-w-0 max-w-[92px]"
          />
          <span
            className="text-[10.5px] w-8 text-right tabular-nums flex-shrink-0"
            style={{ color: 'var(--text-muted)' }}
          >
            {Math.round(value.bgOpacity * 100)}%
          </span>
        </div>
      </div>

      {extraRows}

      {onResetPosition && (
        <button
          type="button"
          onClick={onResetPosition}
          disabled={!hasCustomPosition}
          className="w-full flex items-center justify-center gap-1.5 py-1 rounded-[7px] text-[11px] font-semibold disabled:opacity-40"
          style={{
            background: 'var(--bg-pill)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <RotateCcw size={11} /> Reset position
        </button>
      )}

      {defaultSizeValue !== undefined && onChangeDefaultSize && onApplySizeToAll && (
        <div
          className="pt-1.5 border-t space-y-1.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              {defaultSizeLabel ?? 'Default Size'} ({defaultSizeValue}px)
            </span>
            <input
              type="number"
              min={10}
              max={32}
              aria-label={defaultSizeLabel ?? 'Default label size'}
              value={defaultSizeValue}
              onChange={(e) =>
                onChangeDefaultSize(
                  Math.max(10, Math.min(32, parseInt(e.target.value, 10) || 12))
                )
              }
              style={{ ...inputStyle, width: '48px' }}
            />
          </div>
          <button
            type="button"
            onClick={onApplySizeToAll}
            className="w-full py-1.5 rounded-[7px] text-[11px] font-bold hover:opacity-90"
            style={{
              background: 'var(--bg-accent-soft)',
              border: '1px solid var(--border-accent)',
              color: 'var(--accent-secondary)',
            }}
          >
            {applyToAllLabel ?? `Apply ${value.size}px to all`}
          </button>
        </div>
      )}
    </div>
  );
};
