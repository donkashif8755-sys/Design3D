import React, { useEffect } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Cable,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Edit3,
  Eye,
  EyeOff,
  Focus,
  Grid,
  Group,
  Lock,
  Maximize2,
  Plus,
  Trash2,
  Type,
  Ungroup,
  Unlock,
} from 'lucide-react';
import { createId, useWorkspaceStore } from '../../store/useWorkspaceStore';

interface MenuItemProps {
  label: string;
  shortcut?: string;
  icon?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

const MenuItem: React.FC<MenuItemProps> = ({
  label,
  shortcut,
  icon,
  danger,
  disabled,
  onClick,
}) => (
  <button
    disabled={disabled}
    onClick={onClick}
    className="w-full flex items-center justify-between gap-4 px-2.5 py-1.5 rounded-[6px] text-[11.5px] font-medium text-left transition-colors disabled:opacity-35 hover:bg-purple-500/15"
    style={{ color: danger ? '#f87171' : 'var(--text-primary)' }}
  >
    <span className="flex items-center gap-2 truncate">
      {icon}
      <span>{label}</span>
    </span>
    {shortcut && (
      <span className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
        {shortcut}
      </span>
    )}
  </button>
);

export const ContextMenu: React.FC = () => {
  const contextMenu = useWorkspaceStore((s) => s.contextMenu);
  const setContextMenu = useWorkspaceStore((s) => s.setContextMenu);
  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const selectedNodeIds = useWorkspaceStore((s) => s.selectedNodeIds);
  const clipboard = useWorkspaceStore((s) => s.clipboard);

  const setRenamingTarget = useWorkspaceStore((s) => s.setRenamingTarget);
  const setLeftSidebarTab = useWorkspaceStore((s) => s.setLeftSidebarTab);
  const duplicateSelection = useWorkspaceStore((s) => s.duplicateSelection);
  const copySelection = useWorkspaceStore((s) => s.copySelection);
  const pasteClipboard = useWorkspaceStore((s) => s.pasteClipboard);
  const deleteSelection = useWorkspaceStore((s) => s.deleteSelection);
  const groupSelection = useWorkspaceStore((s) => s.groupSelection);
  const ungroupSelection = useWorkspaceStore((s) => s.ungroupSelection);
  const toggleNodeLock = useWorkspaceStore((s) => s.toggleNodeLock);
  const toggleNodeVisibility = useWorkspaceStore((s) => s.toggleNodeVisibility);
  const toggleGroupLocked = useWorkspaceStore((s) => s.toggleGroupLocked);
  const toggleGroupVisible = useWorkspaceStore((s) => s.toggleGroupVisible);
  const bringForward = useWorkspaceStore((s) => s.bringForward);
  const sendBackward = useWorkspaceStore((s) => s.sendBackward);
  const triggerCameraCommand = useWorkspaceStore((s) => s.triggerCameraCommand);
  const startConnecting = useWorkspaceStore((s) => s.startConnecting);
  const updateNodeConfig = useWorkspaceStore((s) => s.updateNodeConfig);
  const saveNodeAsTemplate = useWorkspaceStore((s) => s.saveNodeAsTemplate);
  const selectAll = useWorkspaceStore((s) => s.selectAll);
  const updateSceneSettings = useWorkspaceStore((s) => s.updateSceneSettings);
  const setTransformMode = useWorkspaceStore((s) => s.setTransformMode);
  const toggleSceneDimension = useWorkspaceStore((s) => s.toggleSceneDimension);

  useEffect(() => {
    if (!contextMenu) return;
    const onDown = () => setContextMenu(null);
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [contextMenu, setContextMenu]);

  if (!contextMenu) return null;

  const targetNode =
    contextMenu.targetKind === 'node' && contextMenu.targetId
      ? activeScene.nodes.find((n) => n.id === contextMenu.targetId)
      : undefined;
  const targetGroup =
    contextMenu.targetKind === 'group' && contextMenu.targetId
      ? activeScene.groups.find((g) => g.id === contextMenu.targetId)
      : undefined;

  const menuW = 228;
  const menuH = contextMenu.targetKind === 'canvas' ? 180 : 480;
  const left = Math.min(contextMenu.x, window.innerWidth - menuW - 12);
  const top = Math.min(contextMenu.y, window.innerHeight - menuH - 12);

  const runAndClose = (fn: () => void) => {
    fn();
    setContextMenu(null);
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[120] w-[228px] max-h-[calc(100vh-16px)] overflow-y-auto rounded-[10px] p-1.5 space-y-0.5"
      style={{
        left: Math.max(8, left),
        top: Math.max(8, top),
        background: 'var(--bg-panel)',
        border: '1.5px solid var(--border-strong)',
        boxShadow: 'var(--shadow-panel)',
      }}
    >
      {contextMenu.targetKind === 'canvas' ? (
        <>
          <MenuItem
            label="Paste"
            shortcut="Ctrl+V"
            icon={<ClipboardPaste size={12} />}
            disabled={!clipboard || clipboard.nodes.length === 0}
            onClick={() => runAndClose(pasteClipboard)}
          />
          <MenuItem
            label="Select All"
            shortcut="Ctrl+A"
            icon={<Maximize2 size={12} />}
            onClick={() => runAndClose(selectAll)}
          />
          <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
          <MenuItem
            label="Fit Entire Scene"
            shortcut="Shift+1"
            icon={<Focus size={12} />}
            onClick={() => runAndClose(() => triggerCameraCommand('fit'))}
          />
          <MenuItem
            label="Place 3D Text Tool"
            shortcut="T"
            icon={<Type size={12} />}
            onClick={() => runAndClose(() => setTransformMode('text'))}
          />
          <MenuItem
            label="Place 2D Text Tool"
            shortcut="Shift+T"
            icon={<Type size={12} />}
            onClick={() => runAndClose(() => setTransformMode('text_2d'))}
          />
          <MenuItem
            label={activeScene.dimension === '2d' ? 'Convert Flow to 3D' : 'Convert Flow to 2D'}
            icon={<Grid size={12} />}
            onClick={() => runAndClose(toggleSceneDimension)}
          />
          <MenuItem
            label={activeScene.showGrid ? 'Hide Grid' : 'Show Grid'}
            icon={<Grid size={12} />}
            onClick={() =>
              runAndClose(() => updateSceneSettings({ showGrid: !activeScene.showGrid }))
            }
          />
        </>
      ) : (
        <>
          <MenuItem
            label="Rename"
            shortcut="Enter"
            icon={<Edit3 size={12} />}
            disabled={Boolean(targetNode?.locked || targetGroup?.locked)}
            onClick={() =>
              runAndClose(() => {
                if (targetNode?.locked || targetGroup?.locked) return;
                if (contextMenu.targetId) {
                  const kind = contextMenu.targetKind === 'group' ? 'group' : 'node';
                  if (kind === 'group') {
                    setLeftSidebarTab('layers');
                  }
                  setRenamingTarget({
                    kind,
                    id: contextMenu.targetId,
                    source: kind === 'group' ? 'layers' : 'viewport',
                  });
                }
              })
            }
          />
          <MenuItem
            label="Duplicate"
            shortcut="Ctrl+D"
            icon={<CopyPlus size={12} />}
            onClick={() => runAndClose(duplicateSelection)}
          />
          <MenuItem
            label="Copy"
            shortcut="Ctrl+C"
            icon={<Copy size={12} />}
            onClick={() => runAndClose(copySelection)}
          />
          <MenuItem
            label="Paste"
            shortcut="Ctrl+V"
            icon={<ClipboardPaste size={12} />}
            disabled={!clipboard || clipboard.nodes.length === 0}
            onClick={() => runAndClose(pasteClipboard)}
          />
          <MenuItem
            label="Delete"
            shortcut="Del"
            icon={<Trash2 size={12} />}
            disabled={Boolean(targetNode?.locked || targetGroup?.locked)}
            danger
            onClick={() => runAndClose(deleteSelection)}
          />

          <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />

          <MenuItem
            label="Group"
            shortcut="Ctrl+G"
            icon={<Group size={12} />}
            disabled={selectedNodeIds.length < 1}
            onClick={() => runAndClose(groupSelection)}
          />
          <MenuItem
            label="Ungroup"
            shortcut="Ctrl+Shift+G"
            icon={<Ungroup size={12} />}
            disabled={!targetGroup && !targetNode?.groupId}
            onClick={() => runAndClose(ungroupSelection)}
          />

          <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />

          <MenuItem
            label={
              (targetNode?.locked || targetGroup?.locked) ? 'Unlock' : 'Lock'
            }
            icon={(targetNode?.locked || targetGroup?.locked) ? <Unlock size={12} /> : <Lock size={12} />}
            onClick={() =>
              runAndClose(() => {
                if (targetGroup) toggleGroupLocked(targetGroup.id);
                else if (targetNode) toggleNodeLock(targetNode.id);
              })
            }
          />
          <MenuItem
            label={
              (targetNode?.visible === false || targetGroup?.visible === false) ? 'Show' : 'Hide'
            }
            icon={(targetNode?.visible === false || targetGroup?.visible === false) ? <Eye size={12} /> : <EyeOff size={12} />}
            onClick={() =>
              runAndClose(() => {
                if (targetGroup) toggleGroupVisible(targetGroup.id);
                else if (targetNode) toggleNodeVisibility(targetNode.id);
              })
            }
          />
          <MenuItem
            label="Bring Forward"
            icon={<ArrowUp size={12} />}
            onClick={() => runAndClose(() => bringForward())}
          />
          <MenuItem
            label="Send Backward"
            icon={<ArrowDown size={12} />}
            onClick={() => runAndClose(() => sendBackward())}
          />

          <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />

          <MenuItem
            label="Focus Selection"
            shortcut="Shift+2"
            icon={<Focus size={12} />}
            onClick={() => runAndClose(() => triggerCameraCommand('focus'))}
          />

          {/* Object-Specific Actions */}
          {targetNode && (
            <>
              <MenuItem
                label="Connect from Node"
                shortcut="C"
                icon={<Cable size={12} />}
                onClick={() =>
                  runAndClose(() =>
                    startConnecting(
                      targetNode.id,
                      targetNode.ports.find((p) => p.id === 'east')?.id ??
                        targetNode.ports[0]?.id ??
                        'east'
                    )
                  )
                }
              />
              {targetNode.config.kind === 'server' && (
                <MenuItem
                  label="Add Server Layer"
                  icon={<Plus size={12} />}
                  disabled={Boolean(targetNode.locked)}
                  onClick={() =>
                    runAndClose(() => {
                      if (targetNode.locked || targetNode.config.kind !== 'server') return;
                      const next = [
                        ...targetNode.config.layers,
                        {
                          id: createId('layer'),
                          label: `Blade 0${targetNode.config.layers.length + 1}`,
                          color: '#453e56',
                          height: 0.26,
                          active: true,
                          loadPct: 45,
                        },
                      ];
                      updateNodeConfig(targetNode.id, {
                        layers: next,
                        rackUnits: next.length,
                      });
                    })
                  }
                />
              )}
              {targetNode.config.kind === 'database' && (
                <MenuItem
                  label="Add Read Replica"
                  icon={<Plus size={12} />}
                  disabled={Boolean(targetNode.locked)}
                  onClick={() =>
                    runAndClose(() => {
                      if (targetNode.locked || targetNode.config.kind !== 'database') return;
                      updateNodeConfig(targetNode.id, {
                        replicas: Math.min(4, (targetNode.config.replicas ?? 0) + 1),
                      });
                    })
                  }
                />
              )}
              <MenuItem
                label="Save as Template"
                icon={<BookmarkPlus size={12} />}
                onClick={() => runAndClose(() => saveNodeAsTemplate(targetNode.id))}
              />
            </>
          )}
        </>
      )}
    </div>
  );
};
