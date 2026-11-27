import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Square,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

export const AnimationTimeline: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);

  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const selectedConnectionId = useWorkspaceStore((s) => s.selectedConnectionId);
  const selectConnection = useWorkspaceStore((s) => s.selectConnection);
  const playbackState = useWorkspaceStore((s) => s.playbackState);
  const currentTime = useWorkspaceStore((s) => s.currentTime);
  const timelineDuration = useWorkspaceStore((s) => s.timelineDuration);
  const speedMultiplier = useWorkspaceStore((s) => s.speedMultiplier);
  const loopPlayback = useWorkspaceStore((s) => s.loopPlayback);

  const play = useWorkspaceStore((s) => s.play);
  const pause = useWorkspaceStore((s) => s.pause);
  const stop = useWorkspaceStore((s) => s.stop);
  const resetTimeline = useWorkspaceStore((s) => s.resetTimeline);
  const setCurrentTime = useWorkspaceStore((s) => s.setCurrentTime);
  const setSpeedMultiplier = useWorkspaceStore((s) => s.setSpeedMultiplier);
  const setLoopPlayback = useWorkspaceStore((s) => s.setLoopPlayback);

  const tracks = activeScene.connections.flatMap((c) => {
    const list = [];
    if (c.enabled && c.request.enabled) {
      list.push({
        connId: c.id,
        label: `${c.request.httpMethod ?? 'REQ'} · ${c.request.name}`,
        color: c.request.packetColor,
        delay: c.request.delay,
        duration: c.request.duration,
      });
    }
    if (c.enabled && c.bidirectional && c.response.enabled) {
      list.push({
        connId: c.id,
        label: `${c.response.statusLabel ?? 'RES'} · ${c.response.name}`,
        color: c.response.packetColor,
        delay: c.response.delay,
        duration: c.response.duration,
      });
    }
    c.extraAnimations.forEach((ex) => {
      if (c.enabled && ex.enabled) {
        list.push({
          connId: c.id,
          label: ex.name,
          color: ex.packetColor,
          delay: ex.delay,
          duration: ex.duration,
        });
      }
    });
    return list;
  });

  const playheadPct = Math.min(100, Math.max(0, (currentTime / timelineDuration) * 100));

  return (
    <section
      className="rounded-[9px] px-3 py-2 transition-all"
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border-subtle)',
      }}
    >
      {/* Controls Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className="text-[10.5px] font-bold uppercase tracking-wider mr-1"
            style={{ color: 'var(--text-muted)' }}
          >
            TIMELINE
          </span>

          {playbackState === 'playing' ? (
            <button
              onClick={pause}
              className="tactile-btn flex items-center gap-1 px-2.5 py-1 rounded-[7px] text-[11.5px] font-bold"
              style={{ background: 'var(--bg-pill-active)', color: 'var(--text-primary)' }}
              title="Pause (Shift+Space)"
            >
              <Pause size={12} /> Pause
            </button>
          ) : (
            <button
              onClick={play}
              className="tactile-btn flex items-center gap-1 px-2.5 py-1 rounded-[7px] text-[11.5px] font-bold"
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
          >
            <Square size={11} />
          </button>

          <button
            onClick={resetTimeline}
            className="p-1.5 rounded-[7px]"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            title="Reset Playhead"
          >
            <RotateCcw size={11} />
          </button>

          <button
            onClick={() => setLoopPlayback(!loopPlayback)}
            className="p-1.5 rounded-[7px]"
            style={{
              background: loopPlayback ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
              border: '1px solid var(--border-subtle)',
              color: loopPlayback ? 'var(--accent-secondary)' : 'var(--text-muted)',
            }}
            title="Loop Playback"
          >
            <Repeat size={11} />
          </button>
        </div>

        <div className="flex items-center gap-2">
          {/* Speed Multiplier */}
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

          <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {currentTime.toFixed(1)}s / {timelineDuration.toFixed(0)}s
          </span>

          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1 rounded hover:opacity-80"
            title={collapsed ? 'Expand timeline' : 'Collapse timeline'}
          >
            {collapsed ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      </div>

      {/* Scrubbing Ruler & Visual Flow Tracks */}
      {!collapsed && (
        <div className="mt-2 space-y-1.5">
          {/* Scrubber Slider */}
          <div className="relative flex items-center">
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

          {tracks.length === 0 ? (
            <div className="text-[11px] py-1" style={{ color: 'var(--text-muted)' }}>
              No active connection flows yet — connect two 3D nodes to animate request & response tracks here.
            </div>
          ) : (
            <div className="relative max-h-20 overflow-y-auto space-y-1 pr-1">
              {/* Vertical Playhead Line */}
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] z-10"
                style={{
                  left: `${playheadPct}%`,
                  background: 'var(--accent-primary)',
                }}
              />
              {tracks.map((tr, i) => {
                const startPct = Math.min(95, (tr.delay / timelineDuration) * 100);
                const widthPct = Math.max(
                  8,
                  Math.min(100 - startPct, (tr.duration / timelineDuration) * 100)
                );
                const isSel = selectedConnectionId === tr.connId;
                return (
                  <button
                    key={`${tr.connId}_${i}`}
                    onClick={() => selectConnection(tr.connId)}
                    className="relative w-full h-5 rounded flex items-center px-1.5 text-left overflow-hidden"
                    style={{
                      background: 'var(--bg-input)',
                      border: `1px solid ${isSel ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                    }}
                  >
                    <div
                      className="absolute top-0.5 bottom-0.5 rounded opacity-35"
                      style={{
                        left: `${startPct}%`,
                        width: `${widthPct}%`,
                        background: tr.color,
                      }}
                    />
                    <span
                      className="relative z-10 text-[10px] font-semibold truncate"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {tr.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
