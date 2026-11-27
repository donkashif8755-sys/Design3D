import React, { useEffect, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  Focus,
  Group,
  Lock,
  Sliders,
  Sparkles,
  Trash2,
  Ungroup,
  Unlock,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { LabelDisplayMode } from '../../types/workspace';
import { ComponentInspector } from './ComponentInspector';
import { ConnectionInspector } from './ConnectionInspector';
import { getEffectiveLabelMode } from '../../engine/labelLayout';
import { ToggleSwitch } from '../common/ToggleSwitch';

export const RightInspector: React.FC = () => {
  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const selectedNodeIds = useWorkspaceStore((s) => s.selectedNodeIds);
  const selectedGroupIds = useWorkspaceStore((s) => s.selectedGroupIds);
  const selectedConnectionId = useWorkspaceStore((s) => s.selectedConnectionId);
  const updateSceneSettings = useWorkspaceStore((s) => s.updateSceneSettings);
  const groupSelection = useWorkspaceStore((s) => s.groupSelection);
  const ungroupSelection = useWorkspaceStore((s) => s.ungroupSelection);
  const duplicateSelection = useWorkspaceStore((s) => s.duplicateSelection);
  const deleteSelection = useWorkspaceStore((s) => s.deleteSelection);
  const clearActiveScene = useWorkspaceStore((s) => s.clearActiveScene);
  const renameGroup = useWorkspaceStore((s) => s.renameGroup);
  const applyTextSizeToAllNodes = useWorkspaceStore((s) => s.applyTextSizeToAllNodes);
  const applyTitleSizeToAllPaths = useWorkspaceStore((s) => s.applyTitleSizeToAllPaths);
  const autoArrangeLabels = useWorkspaceStore((s) => s.autoArrangeLabels);
  const toggleGroupLocked = useWorkspaceStore((s) => s.toggleGroupLocked);
  const toggleGroupVisible = useWorkspaceStore((s) => s.toggleGroupVisible);
  const triggerCameraCommand = useWorkspaceStore((s) => s.triggerCameraCommand);

  const selectedConnection = selectedConnectionId
    ? activeScene.connections.find((c) => c.id === selectedConnectionId)
    : undefined;

  const selectedGroup =
    selectedGroupIds.length === 1
      ? activeScene.groups.find((g) => g.id === selectedGroupIds[0])
      : undefined;

  const [groupNameDraft, setGroupNameDraft] = useState(selectedGroup?.name ?? '');
  useEffect(() => {
    setGroupNameDraft(selectedGroup?.name ?? '');
  }, [selectedGroup?.id, selectedGroup?.name]);

  const selectedNode =
    selectedNodeIds.length === 1
      ? activeScene.nodes.find((n) => n.id === selectedNodeIds[0])
      : undefined;

  return (
    <div className="flex flex-col h-full min-w-0 overflow-y-auto overflow-x-hidden gap-[10px] lg:gap-[14px]">
      {/* Main Contextual Card */}
      <div
        className="rounded-[10px] pt-[15px] px-[16px] pb-[12px] space-y-3"
        style={{
          background: 'var(--bg-panel)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between">
          <span
            className="text-[11px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            {selectedConnection
              ? 'CONNECTION INSPECTOR'
              : selectedGroup
              ? 'GROUP INSPECTOR'
              : selectedNode
              ? 'COMPONENT INSPECTOR'
              : selectedNodeIds.length > 1
              ? `MULTI-SELECT (${selectedNodeIds.length})`
              : 'WORKSPACE INSPECTOR'}
          </span>
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-bold"
            style={{
              background: 'var(--bg-pill)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            {activeScene.name}
          </span>
        </div>

        {selectedConnection ? (
          <ConnectionInspector connection={selectedConnection} />
        ) : selectedGroup && selectedNodeIds.length >= 1 ? (
          <div className="space-y-2.5">
            <input
              type="text"
              aria-label="Group name"
              value={groupNameDraft}
              onChange={(e) => setGroupNameDraft(e.target.value)}
              onBlur={() => {
                if (groupNameDraft.trim() && groupNameDraft.trim() !== selectedGroup.name) {
                  renameGroup(selectedGroup.id, groupNameDraft);
                } else {
                  setGroupNameDraft(selectedGroup.name);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setGroupNameDraft(selectedGroup.name);
                  e.currentTarget.blur();
                }
              }}
              className="w-full font-bold text-[14px] px-2.5 py-1.5 rounded-[7px]"
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
              {selectedGroup.nodeIds.length} child node(s) in group. Ctrl+click a node in the
              viewport or click a child layer to edit an individual component.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => toggleGroupVisible(selectedGroup.id)}
                className="tactile-btn flex items-center justify-center gap-1.5 py-2 rounded-[8px] text-[11.5px] font-bold"
                style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)' }}
              >
                {selectedGroup.visible === false ? <EyeOff size={13} /> : <Eye size={13} />}
                {selectedGroup.visible === false ? 'Show' : 'Hide'}
              </button>
              <button
                onClick={() => toggleGroupLocked(selectedGroup.id)}
                className="tactile-btn flex items-center justify-center gap-1.5 py-2 rounded-[8px] text-[11.5px] font-bold"
                style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)' }}
              >
                {selectedGroup.locked ? <Lock size={13} /> : <Unlock size={13} />}
                {selectedGroup.locked ? 'Unlock' : 'Lock'}
              </button>
              <button
                onClick={ungroupSelection}
                className="tactile-btn flex items-center justify-center gap-1.5 py-2 rounded-[8px] text-[11.5px] font-bold"
                style={{ background: 'var(--bg-pill-active)', color: 'var(--text-primary)' }}
              >
                <Ungroup size={13} /> Ungroup
              </button>
              <button
                onClick={() => triggerCameraCommand('focus')}
                className="tactile-btn flex items-center justify-center gap-1.5 py-2 rounded-[8px] text-[11.5px] font-bold"
                style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)' }}
              >
                <Focus size={13} /> Focus
              </button>
              <button
                onClick={duplicateSelection}
                className="tactile-btn flex items-center justify-center gap-1.5 py-2 rounded-[8px] text-[11.5px] font-bold"
                style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)' }}
              >
                <Copy size={13} /> Duplicate
              </button>
              <button
                onClick={deleteSelection}
                className="tactile-btn flex items-center justify-center gap-1.5 py-2 rounded-[8px] text-[11.5px] font-bold text-red-400"
                style={{ background: 'var(--bg-pill)' }}
              >
                <Trash2 size={13} /> Delete
              </button>
            </div>
          </div>
        ) : selectedNode ? (
          <ComponentInspector node={selectedNode} />
        ) : selectedNodeIds.length > 1 ? (
          <div className="space-y-2.5">
            <h2 className="text-[19px] font-extrabold" style={{ color: 'var(--text-primary)' }}>
              {selectedNodeIds.length} Objects Selected
            </h2>
            <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
              Group selected components into a hierarchical cluster, transform them together in
              the viewport, duplicate, or delete them.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={groupSelection}
                className="tactile-btn flex items-center justify-center gap-1.5 py-2 rounded-[8px] text-[11.5px] font-bold"
                style={{ background: 'var(--bg-pill-active)', color: 'var(--text-primary)' }}
              >
                <Group size={13} /> Group (Ctrl+G)
              </button>
              <button
                onClick={ungroupSelection}
                className="tactile-btn flex items-center justify-center gap-1.5 py-2 rounded-[8px] text-[11.5px] font-bold"
                style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)' }}
              >
                <Ungroup size={13} /> Ungroup
              </button>
              <button
                onClick={duplicateSelection}
                className="tactile-btn flex items-center justify-center gap-1.5 py-2 rounded-[8px] text-[11.5px] font-bold"
                style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)' }}
              >
                <Copy size={13} /> Duplicate
              </button>
              <button
                onClick={deleteSelection}
                className="tactile-btn flex items-center justify-center gap-1.5 py-2 rounded-[8px] text-[11.5px] font-bold text-red-400"
                style={{ background: 'var(--bg-pill)' }}
              >
                <Trash2 size={13} /> Delete
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                Scene & Render
              </h2>
              <span
                className="px-2 py-0.5 rounded text-[10px] font-bold"
                style={{
                  background: 'var(--bg-pill)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                {activeScene.nodes.length}N · {activeScene.connections.length}P
              </span>
            </div>

            <div
              className="rounded-[9px] p-2.5 space-y-2"
              style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-bold" style={{ color: 'var(--accent-secondary)' }}>
                <Sliders size={13} />
                ENVIRONMENT CONTROLS
              </div>

              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span style={{ color: 'var(--text-secondary)' }}>Show 3D Grid</span>
                <ToggleSwitch
                  size="sm"
                  checked={activeScene.showGrid}
                  onChange={(checked) => updateSceneSettings({ showGrid: checked })}
                  ariaLabel="Show 3D Grid"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span style={{ color: 'var(--text-secondary)' }}>Snap-to-Grid (Alt bypass)</span>
                <ToggleSwitch
                  size="sm"
                  checked={activeScene.snapToGrid}
                  onChange={(checked) => updateSceneSettings({ snapToGrid: checked })}
                  ariaLabel="Snap-to-Grid"
                />
              </div>

              <label className="flex items-center justify-between text-[12px]">
                <span style={{ color: 'var(--text-secondary)' }}>Labels View</span>
                <select
                  value={getEffectiveLabelMode(activeScene)}
                  onChange={(e) =>
                    updateSceneSettings(
                      { labelDisplayMode: e.target.value as LabelDisplayMode },
                      true
                    )
                  }
                  className="px-2 py-0.5 rounded text-[11.5px]"
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="all">All labels</option>
                  <option value="nodes">Nodes only</option>
                  <option value="selected">Selected only</option>
                  <option value="none">None</option>
                </select>
              </label>

              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="truncate" style={{ color: 'var(--text-secondary)' }}>Node Default Size</span>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <input
                    type="number"
                    min={10}
                    max={32}
                    aria-label="Node default label size"
                    value={activeScene.defaultNodeLabelSize ?? 12}
                    onChange={(e) =>
                      updateSceneSettings(
                        {
                          defaultNodeLabelSize: Math.max(
                            10,
                            Math.min(32, parseInt(e.target.value, 10) || 12)
                          ),
                        },
                        true
                      )
                    }
                    className="w-12 px-1.5 py-0.5 rounded text-[11.5px]"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      applyTextSizeToAllNodes(activeScene.defaultNodeLabelSize ?? 12)
                    }
                    aria-label="Apply node default size to all"
                    className="px-2 py-0.5 rounded text-[10.5px] font-bold"
                    style={{
                      background: 'var(--bg-accent-soft)',
                      color: 'var(--accent-secondary)',
                    }}
                  >
                    Apply all
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="truncate" style={{ color: 'var(--text-secondary)' }}>Path Default Size</span>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <input
                    type="number"
                    min={10}
                    max={32}
                    aria-label="Path default label size"
                    value={activeScene.defaultPathTitleSize ?? 12}
                    onChange={(e) =>
                      updateSceneSettings(
                        {
                          defaultPathTitleSize: Math.max(
                            10,
                            Math.min(32, parseInt(e.target.value, 10) || 12)
                          ),
                        },
                        true
                      )
                    }
                    className="w-12 px-1.5 py-0.5 rounded text-[11.5px]"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      applyTitleSizeToAllPaths(activeScene.defaultPathTitleSize ?? 12)
                    }
                    aria-label="Apply path default size to all"
                    className="px-2 py-0.5 rounded text-[10.5px] font-bold"
                    style={{
                      background: 'var(--bg-accent-soft)',
                      color: 'var(--accent-secondary)',
                    }}
                  >
                    Apply all
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => autoArrangeLabels()}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-[7px] text-[11.5px] font-bold"
                style={{
                  background: 'var(--bg-accent-soft)',
                  border: '1px solid var(--border-accent)',
                  color: 'var(--accent-secondary)',
                }}
                title="Automatically spread overlapping labels while keeping manually moved labels in place"
              >
                <Sparkles size={12} /> Auto arrange labels
              </button>

              <label className="flex items-center justify-between text-[12px]">
                <span style={{ color: 'var(--text-secondary)' }}>Grid Cell Size</span>
                <select
                  value={activeScene.gridSize}
                  onChange={(e) => updateSceneSettings({ gridSize: parseFloat(e.target.value) })}
                  className="px-2 py-0.5 rounded text-[11.5px]"
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value={0.5}>0.5 m</option>
                  <option value={1}>1.0 m</option>
                  <option value={2}>2.0 m</option>
                </select>
              </label>
            </div>

            {activeScene.nodes.length > 0 && (
              <button
                onClick={clearActiveScene}
                className="w-full py-1.5 rounded-[8px] text-[11.5px] font-semibold text-red-400 hover:opacity-85"
                style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
              >
                Clear All Objects From Scene
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
