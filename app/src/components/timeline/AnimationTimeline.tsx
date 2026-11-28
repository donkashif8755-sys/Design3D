import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Film,
  GripVertical,
  ListOrdered,
  OctagonX,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  Square,
  Wand2,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { InlineTextEditor } from '../common/InlineTextEditor';
import { getEffectiveFlowDelay, getOrderedSceneTrackRefs } from '../../engine/pathGeometry';
import { TimelineFlowPattern } from '../../types/workspace';

const TimelineTimeDisplay: React.FC = () => {
  const currentTime = useWorkspaceStore((s) => s.currentTime);
  const timelineDuration = useWorkspaceStore((s) => s.timelineDuration);
  return (
    <span
      className="text-[11px] font-semibold tabular-nums whitespace-nowrap"
      style={{ color: 'var(--text-secondary)' }}
    >
      {currentTime.toFixed(1)}s / {timelineDuration.toFixed(0)}s
    </span>
  );
};

const TimelineScrubber: React.FC = () => {
  const currentTime = useWorkspaceStore((s) => s.currentTime);
  const timelineDuration = useWorkspaceStore((s) => s.timelineDuration);
  const setCurrentTime = useWorkspaceStore((s) => s.setCurrentTime);
  return (
    <div className="relative flex items-center w-full">
      <input
        type="range"
        min={0}
        max={timelineDuration}
        step={0.05}
        value={currentTime}
        onChange={(e) => setCurrentTime(parseFloat(e.target.value))}
        className="w-full h-1.5 cursor-pointer"
        aria-label="Timeline playhead"
      />
    </div>
  );
};

const TimelinePlayheadLine: React.FC = () => {
  const currentTime = useWorkspaceStore((s) => s.currentTime);
  const timelineDuration = useWorkspaceStore((s) => s.timelineDuration);
  const pct = Math.max(0, Math.min(100, (currentTime / Math.max(0.1, timelineDuration)) * 100));
  return (
    <div
      data-testid="timeline-playhead-line"
      className="pointer-events-none absolute top-0 bottom-0 w-[2px] z-20"
      style={{
        left: `${pct}%`,
        background: 'var(--accent-primary)',
        boxShadow: '0 0 8px var(--accent-primary)',
      }}
    />
  );
};

interface SequencerTrack {
  trackKey: string;
  connId: string;
  connLabel: string;
  role: 'request' | 'response' | 'extra';
  flowId: string;
  prefix: string;
  flowName: string;
  color: string;
  delay: number;
  duration: number;
  speed: number;
  afterRequest?: boolean;
}

type ClipDragMode = 'move' | 'trim-start' | 'trim-end';

interface ActiveClipDrag {
  key: string;
  flowName: string;
  mode: ClipDragMode;
  delay: number;
  effDur: number;
}

function computeClipTimingPatch(
  mode: ClipDragMode,
  origDelay: number,
  origEffDur: number,
  speedFactor: number,
  deltaSec: number
): {
  patch: Partial<{ delay: number; duration: number }>;
  nextDelay: number;
  nextEffDur: number;
} {
  const origEnd = origDelay + origEffDur;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  const toFlowDuration = (targetEff: number) =>
    Math.max(0.2, Math.round(targetEff * speedFactor * 100) / 100);

  if (mode === 'move') {
    const nextDelay = Math.max(0, Math.min(120 - origEffDur, round1(origDelay + deltaSec)));
    return {
      patch: { delay: nextDelay },
      nextDelay,
      nextEffDur: origEffDur,
    };
  }

  if (mode === 'trim-end') {
    const nextEffDur = Math.max(0.4, Math.min(120 - origDelay, round1(origEffDur + deltaSec)));
    return {
      patch: { duration: toFlowDuration(nextEffDur) },
      nextDelay: origDelay,
      nextEffDur,
    };
  }

  // 'trim-start': shift start time and time period while keeping end point fixed
  const nextDelay = Math.max(0, Math.min(round1(origEnd - 0.4), round1(origDelay + deltaSec)));
  const nextEffDur = Math.max(0.4, round1(origEnd - nextDelay));
  return {
    patch: { delay: nextDelay, duration: toFlowDuration(nextEffDur) },
    nextDelay,
    nextEffDur,
  };
}

/**
 * Full-width Video-Editor NLE Timeline Sequencer Dock:
 * - Resizable dock height & collapsible transport bar
 * - Calibrated time ruler & isolated 60fps playhead indicator
 * - Split track headers + clip bars with draggable start/end period trim handles and offset body drag
 */
export const AnimationTimeline: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [dockHeight, setDockHeight] = useState(172);
  const [activeClipDrag, setActiveClipDrag] = useState<ActiveClipDrag | null>(null);
  const [dragTrackKey, setDragTrackKey] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ key: string; placement: 'before' | 'after' } | null>(
    null
  );
  const [patternMenuOpen, setPatternMenuOpen] = useState(false);
  const patternMenuRef = useRef<HTMLDivElement>(null);
  const tracksLaneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!patternMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (patternMenuRef.current && !patternMenuRef.current.contains(e.target as Node)) {
        setPatternMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPatternMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [patternMenuOpen]);

  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const selectedConnectionId = useWorkspaceStore((s) => s.selectedConnectionId);
  const selectConnection = useWorkspaceStore((s) => s.selectConnection);
  const renamingTarget = useWorkspaceStore((s) => s.renamingTarget);
  const setRenamingTarget = useWorkspaceStore((s) => s.setRenamingTarget);
  const renamePathTitle = useWorkspaceStore((s) => s.renamePathTitle);
  const updateConnectionFlow = useWorkspaceStore((s) => s.updateConnectionFlow);
  const reorderTimelineTracks = useWorkspaceStore((s) => s.reorderTimelineTracks);
  const applyTimelinePattern = useWorkspaceStore((s) => s.applyTimelinePattern);
  const pushHistorySnapshot = useWorkspaceStore((s) => s.pushHistorySnapshot);

  const playbackState = useWorkspaceStore((s) => s.playbackState);
  const timelineDuration = useWorkspaceStore((s) => s.timelineDuration);
  const speedMultiplier = useWorkspaceStore((s) => s.speedMultiplier);
  const loopPlayback = useWorkspaceStore((s) => s.loopPlayback);

  const play = useWorkspaceStore((s) => s.play);
  const pause = useWorkspaceStore((s) => s.pause);
  const stop = useWorkspaceStore((s) => s.stop);
  const resetTimeline = useWorkspaceStore((s) => s.resetTimeline);
  const setSpeedMultiplier = useWorkspaceStore((s) => s.setSpeedMultiplier);
  const setTimelineDuration = useWorkspaceStore((s) => s.setTimelineDuration);
  const setLoopPlayback = useWorkspaceStore((s) => s.setLoopPlayback);
  const addStopMarker = useWorkspaceStore((s) => s.addStopMarker);
  const removeStopMarker = useWorkspaceStore((s) => s.removeStopMarker);
  const stopMarkers: number[] = activeScene.stopMarkers ?? [];

  const tracks = useMemo<SequencerTrack[]>(() => {
    return getOrderedSceneTrackRefs(activeScene).map(({ key, connId, connLabel, role, flow, conn }) => {
      const titleTxt = conn.titleSettings?.text?.trim();
      const flowName =
        role === 'request' && titleTxt && titleTxt !== 'Payload' && titleTxt === conn.request.payloadLabel
          ? titleTxt
          : flow.name;
      const prefix =
        role === 'request'
          ? flow.httpMethod ?? 'REQ'
          : role === 'response'
          ? flow.statusLabel ?? 'RES'
          : 'FX';
      return {
        trackKey: key,
        connId,
        connLabel,
        role,
        flowId: flow.id,
        prefix,
        flowName,
        color: flow.packetColor,
        delay: role === 'response' ? getEffectiveFlowDelay(conn, flow) : flow.delay,
        duration: flow.duration,
        speed: flow.speed,
        afterRequest: role === 'response' ? Boolean(conn.animateResponseAfterRequest) : false,
      };
    });
  }, [activeScene]);

  const rulerTicks = useMemo(() => {
    const dur = Math.max(1, timelineDuration);
    const step = dur <= 8 ? 1 : dur <= 20 ? 2 : dur <= 60 ? 5 : 15;
    const list: number[] = [];
    for (let t = 0; t <= dur; t += step) {
      list.push(t);
    }
    if (list[list.length - 1] !== dur) list.push(dur);
    return list;
  }, [timelineDuration]);

  const startResizeDock = (e: React.PointerEvent) => {
    if (collapsed) return;
    e.preventDefault();
    const startY = e.clientY;
    const startH = dockHeight;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: PointerEvent) => {
      setDockHeight(Math.max(120, Math.min(340, startH + (startY - ev.clientY))));
    };
    const onUp = () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startClipInteraction = (
    tr: SequencerTrack,
    mode: ClipDragMode,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    selectConnection(tr.connId);

    const laneEl = tracksLaneRef.current;
    if (!laneEl) return;
    const laneWidth = Math.max(120, laneEl.clientWidth);
    const startX = e.clientX;
    const startTimelineDuration = Math.max(1, timelineDuration);
    const speedFactor = Math.max(0.15, tr.speed * 0.5);
    const origDelay = tr.delay;
    const origEffDur = Math.max(0.4, tr.duration / speedFactor);
    const clipKey = `${tr.connId}_${tr.role}_${tr.flowId}`;
    let dragging = false;

    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = mode === 'move' ? 'grabbing' : 'ew-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!dragging && Math.abs(dx) > 3) {
        dragging = true;
        pushHistorySnapshot();
      }
      if (!dragging) return;
      const deltaSec = (dx / laneWidth) * startTimelineDuration;
      const { patch, nextDelay, nextEffDur } = computeClipTimingPatch(
        mode,
        origDelay,
        origEffDur,
        speedFactor,
        deltaSec
      );
      setActiveClipDrag({
        key: clipKey,
        flowName: tr.flowName,
        mode,
        delay: nextDelay,
        effDur: nextEffDur,
      });
      updateConnectionFlow(tr.connId, tr.role, tr.flowId, patch, false);
    };

    const onUp = () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setActiveClipDrag(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleTrimKeyDown = (
    tr: SequencerTrack,
    mode: 'trim-start' | 'trim-end',
    e: React.KeyboardEvent<HTMLDivElement>
  ) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? 0.5 : 0.1;
    const deltaSec = e.key === 'ArrowRight' ? step : -step;
    const speedFactor = Math.max(0.15, tr.speed * 0.5);
    const origEffDur = Math.max(0.4, tr.duration / speedFactor);
    const { patch } = computeClipTimingPatch(mode, tr.delay, origEffDur, speedFactor, deltaSec);
    updateConnectionFlow(tr.connId, tr.role, tr.flowId, patch, true);
  };

  return (
    <section
      aria-label="Timeline Sequencer"
      className="relative flex-shrink-0 flex flex-col border-t"
      style={{
        height: collapsed ? 'auto' : `${dockHeight}px`,
        background: 'var(--bg-header)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Top Vertical Resize Divider */}
      {!collapsed && (
        <div
          onPointerDown={startResizeDock}
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize timeline height"
          title="Drag to resize timeline dock height"
          className="absolute left-0 right-0 -top-1 h-2 z-30 cursor-row-resize hover:bg-purple-500/40 transition-colors"
        />
      )}

      {/* NLE Transport Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b flex-shrink-0"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-sidebar)' }}
      >
        <div className="flex items-center gap-1.5">
          <span
            className="inline-flex items-center gap-1 text-[10.5px] font-extrabold uppercase tracking-wider mr-1"
            style={{ color: 'var(--text-muted)' }}
          >
            <Film size={12} style={{ color: 'var(--accent-secondary)' }} />
            TIMELINE
          </span>

          {playbackState === 'playing' ? (
            <button
              onClick={pause}
              className="tactile-btn flex items-center gap-1 px-2.5 py-0.5 rounded-[7px] text-[11.5px] font-bold"
              style={{ background: 'var(--bg-pill-active)', color: 'var(--text-primary)' }}
              title="Pause (Shift+Space)"
            >
              <Pause size={12} /> Pause
            </button>
          ) : (
            <button
              onClick={play}
              className="tactile-btn flex items-center gap-1 px-2.5 py-0.5 rounded-[7px] text-[11.5px] font-bold"
              style={{ background: 'var(--bg-accent-soft)', color: 'var(--accent-secondary)' }}
              title="Play (Shift+Space)"
            >
              <Play size={12} /> Play
            </button>
          )}

          <button
            onClick={stop}
            className="p-1.5 rounded-[7px]"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            title="Stop"
            aria-label="Stop"
          >
            <Square size={11} />
          </button>

          <button
            onClick={resetTimeline}
            className="p-1.5 rounded-[7px]"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            title="Reset Playhead"
            aria-label="Reset Playhead"
          >
            <RotateCcw size={11} />
          </button>

          {/* Toggle Temporary Stop Marker at current playhead (or clear/place) */}
          <button
            type="button"
            onClick={() => {
              const t = Math.round(useWorkspaceStore.getState().currentTime * 10) / 10;
              const existing = stopMarkers.find((m) => Math.abs(m - t) <= 0.15);
              if (existing !== undefined) {
                removeStopMarker(existing);
              } else {
                addStopMarker(t >= 0.1 ? t : Math.min(timelineDuration, 1.0));
              }
            }}
            className="flex items-center gap-1 px-1.5 py-1 rounded-[7px] text-[10px] font-bold"
            style={{
              background: stopMarkers.length > 0 ? 'rgba(249, 115, 22, 0.14)' : 'var(--bg-pill)',
              border: `1px solid ${stopMarkers.length > 0 ? 'rgba(249, 115, 22, 0.45)' : 'var(--border-subtle)'}`,
              color: stopMarkers.length > 0 ? '#fb923c' : 'var(--text-muted)',
            }}
            title="Toggle Temporary Stop dashed marker at playhead (also double-click ruler)"
            aria-label="Add temporary stop marker"
          >
            <OctagonX size={11} />
            <span>Stop Here</span>
          </button>

          {/* One-click Staircase Flow & Timeline Flow Pattern Switcher */}
          <button
            type="button"
            disabled={tracks.length === 0}
            onClick={() => applyTimelinePattern('staircase')}
            className="flex items-center gap-1 px-2 py-1 rounded-[7px] text-[10px] font-bold disabled:opacity-40"
            style={{
              background: 'var(--bg-accent-soft)',
              border: '1px solid var(--border-accent)',
              color: 'var(--accent-secondary)',
            }}
            title="Staircase Flow: cascade all timeline tracks smoothly step by step"
            aria-label="Apply Staircase Flow"
          >
            <ListOrdered size={11} />
            <span>Staircase</span>
          </button>

          <div ref={patternMenuRef} className="relative">
            <button
              type="button"
              disabled={tracks.length === 0}
              onClick={() => setPatternMenuOpen(!patternMenuOpen)}
              className="flex items-center gap-1 px-1.5 py-1 rounded-[7px] text-[10px] font-bold disabled:opacity-40"
              style={{
                background: patternMenuOpen ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              title="Arrange timeline tracks using Design System flow presets"
              aria-label="Timeline flow presets"
            >
              <Wand2 size={10} />
              <span>Patterns</span>
              <ChevronDown size={10} />
            </button>
            {patternMenuOpen && (
              <div
                role="menu"
                aria-label="Timeline flow presets menu"
                className="absolute left-0 bottom-full mb-1.5 w-52 rounded-[9px] p-1.5 z-50 space-y-0.5"
                style={{
                  background: 'var(--bg-panel)',
                  border: '1.5px solid var(--border-strong)',
                  boxShadow: 'var(--shadow-panel)',
                }}
              >
                {(
                  [
                    ['staircase', 'Staircase Flow', '0.45s cascading step stagger'],
                    ['waterfall', 'Sequential Waterfall', 'Strict zero-overlap end-to-end chain'],
                    ['parallel', 'Parallel Broadcast', 'Fire all component flows together'],
                    ['roundtrip', 'Request ↔ Response', 'Pair each request then return response'],
                    ['pyramid', 'Convergence Wave', 'Outward-to-peak staggered wave'],
                  ] as Array<[TimelineFlowPattern, string, string]>
                ).map(([pat, title, desc]) => (
                  <button
                    key={pat}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      applyTimelinePattern(pat);
                      setPatternMenuOpen(false);
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-[6px] hover:opacity-90"
                    style={{ background: 'var(--bg-card)' }}
                  >
                    <div className="text-[11px] font-bold" style={{ color: 'var(--text-primary)' }}>
                      {title}
                    </div>
                    <div className="text-[9.5px]" style={{ color: 'var(--text-muted)' }}>
                      {desc}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {activeClipDrag && (
            <span
              data-testid="clip-timing-readout"
              className="ml-1.5 px-2 py-0.5 rounded-[6px] text-[10px] font-bold tabular-nums whitespace-nowrap"
              style={{
                background: 'var(--bg-accent-soft)',
                color: 'var(--accent-secondary)',
                border: '1px solid var(--accent-primary)',
              }}
            >
              {activeClipDrag.flowName}: {activeClipDrag.delay.toFixed(1)}s →{' '}
              {(activeClipDrag.delay + activeClipDrag.effDur).toFixed(1)}s (dur{' '}
              {activeClipDrag.effDur.toFixed(1)}s)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Global Animation Mode on left side of Speed controls: Individual (default, keeps component settings) vs Global Once */}
          <div
            role="group"
            aria-label="Global animation mode"
            title="Individual (default): plays using each component's saved setting. Once: plays all animations once without erasing individual settings."
            className="inline-flex items-center rounded-[7px] p-0.5 gap-0.5"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setLoopPlayback(true)}
              className="flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[10px] font-bold transition-colors"
              style={{
                background: loopPlayback ? 'var(--bg-pill-active)' : 'transparent',
                color: loopPlayback ? 'var(--accent-secondary)' : 'var(--text-muted)',
              }}
              aria-label="Global Individual animation mode"
              aria-pressed={loopPlayback}
            >
              <Repeat size={10} />
              <span>Individual</span>
            </button>
            <button
              type="button"
              onClick={() => setLoopPlayback(false)}
              className="flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[10px] font-bold transition-colors"
              style={{
                background: !loopPlayback ? 'var(--bg-pill-active)' : 'transparent',
                color: !loopPlayback ? 'var(--accent-secondary)' : 'var(--text-muted)',
              }}
              aria-label="Global Once animation mode"
              aria-pressed={!loopPlayback}
            >
              <Repeat1 size={10} />
              <span>Once</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            {[0.5, 1, 2, 4].map((spd) => (
              <button
                key={spd}
                onClick={() => setSpeedMultiplier(spd)}
                className="px-1.5 py-0.5 rounded text-[10.5px] font-bold"
                style={{
                  background:
                    speedMultiplier === spd ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
                  color:
                    speedMultiplier === spd ? 'var(--text-primary)' : 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {spd}x
              </button>
            ))}
          </div>

          <TimelineTimeDisplay />

          <label className="flex items-center gap-1 text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
            <span>Dur</span>
            <input
              type="number"
              min={1}
              max={300}
              step={1}
              value={timelineDuration}
              onChange={(e) => setTimelineDuration(parseInt(e.target.value, 10) || 6)}
              aria-label="Timeline duration seconds"
              className="w-11 px-1 py-0.5 rounded text-[10.5px] tabular-nums text-right"
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <span>s</span>
          </label>

          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1 rounded hover:opacity-80"
            title={collapsed ? 'Expand timeline' : 'Collapse timeline'}
            aria-label={collapsed ? 'Expand timeline' : 'Collapse timeline'}
          >
            {collapsed ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      </div>

      {/* Multi-Track Video-Editor Sequencer Body */}
      {!collapsed && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Ruler & Playhead Scrubber Header */}
          <div
            className="flex border-b flex-shrink-0"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-card)' }}
          >
            <div
              className="w-[175px] sm:w-[225px] flex-shrink-0 px-3 py-1 border-r flex items-center justify-between text-[10px] font-bold uppercase tracking-wider"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <span>Flow Tracks</span>
              <span>{tracks.length}</span>
            </div>
            <div className="flex-1 min-w-0 px-3 py-1 flex flex-col justify-center gap-0.5">
              <div
                className="relative h-3.5 text-[9.5px] tabular-nums select-none cursor-crosshair"
                style={{ color: 'var(--text-muted)' }}
                title="Double-click ruler to add a Temporary Stop dashed marker"
                onDoubleClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                  addStopMarker(Math.max(0.1, ratio * timelineDuration));
                }}
              >
                {rulerTicks.map((t) => {
                  const pct = (t / Math.max(1, timelineDuration)) * 100;
                  return (
                    <span
                      key={t}
                      className="absolute -translate-x-1/2"
                      style={{ left: `${pct}%` }}
                    >
                      {t}s
                    </span>
                  );
                })}
                {stopMarkers.map((mt) => {
                  const mp = (mt / Math.max(1, timelineDuration)) * 100;
                  return (
                    <button
                      key={`ruler_stop_${mt}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeStopMarker(mt);
                      }}
                      title={`Temporary Stop at ${mt.toFixed(1)}s — click to remove`}
                      className="absolute top-0 -translate-x-1/2 px-1 rounded text-[8.5px] font-extrabold z-30 hover:opacity-100"
                      style={{
                        left: `${mp}%`,
                        background: 'rgba(249, 115, 22, 0.25)',
                        color: '#fb923c',
                        border: '1px solid #f97316',
                      }}
                    >
                      ⏸
                    </button>
                  );
                })}
              </div>
              <TimelineScrubber />
            </div>
          </div>

          {/* Tracks Scroll Container */}
          {tracks.length === 0 ? (
            <div
              className="flex-1 flex items-center justify-center text-[11px] px-4"
              style={{ color: 'var(--text-muted)' }}
            >
              Connect two 3D nodes (C) to populate animation tracks in the sequencer.
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
              <div className="flex min-h-full w-full items-stretch">
              {/* Track Names Column */}
              <div
                className="w-[175px] sm:w-[225px] flex-shrink-0 border-r divide-y"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-sidebar)' }}
              >
                {tracks.map((tr) => {
                  const isSel = selectedConnectionId === tr.connId;
                  const isEditingTrack =
                    renamingTarget?.kind === 'track' &&
                    renamingTarget.id === tr.connId &&
                    renamingTarget.flowRole === tr.role &&
                    renamingTarget.flowId === tr.flowId;
                  const isDragging = dragTrackKey === tr.trackKey;
                  const isDropBefore =
                    dropTarget?.key === tr.trackKey && dropTarget.placement === 'before';
                  const isDropAfter =
                    dropTarget?.key === tr.trackKey && dropTarget.placement === 'after';
                  return (
                    <div
                      key={`${tr.trackKey}_hdr`}
                      data-track-row={tr.trackKey}
                      draggable={!isEditingTrack}
                      onDragStart={(e) => {
                        if (isEditingTrack) return;
                        e.dataTransfer.setData('text/nexus-track-key', tr.trackKey);
                        e.dataTransfer.effectAllowed = 'move';
                        setDragTrackKey(tr.trackKey);
                      }}
                      onDragOver={(e) => {
                        if (!dragTrackKey && !e.dataTransfer.types.includes('text/nexus-track-key')) {
                          return;
                        }
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        const rect = e.currentTarget.getBoundingClientRect();
                        const cy = Number.isFinite(e.clientY) ? e.clientY : rect.top;
                        const placement = cy <= rect.top + rect.height / 2 ? 'before' : 'after';
                        setDropTarget({ key: tr.trackKey, placement });
                      }}
                      onDragLeave={() => {
                        if (dropTarget?.key === tr.trackKey) setDropTarget(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const fromKey =
                          e.dataTransfer.getData('text/nexus-track-key') || dragTrackKey;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const cy = Number.isFinite(e.clientY) ? e.clientY : rect.top;
                        const placement = cy <= rect.top + rect.height / 2 ? 'before' : 'after';
                        if (fromKey && fromKey !== tr.trackKey) {
                          reorderTimelineTracks(fromKey, tr.trackKey, placement);
                        }
                        setDragTrackKey(null);
                        setDropTarget(null);
                      }}
                      onDragEnd={() => {
                        setDragTrackKey(null);
                        setDropTarget(null);
                      }}
                      onClick={() => selectConnection(tr.connId)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setRenamingTarget({
                          kind: 'track',
                          id: tr.connId,
                          source: 'timeline',
                          flowRole: tr.role,
                          flowId: tr.flowId,
                        });
                      }}
                      className="group h-7 px-1.5 flex items-center gap-1 cursor-pointer select-none truncate"
                      style={{
                        background: isSel ? 'var(--bg-pill-active)' : 'transparent',
                        borderColor: 'var(--border-subtle)',
                        opacity: isDragging ? 0.5 : 1,
                        boxShadow: isDropBefore
                          ? 'inset 0 2px 0 var(--accent-primary)'
                          : isDropAfter
                          ? 'inset 0 -2px 0 var(--accent-primary)'
                          : undefined,
                      }}
                      title={`${tr.connLabel} — Drag grip to reorder layer · Click to inspect · Double-click to rename`}
                    >
                      <span
                        className="opacity-35 group-hover:opacity-90 cursor-grab active:cursor-grabbing flex-shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                        aria-hidden="true"
                      >
                        <GripVertical size={11} />
                      </span>
                      <span
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ background: tr.color }}
                      />
                      <span
                        className="text-[9.5px] font-extrabold px-1 rounded flex-shrink-0"
                        style={{
                          background: 'var(--bg-pill)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {tr.prefix}
                      </span>
                      <div className="flex-1 min-w-0">
                        <InlineTextEditor
                          value={tr.flowName}
                          editing={isEditingTrack}
                          allowMultiline={false}
                          onStartEdit={() =>
                            setRenamingTarget({
                              kind: 'track',
                              id: tr.connId,
                              source: 'timeline',
                              flowRole: tr.role,
                              flowId: tr.flowId,
                            })
                          }
                          onCommit={(nextVal) => {
                            if (tr.role === 'request') {
                              renamePathTitle(tr.connId, nextVal);
                            } else {
                              updateConnectionFlow(tr.connId, tr.role, tr.flowId, { name: nextVal }, true);
                            }
                            setRenamingTarget(null);
                          }}
                          onCancel={() => setRenamingTarget(null)}
                          className="block text-[10.5px] font-semibold truncate"
                          style={{ color: 'var(--text-primary)' }}
                          inputClassName="w-full px-1 py-0 rounded text-[10px] font-semibold outline-none"
                          inputStyle={{
                            background: 'var(--bg-input)',
                            border: '1px solid var(--accent-primary)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Track Clips Lane */}
              <div
                className="flex-1 min-w-0 relative divide-y"
                style={{ background: 'var(--bg-app)' }}
              >
                {/* Exact inner clip-grid bounds for aligned playhead, beat lines, and pointer math */}
                <div
                  ref={tracksLaneRef}
                  className="pointer-events-none absolute inset-y-0 left-3 right-3 z-20"
                >
                  {rulerTicks.map((t) => {
                    if (t === 0 || t === timelineDuration) return null;
                    const tickPct = (t / Math.max(1, timelineDuration)) * 100;
                    return (
                      <div
                        key={`grid_${t}`}
                        className="absolute top-0 bottom-0 w-px opacity-25"
                        style={{ left: `${tickPct}%`, background: 'var(--border-subtle)' }}
                      />
                    );
                  })}
                  {/* Temporary Stop Marker dashed lines spanning full height */}
                  {stopMarkers.map((mt) => {
                    const mp = (mt / Math.max(1, timelineDuration)) * 100;
                    return (
                      <div
                        key={`stop_${mt}`}
                        data-testid={`stop-marker-${mt}`}
                        className="pointer-events-auto absolute top-0 bottom-0 z-30 cursor-pointer group -translate-x-1/2 px-1"
                        style={{ left: `${mp}%` }}
                        title={`Temporary Stop at ${mt.toFixed(1)}s — click to remove`}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeStopMarker(mt);
                        }}
                      >
                        <div
                          className="h-full w-0 mx-auto"
                          style={{
                            borderLeft: '2px dashed #f97316',
                            opacity: 0.9,
                          }}
                        />
                        <span
                          className="absolute top-0.5 left-2 text-[8.5px] font-bold px-1 rounded opacity-85 group-hover:opacity-100"
                          style={{
                            background: 'rgba(249, 115, 22, 0.2)',
                            color: '#fb923c',
                            border: '1px solid rgba(249, 115, 22, 0.5)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          ⏸ {mt.toFixed(1)}s ×
                        </span>
                      </div>
                    );
                  })}
                  <TimelinePlayheadLine />
                </div>

                {tracks.map((tr, i) => {
                  const speedFactor = Math.max(0.15, tr.speed * 0.5);
                  const effDur = Math.max(0.4, tr.duration / speedFactor);
                  const safeTotalDur = Math.max(0.1, timelineDuration);
                  const startPct = Math.min(96, (tr.delay / safeTotalDur) * 100);
                  const widthPct = Math.max(
                    4,
                    Math.min(100 - startPct, (effDur / safeTotalDur) * 100)
                  );
                  const clipKey = `${tr.connId}_${tr.role}_${tr.flowId}`;
                  const isSel = selectedConnectionId === tr.connId;
                  const isDraggingThis = activeClipDrag?.key === clipKey;
                  const endSec = tr.delay + effDur;
                  return (
                    <div
                      key={`${clipKey}_lane_${i}`}
                      onClick={() => selectConnection(tr.connId)}
                      className="relative h-7 px-3 flex items-center"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="relative w-full h-5">
                        <div
                          data-flow-clip={clipKey}
                          className="group absolute top-0 bottom-0 rounded-[5px] flex items-center select-none overflow-hidden transition-shadow"
                          style={{
                            left: `${startPct}%`,
                            width: `${widthPct}%`,
                            minWidth: '28px',
                            background: `linear-gradient(90deg, ${tr.color}44, ${tr.color}28)`,
                            border: `1.5px solid ${isSel || isDraggingThis ? '#c084fc' : tr.color}`,
                            boxShadow: isDraggingThis
                              ? '0 0 0 1px #c084fc, 0 0 10px rgba(192,132,252,0.4)'
                              : undefined,
                            color: 'var(--text-primary)',
                          }}
                        >
                          {/* Left Trim Bar (Start Offset + Period) */}
                          <div
                            role="slider"
                            tabIndex={0}
                            aria-label={`Adjust start time for ${tr.flowName}`}
                            aria-valuemin={0}
                            aria-valuemax={Number(Math.max(0, endSec - 0.4).toFixed(1))}
                            aria-valuenow={Number(tr.delay.toFixed(1))}
                            data-trim-handle="start"
                            onPointerDown={(e) => startClipInteraction(tr, 'trim-start', e)}
                            onKeyDown={(e) => handleTrimKeyDown(tr, 'trim-start', e)}
                            title={`Drag bar to adjust start (${tr.delay.toFixed(1)}s) · Arrow keys nudge 0.1s`}
                            className="h-full w-2 flex-shrink-0 flex items-center justify-center cursor-ew-resize bg-black/25 hover:bg-white/25 focus:outline-none focus:bg-white/30 transition-colors"
                            style={{ borderRight: `1px solid ${tr.color}55` }}
                          >
                            <span
                              className="w-[2px] h-2.5 rounded-full opacity-75 group-hover:opacity-100 pointer-events-none"
                              style={{ background: isSel ? '#e9d5ff' : tr.color }}
                            />
                          </div>

                          {/* Clip Body (Drag Horizontally to Offset Start Time) */}
                          <div
                            data-clip-body="true"
                            onPointerDown={(e) => startClipInteraction(tr, 'move', e)}
                            title={`${tr.flowName} · ${tr.delay.toFixed(1)}s–${endSec.toFixed(1)}s (dur ${effDur.toFixed(1)}s) — Drag center to move, drag edge bars to adjust time period`}
                            className="flex-1 min-w-0 h-full px-1 flex items-center justify-between gap-1 cursor-grab active:cursor-grabbing overflow-hidden"
                          >
                            <span className="text-[10px] font-bold truncate">
                              {tr.flowName}
                            </span>
                            <span className="text-[9px] font-semibold opacity-80 tabular-nums flex-shrink-0">
                              {tr.afterRequest ? '↳ ' : ''}
                              {tr.delay > 0
                                ? `+${tr.delay.toFixed(1)}s · ${effDur.toFixed(1)}s`
                                : `${effDur.toFixed(1)}s`}
                            </span>
                          </div>

                          {/* Right Trim Bar (End / Duration Time Period) */}
                          <div
                            role="slider"
                            tabIndex={0}
                            aria-label={`Adjust duration for ${tr.flowName}`}
                            aria-valuemin={0.4}
                            aria-valuemax={120}
                            aria-valuenow={Number(effDur.toFixed(1))}
                            data-trim-handle="end"
                            onPointerDown={(e) => startClipInteraction(tr, 'trim-end', e)}
                            onKeyDown={(e) => handleTrimKeyDown(tr, 'trim-end', e)}
                            title={`Drag bar to adjust time period (${effDur.toFixed(1)}s) · Arrow keys nudge 0.1s`}
                            className="h-full w-2 flex-shrink-0 flex items-center justify-center cursor-ew-resize bg-black/25 hover:bg-white/25 focus:outline-none focus:bg-white/30 transition-colors"
                            style={{ borderLeft: `1px solid ${tr.color}55` }}
                          >
                            <span
                              className="w-[2px] h-2.5 rounded-full opacity-75 group-hover:opacity-100 pointer-events-none"
                              style={{ background: isSel ? '#e9d5ff' : tr.color }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
