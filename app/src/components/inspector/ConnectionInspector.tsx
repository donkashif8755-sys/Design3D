import React, { useMemo, useState } from 'react';
import { BookmarkPlus, Plus, Trash2 } from 'lucide-react';
import {
  AnimationPreset,
  DEFAULT_TEXT_STYLE,
  EasingType,
  FlowConfig,
  PathGeometryType,
  TextStyle,
  WorkspaceConnection,
} from '../../types/workspace';
import { createId, useWorkspaceStore } from '../../store/useWorkspaceStore';
import { TextStyleSection, resolveTextStyle, useUndoEditSession } from './TextStyleSection';
import { isVec3NonZero } from '../../engine/labelLayout';
import { ToggleSwitch } from '../common/ToggleSwitch';

const inputStyle: React.CSSProperties = {
  background: 'var(--bg-input)',
  color: 'var(--text-primary)',
  border: '1px solid var(--border-subtle)',
  borderRadius: '6px',
  padding: '3px 6px',
  fontSize: '11.5px',
  outline: 'none',
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-2 py-1 min-w-0">
    <span className="text-[11px] font-medium flex-shrink-0" style={{ color: 'var(--text-secondary)' }}>
      {label}
    </span>
    <div className="flex items-center justify-end gap-1.5 min-w-0">{children}</div>
  </div>
);

interface FlowEditorProps {
  connectionId: string;
  flow: FlowConfig;
  onRemoveExtra?: () => void;
}

const FlowEditor: React.FC<FlowEditorProps> = ({ connectionId, flow, onRemoveExtra }) => {
  const [flowTypeFocused, setFlowTypeFocused] = useState(false);
  const flowNameSession = useUndoEditSession();
  const flowTypeSession = useUndoEditSession();
  const statusSession = useUndoEditSession();
  const payloadSession = useUndoEditSession();
  const speedSession = useUndoEditSession();
  const glowSession = useUndoEditSession();
  const trailSession = useUndoEditSession();
  const updateFlow = useWorkspaceStore((s) => s.updateConnectionFlow);
  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const activeProject = useWorkspaceStore((s) => s.getActiveProject());

  const availableFlowTypes = useMemo(() => {
    const set = new Set<string>([
      'API Request',
      'API Response',
      'Auth Flow',
      'Event Stream',
      'WebSocket',
      'gRPC',
      'DB Query',
    ]);
    activeScene.connections.forEach((c) => {
      if (c.request.flowType?.trim()) set.add(c.request.flowType.trim());
      if (c.response.flowType?.trim()) set.add(c.response.flowType.trim());
      c.extraAnimations.forEach((ex) => {
        if (ex.flowType?.trim()) set.add(ex.flowType.trim());
      });
    });
    activeProject.connectionPresets.forEach((p) => {
      if (p.request.flowType?.trim()) set.add(p.request.flowType.trim());
      if (p.response.flowType?.trim()) set.add(p.response.flowType.trim());
    });
    return Array.from(set);
  }, [activeScene.connections, activeProject.connectionPresets]);

  const flowTypeListId = `flow_types_${flow.id}`;
  const patch = (p: Partial<FlowConfig>, record = true) =>
    updateFlow(connectionId, flow.role, flow.id, p, record);

  const addMeta = () => {
    patch({
      metadata: [
        ...flow.metadata,
        { id: createId('fm'), key: 'header', value: 'value' },
      ],
    });
  };

  return (
    <div
      className="rounded-[9px] p-2.5 space-y-1.5"
      style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
    >
      <div className="flex items-center justify-between pb-1 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <ToggleSwitch
          size="sm"
          checked={flow.enabled}
          onChange={(checked) => patch({ enabled: checked })}
          label={
            <span className="text-[11px] font-bold uppercase" style={{ color: flow.packetColor }}>
              {flow.role === 'request'
                ? 'Request Flow'
                : flow.role === 'response'
                ? 'Response Flow'
                : 'Extra Animation'}
            </span>
          }
        />
        {onRemoveExtra && (
          <button onClick={onRemoveExtra} className="p-1 text-red-400 hover:opacity-80">
            <Trash2 size={12} />
          </button>
        )}
      </div>

      <Row label="Flow Name">
        <input
          type="text"
          value={flow.name}
          onChange={(e) => {
            flowNameSession.ensureSnapshot();
            patch({ name: e.target.value }, false);
          }}
          onBlur={flowNameSession.endSession}
          className="w-36"
          style={inputStyle}
        />
      </Row>

      <Row label="Flow Type">
        <div className="relative flex flex-col items-end">
          <input
            type="text"
            list={flowTypeListId}
            value={flow.flowType}
            onFocus={() => setFlowTypeFocused(true)}
            onBlur={() => {
              setFlowTypeFocused(false);
              flowTypeSession.endSession();
            }}
            onChange={(e) => {
              flowTypeSession.ensureSnapshot();
              patch({ flowType: e.target.value }, false);
            }}
            placeholder="Pick or type flow..."
            className="w-32"
            style={inputStyle}
          />
          <datalist id={flowTypeListId}>
            {availableFlowTypes.map((ft) => (
              <option key={ft} value={ft} />
            ))}
          </datalist>
        </div>
      </Row>
      {flowTypeFocused && availableFlowTypes.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-0.5 pb-1 justify-end">
          {availableFlowTypes.map((ft) => {
            const active = ft === flow.flowType;
            return (
              <button
                key={ft}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  flowTypeSession.ensureSnapshot();
                  patch({ flowType: ft }, false);
                  flowTypeSession.endSession();
                  setFlowTypeFocused(false);
                }}
                className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                style={{
                  background: active ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
                  border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {ft}
              </button>
            );
          })}
        </div>
      )}

      {flow.role === 'request' && (
        <Row label="HTTP Method">
          <select
            value={flow.httpMethod ?? 'POST'}
            onChange={(e) =>
              patch({ httpMethod: e.target.value as FlowConfig['httpMethod'] })
            }
            style={inputStyle}
          >
            <option value="GET">GET</option>
            <option value="POST">POST</option>
            <option value="PUT">PUT</option>
            <option value="PATCH">PATCH</option>
            <option value="DELETE">DELETE</option>
            <option value="WS">WS</option>
            <option value="GRPC">gRPC</option>
            <option value="EVENT">EVENT</option>
          </select>
        </Row>
      )}

      {flow.role === 'response' && (
        <Row label="Status Label">
          <input
            type="text"
            value={flow.statusLabel ?? '200 OK'}
            onChange={(e) => {
              statusSession.ensureSnapshot();
              patch({ statusLabel: e.target.value }, false);
            }}
            onBlur={statusSession.endSession}
            className="w-28"
            style={inputStyle}
          />
        </Row>
      )}

      <Row label="Payload Label">
        <input
          type="text"
          value={flow.payloadLabel}
          onChange={(e) => {
            payloadSession.ensureSnapshot();
            patch({ payloadLabel: e.target.value }, false);
          }}
          onBlur={payloadSession.endSession}
          className="w-36"
          style={inputStyle}
        />
      </Row>

      <div className="space-y-1 py-1">
        <span className="block text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          Colors
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          <label
            className="flex items-center gap-1.5 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10.5px]"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <input
              type="color"
              value={flow.flowColor}
              onChange={(e) => patch({ flowColor: e.target.value })}
              className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0 flex-shrink-0"
              aria-label="Flow color"
            />
            <span className="truncate">Flow</span>
          </label>
          <label
            className="flex items-center gap-1.5 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10.5px]"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <input
              type="color"
              value={flow.packetColor}
              onChange={(e) => patch({ packetColor: e.target.value })}
              className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0 flex-shrink-0"
              aria-label="Packet color"
            />
            <span className="truncate">Packet</span>
          </label>
          <label
            className="flex items-center gap-1.5 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10.5px]"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <input
              type="color"
              value={flow.pathColor}
              onChange={(e) => patch({ pathColor: e.target.value })}
              className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0 flex-shrink-0"
              aria-label="Path color"
            />
            <span className="truncate">Path</span>
          </label>
        </div>
      </div>

      <Row label="Animation Preset">
        <select
          value={flow.animationPreset}
          onChange={(e) => patch({ animationPreset: e.target.value as AnimationPreset })}
          className="max-w-full min-w-0"
          style={inputStyle}
        >
          <option value="moving_packet">Moving Light Packet</option>
          <option value="glowing_particle">Glowing Particle</option>
          <option value="energy_beam">Energy Beam</option>
          <option value="data_stream">Data Stream</option>
          <option value="multi_packets">Multiple Packets</option>
          <option value="pulsating">Pulsating Connection</option>
          <option value="flowing_dashed">Flowing Dashed Line</option>
          <option value="wave">Wave Animation</option>
          <option value="custom">Custom Animation</option>
        </select>
      </Row>

      <Row label={`Speed (${flow.speed.toFixed(1)})`}>
        <input
          type="range"
          min={0.2}
          max={6}
          step={0.1}
          value={flow.speed}
          onChange={(e) => {
            speedSession.ensureSnapshot();
            patch({ speed: parseFloat(e.target.value) }, false);
          }}
          onPointerUp={speedSession.endSession}
          onKeyUp={speedSession.endSession}
          onBlur={speedSession.endSession}
          className="w-28"
        />
      </Row>

      <Row label="Flow Duration">
        <div
          className="flex items-center gap-1 px-1.5 py-0.5 rounded-[6px]"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}
        >
          <input
            type="number"
            step={0.2}
            min={0.4}
            aria-label="Flow duration seconds"
            value={flow.duration}
            onChange={(e) => patch({ duration: parseFloat(e.target.value) || 1 })}
            className="w-12 bg-transparent text-[11.5px] text-right outline-none tabular-nums"
            style={{ color: 'var(--text-primary)' }}
          />
          <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
            s
          </span>
        </div>
      </Row>

      <Row label="Start Delay">
        <div
          className="flex items-center gap-1 px-1.5 py-0.5 rounded-[6px]"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}
        >
          <input
            type="number"
            step={0.1}
            min={0}
            aria-label="Flow start delay seconds"
            value={flow.delay}
            onChange={(e) => patch({ delay: parseFloat(e.target.value) || 0 })}
            className="w-12 bg-transparent text-[11.5px] text-right outline-none tabular-nums"
            style={{ color: 'var(--text-primary)' }}
          />
          <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
            s
          </span>
        </div>
      </Row>

      <Row label="Packet Count">
        <input
          type="number"
          min={1}
          max={12}
          aria-label="Packet count"
          value={flow.packetCount}
          onChange={(e) =>
            patch({ packetCount: Math.max(1, Math.min(12, parseInt(e.target.value, 10) || 1)) })
          }
          className="w-14 text-right tabular-nums"
          style={inputStyle}
        />
      </Row>

      <Row label="Packet Size">
        <input
          type="number"
          step={0.02}
          min={0.05}
          max={0.4}
          aria-label="Packet size"
          value={flow.packetSize}
          onChange={(e) => patch({ packetSize: parseFloat(e.target.value) || 0.12 })}
          className="w-14 text-right tabular-nums"
          style={inputStyle}
        />
      </Row>

      <Row label={`Glow (${flow.glowIntensity.toFixed(1)})`}>
        <input
          type="range"
          min={0}
          max={2.5}
          step={0.1}
          aria-label="Flow glow intensity"
          value={flow.glowIntensity}
          onChange={(e) => {
            glowSession.ensureSnapshot();
            patch({ glowIntensity: parseFloat(e.target.value) }, false);
          }}
          onPointerUp={glowSession.endSession}
          onKeyUp={glowSession.endSession}
          onBlur={glowSession.endSession}
          className="w-28"
        />
      </Row>

      <Row label={`Trail (${flow.trailLength.toFixed(2)})`}>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          aria-label="Flow trail length"
          value={flow.trailLength}
          onChange={(e) => {
            trailSession.ensureSnapshot();
            patch({ trailLength: parseFloat(e.target.value) }, false);
          }}
          onPointerUp={trailSession.endSession}
          onKeyUp={trailSession.endSession}
          onBlur={trailSession.endSession}
          className="w-28"
        />
      </Row>

      <Row label="Flow Direction">
        <select
          value={flow.direction}
          onChange={(e) => patch({ direction: e.target.value as 'forward' | 'reverse' })}
          style={inputStyle}
        >
          <option value="forward">Forward</option>
          <option value="reverse">Reverse</option>
        </select>
      </Row>

      <Row label="Playback Mode">
        <div
          className="inline-flex rounded-[6px] p-0.5 gap-0.5"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}
          role="group"
          aria-label="Flow animation playback mode"
        >
          {(
            [
              ['repeat', 'Repeat'],
              ['once', 'Once'],
            ] as const
          ).map(([mode, lbl]) => {
            const currentMode =
              flow.playMode === 'once' || !flow.loop ? 'once' : 'repeat';
            const active = currentMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() =>
                  patch({
                    playMode: mode,
                    loop: mode === 'repeat',
                  })
                }
                className="px-2 py-0.5 rounded-[5px] text-[10px] font-bold transition-colors"
                style={{
                  background: active ? 'var(--bg-pill-active)' : 'transparent',
                  color: active ? 'var(--accent-secondary)' : 'var(--text-muted)',
                }}
              >
                {lbl}
              </button>
            );
          })}
        </div>
      </Row>

      <Row label="Easing Curve">
        <select
          value={flow.easing}
          onChange={(e) => patch({ easing: e.target.value as EasingType })}
          style={inputStyle}
        >
          <option value="linear">Linear</option>
          <option value="easeInOut">EaseInOut</option>
          <option value="easeIn">EaseIn</option>
          <option value="easeOut">EaseOut</option>
          <option value="bounce">Bounce</option>
          <option value="pulse">Pulse</option>
        </select>
      </Row>

      <Row label="End Behavior">
        <select
          value={flow.startEndBehavior}
          onChange={(e) =>
            patch({ startEndBehavior: e.target.value as FlowConfig['startEndBehavior'] })
          }
          style={inputStyle}
        >
          <option value="fade">Fade</option>
          <option value="instant">Instant</option>
          <option value="bounce_end">Bounce</option>
        </select>
      </Row>

      <Row label="Flow Opacity">
        <input
          type="number"
          step={0.05}
          min={0.1}
          max={1}
          aria-label="Flow opacity"
          value={flow.opacity}
          onChange={(e) => patch({ opacity: parseFloat(e.target.value) || 0.9 })}
          className="w-14 text-right tabular-nums"
          style={inputStyle}
        />
      </Row>

      <Row label="Lane Offset">
        <input
          type="number"
          step={0.05}
          aria-label="Lane offset"
          value={flow.parallelOffset}
          onChange={(e) => patch({ parallelOffset: parseFloat(e.target.value) || 0 })}
          className="w-14 text-right tabular-nums"
          style={inputStyle}
        />
      </Row>

      {/* Custom Metadata */}
      <div className="pt-1 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="flex items-center justify-between mb-1">
          <span className="text-[10px] font-bold uppercase" style={{ color: 'var(--text-muted)' }}>
            Metadata
          </span>
          <button
            onClick={addMeta}
            className="flex items-center gap-0.5 text-[10px] font-bold"
            style={{ color: 'var(--accent-secondary)' }}
          >
            <Plus size={10} /> Add
          </button>
        </div>
        <div className="space-y-1">
          {flow.metadata.map((m) => (
            <div key={m.id} className="flex items-center gap-1">
              <input
                type="text"
                value={m.key}
                onChange={(e) =>
                  patch(
                    {
                      metadata: flow.metadata.map((x) =>
                        x.id === m.id ? { ...x, key: e.target.value } : x
                      ),
                    },
                    false
                  )
                }
                className="w-20"
                style={inputStyle}
              />
              <input
                type="text"
                value={m.value}
                onChange={(e) =>
                  patch(
                    {
                      metadata: flow.metadata.map((x) =>
                        x.id === m.id ? { ...x, value: e.target.value } : x
                      ),
                    },
                    false
                  )
                }
                className="flex-1 min-w-0"
                style={inputStyle}
              />
              <button
                onClick={() =>
                  patch({ metadata: flow.metadata.filter((x) => x.id !== m.id) })
                }
                className="opacity-60 hover:opacity-100"
              >
                <Trash2 size={10} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const ConnectionInspector: React.FC<{ connection: WorkspaceConnection }> = ({
  connection,
}) => {
  const [tab, setTab] = useState<'path' | 'request' | 'response' | 'extra'>('request');
  const arcHeightSession = useUndoEditSession();
  const titleTextSession = useUndoEditSession();
  const titlePosSession = useUndoEditSession();

  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const activeProject = useWorkspaceStore((s) => s.getActiveProject());
  const updateConnection = useWorkspaceStore((s) => s.updateConnection);
  const updateSceneSettings = useWorkspaceStore((s) => s.updateSceneSettings);
  const applyTitleSizeToAllPaths = useWorkspaceStore((s) => s.applyTitleSizeToAllPaths);
  const deleteConnection = useWorkspaceStore((s) => s.deleteConnection);
  const resetPathLabelPosition = useWorkspaceStore((s) => s.resetPathLabelPosition);
  const addExtraAnimation = useWorkspaceStore((s) => s.addExtraAnimation);
  const removeExtraAnimation = useWorkspaceStore((s) => s.removeExtraAnimation);
  const applyConnectionPreset = useWorkspaceStore((s) => s.applyConnectionPreset);
  const saveConnectionAsPreset = useWorkspaceStore((s) => s.saveConnectionAsPreset);

  const src = activeScene.nodes.find((n) => n.id === connection.sourceId);
  const dst = activeScene.nodes.find((n) => n.id === connection.targetId);

  const defaultTitleSize = activeScene.defaultPathTitleSize ?? DEFAULT_TEXT_STYLE.size;
  const titleStyle = resolveTextStyle(
    {
      visible: connection.titleSettings?.style?.visible ?? connection.titleSettings?.visible ?? true,
      color: connection.titleSettings?.style?.color ?? connection.titleSettings?.color,
      size: connection.titleSettings?.style?.size ?? connection.titleSettings?.size,
      bold: connection.titleSettings?.style?.bold,
      italic: connection.titleSettings?.style?.italic,
      bgColor: connection.titleSettings?.style?.bgColor,
      bgOpacity: connection.titleSettings?.style?.bgOpacity ?? connection.titleSettings?.bgOpacity,
      boxWidth: connection.titleSettings?.style?.boxWidth,
      padding: connection.titleSettings?.style?.padding,
      showBorder: connection.titleSettings?.style?.showBorder,
    },
    defaultTitleSize
  );
  const titleSettings = {
    visible: (connection.titleSettings?.visible ?? true) && titleStyle.visible !== false,
    text:
      connection.titleSettings?.text !== undefined
        ? connection.titleSettings.text
        : connection.request.payloadLabel || '',
    size: titleStyle.size,
    color: titleStyle.color,
    bgOpacity: titleStyle.bgOpacity,
    position: connection.titleSettings?.position ?? 0.5,
    offset: connection.titleSettings?.offset,
    manuallyPositioned: connection.titleSettings?.manuallyPositioned,
    style: titleStyle,
  };
  const hasMovedPathLabel =
    isVec3NonZero(connection.titleSettings?.offset) ||
    Boolean(connection.titleSettings?.manuallyPositioned);

  const patchTitle = (
    p: Partial<NonNullable<WorkspaceConnection['titleSettings']>>,
    record = true
  ) => {
    const connPatch: Partial<WorkspaceConnection> = {
      titleSettings: { ...titleSettings, ...p },
    };
    if (typeof p.text === 'string') {
      const trimmed = p.text.trim();
      connPatch.request = {
        ...connection.request,
        payloadLabel: p.text,
        ...(trimmed ? { name: trimmed } : {}),
      };
      if (trimmed && src && dst) {
        connPatch.label = `${src.name} → ${dst.name} (${trimmed})`;
      }
    }
    updateConnection(connection.id, connPatch, record);
  };

  const patchTitleStyle = (stylePatch: Partial<TextStyle>, record = true) => {
    const nextStyle: TextStyle = { ...titleStyle, ...stylePatch };
    patchTitle(
      {
        visible: nextStyle.visible !== false,
        style: nextStyle,
        size: nextStyle.size,
        color: nextStyle.color,
        bgOpacity: nextStyle.bgOpacity,
      },
      record
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Header */}
      <div
        className="rounded-[10px] p-3"
        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-strong)' }}
      >
        <div className="flex items-center justify-between mb-1.5">
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase"
            style={{
              background: 'var(--bg-accent-soft)',
              color: 'var(--accent-secondary)',
              border: '1px solid var(--border-accent)',
            }}
          >
            3D Connection Path
          </span>
          <div className="flex items-center gap-1">
            <ToggleSwitch
              size="sm"
              checked={connection.enabled}
              onChange={(checked) => updateConnection(connection.id, { enabled: checked })}
              label="On"
              ariaLabel="Connection path enabled"
            />
            <button
              onClick={() => saveConnectionAsPreset(connection.id)}
              title="Save as connection preset"
              className="p-1 rounded"
              style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            >
              <BookmarkPlus size={12} />
            </button>
            <button
              onClick={() => deleteConnection(connection.id)}
              title="Delete connection"
              className="p-1 rounded text-red-400"
              style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>

        <div className="text-[12px] font-bold truncate" style={{ color: 'var(--text-primary)' }}>
          {src?.name ?? '?'} → {dst?.name ?? '?'}
        </div>

        {/* Preset Quick Apply */}
        <div className="mt-2 flex items-center gap-1.5">
          <select
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) applyConnectionPreset(connection.id, e.target.value);
              e.target.value = '';
            }}
            className="w-full"
            style={inputStyle}
          >
            <option value="" disabled>
              Apply Connection Preset...
            </option>
            {activeProject.connectionPresets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="grid grid-cols-4 gap-1">
        {(
          [
            ['path', 'Path'],
            ['request', 'Request'],
            ['response', 'Response'],
            ['extra', `Extra (${connection.extraAnimations.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className="py-1.5 px-1 rounded-[7px] text-[10.5px] font-bold transition-colors truncate"
            style={{
              background: tab === id ? 'var(--bg-pill-active)' : 'var(--bg-card)',
              color: 'var(--text-primary)',
              border: `1px solid ${tab === id ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'path' && (
        <div className="space-y-2.5">
        <div
          className="rounded-[9px] p-2.5 space-y-1.5"
          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <Row label="Connection Type">
            <select
              value={connection.connectionType}
              onChange={(e) =>
                updateConnection(connection.id, {
                  connectionType: e.target.value as WorkspaceConnection['connectionType'],
                })
              }
              style={inputStyle}
            >
              <option value="http">HTTP / REST</option>
              <option value="websocket">WebSocket</option>
              <option value="grpc">gRPC</option>
              <option value="database">DB Query</option>
              <option value="event">Event / PubSub</option>
              <option value="tcp">TCP / Raw</option>
              <option value="custom">Custom</option>
            </select>
          </Row>
          <Row label="Path Geometry">
            <select
              value={connection.pathGeometry}
              onChange={(e) =>
                updateConnection(connection.id, {
                  pathGeometry: e.target.value as PathGeometryType,
                })
              }
              style={inputStyle}
            >
              <option value="straight">Straight</option>
              <option value="curved">Curved</option>
              <option value="bezier">Cubic Bezier</option>
              <option value="multi_bend">Multi-Bend</option>
            </select>
          </Row>
          <Row label="Source Port">
            <select
              value={connection.sourcePortId}
              onChange={(e) =>
                updateConnection(connection.id, { sourcePortId: e.target.value })
              }
              style={inputStyle}
            >
              {src?.ports.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Target Port">
            <select
              value={connection.targetPortId}
              onChange={(e) =>
                updateConnection(connection.id, { targetPortId: e.target.value })
              }
              style={inputStyle}
            >
              {dst?.ports.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </Row>
          <Row label={`Arc Height (${connection.pathHeight.toFixed(1)})`}>
            <input
              type="range"
              min={0}
              max={4}
              step={0.1}
              value={connection.pathHeight}
              onChange={(e) => {
                arcHeightSession.ensureSnapshot();
                updateConnection(connection.id, { pathHeight: parseFloat(e.target.value) }, false);
              }}
              onPointerUp={arcHeightSession.endSession}
              onKeyUp={arcHeightSession.endSession}
              onBlur={arcHeightSession.endSession}
              className="w-28"
            />
          </Row>
          <Row label="Path Thickness">
            <input
              type="number"
              step={0.005}
              min={0.01}
              max={0.15}
              aria-label="Path thickness"
              value={connection.thickness}
              onChange={(e) =>
                updateConnection(connection.id, { thickness: parseFloat(e.target.value) || 0.03 })
              }
              className="w-16 text-right tabular-nums"
              style={inputStyle}
            />
          </Row>
          <Row label="Parallel Offset">
            <input
              type="number"
              step={0.1}
              aria-label="Parallel offset"
              value={connection.parallelOffset}
              onChange={(e) =>
                updateConnection(connection.id, {
                  parallelOffset: parseFloat(e.target.value) || 0,
                })
              }
              className="w-14 text-right tabular-nums"
              style={inputStyle}
            />
          </Row>
          <Row label="Response Back">
            <ToggleSwitch
              size="sm"
              checked={connection.bidirectional}
              onChange={(checked) => updateConnection(connection.id, { bidirectional: checked })}
              label="Bidirectional"
              ariaLabel="Toggle bidirectional response back path"
            />
          </Row>
          <Row label="Response Timing">
            <ToggleSwitch
              size="sm"
              checked={connection.animateResponseAfterRequest ?? false}
              onChange={(checked) =>
                updateConnection(connection.id, { animateResponseAfterRequest: checked })
              }
              label="After Request"
              ariaLabel="Animate response after request finishes"
              title="Animate response only after request finishes traveling"
            />
          </Row>
          <Row label="Control Point 1">
            <label className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
              <span className="font-bold">Y</span>
              <input
                type="number"
                step={0.25}
                aria-label="Control point 1 Y"
                value={connection.controlPoints[0]?.[1] ?? 0}
                onChange={(e) => {
                  const cp0: [number, number, number] = [
                    connection.controlPoints[0]?.[0] ?? 0,
                    parseFloat(e.target.value) || 0,
                    connection.controlPoints[0]?.[2] ?? 0,
                  ];
                  updateConnection(connection.id, {
                    controlPoints: [cp0, connection.controlPoints[1] ?? [0, 0, 0]],
                  });
                }}
                className="w-12 text-right tabular-nums"
                style={inputStyle}
              />
            </label>
            <label className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
              <span className="font-bold">Z</span>
              <input
                type="number"
                step={0.25}
                aria-label="Control point 1 Z"
                value={connection.controlPoints[0]?.[2] ?? 0}
                onChange={(e) => {
                  const cp0: [number, number, number] = [
                    connection.controlPoints[0]?.[0] ?? 0,
                    connection.controlPoints[0]?.[1] ?? 0,
                    parseFloat(e.target.value) || 0,
                  ];
                  updateConnection(connection.id, {
                    controlPoints: [cp0, connection.controlPoints[1] ?? [0, 0, 0]],
                  });
                }}
                className="w-12 text-right tabular-nums"
                style={inputStyle}
              />
            </label>
          </Row>
        </div>

        {/* Path Title (Unified Text Controls) */}
        <TextStyleSection
          value={titleStyle}
          onChange={patchTitleStyle}
          hasCustomPosition={hasMovedPathLabel}
          onResetPosition={() => resetPathLabelPosition(connection.id)}
          defaultSizeLabel="Default Path Size"
          defaultSizeValue={defaultTitleSize}
          onChangeDefaultSize={(sz) => updateSceneSettings({ defaultPathTitleSize: sz }, true)}
          applyToAllLabel={`Apply ${titleStyle.size}px to all path labels`}
          onApplySizeToAll={() => applyTitleSizeToAllPaths(titleStyle.size)}
          extraRows={
            <>
              <Row label="Title Text">
                <input
                  type="text"
                  value={titleSettings.text}
                  placeholder="Path label..."
                  onChange={(e) => {
                    titleTextSession.ensureSnapshot();
                    patchTitle({ text: e.target.value }, false);
                  }}
                  onBlur={titleTextSession.endSession}
                  className="w-36"
                  style={inputStyle}
                />
              </Row>

              <Row label={`Position (${Math.round(titleSettings.position * 100)}%)`}>
                <input
                  type="range"
                  min={0.08}
                  max={0.92}
                  step={0.02}
                  value={titleSettings.position}
                  onChange={(e) => {
                    titlePosSession.ensureSnapshot();
                    patchTitle({ position: parseFloat(e.target.value) }, false);
                  }}
                  onPointerUp={titlePosSession.endSession}
                  onKeyUp={titlePosSession.endSession}
                  onBlur={titlePosSession.endSession}
                  className="w-28"
                />
              </Row>
            </>
          }
        />
        </div>
      )}

      {tab === 'request' && <FlowEditor connectionId={connection.id} flow={connection.request} />}

      {tab === 'response' && <FlowEditor connectionId={connection.id} flow={connection.response} />}

      {tab === 'extra' && (
        <div className="space-y-2">
          <button
            onClick={() => addExtraAnimation(connection.id)}
            className="tactile-btn w-full flex items-center justify-center gap-1.5 py-2 rounded-[8px] text-[12px] font-bold"
            style={{ background: 'var(--bg-accent-soft)', color: 'var(--accent-secondary)' }}
          >
            <Plus size={13} /> Add Simultaneous Animation
          </button>
          {connection.extraAnimations.map((extra) => (
            <FlowEditor
              key={extra.id}
              connectionId={connection.id}
              flow={extra}
              onRemoveExtra={() => removeExtraAnimation(connection.id, extra.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
