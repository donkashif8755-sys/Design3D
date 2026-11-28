import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Cable,
  Copy,
  Eye,
  EyeOff,
  Link2,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  ApiGatewayConfig,
  ComputingDeviceConfig,
  CustomObjectConfig,
  DEFAULT_TEXT_STYLE,
  DatabaseConfig,
  MaterialOverrideType,
  NetworkDeviceConfig,
  SceneNode,
  ServerConfig,
  SoftwareServiceConfig,
  UserGroupConfig,
} from '../../types/workspace';
import { createId, useWorkspaceStore } from '../../store/useWorkspaceStore';
import { buildPortsForCount } from '../../schema/componentRegistry';
import { getNodeLocalBounds } from '../scene/SelectionBounds3D';
import { TextStyleSection, resolveTextStyle, useUndoEditSession } from './TextStyleSection';
import { isVec3NonZero } from '../../engine/labelLayout';
import { ToggleSwitch } from '../common/ToggleSwitch';

interface FieldRowProps {
  label: string;
  children: React.ReactNode;
}

const FieldRow: React.FC<FieldRowProps> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-2 py-1 min-w-0">
    <span className="text-[11px] font-medium min-w-0 truncate" style={{ color: 'var(--text-secondary)' }}>
      {label}
    </span>
    <div className="flex items-center justify-end gap-1.5 flex-1 min-w-0">{children}</div>
  </div>
);

const inputStyle: React.CSSProperties = {
  background: 'var(--bg-input)',
  color: 'var(--text-primary)',
  border: '1px solid var(--border-subtle)',
  borderRadius: '6px',
  padding: '3px 7px',
  fontSize: '11.5px',
  outline: 'none',
};

const SectionBox: React.FC<{ title: string; right?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  right,
  children,
}) => (
  <div
    className="rounded-[9px] p-2.5 space-y-1.5"
    style={{
      background: 'var(--bg-card)',
      border: '1px solid var(--border-subtle)',
    }}
  >
    <div className="flex items-center justify-between pb-1 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
      <span className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
        {title}
      </span>
      {right}
    </div>
    {children}
  </div>
);

export const ComponentInspector: React.FC<{ node: SceneNode }> = ({ node }) => {
  const [uniformScale, setUniformScale] = useState(false);
  const [nameDraft, setNameDraft] = useState(node.name);
  useEffect(() => {
    setNameDraft(node.name);
  }, [node.id, node.name]);

  const opacitySession = useUndoEditSession();
  const colorSession = useUndoEditSession();

  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const loopPlayback = useWorkspaceStore((s) => s.loopPlayback);
  const updateNode = useWorkspaceStore((s) => s.updateNode);
  const updateNodeConfig = useWorkspaceStore((s) => s.updateNodeConfig);
  const renameNode = useWorkspaceStore((s) => s.renameNode);
  const updateNodeTextStyle = useWorkspaceStore((s) => s.updateNodeTextStyle);
  const resetNodeLabelPosition = useWorkspaceStore((s) => s.resetNodeLabelPosition);
  const updateSceneSettings = useWorkspaceStore((s) => s.updateSceneSettings);
  const applyTextSizeToAllNodes = useWorkspaceStore((s) => s.applyTextSizeToAllNodes);
  const toggleNodeLock = useWorkspaceStore((s) => s.toggleNodeLock);
  const toggleNodeVisibility = useWorkspaceStore((s) => s.toggleNodeVisibility);
  const startConnecting = useWorkspaceStore((s) => s.startConnecting);
  const duplicateSelection = useWorkspaceStore((s) => s.duplicateSelection);
  const deleteSelection = useWorkspaceStore((s) => s.deleteSelection);
  const saveNodeAsTemplate = useWorkspaceStore((s) => s.saveNodeAsTemplate);

  const defaultNodeSize = activeScene.defaultNodeLabelSize ?? DEFAULT_TEXT_STYLE.size;
  const resolvedNodeText = resolveTextStyle(node.textStyle, defaultNodeSize);
  const hasMovedNodeLabel =
    isVec3NonZero(node.labelOffset) || Boolean(node.labelManuallyPositioned);

  const cfg = node.config;
  const localBounds = getNodeLocalBounds(node);
  const currentW = Number(((localBounds.max[0] - localBounds.min[0]) * node.scale[0]).toFixed(2));
  const currentH = Number(((localBounds.max[1] - localBounds.min[1]) * node.scale[1]).toFixed(2));
  const currentD = Number(((localBounds.max[2] - localBounds.min[2]) * node.scale[2]).toFixed(2));

  const primaryColor =
    cfg.kind === 'api_gateway'
      ? cfg.gatewayColor
      : cfg.bodyColor;

  const updatePrimaryColor = (color: string, record = false) => {
    if (node.locked) return;
    if (cfg.kind === 'api_gateway') {
      updateNodeConfig(node.id, { gatewayColor: color }, record);
    } else {
      updateNodeConfig(node.id, { bodyColor: color }, record);
    }
  };

  const updateDimension = (axis: 0 | 1 | 2, targetVal: number) => {
    if (node.locked) return;
    const val = Math.max(0.25, Number.isFinite(targetVal) ? targetVal : 1);
    const scaleAxis = Math.max(0.2, node.scale[axis] || 1);
    if (cfg.kind === 'server') {
      if (axis === 0) {
        const count = Math.max(1, Math.min(4, cfg.serverCount ?? 1));
        const clusterMult = count > 1 ? 1 + (count - 1) * 0.55 : 1;
        const unscaledW = val / (scaleAxis * clusterMult);
        updateNodeConfig(node.id, { width: Number(Math.max(0.6, unscaledW - 0.35).toFixed(2)) }, true);
      } else if (axis === 2) {
        const unscaledD = val / scaleAxis;
        updateNodeConfig(node.id, { depth: Number(Math.max(0.6, unscaledD - 0.35).toFixed(2)) }, true);
      } else {
        const baseH = Math.max(0.4, localBounds.max[1] - localBounds.min[1]);
        const nextScale = [...node.scale] as [number, number, number];
        nextScale[1] = Number(Math.max(0.2, val / baseH).toFixed(2));
        updateNode(node.id, { scale: nextScale }, true);
      }
      return;
    }
    if (cfg.kind === 'custom') {
      const unscaled = Number(Math.max(0.2, val / scaleAxis).toFixed(2));
      if (axis === 0) updateNodeConfig(node.id, { width: unscaled }, true);
      else if (axis === 1) updateNodeConfig(node.id, { height: unscaled }, true);
      else updateNodeConfig(node.id, { depth: unscaled }, true);
      return;
    }
    if (cfg.kind === 'database') {
      if (axis === 0 || axis === 2) {
        updateNodeConfig(
          node.id,
          { cylinderRadius: Number(Math.max(0.32, val / (2.35 * scaleAxis)).toFixed(2)) },
          true
        );
      } else {
        updateNodeConfig(
          node.id,
          { cylinderHeight: Number(Math.max(0.45, val / scaleAxis - 0.35).toFixed(2)) },
          true
        );
      }
      return;
    }
    const baseSize = Math.max(0.2, localBounds.max[axis] - localBounds.min[axis]);
    const nextScale = [...node.scale] as [number, number, number];
    nextScale[axis] = Number(Math.max(0.2, val / baseSize).toFixed(2));
    updateNode(node.id, { scale: nextScale }, true);
  };

  const updateVec3 = (field: 'position' | 'rotation' | 'scale', axis: 0 | 1 | 2, val: number) => {
    const next = [...node[field]] as [number, number, number];
    const safeVal = Number.isFinite(val) ? val : 0;
    if (field === 'rotation') {
      next[axis] = Number(((safeVal * Math.PI) / 180).toFixed(4));
    } else if (field === 'scale' && uniformScale && node.scale[axis] > 0) {
      const ratio = Math.max(0.15, safeVal) / node.scale[axis];
      next[0] = Number(Math.max(0.2, node.scale[0] * ratio).toFixed(2));
      next[1] = Number(Math.max(0.2, node.scale[1] * ratio).toFixed(2));
      next[2] = Number(Math.max(0.2, node.scale[2] * ratio).toFixed(2));
    } else {
      next[axis] = field === 'scale' ? Math.max(0.2, safeVal) : safeVal;
    }
    updateNode(node.id, { [field]: next }, true);
  };

  return (
    <div className="space-y-2.5">
      {/* Header Badge & Quick Actions */}
      <div
        className="rounded-[10px] p-3"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-strong)',
        }}
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase"
            style={{
              background: 'var(--bg-accent-soft)',
              color: 'var(--accent-secondary)',
              border: '1px solid var(--border-accent)',
            }}
          >
            {node.type.replace('_', ' ')}
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => toggleNodeVisibility(node.id)}
              title={node.visible === false ? 'Show object' : 'Hide object'}
              className="p-1 rounded hover:opacity-80"
              style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            >
              {node.visible === false ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
            <button
              onClick={() => toggleNodeLock(node.id)}
              title={node.locked ? 'Unlock object' : 'Lock object'}
              className="p-1 rounded hover:opacity-80"
              style={{
                background: node.locked ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
                border: '1px solid var(--border-subtle)',
                color: node.locked ? '#f59e0b' : 'inherit',
              }}
            >
              {node.locked ? <Lock size={12} /> : <Unlock size={12} />}
            </button>
            <button
              onClick={() => saveNodeAsTemplate(node.id)}
              title="Save as reusable template"
              className="p-1 rounded hover:opacity-80"
              style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            >
              <BookmarkPlus size={12} />
            </button>
            <button
              onClick={duplicateSelection}
              title="Duplicate (Ctrl+D)"
              className="p-1 rounded hover:opacity-80"
              style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            >
              <Copy size={12} />
            </button>
            <button
              onClick={deleteSelection}
              disabled={Boolean(node.locked)}
              title={node.locked ? 'Unlock object before deleting' : 'Delete (Del)'}
              className="p-1 rounded hover:opacity-80 text-red-400 disabled:opacity-35"
              style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>

        <input
          type="text"
          aria-label="Component name"
          disabled={Boolean(node.locked)}
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={() => {
            if (!node.locked && nameDraft.trim() && nameDraft.trim() !== node.name) {
              renameNode(node.id, nameDraft);
            } else {
              setNameDraft(node.name);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              setNameDraft(node.name);
              e.currentTarget.blur();
            }
          }}
          className="w-full font-bold text-[14px] px-2 py-1 rounded-[7px] disabled:opacity-60"
          style={inputStyle}
        />

        {node.locked && (
          <div
            className="mt-2 flex items-center justify-between gap-2 px-2 py-1 rounded-[7px] text-[10.5px] font-semibold"
            style={{
              background: 'var(--bg-warning-soft)',
              border: '1px solid rgba(245, 158, 11, 0.45)',
              color: '#f59e0b',
            }}
          >
            <span>Component is locked</span>
            <button
              type="button"
              onClick={() => toggleNodeLock(node.id)}
              className="px-2 py-0.5 rounded text-[10px] font-bold"
              style={{ background: 'var(--bg-panel)', color: 'var(--text-primary)' }}
            >
              Unlock
            </button>
          </div>
        )}
      </div>

      {/* Visibility / Lock Status Strip (always enabled so user can inspect or unlock) */}
      <div
        className="rounded-[9px] px-2.5 py-1.5 flex items-center justify-between gap-2"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          Object State
        </span>
        <div className="flex items-center gap-3">
          <ToggleSwitch
            size="sm"
            checked={node.visible !== false}
            onChange={(checked) => updateNode(node.id, { visible: checked }, true)}
            label="Show"
            ariaLabel="Show object"
          />
          <ToggleSwitch
            size="sm"
            checked={Boolean(node.locked)}
            onChange={(checked) => updateNode(node.id, { locked: checked }, true)}
            label="Lock"
            ariaLabel="Lock object"
          />
        </div>
      </div>

      <fieldset disabled={Boolean(node.locked)} className="space-y-2.5 min-w-0 disabled:opacity-65">
      {/* Shared Text & Label Styling */}
      <TextStyleSection
        value={resolvedNodeText}
        onChange={(patch, record) => updateNodeTextStyle(node.id, patch, record)}
        hasCustomPosition={hasMovedNodeLabel}
        onResetPosition={() => resetNodeLabelPosition(node.id)}
        defaultSizeLabel="Default Node Size"
        defaultSizeValue={defaultNodeSize}
        onChangeDefaultSize={(sz) => updateSceneSettings({ defaultNodeLabelSize: sz }, true)}
        applyToAllLabel={`Apply ${resolvedNodeText.size}px to all node labels`}
        onApplySizeToAll={() => applyTextSizeToAllNodes(resolvedNodeText.size)}
      />

      {/* GENERAL PROPERTIES (Transform, W/H/D, Appearance, Visibility & Lock) */}
      <SectionBox
        title="Transform & Layout"
        right={
          <button
            onClick={() => setUniformScale(!uniformScale)}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold"
            style={{
              background: uniformScale ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
              color: uniformScale ? 'var(--accent-secondary)' : 'var(--text-muted)',
            }}
            title="Toggle uniform scale lock"
          >
            <Link2 size={10} /> {uniformScale ? 'Uniform' : 'Free'}
          </button>
        }
      >
        {(['position', 'rotation', 'scale'] as const).map((field) => (
          <div key={field} className="space-y-1">
            <div className="text-[10.5px] capitalize" style={{ color: 'var(--text-muted)' }}>
              {field} {field === 'rotation' ? '(deg°)' : ''}
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(['X', 'Y', 'Z'] as const).map((axisLabel, idx) => {
                const displayVal =
                  field === 'rotation'
                    ? Math.round((node.rotation[idx] * 180) / Math.PI)
                    : Number(node[field][idx].toFixed(2));
                return (
                  <label key={axisLabel} className="flex items-center gap-1">
                    <span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>
                      {axisLabel}
                    </span>
                    <input
                      type="number"
                      step={field === 'rotation' ? 15 : field === 'scale' ? 0.1 : 0.25}
                      value={displayVal}
                      disabled={node.locked}
                      onChange={(e) => updateVec3(field, idx as 0 | 1 | 2, parseFloat(e.target.value))}
                      className="w-full disabled:opacity-50"
                      style={inputStyle}
                    />
                  </label>
                );
              })}
            </div>
          </div>
        ))}

        {/* Dimensions W / H / D */}
        <div className="space-y-1 pt-1">
          <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
            Dimensions (W / H / D)
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['W', 0, currentW],
                ['H', 1, currentH],
                ['D', 2, currentD],
              ] as Array<[string, 0 | 1 | 2, number]>
            ).map(([label, axis, val]) => (
              <label key={label} className="flex items-center gap-1">
                <span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>
                  {label}
                </span>
                <input
                  type="number"
                  step={0.1}
                  min={0.25}
                  disabled={node.locked}
                  value={val}
                  onChange={(e) => updateDimension(axis, parseFloat(e.target.value))}
                  className="w-full disabled:opacity-50"
                  style={inputStyle}
                />
              </label>
            ))}
          </div>
        </div>
      </SectionBox>

      {/* General Appearance */}
      <SectionBox title="Appearance & State">
        <FieldRow label={`Opacity (${Math.round((node.opacity ?? 1) * 100)}%)`}>
          <input
            type="range"
            min={0.15}
            max={1}
            step={0.05}
            value={node.opacity ?? 1}
            onChange={(e) => {
              opacitySession.ensureSnapshot();
              updateNode(node.id, { opacity: parseFloat(e.target.value) }, false);
            }}
            onPointerUp={opacitySession.endSession}
            onKeyUp={opacitySession.endSession}
            onBlur={opacitySession.endSession}
            className="w-24"
          />
        </FieldRow>
        <FieldRow label="Material">
          <select
            value={
              node.materialOverride ??
              ('materialType' in cfg ? cfg.materialType : 'anodized')
            }
            onChange={(e) =>
              updateNode(
                node.id,
                { materialOverride: e.target.value as MaterialOverrideType },
                true
              )
            }
            style={inputStyle}
          >
            <option value="anodized">Anodized</option>
            <option value="metallic">Metallic</option>
            <option value="matte">Matte</option>
            <option value="glass">Glass</option>
            <option value="wireframe">Wireframe</option>
          </select>
        </FieldRow>
        <FieldRow label="Primary Color">
          <input
            type="color"
            value={primaryColor}
            onChange={(e) => {
              colorSession.ensureSnapshot();
              updatePrimaryColor(e.target.value, false);
            }}
            onBlur={colorSession.endSession}
            className="w-7 h-6 bg-transparent border-0 cursor-pointer"
          />
        </FieldRow>
        <FieldRow label="Animation Playback">
          <div className="flex items-center gap-1.5">
            {!loopPlayback && (
              <span
                className="text-[9px] font-bold px-1 rounded"
                style={{ background: 'var(--bg-accent-soft)', color: 'var(--accent-secondary)' }}
                title="Saved per-component config; currently overridden by Global Once mode"
              >
                Saved
              </span>
            )}
            <div
              className="inline-flex rounded-[6px] p-0.5 gap-0.5"
              style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}
              role="group"
              aria-label="Component animation playback mode"
            >
              {(
                [
                  ['repeat', 'Repeat'],
                  ['once', 'Once'],
                ] as const
              ).map(([val, lbl]) => {
                const current = node.animationLoop === 'once' ? 'once' : 'repeat';
                const active = current === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => updateNode(node.id, { animationLoop: val }, true)}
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
          </div>
        </FieldRow>
      </SectionBox>

      {/* SPECIALIZED INSPECTOR BY COMPONENT KIND */}
      {cfg.kind === 'server' && <ServerFields nodeId={node.id} cfg={cfg} />}
      {cfg.kind === 'user_group' && <UserGroupFields nodeId={node.id} cfg={cfg} />}
      {cfg.kind === 'database' && <DatabaseFields nodeId={node.id} cfg={cfg} />}
      {cfg.kind === 'api_gateway' && <ApiGatewayFields nodeId={node.id} cfg={cfg} />}
      {cfg.kind === 'network' && <NetworkFields nodeId={node.id} cfg={cfg} />}
      {cfg.kind === 'computing' && <ComputingFields nodeId={node.id} cfg={cfg} />}
      {cfg.kind === 'software' && <SoftwareFields nodeId={node.id} cfg={cfg} />}
      {cfg.kind === 'custom' && <CustomFields node={node} cfg={cfg} />}
      </fieldset>

      {/* Connection Ports */}
      <SectionBox title={`Connection Ports (${node.ports.length})`}>
        <div className="flex flex-wrap gap-1.5">
          {node.ports.map((port) => (
            <button
              key={port.id}
              onClick={() => startConnecting(node.id, port.id)}
              className="flex items-center gap-1 px-2 py-1 rounded-[6px] text-[11px] font-medium hover:opacity-90"
              style={{
                background: 'var(--bg-pill)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              title="Click to draw a 3D connection from this port"
            >
              <Cable size={11} style={{ color: 'var(--accent-secondary)' }} />
              {port.label}
            </button>
          ))}
        </div>
      </SectionBox>
    </div>
  );
};

// ---------------- SPECIALIZED SUB-INSPECTORS ----------------

const ServerFields: React.FC<{ nodeId: string; cfg: ServerConfig }> = ({ nodeId, cfg }) => {
  const update = useWorkspaceStore((s) => s.updateNodeConfig);
  const glowSession = useUndoEditSession();

  const addLayer = () => {
    const idx = cfg.layers.length + 1;
    const next = [
      ...cfg.layers,
      {
        id: createId('layer'),
        label: `Blade 0${idx}`,
        color: idx % 2 === 0 ? '#453e56' : '#353142',
        height: 0.26,
        active: true,
        loadPct: 40,
      },
    ];
    update(nodeId, { layers: next, rackUnits: next.length });
  };

  const removeLayer = (id: string) => {
    if (cfg.layers.length <= 1) return;
    const next = cfg.layers.filter((l) => l.id !== id);
    update(nodeId, { layers: next, rackUnits: next.length });
  };

  const updateLayer = (id: string, patch: Partial<ServerConfig['layers'][number]>) => {
    update(
      nodeId,
      {
        layers: cfg.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      },
      false
    );
  };

  return (
    <>
      <SectionBox
        title={`Server Layers (${cfg.layers.length})`}
        right={
          <button
            onClick={addLayer}
            className="flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold"
            style={{ background: 'var(--bg-accent-soft)', color: 'var(--accent-secondary)' }}
          >
            <Plus size={11} /> Add Layer
          </button>
        }
      >
        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
          {cfg.layers.map((layer, idx) => (
            <div
              key={layer.id}
              className="p-1.5 rounded-[7px] space-y-1"
              style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-subtle)' }}
            >
              <div className="flex items-center justify-between gap-1.5">
                <input
                  type="color"
                  value={layer.color}
                  onChange={(e) => updateLayer(layer.id, { color: e.target.value })}
                  className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                />
                <input
                  type="text"
                  value={layer.label}
                  onChange={(e) => updateLayer(layer.id, { label: e.target.value })}
                  className="flex-1 min-w-0"
                  style={inputStyle}
                />
                <ToggleSwitch
                  size="sm"
                  checked={layer.active}
                  onChange={(checked) => updateLayer(layer.id, { active: checked })}
                  label="Active"
                  title="Layer active"
                />
                <button
                  onClick={() => removeLayer(layer.id)}
                  disabled={cfg.layers.length <= 1}
                  className="p-0.5 opacity-60 hover:opacity-100 disabled:opacity-25"
                  title="Remove layer"
                >
                  <Trash2 size={11} />
                </button>
              </div>
              <div className="flex items-center gap-2 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                <span>L{idx + 1} H:</span>
                <input
                  type="range"
                  min={0.16}
                  max={0.6}
                  step={0.02}
                  value={layer.height}
                  onChange={(e) => updateLayer(layer.id, { height: parseFloat(e.target.value) })}
                  className="flex-1"
                />
                <span>Load {layer.loadPct}%</span>
              </div>
            </div>
          ))}
        </div>
      </SectionBox>

      <SectionBox title="Server Hardware & Chassis">
        <FieldRow label="Rack Units (U)">
          <input
            type="number"
            min={1}
            max={42}
            aria-label="Rack units"
            value={cfg.rackUnits}
            onChange={(e) => update(nodeId, { rackUnits: Math.max(1, parseInt(e.target.value, 10) || 1) })}
            className="w-14 text-right tabular-nums"
            style={inputStyle}
          />
        </FieldRow>
        <FieldRow label="Server Count">
          <input
            type="number"
            min={1}
            max={4}
            aria-label="Server count"
            value={cfg.serverCount ?? 1}
            onChange={(e) =>
              update(nodeId, { serverCount: Math.max(1, Math.min(4, parseInt(e.target.value, 10) || 1)) })
            }
            className="w-14 text-right tabular-nums"
            style={inputStyle}
          />
        </FieldRow>
        <div className="space-y-1 py-1">
          <div className="grid grid-cols-3 gap-1.5">
            <label className="space-y-0.5">
              <span className="block text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                CPU Cores
              </span>
              <input
                type="number"
                min={1}
                aria-label="CPU cores"
                value={cfg.cpuCores ?? 16}
                onChange={(e) => update(nodeId, { cpuCores: parseInt(e.target.value, 10) || 4 })}
                className="w-full tabular-nums"
                style={inputStyle}
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                RAM (GB)
              </span>
              <input
                type="number"
                min={1}
                aria-label="RAM GB"
                value={cfg.memoryGb ?? 64}
                onChange={(e) => update(nodeId, { memoryGb: parseInt(e.target.value, 10) || 16 })}
                className="w-full tabular-nums"
                style={inputStyle}
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                Disk (GB)
              </span>
              <input
                type="number"
                min={10}
                aria-label="Disk GB"
                value={cfg.storageGb ?? 1000}
                onChange={(e) => update(nodeId, { storageGb: parseInt(e.target.value, 10) || 500 })}
                className="w-full tabular-nums"
                style={inputStyle}
              />
            </label>
          </div>
        </div>
        <FieldRow label="Chassis Size">
          <label className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
            <span className="font-bold">W</span>
            <input
              type="number"
              step={0.1}
              min={0.6}
              max={3}
              aria-label="Chassis width"
              value={cfg.width}
              onChange={(e) => update(nodeId, { width: parseFloat(e.target.value) || 1 })}
              className="w-12 text-right tabular-nums"
              style={inputStyle}
            />
          </label>
          <label className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
            <span className="font-bold">D</span>
            <input
              type="number"
              step={0.1}
              min={0.6}
              max={3}
              aria-label="Chassis depth"
              value={cfg.depth}
              onChange={(e) => update(nodeId, { depth: parseFloat(e.target.value) || 1 })}
              className="w-12 text-right tabular-nums"
              style={inputStyle}
            />
          </label>
        </FieldRow>
        <FieldRow label="Colors">
          <label
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10px]"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <input
              type="color"
              value={cfg.bodyColor}
              onChange={(e) => update(nodeId, { bodyColor: e.target.value })}
              className="w-4 h-4 cursor-pointer bg-transparent border-0 p-0"
              aria-label="Chassis body color"
            />
            <span>Body</span>
          </label>
          <label
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10px]"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <input
              type="color"
              value={cfg.ledColor}
              onChange={(e) => update(nodeId, { ledColor: e.target.value })}
              className="w-4 h-4 cursor-pointer bg-transparent border-0 p-0"
              aria-label="LED color"
            />
            <span>LED</span>
          </label>
        </FieldRow>
        <FieldRow label="Front Panel">
          <select
            value={cfg.frontPanelDesign}
            onChange={(e) =>
              update(nodeId, { frontPanelDesign: e.target.value as ServerConfig['frontPanelDesign'] })
            }
            style={inputStyle}
          >
            <option value="blades">Blades</option>
            <option value="mesh">Mesh</option>
            <option value="telemetry">Telemetry</option>
            <option value="minimal">Minimal</option>
          </select>
        </FieldRow>
        <FieldRow label="Chassis Material">
          <select
            value={cfg.materialType}
            onChange={(e) =>
              update(nodeId, { materialType: e.target.value as ServerConfig['materialType'] })
            }
            style={inputStyle}
          >
            <option value="anodized">Anodized</option>
            <option value="metallic">Metallic</option>
            <option value="matte">Matte</option>
            <option value="glass">Glass</option>
          </select>
        </FieldRow>
        <FieldRow label="Edge Border">
          <select
            value={cfg.borderStyle}
            onChange={(e) =>
              update(nodeId, { borderStyle: e.target.value as ServerConfig['borderStyle'] })
            }
            style={inputStyle}
          >
            <option value="crisp">Crisp</option>
            <option value="bevel">Bevel</option>
            <option value="wireframe">Wire</option>
          </select>
        </FieldRow>
        <FieldRow label={`Cooling Fans (${cfg.fanCount})`}>
          <input
            type="range"
            min={0}
            max={4}
            value={cfg.fanCount}
            onChange={(e) => update(nodeId, { fanCount: parseInt(e.target.value, 10) })}
            className="w-24"
          />
        </FieldRow>
        <FieldRow label="Fan Spin">
          <ToggleSwitch
            size="sm"
            checked={cfg.fanAnimations}
            onChange={(checked) => update(nodeId, { fanAnimations: checked })}
            label="Spin fans"
          />
        </FieldRow>
        <FieldRow label="Status LEDs">
          <ToggleSwitch
            size="sm"
            checked={cfg.ledIndicators}
            onChange={(checked) => update(nodeId, { ledIndicators: checked })}
            label="LEDs lit"
          />
        </FieldRow>
        <FieldRow label="Power Status">
          <select
            value={cfg.powerStatus}
            onChange={(e) =>
              update(nodeId, { powerStatus: e.target.value as ServerConfig['powerStatus'] })
            }
            style={inputStyle}
          >
            <option value="online">Online</option>
            <option value="standby">Standby</option>
            <option value="maintenance">Maint</option>
            <option value="offline">Offline</option>
          </select>
        </FieldRow>
        <FieldRow label={`Glow (${cfg.glowIntensity.toFixed(1)})`}>
          <input
            type="range"
            min={0}
            max={2}
            step={0.1}
            value={cfg.glowIntensity}
            onChange={(e) => {
              glowSession.ensureSnapshot();
              update(nodeId, { glowIntensity: parseFloat(e.target.value) }, false);
            }}
            onPointerUp={glowSession.endSession}
            onKeyUp={glowSession.endSession}
            onBlur={glowSession.endSession}
            className="w-28"
          />
        </FieldRow>
      </SectionBox>
    </>
  );
};

const UserGroupFields: React.FC<{ nodeId: string; cfg: UserGroupConfig }> = ({ nodeId, cfg }) => {
  const update = useWorkspaceStore((s) => s.updateNodeConfig);
  const countSession = useUndoEditSession();
  const labelSession = useUndoEditSession();
  return (
    <SectionBox title="User Group Configuration">
      <FieldRow label={`User Count (${cfg.userCount})`}>
        <input
          type="range"
          min={1}
          max={100}
          value={cfg.userCount}
          onChange={(e) => {
            countSession.ensureSnapshot();
            update(nodeId, { userCount: parseInt(e.target.value) }, false);
          }}
          onPointerUp={countSession.endSession}
          onKeyUp={countSession.endSession}
          onBlur={countSession.endSession}
          className="w-24"
        />
        <input
          type="number"
          min={1}
          max={100}
          value={cfg.userCount}
          onChange={(e) =>
            update(nodeId, { userCount: Math.max(1, Math.min(100, parseInt(e.target.value) || 1)) })
          }
          className="w-14"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Badge Label">
        <input
          type="text"
          value={cfg.label}
          onChange={(e) => {
            labelSession.ensureSnapshot();
            update(nodeId, { label: e.target.value }, false);
          }}
          onBlur={labelSession.endSession}
          className="w-28"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Representation">
        <select
          value={cfg.representation}
          onChange={(e) =>
            update(nodeId, {
              representation: e.target.value as UserGroupConfig['representation'],
            })
          }
          style={inputStyle}
        >
          <option value="3d_figures">3D Figures</option>
          <option value="isometric_avatars">Iso Avatars</option>
          <option value="cluster_nodes">Cluster Nodes</option>
          <option value="icon_plinth">Icon Plinth</option>
        </select>
      </FieldRow>
      <FieldRow label="Group Spread">
        <select
          value={cfg.groupSize}
          onChange={(e) =>
            update(nodeId, { groupSize: e.target.value as UserGroupConfig['groupSize'] })
          }
          style={inputStyle}
        >
          <option value="compact">Compact</option>
          <option value="medium">Medium</option>
          <option value="spread">Spread</option>
        </select>
      </FieldRow>
      <FieldRow label="Animation Style">
        <select
          value={cfg.animationStyle}
          onChange={(e) =>
            update(nodeId, { animationStyle: e.target.value as UserGroupConfig['animationStyle'] })
          }
          style={inputStyle}
        >
          <option value="idle_bob">Idle Bob</option>
          <option value="pulse">Pulse</option>
          <option value="orbit">Orbit</option>
          <option value="static">Static</option>
        </select>
      </FieldRow>
      <FieldRow label="Activity Status">
        <select
          value={cfg.activityStatus}
          onChange={(e) =>
            update(nodeId, { activityStatus: e.target.value as UserGroupConfig['activityStatus'] })
          }
          style={inputStyle}
        >
          <option value="active">Active</option>
          <option value="burst">Traffic Burst</option>
          <option value="idle">Idle</option>
          <option value="offline">Offline</option>
        </select>
      </FieldRow>
      <FieldRow label="Body Color">
        <input
          type="color"
          value={cfg.bodyColor}
          onChange={(e) => update(nodeId, { bodyColor: e.target.value })}
          className="w-7 h-6 cursor-pointer bg-transparent border-0"
        />
      </FieldRow>
    </SectionBox>
  );
};

const DatabaseFields: React.FC<{ nodeId: string; cfg: DatabaseConfig }> = ({ nodeId, cfg }) => {
  const update = useWorkspaceStore((s) => s.updateNodeConfig);

  const addPlatter = () => {
    const next = [
      ...cfg.storageLayers,
      {
        id: createId('dbl'),
        label: `Tier ${cfg.storageLayers.length + 1}`,
        color: cfg.layerColor,
        active: true,
      },
    ];
    update(nodeId, { storageLayers: next });
  };

  return (
    <>
      <SectionBox
        title={`Storage Layers (${cfg.storageLayers.length})`}
        right={
          <button
            onClick={addPlatter}
            className="flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold"
            style={{ background: 'var(--bg-accent-soft)', color: 'var(--accent-secondary)' }}
          >
            <Plus size={11} /> Add Tier
          </button>
        }
      >
        <div className="space-y-1">
          {cfg.storageLayers.map((l) => (
            <div key={l.id} className="flex items-center gap-1.5">
              <input
                type="color"
                value={l.color}
                onChange={(e) =>
                  update(
                    nodeId,
                    {
                      storageLayers: cfg.storageLayers.map((x) =>
                        x.id === l.id ? { ...x, color: e.target.value } : x
                      ),
                    },
                    false
                  )
                }
                className="w-5 h-5 bg-transparent border-0 cursor-pointer"
              />
              <input
                type="text"
                value={l.label}
                onChange={(e) =>
                  update(
                    nodeId,
                    {
                      storageLayers: cfg.storageLayers.map((x) =>
                        x.id === l.id ? { ...x, label: e.target.value } : x
                      ),
                    },
                    false
                  )
                }
                className="flex-1 min-w-0"
                style={inputStyle}
              />
              <button
                disabled={cfg.storageLayers.length <= 1}
                onClick={() =>
                  update(nodeId, {
                    storageLayers: cfg.storageLayers.filter((x) => x.id !== l.id),
                  })
                }
                className="p-1 opacity-60 hover:opacity-100 disabled:opacity-25"
              >
                <Trash2 size={11} />
              </button>
            </div>
          ))}
        </div>
      </SectionBox>

      <SectionBox title="Database Engine & Metrics">
        <FieldRow label="Engine Type">
          <input
            type="text"
            value={cfg.dbType}
            onChange={(e) => update(nodeId, { dbType: e.target.value })}
            className="w-32"
            style={inputStyle}
          />
        </FieldRow>
        <FieldRow label="Capacity (GB)">
          <input
            type="number"
            aria-label="Storage capacity GB"
            value={cfg.storageCapacityGb}
            onChange={(e) => update(nodeId, { storageCapacityGb: parseInt(e.target.value, 10) || 100 })}
            className="w-16 text-right tabular-nums"
            style={inputStyle}
          />
        </FieldRow>
        <FieldRow label="Storage Used (%)">
          <input
            type="number"
            min={0}
            max={100}
            aria-label="Storage used percent"
            value={cfg.storageUsedPct}
            onChange={(e) =>
              update(nodeId, { storageUsedPct: Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0)) })
            }
            className="w-14 text-right tabular-nums"
            style={inputStyle}
          />
        </FieldRow>
        <FieldRow label="Replicas">
          <input
            type="number"
            min={0}
            max={4}
            aria-label="Replica count"
            value={cfg.replicas ?? 0}
            onChange={(e) =>
              update(nodeId, { replicas: Math.max(0, Math.min(4, parseInt(e.target.value, 10) || 0)) })
            }
            className="w-14 text-right tabular-nums"
            style={inputStyle}
          />
        </FieldRow>
        <FieldRow label="Tables Count">
          <input
            type="number"
            min={0}
            aria-label="Tables count"
            value={cfg.tablesCount ?? 12}
            onChange={(e) => update(nodeId, { tablesCount: Math.max(0, parseInt(e.target.value, 10) || 0) })}
            className="w-16 text-right tabular-nums"
            style={inputStyle}
          />
        </FieldRow>
        <FieldRow label="Cylinder">
          <label className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
            <span className="font-bold">R</span>
            <input
              type="number"
              step={0.05}
              min={0.35}
              max={1.2}
              aria-label="Cylinder radius"
              value={cfg.cylinderRadius}
              onChange={(e) => update(nodeId, { cylinderRadius: parseFloat(e.target.value) || 0.5 })}
              className="w-12 text-right tabular-nums"
              style={inputStyle}
            />
          </label>
          <label className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
            <span className="font-bold">H</span>
            <input
              type="number"
              step={0.1}
              min={0.4}
              max={2.4}
              aria-label="Cylinder height"
              value={cfg.cylinderHeight}
              onChange={(e) => update(nodeId, { cylinderHeight: parseFloat(e.target.value) || 0.9 })}
              className="w-12 text-right tabular-nums"
              style={inputStyle}
            />
          </label>
        </FieldRow>
        <FieldRow label="R/W Activity">
          <select
            value={cfg.rwIndicator}
            onChange={(e) =>
              update(nodeId, { rwIndicator: e.target.value as DatabaseConfig['rwIndicator'] })
            }
            style={inputStyle}
          >
            <option value="read_write">Read + Write</option>
            <option value="read">Read Heavy</option>
            <option value="write">Write Heavy</option>
            <option value="idle">Idle</option>
          </select>
        </FieldRow>
        <FieldRow label="Visualization">
          <select
            value={cfg.dataVisualization}
            onChange={(e) =>
              update(nodeId, {
                dataVisualization: e.target.value as DatabaseConfig['dataVisualization'],
              })
            }
            style={inputStyle}
          >
            <option value="stacked_platters">Stacked Platters</option>
            <option value="ring_fill">Ring Fill</option>
            <option value="pulse_core">Pulse Core</option>
          </select>
        </FieldRow>
        <FieldRow label="Query Pulse">
          <ToggleSwitch
            size="sm"
            checked={cfg.queryAnimation}
            onChange={(checked) => update(nodeId, { queryAnimation: checked })}
            label="Animate pulse"
          />
        </FieldRow>
        <FieldRow label="Engine Status">
          <select
            value={cfg.activeStatus}
            onChange={(e) =>
              update(nodeId, { activeStatus: e.target.value as DatabaseConfig['activeStatus'] })
            }
            style={inputStyle}
          >
            <option value="online">Online</option>
            <option value="syncing">Syncing</option>
            <option value="readonly">Read-Only</option>
            <option value="offline">Offline</option>
          </select>
        </FieldRow>
      </SectionBox>
    </>
  );
};

const ApiGatewayFields: React.FC<{ nodeId: string; cfg: ApiGatewayConfig }> = ({ nodeId, cfg }) => {
  const update = useWorkspaceStore((s) => s.updateNodeConfig);
  return (
    <SectionBox title="API Gateway Routing">
      <FieldRow label="Entry Points">
        <input
          type="number"
          min={1}
          max={8}
          value={cfg.entryPoints}
          onChange={(e) => update(nodeId, { entryPoints: Math.max(1, parseInt(e.target.value, 10) || 1) })}
          className="w-16 text-right tabular-nums"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Outgoing Lanes">
        <input
          type="number"
          min={1}
          max={8}
          value={cfg.outgoingConnections}
          onChange={(e) =>
            update(nodeId, { outgoingConnections: Math.max(1, parseInt(e.target.value, 10) || 1) })
          }
          className="w-16 text-right tabular-nums"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Routing Policy">
        <select
          value={cfg.routingMode}
          onChange={(e) =>
            update(nodeId, { routingMode: e.target.value as ApiGatewayConfig['routingMode'] })
          }
          style={inputStyle}
        >
          <option value="path_based">Path Based</option>
          <option value="round_robin">Round Robin</option>
          <option value="weighted">Weighted</option>
          <option value="least_conn">Least Conn</option>
        </select>
      </FieldRow>
      <FieldRow label="Request Counter">
        <input
          type="number"
          aria-label="Request counter"
          value={cfg.requestCounter}
          onChange={(e) => update(nodeId, { requestCounter: parseInt(e.target.value, 10) || 0 })}
          className="w-20 text-right tabular-nums"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Gateway Color">
        <input
          type="color"
          aria-label="Gateway color"
          value={cfg.gatewayColor}
          onChange={(e) => update(nodeId, { gatewayColor: e.target.value })}
          className="w-6 h-6 bg-transparent border-0 cursor-pointer"
        />
      </FieldRow>
      <FieldRow label="Health Status">
        <select
          value={cfg.statusIndicator}
          onChange={(e) =>
            update(nodeId, { statusIndicator: e.target.value as ApiGatewayConfig['statusIndicator'] })
          }
          style={inputStyle}
        >
          <option value="healthy">Healthy</option>
          <option value="degraded">Degraded</option>
          <option value="throttled">Throttled</option>
        </select>
      </FieldRow>
      <FieldRow label="Processing Spin">
        <ToggleSwitch
          size="sm"
          checked={cfg.processingAnimation}
          onChange={(checked) => update(nodeId, { processingAnimation: checked })}
          label="Spin ring"
        />
      </FieldRow>
    </SectionBox>
  );
};

const NetworkFields: React.FC<{ nodeId: string; cfg: NetworkDeviceConfig }> = ({ nodeId, cfg }) => {
  const update = useWorkspaceStore((s) => s.updateNodeConfig);
  const protoSession = useUndoEditSession();
  const routeSession = useUndoEditSession();
  return (
    <SectionBox title="Network Fabric Parameters">
      <FieldRow label="Port Count">
        <input
          type="number"
          min={1}
          max={64}
          aria-label="Port count"
          value={cfg.portCount}
          onChange={(e) => update(nodeId, { portCount: parseInt(e.target.value, 10) || 4 })}
          className="w-14 text-right tabular-nums"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Throughput (Gbps)">
        <input
          type="number"
          min={1}
          aria-label="Throughput Gbps"
          value={cfg.throughputGbps}
          onChange={(e) => update(nodeId, { throughputGbps: parseInt(e.target.value, 10) || 10 })}
          className="w-16 text-right tabular-nums"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Firewall Rules">
        <input
          type="number"
          min={0}
          aria-label="Rule count"
          value={cfg.ruleCount}
          onChange={(e) => update(nodeId, { ruleCount: parseInt(e.target.value, 10) || 0 })}
          className="w-16 text-right tabular-nums"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Antennas">
        <input
          type="number"
          min={0}
          max={4}
          aria-label="Antenna count"
          value={cfg.antennaCount}
          onChange={(e) => update(nodeId, { antennaCount: parseInt(e.target.value, 10) || 0 })}
          className="w-14 text-right tabular-nums"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Protocol">
        <input
          type="text"
          value={cfg.protocol ?? 'TCP / BGP'}
          onChange={(e) => {
            protoSession.ensureSnapshot();
            update(nodeId, { protocol: e.target.value }, false);
          }}
          onBlur={protoSession.endSession}
          className="w-28"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Routing Policy">
        <input
          type="text"
          value={cfg.routingConfig ?? 'Default L3'}
          onChange={(e) => {
            routeSession.ensureSnapshot();
            update(nodeId, { routingConfig: e.target.value }, false);
          }}
          onBlur={routeSession.endSession}
          className="w-28"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Colors">
        <label
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10px]"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          <input
            type="color"
            value={cfg.bodyColor}
            onChange={(e) => update(nodeId, { bodyColor: e.target.value })}
            className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0"
            aria-label="Body color"
          />
          <span>Body</span>
        </label>
        <label
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10px]"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          <input
            type="color"
            value={cfg.accentColor}
            onChange={(e) => update(nodeId, { accentColor: e.target.value })}
            className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0"
            aria-label="Accent color"
          />
          <span>Accent</span>
        </label>
      </FieldRow>
      <FieldRow label="Effects">
        <ToggleSwitch
          size="sm"
          checked={cfg.shieldActive}
          onChange={(checked) => update(nodeId, { shieldActive: checked })}
          label="Shield"
        />
        <ToggleSwitch
          size="sm"
          checked={cfg.pulseAnimation}
          onChange={(checked) => update(nodeId, { pulseAnimation: checked })}
          label="Pulse"
        />
      </FieldRow>
    </SectionBox>
  );
};

const ComputingFields: React.FC<{ nodeId: string; cfg: ComputingDeviceConfig }> = ({
  nodeId,
  cfg,
}) => {
  const update = useWorkspaceStore((s) => s.updateNodeConfig);
  return (
    <SectionBox title="Compute Hardware">
      <FieldRow label="CPU Cores">
        <input
          type="number"
          min={1}
          aria-label="CPU cores"
          value={cfg.cpuCores}
          onChange={(e) => update(nodeId, { cpuCores: parseInt(e.target.value, 10) || 2 })}
          className="w-14 text-right tabular-nums"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Memory (GB)">
        <input
          type="number"
          min={1}
          aria-label="Memory GB"
          value={cfg.memoryGb}
          onChange={(e) => update(nodeId, { memoryGb: parseInt(e.target.value, 10) || 4 })}
          className="w-16 text-right tabular-nums"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="OS Label">
        <input
          type="text"
          aria-label="OS label"
          value={cfg.osLabel}
          onChange={(e) => update(nodeId, { osLabel: e.target.value })}
          className="w-28"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Instances">
        <input
          type="number"
          min={1}
          max={4}
          aria-label="Instance count"
          value={cfg.instancesCount}
          onChange={(e) =>
            update(nodeId, { instancesCount: Math.max(1, Math.min(4, parseInt(e.target.value, 10) || 1)) })
          }
          className="w-14 text-right tabular-nums"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Cloud Provider">
        <input
          type="text"
          aria-label="Cloud provider"
          value={cfg.provider ?? 'AWS'}
          onChange={(e) => update(nodeId, { provider: e.target.value }, false)}
          className="w-24"
          style={inputStyle}
          placeholder="Provider"
        />
      </FieldRow>
      <FieldRow label="Region">
        <input
          type="text"
          aria-label="Region"
          value={cfg.region ?? 'us-east-1'}
          onChange={(e) => update(nodeId, { region: e.target.value }, false)}
          className="w-28"
          style={inputStyle}
          placeholder="Region"
        />
      </FieldRow>
      <FieldRow label="Services">
        <input
          type="text"
          value={cfg.services ?? ''}
          onChange={(e) => update(nodeId, { services: e.target.value }, false)}
          className="w-32"
          style={inputStyle}
          placeholder="EC2, EKS..."
        />
      </FieldRow>
      <FieldRow label="Colors">
        <label
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10px]"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          <input
            type="color"
            value={cfg.bodyColor}
            onChange={(e) => update(nodeId, { bodyColor: e.target.value })}
            className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0"
            aria-label="Body color"
          />
          <span>Body</span>
        </label>
        <label
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10px]"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          <input
            type="color"
            value={cfg.screenColor}
            onChange={(e) => update(nodeId, { screenColor: e.target.value })}
            className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0"
            aria-label="Screen color"
          />
          <span>Screen</span>
        </label>
      </FieldRow>
    </SectionBox>
  );
};

const SoftwareFields: React.FC<{ nodeId: string; cfg: SoftwareServiceConfig }> = ({
  nodeId,
  cfg,
}) => {
  const update = useWorkspaceStore((s) => s.updateNodeConfig);
  return (
    <SectionBox title="Software Runtime">
      <FieldRow label="Runtime">
        <input
          type="text"
          aria-label="Runtime name"
          value={cfg.runtime}
          onChange={(e) => update(nodeId, { runtime: e.target.value })}
          className="w-28"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Version">
        <input
          type="text"
          aria-label="Runtime version"
          value={cfg.version}
          onChange={(e) => update(nodeId, { version: e.target.value })}
          className="w-20"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Concurrency">
        <input
          type="number"
          min={1}
          aria-label="Concurrency"
          value={cfg.concurrency}
          onChange={(e) => update(nodeId, { concurrency: parseInt(e.target.value, 10) || 1 })}
          className="w-16 text-right tabular-nums"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Queue Depth">
        <input
          type="number"
          min={0}
          aria-label="Queue depth"
          value={cfg.queueDepth}
          onChange={(e) => update(nodeId, { queueDepth: parseInt(e.target.value, 10) || 0 })}
          className="w-14 text-right tabular-nums"
          style={inputStyle}
        />
      </FieldRow>
      <FieldRow label="Service Status">
        <select
          value={cfg.activeStatus}
          onChange={(e) =>
            update(nodeId, { activeStatus: e.target.value as SoftwareServiceConfig['activeStatus'] })
          }
          style={inputStyle}
        >
          <option value="running">Running</option>
          <option value="processing">Processing</option>
          <option value="paused">Paused</option>
          <option value="error">Error</option>
        </select>
      </FieldRow>
      <FieldRow label="Processing Pulse">
        <ToggleSwitch
          size="sm"
          checked={cfg.processingAnimation}
          onChange={(checked) => update(nodeId, { processingAnimation: checked })}
          label="Animate"
        />
      </FieldRow>
      <FieldRow label="Colors">
        <label
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10px]"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          <input
            type="color"
            value={cfg.bodyColor}
            onChange={(e) => update(nodeId, { bodyColor: e.target.value })}
            className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0"
            aria-label="Body color"
          />
          <span>Body</span>
        </label>
        <label
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10px]"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          <input
            type="color"
            value={cfg.accentColor}
            onChange={(e) => update(nodeId, { accentColor: e.target.value })}
            className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0"
            aria-label="Accent color"
          />
          <span>Accent</span>
        </label>
      </FieldRow>
    </SectionBox>
  );
};

const CustomFields: React.FC<{ node: SceneNode; cfg: CustomObjectConfig }> = ({ node, cfg }) => {
  const updateConfig = useWorkspaceStore((s) => s.updateNodeConfig);
  const updateNode = useWorkspaceStore((s) => s.updateNode);
  const textSession = useUndoEditSession();

  const addProp = () => {
    updateConfig(node.id, {
      customProperties: [
        ...cfg.customProperties,
        { id: createId('cp'), key: 'key', value: 'value' },
      ],
    });
  };

  return (
    <>
      <SectionBox title="Custom 3D Geometry & Material">
        <FieldRow label="Geometry">
          <select
            value={cfg.geometryType}
            onChange={(e) =>
              updateConfig(node.id, {
                geometryType: e.target.value as CustomObjectConfig['geometryType'],
              })
            }
            style={inputStyle}
          >
            <option value="box">Box</option>
            <option value="cylinder">Cylinder</option>
            <option value="sphere">Sphere</option>
            <option value="cone">Cone</option>
            <option value="torus">Torus</option>
            <option value="octahedron">Octahedron</option>
            <option value="text">3D Text</option>
            <option value="text_2d">2D Flat Text</option>
            <option value="empty">Empty Frame</option>
          </select>
        </FieldRow>
        {(cfg.geometryType === 'text' || cfg.geometryType === 'text_2d') && (
          <FieldRow label={cfg.geometryType === 'text_2d' ? '2D Text' : '3D Text'}>
            <input
              type="text"
              aria-label="3D Text content"
              value={cfg.textContent}
              onChange={(e) => {
                textSession.ensureSnapshot();
                const val = e.target.value;
                updateConfig(
                  node.id,
                  {
                    textContent: val,
                    ...(val.trim() ? { objectName: val.trim() } : {}),
                  },
                  false
                );
              }}
              onBlur={textSession.endSession}
              className="w-full max-w-[148px]"
              style={inputStyle}
            />
          </FieldRow>
        )}
        <div className="space-y-1 py-1">
          <span className="block text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
            Custom Size
          </span>
          <div className="grid grid-cols-3 gap-1">
            <label className="flex items-center gap-1">
              <span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>W</span>
              <input
                type="number"
                step={0.1}
                min={0.2}
                aria-label="Custom width"
                value={cfg.width}
                onChange={(e) => updateConfig(node.id, { width: parseFloat(e.target.value) || 1 })}
                className="w-full tabular-nums"
                style={inputStyle}
              />
            </label>
            <label className="flex items-center gap-1">
              <span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>H</span>
              <input
                type="number"
                step={0.1}
                min={0.2}
                aria-label="Custom height"
                value={cfg.height}
                onChange={(e) => updateConfig(node.id, { height: parseFloat(e.target.value) || 1 })}
                className="w-full tabular-nums"
                style={inputStyle}
              />
            </label>
            <label className="flex items-center gap-1">
              <span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>D</span>
              <input
                type="number"
                step={0.1}
                min={0.2}
                aria-label="Custom depth"
                value={cfg.depth}
                onChange={(e) => updateConfig(node.id, { depth: parseFloat(e.target.value) || 1 })}
                className="w-full tabular-nums"
                style={inputStyle}
              />
            </label>
          </div>
        </div>
        <FieldRow label="Material">
          <select
            value={cfg.materialType}
            onChange={(e) =>
              updateConfig(node.id, {
                materialType: e.target.value as CustomObjectConfig['materialType'],
              })
            }
            style={inputStyle}
          >
            <option value="matte">Matte</option>
            <option value="metallic">Metallic</option>
            <option value="glass">Glass</option>
            <option value="wireframe">Wireframe</option>
          </select>
        </FieldRow>
        <FieldRow label="Opacity">
          <input
            type="number"
            step={0.1}
            min={0.1}
            max={1}
            aria-label="Custom opacity"
            value={cfg.opacity}
            onChange={(e) => updateConfig(node.id, { opacity: parseFloat(e.target.value) || 1 })}
            className="w-14 text-right tabular-nums"
            style={inputStyle}
          />
        </FieldRow>
        <FieldRow label="Colors">
          <label
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10px]"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <input
              type="color"
              value={cfg.bodyColor}
              onChange={(e) => updateConfig(node.id, { bodyColor: e.target.value })}
              className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0"
              aria-label="Body color"
            />
            <span>Body</span>
          </label>
          <label
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] cursor-pointer text-[10px]"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <input
              type="color"
              value={cfg.accentColor}
              onChange={(e) => updateConfig(node.id, { accentColor: e.target.value })}
              className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0"
              aria-label="Accent color"
            />
            <span>Accent</span>
          </label>
        </FieldRow>
        <FieldRow label="Animation">
          <select
            value={cfg.animationBehavior}
            onChange={(e) =>
              updateConfig(node.id, {
                animationBehavior: e.target.value as CustomObjectConfig['animationBehavior'],
              })
            }
            style={inputStyle}
          >
            <option value="none">None</option>
            <option value="spin">Spin</option>
            <option value="float">Float</option>
            <option value="pulse">Pulse</option>
            <option value="orbit">Orbit</option>
          </select>
        </FieldRow>
        <FieldRow label={`Ports (${cfg.connectionPointCount})`}>
          <input
            type="number"
            min={1}
            max={8}
            value={cfg.connectionPointCount}
            onChange={(e) => {
              const count = Math.max(1, Math.min(8, parseInt(e.target.value) || 4));
              updateConfig(node.id, { connectionPointCount: count });
              updateNode(node.id, { ports: buildPortsForCount(count) }, false);
            }}
            className="w-16"
            style={inputStyle}
          />
        </FieldRow>
      </SectionBox>

      <SectionBox
        title="Custom Metadata"
        right={
          <button
            onClick={addProp}
            className="flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold"
            style={{ background: 'var(--bg-accent-soft)', color: 'var(--accent-secondary)' }}
          >
            <Plus size={11} /> Add
          </button>
        }
      >
        <div className="space-y-1">
          {cfg.customProperties.map((prop) => (
            <div key={prop.id} className="flex items-center gap-1">
              <input
                type="text"
                value={prop.key}
                onChange={(e) =>
                  updateConfig(
                    node.id,
                    {
                      customProperties: cfg.customProperties.map((p) =>
                        p.id === prop.id ? { ...p, key: e.target.value } : p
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
                value={prop.value}
                onChange={(e) =>
                  updateConfig(
                    node.id,
                    {
                      customProperties: cfg.customProperties.map((p) =>
                        p.id === prop.id ? { ...p, value: e.target.value } : p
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
                  updateConfig(node.id, {
                    customProperties: cfg.customProperties.filter((p) => p.id !== prop.id),
                  })
                }
                className="p-1 opacity-60 hover:opacity-100"
              >
                <Trash2 size={11} />
              </button>
            </div>
          ))}
        </div>
      </SectionBox>
    </>
  );
};
