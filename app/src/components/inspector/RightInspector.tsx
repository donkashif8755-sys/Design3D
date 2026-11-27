import React from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  Focus,
  Group,
  Keyboard,
  Lock,
  Sliders,
  Trash2,
  Ungroup,
  Unlock,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { ComponentInspector } from './ComponentInspector';
import { ConnectionInspector } from './ConnectionInspector';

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

  const selectedNode =
    selectedNodeIds.length === 1
      ? activeScene.nodes.find((n) => n.id === selectedNodeIds[0])
      : undefined;

  return (
    <div className="flex flex-col h-full overflow-y-auto gap-[10px] lg:gap-[14px]">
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
              value={selectedGroup.name}
              onChange={(e) => renameGroup(selectedGroup.id, e.target.value)}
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
            <div>
              <h2 className="text-[19px] font-extrabold leading-snug mb-1" style={{ color: 'var(--text-primary)' }}>
                3D Scene & Grid Settings
              </h2>
              <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Select any 3D component, group, or connection path to customize its properties.
              </p>
            </div>

            <div
              className="rounded-[9px] p-2.5 space-y-2"
              style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-bold" style={{ color: 'var(--accent-secondary)' }}>
                <Sliders size={13} />
                ENVIRONMENT CONTROLS
              </div>

              <label className="flex items-center justify-between text-[12px]">
                <span style={{ color: 'var(--text-secondary)' }}>Show 3D Grid</span>
                <input
                  type="checkbox"
                  checked={activeScene.showGrid}
                  onChange={(e) => updateSceneSettings({ showGrid: e.target.checked })}
                />
              </label>

              <label className="flex items-center justify-between text-[12px]">
                <span style={{ color: 'var(--text-secondary)' }}>Snap-to-Grid (Alt bypass)</span>
                <input
                  type="checkbox"
                  checked={activeScene.snapToGrid}
                  onChange={(e) => updateSceneSettings({ snapToGrid: e.target.checked })}
                />
              </label>

              <label className="flex items-center justify-between text-[12px]">
                <span style={{ color: 'var(--text-secondary)' }}>Show Floating Labels</span>
                <input
                  type="checkbox"
                  checked={activeScene.showLabels}
                  onChange={(e) => updateSceneSettings({ showLabels: e.target.checked })}
                />
              </label>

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

      {/* Bottom Shortcuts Card */}
      <div
        className="rounded-[10px] p-3 space-y-1.5"
        style={{
          background: 'var(--bg-panel)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
          <Keyboard size={12} />
          SHORTCUTS
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
          <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>V / H</kbd> Select / Hand</div>
          <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>G/R/S/U</kbd> Transform</div>
          <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Space+Drag</kbd> Pan</div>
          <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>C</kbd> Connect</div>
          <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Ctrl+Click</kbd> Deep Sel</div>
          <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Shift+1/2</kbd> Fit/Focus</div>
          <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Ctrl+G/⇧G</kbd> Group</div>
          <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Ctrl+C/V/D</kbd> Copy/Dup</div>
          <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Ctrl+Z/⇧Z</kbd> Undo/Redo</div>
          <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Ctrl+F / ↵</kbd> Find/Rename</div>
        </div>
      </div>
    </div>
  );
};
