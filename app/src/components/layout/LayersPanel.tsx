import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cable,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Folder,
  Group,
  Lock,
  Search,
  Ungroup,
  Unlock,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { COMPONENT_SCHEMAS } from '../../schema/componentRegistry';
import { SceneGroup, SceneNode } from '../../types/workspace';
import { InlineTextEditor } from '../common/InlineTextEditor';

interface FlatLayerRow {
  kind: 'group' | 'node';
  id: string;
  depth: number;
  group?: SceneGroup;
  node?: SceneNode;
}

export const LayersPanel: React.FC = () => {
  const [query, setQuery] = useState('');
  const [dragState, setDragState] = useState<{ kind: 'node' | 'group'; id: string } | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    kind: 'node' | 'group';
    id: string;
    pos: 'before' | 'after' | 'inside';
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const selectedNodeIds = useWorkspaceStore((s) => s.selectedNodeIds);
  const selectedGroupIds = useWorkspaceStore((s) => s.selectedGroupIds);
  const selectedConnectionId = useWorkspaceStore((s) => s.selectedConnectionId);
  const hoveredNodeId = useWorkspaceStore((s) => s.hoveredNodeId);
  const hoveredGroupId = useWorkspaceStore((s) => s.hoveredGroupId);
  const hoveredConnectionId = useWorkspaceStore((s) => s.hoveredConnectionId);
  const lastSelectedLayerId = useWorkspaceStore((s) => s.lastSelectedLayerId);
  const renamingTarget = useWorkspaceStore((s) => s.renamingTarget);
  const layerSearchNonce = useWorkspaceStore((s) => s.layerSearchNonce);

  const setHoveredNode = useWorkspaceStore((s) => s.setHoveredNode);
  const setHoveredGroup = useWorkspaceStore((s) => s.setHoveredGroup);
  const setHoveredConnection = useWorkspaceStore((s) => s.setHoveredConnection);
  const selectConnection = useWorkspaceStore((s) => s.selectConnection);
  const updateConnection = useWorkspaceStore((s) => s.updateConnection);
  const setRenamingTarget = useWorkspaceStore((s) => s.setRenamingTarget);
  const renameNode = useWorkspaceStore((s) => s.renameNode);
  const renameGroup = useWorkspaceStore((s) => s.renameGroup);
  const renamePathTitle = useWorkspaceStore((s) => s.renamePathTitle);
  const selectNode = useWorkspaceStore((s) => s.selectNode);
  const selectGroup = useWorkspaceStore((s) => s.selectGroup);
  const setSelectedNodes = useWorkspaceStore((s) => s.setSelectedNodes);
  const toggleNodeLock = useWorkspaceStore((s) => s.toggleNodeLock);
  const toggleNodeVisibility = useWorkspaceStore((s) => s.toggleNodeVisibility);
  const toggleGroupCollapsed = useWorkspaceStore((s) => s.toggleGroupCollapsed);
  const toggleGroupLocked = useWorkspaceStore((s) => s.toggleGroupLocked);
  const toggleGroupVisible = useWorkspaceStore((s) => s.toggleGroupVisible);
  const moveLayerItem = useWorkspaceStore((s) => s.moveLayerItem);
  const groupSelection = useWorkspaceStore((s) => s.groupSelection);
  const ungroupSelection = useWorkspaceStore((s) => s.ungroupSelection);
  const setContextMenu = useWorkspaceStore((s) => s.setContextMenu);

  // Focus layer search on Ctrl+F
  useEffect(() => {
    if (layerSearchNonce > 0) {
      setTimeout(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }, 20);
    }
  }, [layerSearchNonce]);

  // Build ordered root entries (groups + ungrouped nodes)
  const orderedRows = useMemo<FlatLayerRow[]>(() => {
    const groupMap = new Map(activeScene.groups.map((g) => [g.id, g]));
    const nodeMap = new Map(activeScene.nodes.map((n) => [n.id, n]));
    const seen = new Set<string>();
    const rootOrder: string[] = [];

    for (const id of activeScene.layerOrder ?? []) {
      if (groupMap.has(id) || (nodeMap.has(id) && !nodeMap.get(id)!.groupId)) {
        if (!seen.has(id)) {
          seen.add(id);
          rootOrder.push(id);
        }
      }
    }
    for (const g of activeScene.groups) {
      if (!seen.has(g.id)) {
        seen.add(g.id);
        rootOrder.push(g.id);
      }
    }
    for (const n of activeScene.nodes) {
      if (!n.groupId && !seen.has(n.id)) {
        seen.add(n.id);
        rootOrder.push(n.id);
      }
    }

    const q = query.trim().toLowerCase();
    const rows: FlatLayerRow[] = [];

    for (const id of rootOrder) {
      const grp = groupMap.get(id);
      if (grp) {
        const children = grp.nodeIds
          .map((nid) => nodeMap.get(nid))
          .filter((n): n is SceneNode => Boolean(n));
        const grpMatches = !q || grp.name.toLowerCase().includes(q);
        const matchingChildren = children.filter(
          (n) => !q || n.name.toLowerCase().includes(q) || n.type.toLowerCase().includes(q)
        );
        if (q && !grpMatches && matchingChildren.length === 0) continue;

        rows.push({ kind: 'group', id: grp.id, depth: 0, group: grp });
        if (!grp.collapsed || q) {
          const list = grpMatches && q ? children : matchingChildren;
          for (const child of list) {
            rows.push({ kind: 'node', id: child.id, depth: 1, node: child });
          }
        }
      } else {
        const node = nodeMap.get(id);
        if (!node) continue;
        if (q && !node.name.toLowerCase().includes(q) && !node.type.toLowerCase().includes(q)) {
          continue;
        }
        rows.push({ kind: 'node', id: node.id, depth: 0, node });
      }
    }
    return rows;
  }, [activeScene.groups, activeScene.nodes, activeScene.layerOrder, query]);

  const handleRowClick = (e: React.MouseEvent, row: FlatLayerRow) => {
    if (e.shiftKey && lastSelectedLayerId) {
      const ids = orderedRows.map((r) => r.id);
      const startIdx = ids.indexOf(lastSelectedLayerId);
      const endIdx = ids.indexOf(row.id);
      if (startIdx >= 0 && endIdx >= 0) {
        const [lo, hi] = startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
        const rangeRows = orderedRows.slice(lo, hi + 1);
        const nodeIds = new Set<string>();
        const groupIds: string[] = [];
        rangeRows.forEach((rr) => {
          if (rr.kind === 'node') nodeIds.add(rr.id);
          else if (rr.group) {
            groupIds.push(rr.id);
            rr.group.nodeIds.forEach((nid) => nodeIds.add(nid));
          }
        });
        setSelectedNodes(Array.from(nodeIds), groupIds, row.id);
        return;
      }
    }

    const additive = e.ctrlKey || e.metaKey;
    if (row.kind === 'group') {
      selectGroup(row.id, additive);
    } else {
      // Clicking a layer row directly selects that node (deep=true so child inside a group can be picked)
      // while keeping normal clicks single-selection rather than viewport Ctrl+Click toggle.
      selectNode(row.id, { additive, deep: true, toggleUngrouped: false });
    }
  };

  return (
    <div className="flex flex-col h-full select-none">
      {/* Search Layers */}
      <div className="pb-2">
        <div
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-[8px]"
          style={{
            background: 'var(--bg-input)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <Search size={13} style={{ color: 'var(--text-muted)' }} />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search layers (Ctrl+F)..."
            className="w-full bg-transparent outline-none text-[12px]"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>
      </div>

      {/* Group / Ungroup Quick Actions */}
      <div className="flex items-center gap-1 pb-2">
        <button
          onClick={groupSelection}
          disabled={selectedNodeIds.length < 1}
          className="flex-1 flex items-center justify-center gap-1 py-1 rounded-[6px] text-[11px] font-semibold disabled:opacity-35"
          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          title="Group selection (Ctrl+G)"
        >
          <Group size={11} /> Group
        </button>
        <button
          onClick={ungroupSelection}
          disabled={selectedNodeIds.length === 0 && selectedGroupIds.length === 0}
          className="flex-1 flex items-center justify-center gap-1 py-1 rounded-[6px] text-[11px] font-semibold disabled:opacity-35"
          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          title="Ungroup (Ctrl+Shift+G)"
        >
          <Ungroup size={11} /> Ungroup
        </button>
      </div>

      {/* Layer Tree */}
      <div className="flex-1 overflow-y-auto pr-0.5 space-y-0.5">
        {orderedRows.length === 0 ? (
          <div className="text-[11.5px] px-2 py-6 text-center" style={{ color: 'var(--text-muted)' }}>
            {activeScene.nodes.length === 0
              ? 'No layers yet. Add components from the Components tab.'
              : 'No layers match your search.'}
          </div>
        ) : (
          orderedRows.map((row) => {
            const isGroup = row.kind === 'group';
            const grp = row.group;
            const node = row.node;
            const isSelected = isGroup
              ? selectedGroupIds.includes(row.id)
              : selectedNodeIds.includes(row.id);
            const isHovered = isGroup
              ? hoveredGroupId === row.id
              : hoveredNodeId === row.id;
            const isHidden = isGroup ? grp?.visible === false : node?.visible === false;
            const isLocked = isGroup ? Boolean(grp?.locked) : Boolean(node?.locked);
            const isRenaming =
              renamingTarget?.kind === row.kind &&
              renamingTarget.id === row.id &&
              (renamingTarget.source === 'layers' || !renamingTarget.source);

            const isDropBefore =
              dropTarget?.kind === row.kind &&
              dropTarget.id === row.id &&
              dropTarget.pos === 'before';
            const isDropAfter =
              dropTarget?.kind === row.kind &&
              dropTarget.id === row.id &&
              dropTarget.pos === 'after';
            const isDropInside =
              dropTarget?.kind === row.kind &&
              dropTarget.id === row.id &&
              dropTarget.pos === 'inside';

            const accentColor = isGroup
              ? grp?.color ?? '#8b5cf6'
              : node
              ? COMPONENT_SCHEMAS[node.type]?.accentColor ?? '#a78bfa'
              : '#a78bfa';

            return (
              <div
                key={`${row.kind}_${row.id}`}
                draggable={!isRenaming}
                onDragStart={(e) => {
                  setDragState({ kind: row.kind, id: row.id });
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', row.id);
                }}
                onDragOver={(e) => {
                  if (!dragState || dragState.id === row.id) return;
                  e.preventDefault();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const relY = (e.clientY - rect.top) / rect.height;
                  let pos: 'before' | 'after' | 'inside' = relY < 0.5 ? 'before' : 'after';
                  if (isGroup && dragState.kind === 'node' && relY > 0.25 && relY < 0.75) {
                    pos = 'inside';
                  }
                  setDropTarget({ kind: row.kind, id: row.id, pos });
                }}
                onDragLeave={() => {
                  if (dropTarget?.id === row.id) setDropTarget(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragState && dropTarget && dragState.id !== row.id) {
                    moveLayerItem(
                      dragState.id,
                      dragState.kind,
                      row.id,
                      row.kind,
                      dropTarget.pos
                    );
                  }
                  setDragState(null);
                  setDropTarget(null);
                }}
                onDragEnd={() => {
                  setDragState(null);
                  setDropTarget(null);
                }}
                onClick={(e) => handleRowClick(e, row)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (isLocked) return;
                  setRenamingTarget({ kind: row.kind, id: row.id, source: 'layers' });
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (isGroup && !selectedGroupIds.includes(row.id)) {
                    selectGroup(row.id, false);
                  } else if (!isGroup && !selectedNodeIds.includes(row.id)) {
                    selectNode(row.id, { deep: true, toggleUngrouped: false });
                  }
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    targetKind: row.kind,
                    targetId: row.id,
                  });
                }}
                onMouseEnter={() => {
                  if (isGroup) setHoveredGroup(row.id);
                  else setHoveredNode(row.id);
                }}
                onMouseLeave={() => {
                  if (isGroup && hoveredGroupId === row.id) setHoveredGroup(null);
                  if (!isGroup && hoveredNodeId === row.id) setHoveredNode(null);
                }}
                className="group relative flex items-center justify-between gap-1 px-1.5 py-1 rounded-[6px] cursor-pointer text-[11.5px]"
                style={{
                  paddingLeft: `${6 + row.depth * 14}px`,
                  background: isDropInside
                    ? 'var(--bg-accent-soft)'
                    : isSelected
                    ? 'var(--bg-pill-active)'
                    : isHovered
                    ? 'var(--bg-card)'
                    : 'transparent',
                  borderTop: isDropBefore ? '2px solid var(--accent-primary)' : '2px solid transparent',
                  borderBottom: isDropAfter ? '2px solid var(--accent-primary)' : '2px solid transparent',
                  opacity: isHidden ? 0.45 : 1,
                }}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  {isGroup ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleGroupCollapsed(row.id);
                      }}
                      className="p-0.5 opacity-75 hover:opacity-100"
                      aria-label={grp?.collapsed ? 'Expand group' : 'Collapse group'}
                    >
                      {grp?.collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                    </button>
                  ) : (
                    <span className="w-3 flex-shrink-0" />
                  )}

                  {isGroup ? (
                    <Folder size={12} style={{ color: accentColor, flexShrink: 0 }} />
                  ) : (
                    <span
                      className="w-2 h-2 rounded-[2px] flex-shrink-0"
                      style={{ backgroundColor: accentColor }}
                    />
                  )}

                  <div className="flex-1 min-w-0">
                    <InlineTextEditor
                      value={(isGroup ? grp?.name : node?.name) ?? ''}
                      editing={isRenaming}
                      allowMultiline={false}
                      onStartEdit={() => {
                        if (isLocked) return;
                        setRenamingTarget({ kind: row.kind, id: row.id, source: 'layers' });
                      }}
                      onCommit={(nextVal) => {
                        if (isGroup) renameGroup(row.id, nextVal);
                        else renameNode(row.id, nextVal);
                        setRenamingTarget(null);
                      }}
                      onCancel={() => setRenamingTarget(null)}
                      className="block truncate font-medium"
                      style={{ color: 'var(--text-primary)' }}
                      inputClassName="w-full px-1 py-0.5 rounded text-[11.5px] outline-none"
                      inputStyle={{
                        background: 'var(--bg-input)',
                        border: '1px solid var(--accent-primary)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-0.5 flex-shrink-0">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isGroup) toggleGroupLocked(row.id);
                      else toggleNodeLock(row.id);
                    }}
                    className={`p-1 rounded ${
                      isLocked ? 'opacity-100 text-amber-400' : 'opacity-0 group-hover:opacity-75'
                    }`}
                      title={isLocked ? 'Unlock' : 'Lock'}
                      aria-label={isLocked ? 'Unlock layer' : 'Lock layer'}
                    >
                    {isLocked ? <Lock size={11} /> : <Unlock size={11} />}
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isGroup) toggleGroupVisible(row.id);
                      else toggleNodeVisibility(row.id);
                    }}
                    className={`p-1 rounded ${
                      isHidden ? 'opacity-100' : 'opacity-0 group-hover:opacity-75'
                    }`}
                    title={isHidden ? 'Show' : 'Hide'}
                    aria-label={isHidden ? 'Show layer' : 'Hide layer'}
                  >
                    {isHidden ? <EyeOff size={11} /> : <Eye size={11} />}
                  </button>
                </div>
              </div>
            );
          })
        )}

        {/* Synced Connection Paths Section */}
        {activeScene.connections.length > 0 && (
          <div className="pt-2 mt-2 border-t space-y-0.5" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="px-1.5 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Paths ({activeScene.connections.length})
            </div>
            {activeScene.connections
              .filter((c) => {
                const q = query.trim().toLowerCase();
                return (
                  !q ||
                  c.label.toLowerCase().includes(q) ||
                  (c.titleSettings?.text ?? '').toLowerCase().includes(q)
                );
              })
              .map((conn) => {
                const isSel = selectedConnectionId === conn.id;
                const isHov = hoveredConnectionId === conn.id;
                const isRenamingPath =
                  renamingTarget?.kind === 'path' &&
                  renamingTarget.id === conn.id &&
                  (renamingTarget.source === 'layers' || !renamingTarget.source);
                const pathDisplayName = conn.titleSettings?.text || conn.label;
                return (
                  <div
                    key={conn.id}
                    onClick={() => selectConnection(conn.id)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setRenamingTarget({ kind: 'path', id: conn.id, source: 'layers' });
                    }}
                    onMouseEnter={() => setHoveredConnection(conn.id)}
                    onMouseLeave={() => {
                      if (hoveredConnectionId === conn.id) setHoveredConnection(null);
                    }}
                    className="group flex items-center justify-between gap-1 px-2 py-1 rounded-[6px] cursor-pointer text-[11px]"
                    style={{
                      background: isSel
                        ? 'var(--bg-pill-active)'
                        : isHov
                        ? 'var(--bg-card)'
                        : 'transparent',
                      opacity: conn.enabled ? 1 : 0.45,
                    }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <Cable size={11} style={{ color: conn.request.pathColor, flexShrink: 0 }} />
                      <div className="flex-1 min-w-0">
                        <InlineTextEditor
                          value={pathDisplayName}
                          editing={isRenamingPath}
                          allowMultiline={false}
                          onStartEdit={() =>
                            setRenamingTarget({ kind: 'path', id: conn.id, source: 'layers' })
                          }
                          onCommit={(nextVal) => {
                            renamePathTitle(conn.id, nextVal);
                            setRenamingTarget(null);
                          }}
                          onCancel={() => setRenamingTarget(null)}
                          className="block truncate"
                          style={{ color: 'var(--text-primary)' }}
                          inputClassName="w-full px-1 py-0.5 rounded text-[11px] outline-none"
                          inputStyle={{
                            background: 'var(--bg-input)',
                            border: '1px solid var(--accent-primary)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        updateConnection(conn.id, { enabled: !conn.enabled });
                      }}
                      className={`p-0.5 rounded ${
                        !conn.enabled ? 'opacity-100' : 'opacity-0 group-hover:opacity-75'
                      }`}
                      title={conn.enabled ? 'Disable path' : 'Enable path'}
                    >
                      {conn.enabled ? <Eye size={11} /> : <EyeOff size={11} />}
                    </button>
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
};
