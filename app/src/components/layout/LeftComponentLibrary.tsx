import React, { useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  Layers,
  Network,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { CATEGORY_META, getSchemasByCategory } from '../../schema/componentRegistry';
import { DESIGN_SYSTEM_TEMPLATES } from '../../schema/templates';
import { ComponentCategory, ComponentType } from '../../types/workspace';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { LayersPanel } from './LayersPanel';

interface LeftComponentLibraryProps {
  collapsed?: boolean;
  onCollapse?: () => void;
  onItemSpawned?: () => void;
}

const CategoryIcon: React.FC<{ category: ComponentCategory; color: string }> = ({
  category,
  color,
}) => {
  const props = { size: 14, style: { color } };
  switch (category) {
    case 'network':
      return <Network {...props} />;
    case 'computing':
      return <Cpu {...props} />;
    case 'software':
      return <Sparkles {...props} />;
    case 'database':
      return <Database {...props} />;
    case 'custom':
    default:
      return <Box {...props} />;
  }
};

export const LeftComponentLibrary: React.FC<LeftComponentLibraryProps> = ({
  onCollapse,
  onItemSpawned,
}) => {
  const [query, setQuery] = useState('');
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({
    network: true,
    computing: true,
    software: false,
    database: false,
    custom: false,
    templates: false,
    tryFlows: true,
    outliner: false,
  });

  const addNode = useWorkspaceStore((s) => s.addNode);
  const activeProject = useWorkspaceStore((s) => s.getActiveProject());
  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const deleteTemplate = useWorkspaceStore((s) => s.deleteTemplate);
  const loadDesignTemplate = useWorkspaceStore((s) => s.loadDesignTemplate);
  const leftSidebarTab = useWorkspaceStore((s) => s.leftSidebarTab);
  const setLeftSidebarTab = useWorkspaceStore((s) => s.setLeftSidebarTab);

  const toggleCategory = (id: string) => {
    setOpenCategories((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleDragStart = (
    e: React.DragEvent,
    type: ComponentType,
    templateId?: string
  ) => {
    e.dataTransfer.setData(
      'application/nexus-component',
      JSON.stringify({ type, templateId })
    );
    e.dataTransfer.effectAllowed = 'copy';
  };

  const q = query.trim().toLowerCase();

  return (
    <div className="flex flex-col h-full select-none">
      {/* Library / Layers Segmented Header */}
      <div className="flex items-center justify-between pb-2 gap-1.5">
        <div
          className="flex-1 grid grid-cols-2 p-0.5 rounded-[8px]"
          style={{
            background: 'var(--bg-input)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <button
            onClick={() => setLeftSidebarTab('components')}
            className="flex items-center justify-center gap-1 py-1 rounded-[6px] text-[11.5px] font-bold transition-colors"
            style={{
              background:
                leftSidebarTab === 'components' ? 'var(--bg-pill-active)' : 'transparent',
              color:
                leftSidebarTab === 'components'
                  ? 'var(--text-primary)'
                  : 'var(--text-secondary)',
            }}
          >
            <Box size={12} /> Assets
          </button>
          <button
            onClick={() => setLeftSidebarTab('layers')}
            className="flex items-center justify-center gap-1 py-1 rounded-[6px] text-[11.5px] font-bold transition-colors"
            style={{
              background:
                leftSidebarTab === 'layers' ? 'var(--bg-pill-active)' : 'transparent',
              color:
                leftSidebarTab === 'layers' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <Layers size={12} /> Layers ({activeScene.nodes.length})
          </button>
        </div>

        {onCollapse && (
          <button
            onClick={onCollapse}
            className="p-1.5 rounded-[7px] hover:opacity-80"
            style={{
              background: 'var(--bg-pill)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft size={13} />
          </button>
        )}
      </div>

      {leftSidebarTab === 'layers' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <LayersPanel />
        </div>
      ) : (
        <>
          {/* Filter Input */}
          <div className="pb-2.5">
            <div
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-[8px]"
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <Search size={13} style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter 3D library..."
                aria-label="Filter 3D library"
                className="w-full bg-transparent outline-none text-[12px]"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>
          </div>

          {/* Scrollable Category Folders */}
          <div className="flex-1 overflow-y-auto pr-1 space-y-1">
        {CATEGORY_META.map((cat) => {
          const items = getSchemasByCategory(cat.id).filter(
            (s) =>
              !q ||
              s.label.toLowerCase().includes(q) ||
              s.shortDesc.toLowerCase().includes(q)
          );
          if (q && items.length === 0) return null;
          const isOpen = q ? true : openCategories[cat.id];

          return (
            <section key={cat.id} className="pb-0.5">
              <button
                onClick={() => toggleCategory(cat.id)}
                className="w-full flex items-center justify-between px-1.5 py-1.5 rounded-[7px] text-left hover:opacity-90 transition-opacity"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {isOpen ? (
                    <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} />
                  ) : (
                    <ChevronRight size={13} style={{ color: 'var(--text-muted)' }} />
                  )}
                  <CategoryIcon category={cat.id} color={cat.color} />
                  <span
                    className="text-[12.5px] font-semibold truncate"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {cat.code}. {cat.label}
                  </span>
                </div>
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {items.length}
                </span>
              </button>

              {isOpen && (
                <ul className="pl-4 pr-0.5 py-0.5 space-y-0.5">
                  {items.map((schema) => (
                    <li key={schema.type}>
                      <div
                        draggable
                        onDragStart={(e) => handleDragStart(e, schema.type)}
                        onClick={() => {
                          addNode(schema.type);
                          onItemSpawned?.();
                        }}
                        title={`${schema.shortDesc} — Click or drag onto canvas`}
                        className="group flex items-center justify-between px-2 py-1.5 rounded-[7px] cursor-pointer transition-colors"
                        style={{
                          background: 'transparent',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = 'var(--bg-accent-soft)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {schema.type === 'user_group' ? (
                            <User size={12} style={{ color: schema.accentColor, flexShrink: 0 }} />
                          ) : (
                            <span
                              className="w-2 h-2 rounded-[2px] flex-shrink-0"
                              style={{ backgroundColor: schema.accentColor }}
                            />
                          )}
                          <span
                            className="text-[12px] font-medium truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {schema.label}
                          </span>
                        </div>
                        <Plus
                          size={12}
                          className="opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
                          style={{ color: 'var(--accent-secondary)' }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}

        {/* Saved Custom Templates */}
        <section className="pt-1">
          <button
            onClick={() => toggleCategory('templates')}
            className="w-full flex items-center justify-between px-1.5 py-1.5 rounded-[7px] text-left"
          >
            <div className="flex items-center gap-2">
              {openCategories.templates ? (
                <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} />
              ) : (
                <ChevronRight size={13} style={{ color: 'var(--text-muted)' }} />
              )}
              <Layers size={14} style={{ color: '#c084fc' }} />
              <span className="text-[12.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                Saved Templates
              </span>
            </div>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {activeProject.componentTemplates.length}
            </span>
          </button>

          {openCategories.templates && (
            <div className="pl-4 pr-1 py-1 space-y-1">
              {activeProject.componentTemplates.length === 0 ? (
                <p className="text-[11px] px-2 py-1" style={{ color: 'var(--text-muted)' }}>
                  Select any 3D object and click "Save Template" in the inspector.
                </p>
              ) : (
                activeProject.componentTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, tpl.type, tpl.id)}
                    onClick={() => {
                      addNode(tpl.type, undefined, tpl);
                      onItemSpawned?.();
                    }}
                    className="group flex items-center justify-between px-2 py-1.5 rounded-[7px] cursor-pointer"
                    style={{ background: 'var(--bg-card)' }}
                  >
                    <span className="text-[11.5px] truncate">{tpl.name}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteTemplate(tpl.id);
                      }}
                      className="opacity-60 hover:opacity-100"
                      title="Delete template"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </section>

        {/* Try Default Design System Flows */}
        <section className="pt-1">
          <button
            onClick={() => toggleCategory('tryFlows')}
            className="w-full flex items-center justify-between px-1.5 py-1.5 rounded-[7px] text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              {openCategories.tryFlows ? (
                <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} />
              ) : (
                <ChevronRight size={13} style={{ color: 'var(--text-muted)' }} />
              )}
              <Sparkles size={14} style={{ color: '#38bdf8' }} />
              <span className="text-[12.5px] font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                Try Default Flows
              </span>
            </div>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {DESIGN_SYSTEM_TEMPLATES.length}
            </span>
          </button>

          {openCategories.tryFlows && (
            <div className="pl-3 pr-0.5 py-1 space-y-1">
              {DESIGN_SYSTEM_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    loadDesignTemplate(tpl.id, true);
                    onItemSpawned?.();
                  }}
                  title={`${tpl.shortDesc} — Click to open starter flow`}
                  className="w-full flex flex-col gap-0.5 px-2 py-1.5 rounded-[7px] text-left hover:opacity-95 transition-opacity"
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ backgroundColor: tpl.accentColor }}
                      />
                      <span
                        className="text-[11.5px] font-semibold truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {tpl.name}
                      </span>
                    </span>
                    <span
                      className="text-[9px] font-bold px-1 rounded flex-shrink-0"
                      style={{ background: 'var(--bg-accent-soft)', color: 'var(--accent-secondary)' }}
                    >
                      {tpl.tag}
                    </span>
                  </div>
                  <span className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {tpl.shortDesc}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
        </>
      )}

      {/* Bottom Scene Outliner / Summary Card */}
      <div className="pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
        <button
          onClick={() =>
            setLeftSidebarTab(leftSidebarTab === 'layers' ? 'components' : 'layers')
          }
          className="w-full flex items-center justify-between px-3 py-2 rounded-[9px]"
          style={{
            background: 'var(--bg-panel)',
            border: '1px solid var(--border-subtle)',
          }}
          title="Switch between Component Library and Layers Hierarchy"
        >
          <span className="text-[11px] font-bold tracking-wider uppercase" style={{ color: 'var(--text-secondary)' }}>
            SCENE OBJECTS
          </span>
          <span className="text-[12px] font-bold" style={{ color: 'var(--text-primary)' }}>
            {activeScene.nodes.length} · {activeScene.connections.length} paths
          </span>
        </button>
      </div>
    </div>
  );
};
