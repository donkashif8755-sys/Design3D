import React, { useState } from 'react';
import { BookmarkPlus, Plus, Trash2 } from 'lucide-react';
import {
  AnimationPreset,
  EasingType,
  FlowConfig,
  PathGeometryType,
  WorkspaceConnection,
} from '../../types/workspace';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

const inputStyle: React.CSSProperties = {
  background: 'var(--bg-input)',
  color: 'var(--text-primary)',
  border: '1px solid var(--border-subtle)',
  borderRadius: '6px',
  padding: '3px 7px',
  fontSize: '11.5px',
  outline: 'none',
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-2 py-1">
    <span className="text-[11px] font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
      {label}
    </span>
    <div className="flex items-center gap-1.5 flex-shrink-0">{children}</div>
  </div>
);

interface FlowEditorProps {
  connectionId: string;
  flow: FlowConfig;
  onRemoveExtra?: () => void;
}

const FlowEditor: React.FC<FlowEditorProps> = ({ connectionId, flow, onRemoveExtra }) => {
  const updateFlow = useWorkspaceStore((s) => s.updateConnectionFlow);
  const patch = (p: Partial<FlowConfig>, record = true) =>
    updateFlow(connectionId, flow.role, flow.id, p, record);

  const addMeta = () => {
    patch({
      metadata: [
        ...flow.metadata,
        { id: `fm_${Date.now().toString(36)}`, key: 'header', value: 'value' },
      ],
    });
  };

  return (
    <div
      className="rounded-[9px] p-2.5 space-y-1.5"
      style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
    >
      <div className="flex items-center justify-between pb-1 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={flow.enabled}
            onChange={(e) => patch({ enabled: e.target.checked })}
          />
          <span className="text-[11px] font-bold uppercase" style={{ color: flow.packetColor }}>
            {flow.role === 'request'
              ? 'Request Flow'
              : flow.role === 'response'
              ? 'Response Flow'
              : 'Extra Animation'}
          </span>
        </div>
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
          onChange={(e) => patch({ name: e.target.value }, false)}
          className="w-36"
          style={inputStyle}
        />
      </Row>

      <Row label="Flow Type">
        <input
          type="text"
          value={flow.flowType}
          onChange={(e) => patch({ flowType: e.target.value }, false)}
          className="w-32"
          style={inputStyle}
        />
      </Row>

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
            onChange={(e) => patch({ statusLabel: e.target.value }, false)}
            className="w-28"
            style={inputStyle}
          />
        </Row>
      )}

      <Row label="Payload Label">
        <input
          type="text"
          value={flow.payloadLabel}
          onChange={(e) => patch({ payloadLabel: e.target.value }, false)}
          className="w-36"
          style={inputStyle}
        />
      </Row>

      <Row label="Colors (Flow / Pkt / Path)">
        <input
          type="color"
          value={flow.flowColor}
          onChange={(e) => patch({ flowColor: e.target.value })}
          className="w-6 h-5 bg-transparent border-0 cursor-pointer"
          title="Flow color"
        />
        <input
          type="color"
          value={flow.packetColor}
          onChange={(e) => patch({ packetColor: e.target.value })}
          className="w-6 h-5 bg-transparent border-0 cursor-pointer"
          title="Packet color"
        />
        <input
          type="color"
          value={flow.pathColor}
          onChange={(e) => patch({ pathColor: e.target.value })}
          className="w-6 h-5 bg-transparent border-0 cursor-pointer"
          title="Path color"
        />
      </Row>

      <Row label="Animation Preset">
        <select
          value={flow.animationPreset}
          onChange={(e) => patch({ animationPreset: e.target.value as AnimationPreset })}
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
          onChange={(e) => patch({ speed: parseFloat(e.target.value) }, false)}
          className="w-28"
        />
      </Row>

      <Row label="Duration (s) / Delay (s)">
        <input
          type="number"
          step={0.2}
          min={0.4}
          value={flow.duration}
          onChange={(e) => patch({ duration: parseFloat(e.target.value) || 1 })}
          className="w-14"
          style={inputStyle}
        />
        <input
          type="number"
          step={0.1}
          min={0}
          value={flow.delay}
          onChange={(e) => patch({ delay: parseFloat(e.target.value) || 0 })}
          className="w-14"
          style={inputStyle}
        />
      </Row>

      <Row label="Packets / Size">
        <input
          type="number"
          min={1}
          max={12}
          value={flow.packetCount}
          onChange={(e) =>
            patch({ packetCount: Math.max(1, Math.min(12, parseInt(e.target.value) || 1)) })
          }
          className="w-14"
          style={inputStyle}
        />
        <input
          type="number"
          step={0.02}
          min={0.05}
          max={0.4}
          value={flow.packetSize}
          onChange={(e) => patch({ packetSize: parseFloat(e.target.value) || 0.12 })}
          className="w-14"
          style={inputStyle}
        />
      </Row>

      <Row label="Glow / Trail">
        <input
          type="range"
          min={0}
          max={2.5}
          step={0.1}
          value={flow.glowIntensity}
          onChange={(e) => patch({ glowIntensity: parseFloat(e.target.value) }, false)}
          className="w-16"
        />
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={flow.trailLength}
          onChange={(e) => patch({ trailLength: parseFloat(e.target.value) }, false)}
          className="w-16"
        />
      </Row>

      <Row label="Direction / Loop">
        <select
          value={flow.direction}
          onChange={(e) => patch({ direction: e.target.value as 'forward' | 'reverse' })}
          style={inputStyle}
        >
          <option value="forward">Forward</option>
          <option value="reverse">Reverse</option>
        </select>
        <input
          type="checkbox"
          checked={flow.loop}
          onChange={(e) => patch({ loop: e.target.checked })}
          title="Loop"
        />
      </Row>

      <Row label="Easing / End">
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

      <Row label="Opacity / Lane Offset">
        <input
          type="number"
          step={0.05}
          min={0.1}
          max={1}
          value={flow.opacity}
          onChange={(e) => patch({ opacity: parseFloat(e.target.value) || 0.9 })}
          className="w-14"
          style={inputStyle}
        />
        <input
          type="number"
          step={0.05}
          value={flow.parallelOffset}
          onChange={(e) => patch({ parallelOffset: parseFloat(e.target.value) || 0 })}
          className="w-14"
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

  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const activeProject = useWorkspaceStore((s) => s.getActiveProject());
  const updateConnection = useWorkspaceStore((s) => s.updateConnection);
  const deleteConnection = useWorkspaceStore((s) => s.deleteConnection);
  const addExtraAnimation = useWorkspaceStore((s) => s.addExtraAnimation);
  const removeExtraAnimation = useWorkspaceStore((s) => s.removeExtraAnimation);
  const applyConnectionPreset = useWorkspaceStore((s) => s.applyConnectionPreset);
  const saveConnectionAsPreset = useWorkspaceStore((s) => s.saveConnectionAsPreset);

  const src = activeScene.nodes.find((n) => n.id === connection.sourceId);
  const dst = activeScene.nodes.find((n) => n.id === connection.targetId);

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
            <label className="flex items-center gap-1 text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
              <input
                type="checkbox"
                checked={connection.enabled}
                onChange={(e) =>
                  updateConnection(connection.id, { enabled: e.target.checked })
                }
              />
              On
            </label>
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
            className="py-1.5 rounded-[7px] text-[11px] font-bold transition-colors"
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
              onChange={(e) =>
                updateConnection(connection.id, { pathHeight: parseFloat(e.target.value) }, false)
              }
              className="w-28"
            />
          </Row>
          <Row label="Thickness / Parallel">
            <input
              type="number"
              step={0.005}
              min={0.01}
              max={0.15}
              value={connection.thickness}
              onChange={(e) =>
                updateConnection(connection.id, { thickness: parseFloat(e.target.value) || 0.03 })
              }
              className="w-16"
              style={inputStyle}
            />
            <input
              type="number"
              step={0.1}
              value={connection.parallelOffset}
              onChange={(e) =>
                updateConnection(connection.id, {
                  parallelOffset: parseFloat(e.target.value) || 0,
                })
              }
              className="w-14"
              style={inputStyle}
            />
          </Row>
          <Row label="Direction / Bidirectional">
            <select
              value={connection.directionIndicator}
              onChange={(e) =>
                updateConnection(connection.id, {
                  directionIndicator: e.target.value as WorkspaceConnection['directionIndicator'],
                })
              }
              style={inputStyle}
            >
              <option value="bidirectional">Bidirectional</option>
              <option value="forward">Forward Only</option>
              <option value="reverse">Reverse Only</option>
            </select>
            <input
              type="checkbox"
              checked={connection.bidirectional}
              onChange={(e) =>
                updateConnection(connection.id, { bidirectional: e.target.checked })
              }
            />
          </Row>
          <Row label="Control Point 1 (Y / Z)">
            <input
              type="number"
              step={0.25}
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
              className="w-14"
              style={inputStyle}
            />
            <input
              type="number"
              step={0.25}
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
              className="w-14"
              style={inputStyle}
            />
          </Row>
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
