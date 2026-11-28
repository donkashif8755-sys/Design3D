import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Cable,
  Camera,
  Compass,
  CopyPlus,
  Download,
  Focus,
  FolderOpen,
  Group,
  Hand,
  HelpCircle,
  Maximize2,
  Menu,
  Moon,
  MousePointer,
  Move,
  Plus,
  Presentation,
  Redo2,
  RotateCw,
  Scaling,
  Search,
  Sparkles,
  Sun,
  Type,
  Undo2,
  Ungroup,
  Upload,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { DESIGN_SYSTEM_TEMPLATES } from '../../schema/templates';
import { CameraPreset, LabelDisplayMode, TransformMode } from '../../types/workspace';
import { InlineTextEditor } from '../common/InlineTextEditor';
import { getEffectiveLabelMode } from '../../engine/labelLayout';

interface TopToolbarProps {
  onToggleMobileLibrary: () => void;
  onOpenShortcuts?: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  onToggleMobileLibrary,
  onOpenShortcuts,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menusRef = useRef<HTMLDivElement>(null);
  const [sceneMenuOpen, setSceneMenuOpen] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!projectMenuOpen && !sceneMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menusRef.current && !menusRef.current.contains(e.target as Node)) {
        setProjectMenuOpen(false);
        setSceneMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProjectMenuOpen(false);
        setSceneMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [projectMenuOpen, sceneMenuOpen]);

  const theme = useWorkspaceStore((s) => s.theme);
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme);
  const projects = useWorkspaceStore((s) => s.projects);
  const activeProject = useWorkspaceStore((s) => s.getActiveProject());
  const activeScene = useWorkspaceStore((s) => s.getActiveScene());

  const transformMode = useWorkspaceStore((s) => s.transformMode);
  const setTransformMode = useWorkspaceStore((s) => s.setTransformMode);
  const triggerCameraCommand = useWorkspaceStore((s) => s.triggerCameraCommand);
  const cameraMode = useWorkspaceStore((s) => s.cameraMode);
  const setCameraMode = useWorkspaceStore((s) => s.setCameraMode);
  const cameraPreset = useWorkspaceStore((s) => s.cameraPreset);
  const setCameraPreset = useWorkspaceStore((s) => s.setCameraPreset);

  const selectedNodeIds = useWorkspaceStore((s) => s.selectedNodeIds);
  const past = useWorkspaceStore((s) => s.past);
  const future = useWorkspaceStore((s) => s.future);
  const undo = useWorkspaceStore((s) => s.undo);
  const redo = useWorkspaceStore((s) => s.redo);
  const groupSelection = useWorkspaceStore((s) => s.groupSelection);
  const ungroupSelection = useWorkspaceStore((s) => s.ungroupSelection);
  const setSearchOpen = useWorkspaceStore((s) => s.setSearchOpen);

  const createProject = useWorkspaceStore((s) => s.createProject);
  const renameProject = useWorkspaceStore((s) => s.renameProject);
  const renameScene = useWorkspaceStore((s) => s.renameScene);
  const renamingTarget = useWorkspaceStore((s) => s.renamingTarget);
  const setRenamingTarget = useWorkspaceStore((s) => s.setRenamingTarget);
  const switchProject = useWorkspaceStore((s) => s.switchProject);
  const createScene = useWorkspaceStore((s) => s.createScene);
  const duplicateScene = useWorkspaceStore((s) => s.duplicateScene);
  const loadDesignTemplate = useWorkspaceStore((s) => s.loadDesignTemplate);
  const switchScene = useWorkspaceStore((s) => s.switchScene);
  const deleteScene = useWorkspaceStore((s) => s.deleteScene);
  const updateSceneSettings = useWorkspaceStore((s) => s.updateSceneSettings);
  const autoArrangeLabels = useWorkspaceStore((s) => s.autoArrangeLabels);
  const exportProjectJSON = useWorkspaceStore((s) => s.exportProjectJSON);
  const importProjectJSON = useWorkspaceStore((s) => s.importProjectJSON);
  const enterPresentMode = useWorkspaceStore((s) => s.enterPresentMode);
  const convertSceneTo2D = useWorkspaceStore((s) => s.convertSceneTo2D);
  const convertSceneTo3D = useWorkspaceStore((s) => s.convertSceneTo3D);
  const is2DMode = activeScene.dimension === '2d';

  const handleEnterPresent = () => {
    enterPresentMode();
    if (typeof document !== 'undefined' && !document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  const handleExport = () => {
    const json = exportProjectJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.name.toLowerCase().replace(/\s+/g, '-')}.nexus3d.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importProjectJSON(String(reader.result ?? ''));
      setImportNotice(res.ok ? 'Workspace imported' : res.error ?? 'Import failed');
      setTimeout(() => setImportNotice(null), 2600);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const toolButtons: Array<{ mode: TransformMode; label: string; icon: React.ReactNode; keyHint: string }> = [
    { mode: 'select', label: 'Select', icon: <MousePointer size={13} />, keyHint: 'V' },
    { mode: 'hand', label: 'Hand', icon: <Hand size={13} />, keyHint: 'H / Space' },
    { mode: 'translate', label: 'Move', icon: <Move size={13} />, keyHint: 'G' },
    { mode: 'rotate', label: 'Rotate', icon: <RotateCw size={13} />, keyHint: 'R' },
    { mode: 'scale', label: 'Scale', icon: <Scaling size={13} />, keyHint: 'S' },
    { mode: 'universal', label: 'Transform', icon: <Compass size={13} />, keyHint: 'U' },
    { mode: 'connect', label: 'Connect', icon: <Cable size={13} />, keyHint: 'C' },
    { mode: 'text', label: 'Text', icon: <Type size={13} />, keyHint: 'T' },
    {
      mode: 'text_2d',
      label: '2D Text',
      icon: (
        <span className="inline-flex items-center gap-0.5">
          <Type size={11} />
          <span className="text-[8.5px] font-extrabold leading-none">2D</span>
        </span>
      ),
      keyHint: 'Shift+T',
    },
  ];

  return (
    <header
      className="h-[54px] lg:h-[47px] w-full max-w-full flex items-center justify-between gap-1.5 px-2.5 lg:px-3 border-b relative z-40 flex-shrink-0 overflow-x-clip"
      style={{
        background: 'var(--bg-header)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Left: Mobile Drawer Button + Brand + Project & Scene Dropdowns */}
      <div ref={menusRef} className="flex items-center gap-1.5 min-w-0 flex-shrink">
        <button
          onClick={onToggleMobileLibrary}
          className="lg:hidden p-1.5 rounded-[7px]"
          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          aria-label="Open component library"
        >
          <Menu size={15} />
        </button>

        {/* Brand */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <div
            className="w-6 h-6 rounded-[6px] flex items-center justify-center"
            style={{
              background: 'var(--bg-accent-soft)',
              border: '1.5px solid var(--border-strong)',
              color: 'var(--accent-secondary)',
            }}
          >
            <Box size={14} />
          </div>
          <span className="font-extrabold text-[13.5px] tracking-tight hidden sm:inline">
            NEXUS <span className="px-1 rounded" style={{ background: 'var(--bg-pill-active)' }}>3D</span>
          </span>
        </div>

        {/* Project Selector */}
        <div className="relative hidden md:block">
          {renamingTarget?.kind === 'project' && renamingTarget.id === activeProject.id ? (
            <div
              className="flex items-center gap-1.5 px-2 py-1 rounded-[7px] text-[11.5px] font-semibold max-w-[165px]"
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--accent-primary)',
                color: 'var(--text-primary)',
              }}
            >
              <FolderOpen size={12} style={{ color: 'var(--accent-secondary)', flexShrink: 0 }} />
              <InlineTextEditor
                value={activeProject.name}
                editing={true}
                allowMultiline={false}
                onCommit={(nextVal) => {
                  renameProject(nextVal);
                  setRenamingTarget(null);
                }}
                onCancel={() => setRenamingTarget(null)}
                inputClassName="w-full text-[11.5px] font-semibold outline-none"
              />
            </div>
          ) : (
            <button
              onClick={() => {
                setProjectMenuOpen(!projectMenuOpen);
                setSceneMenuOpen(false);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setProjectMenuOpen(false);
                setSceneMenuOpen(false);
                setRenamingTarget({ kind: 'project', id: activeProject.id, source: 'toolbar' });
              }}
              title="Click for projects, double-click to rename"
              className="flex items-center gap-1.5 px-2 py-1 rounded-[7px] text-[11.5px] font-semibold max-w-[92px] 2xl:max-w-[112px]"
              style={{
                background: 'var(--bg-pill)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <FolderOpen size={12} style={{ color: 'var(--accent-secondary)' }} />
              <span className="truncate">{activeProject.name}</span>
            </button>
          )}

          {projectMenuOpen && (
            <div
              className="absolute left-0 mt-1.5 w-64 rounded-[10px] p-2.5 z-[100] space-y-2"
              style={{
                background: 'var(--bg-panel)',
                border: '1.5px solid var(--border-strong)',
                boxShadow: 'var(--shadow-panel)',
              }}
            >
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--text-muted)' }}>
                Workspace Name
              </div>
              <input
                type="text"
                value={activeProject.name}
                onChange={(e) => renameProject(e.target.value)}
                className="w-full px-2 py-1 rounded text-[12px]"
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <div className="text-[10px] font-bold uppercase pt-1" style={{ color: 'var(--text-muted)' }}>
                Projects ({projects.length})
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1">
                {projects.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      switchProject(p.id);
                      setProjectMenuOpen(false);
                    }}
                    className="w-full text-left px-2 py-1 rounded text-[12px] truncate"
                    style={{
                      background:
                        p.id === activeProject.id ? 'var(--bg-pill-active)' : 'transparent',
                    }}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
              <button
                onClick={() => {
                  createProject();
                  setProjectMenuOpen(false);
                }}
                className="w-full flex items-center justify-center gap-1 py-1.5 rounded-[7px] text-[11.5px] font-bold"
                style={{ background: 'var(--bg-accent-soft)', color: 'var(--accent-secondary)' }}
              >
                <Plus size={12} /> New Project
              </button>
            </div>
          )}
        </div>

        {/* Scene Switcher */}
        <div className="relative">
          {renamingTarget?.kind === 'scene' && renamingTarget.id === activeScene.id ? (
            <div
              className="flex items-center gap-1.5 px-2 py-1 rounded-[7px] text-[11.5px] font-semibold max-w-[145px]"
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--accent-primary)',
                color: 'var(--text-primary)',
              }}
            >
              <InlineTextEditor
                value={activeScene.name}
                editing={true}
                allowMultiline={false}
                onCommit={(nextVal) => {
                  renameScene(activeScene.id, nextVal);
                  setRenamingTarget(null);
                }}
                onCancel={() => setRenamingTarget(null)}
                inputClassName="w-full text-[11.5px] font-semibold outline-none"
              />
            </div>
          ) : (
            <button
              onClick={() => {
                setSceneMenuOpen(!sceneMenuOpen);
                setProjectMenuOpen(false);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setSceneMenuOpen(false);
                setProjectMenuOpen(false);
                setRenamingTarget({ kind: 'scene', id: activeScene.id, source: 'toolbar' });
              }}
              title="Click for scenes, double-click to rename"
              className="flex items-center gap-1.5 px-2 py-1 rounded-[7px] text-[11.5px] font-semibold max-w-[82px] 2xl:max-w-[105px]"
              style={{
                background: 'var(--bg-pill)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <span className="truncate">{activeScene.name}</span>
            </button>
          )}

          {sceneMenuOpen && (
            <div
              className="absolute left-0 mt-1.5 w-60 rounded-[10px] p-2.5 z-[100] space-y-1.5"
              style={{
                background: 'var(--bg-panel)',
                border: '1.5px solid var(--border-strong)',
                boxShadow: 'var(--shadow-panel)',
              }}
            >
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--text-muted)' }}>
                Scenes ({activeProject.scenes.length})
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1">
                {activeProject.scenes.map((sc) => (
                  <div key={sc.id} className="flex items-center justify-between gap-1">
                    <button
                      onClick={() => {
                        switchScene(sc.id);
                        setSceneMenuOpen(false);
                      }}
                      className="flex-1 text-left px-2 py-1 rounded text-[12px] truncate"
                      style={{
                        background:
                          sc.id === activeScene.id ? 'var(--bg-pill-active)' : 'transparent',
                      }}
                    >
                      {sc.name}
                    </button>
                    {activeProject.scenes.length > 1 && (
                      <button
                        onClick={() => deleteScene(sc.id)}
                        className="px-1.5 text-[11px] text-red-400"
                        title="Delete scene"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  onClick={() => {
                    createScene();
                    setSceneMenuOpen(false);
                  }}
                  className="flex items-center justify-center gap-1 py-1 rounded text-[11px] font-bold"
                  style={{ background: 'var(--bg-accent-soft)', color: 'var(--accent-secondary)' }}
                >
                  <Plus size={11} /> New Blank
                </button>
                <button
                  onClick={() => {
                    duplicateScene();
                    setSceneMenuOpen(false);
                  }}
                  className="flex items-center justify-center gap-1 py-1 rounded text-[11px] font-bold"
                  style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
                >
                  <CopyPlus size={11} /> Duplicate
                </button>
              </div>
              <div className="pt-1.5 mt-1 border-t space-y-1" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--text-muted)' }}>
                  Try Design System Flows
                </div>
                <div className="max-h-44 overflow-y-auto space-y-1 pr-0.5">
                  {DESIGN_SYSTEM_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      onClick={() => {
                        loadDesignTemplate(tpl.id, true);
                        setSceneMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left hover:opacity-90"
                      style={{
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border-subtle)',
                      }}
                      title={tpl.shortDesc}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full flex-shrink-0"
                          style={{ background: tpl.accentColor }}
                        />
                        <span className="text-[11px] font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                          {tpl.name}
                        </span>
                      </span>
                      <span
                        className="text-[9px] font-bold px-1 rounded flex-shrink-0"
                        style={{ background: 'var(--bg-accent-soft)', color: 'var(--accent-secondary)' }}
                      >
                        {tpl.tag}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center: Tool Mode Pills (compact icons across standard desktop widths so all right controls fit at 100% scale) */}
      <nav className="hidden xl:flex items-center gap-0.5 flex-shrink-0">
        {toolButtons.map((tb) => {
          const active = transformMode === tb.mode;
          return (
            <button
              key={tb.mode}
              onClick={() => setTransformMode(tb.mode)}
              title={`${tb.label} (${tb.keyHint})`}
              aria-label={tb.label}
              className="flex items-center gap-1 px-1.5 min-[1900px]:px-2 py-1 rounded-[7px] text-[11px] font-semibold transition-all whitespace-nowrap"
              style={{
                background: active ? 'var(--bg-pill-active)' : 'transparent',
                border: active ? '1px solid var(--border-strong)' : '1px solid transparent',
                boxShadow: active ? 'var(--shadow-tactile)' : 'none',
                color: 'var(--text-primary)',
              }}
            >
              {tb.icon}
              <span className="hidden min-[1900px]:inline">{tb.label}</span>
            </button>
          );
        })}

        <div className="w-[1px] h-5 mx-0.5" style={{ background: 'var(--border-subtle)' }} />

        <button
          onClick={undo}
          disabled={past.length === 0}
          className="p-1.5 rounded-[7px] disabled:opacity-35"
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
        >
          <Undo2 size={13} />
        </button>
        <button
          onClick={redo}
          disabled={future.length === 0}
          className="p-1.5 rounded-[7px] disabled:opacity-35"
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
        >
          <Redo2 size={13} />
        </button>

        {selectedNodeIds.length >= 2 && (
          <button
            onClick={groupSelection}
            className="flex items-center gap-1 px-1.5 min-[1900px]:px-2 py-1 rounded-[7px] text-[11px] font-bold"
            style={{ background: 'var(--bg-accent-soft)', color: 'var(--accent-secondary)' }}
            title="Group Selected (Ctrl+G)"
            aria-label="Group Selected"
          >
            <Group size={12} />
            <span className="hidden min-[1600px]:inline">Group</span>
          </button>
        )}
        {selectedNodeIds.length >= 1 && (
          <button
            onClick={ungroupSelection}
            className="p-1.5 rounded-[7px]"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            title="Ungroup (Ctrl+Shift+G)"
            aria-label="Ungroup"
          >
            <Ungroup size={12} />
          </button>
        )}
      </nav>

      {/* Right: 3D/2D Converter + Search + Camera + Save/Import/Export + Theme + Present */}
      <div className="flex items-center gap-1 flex-shrink-0">
        {/* 3D ⇄ 2D Flow Converter */}
        <div
          role="group"
          aria-label="2D and 3D converter"
          className="inline-flex items-center rounded-[8px] p-0.5 flex-shrink-0"
          style={{
            background: 'var(--bg-input)',
            border: '1px solid var(--border-strong)',
          }}
        >
          <button
            type="button"
            onClick={convertSceneTo3D}
            aria-label="Convert to 3D"
            aria-pressed={!is2DMode}
            title="Convert flow back to 3D Studio"
            className="px-1.5 py-0.5 rounded-[6px] text-[10.5px] font-extrabold transition-colors"
            style={{
              background: !is2DMode ? 'var(--bg-pill-active)' : 'transparent',
              color: !is2DMode ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            3D
          </button>
          <button
            type="button"
            onClick={convertSceneTo2D}
            aria-label="Convert to 2D"
            aria-pressed={is2DMode}
            title="Convert 3D flow into 2D Architecture Diagram"
            className="px-1.5 py-0.5 rounded-[6px] text-[10.5px] font-extrabold transition-colors"
            style={{
              background: is2DMode ? 'var(--bg-pill-active)' : 'transparent',
              color: is2DMode ? 'var(--accent-secondary)' : 'var(--text-muted)',
            }}
          >
            2D
          </button>
        </div>

        {/* Keep Undo/Redo accessible even when center transform pills collapse below xl */}
        <div className="flex xl:hidden items-center gap-1">
          <button
            onClick={undo}
            disabled={past.length === 0}
            className="p-1.5 rounded-[7px] disabled:opacity-35"
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          >
            <Undo2 size={13} />
          </button>
          <button
            onClick={redo}
            disabled={future.length === 0}
            className="p-1.5 rounded-[7px] disabled:opacity-35"
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          >
            <Redo2 size={13} />
          </button>
        </div>

        {importNotice && (
          <span
            className="px-2 py-0.5 rounded text-[11px] font-bold"
            style={{ background: 'var(--bg-accent-soft)', color: 'var(--accent-secondary)' }}
          >
            {importNotice}
          </span>
        )}

        {/* Search Button matching reference Ctrl+K bar */}
        <button
          onClick={() => setSearchOpen(true)}
          className="flex items-center gap-1.5 px-2 py-1 rounded-[8px] text-[11.5px] whitespace-nowrap flex-shrink-0"
          style={{
            background: 'var(--bg-pill)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
          title="Search components & scene objects (Ctrl+K)"
        >
          <Search size={13} />
          <span className="hidden 2xl:inline">Search 3D…</span>
          <kbd
            className="hidden 2xl:inline px-1.5 py-0.2 rounded text-[10px] font-bold"
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            Ctrl K
          </kbd>
        </button>

        {/* Camera Fit & Focus Quick Buttons */}
        <button
          onClick={() => triggerCameraCommand('fit')}
          className="hidden lg:flex p-1 2xl:p-1.5 rounded-[8px]"
          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          title="Fit Entire Scene (Shift+1)"
          aria-label="Fit Entire Scene"
        >
          <Maximize2 size={13} />
        </button>
        <button
          onClick={() => triggerCameraCommand('focus')}
          disabled={selectedNodeIds.length === 0}
          className="hidden lg:flex p-1 2xl:p-1.5 rounded-[8px] disabled:opacity-40"
          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          title="Zoom to Selection (Shift+2)"
          aria-label="Zoom to Selection"
        >
          <Focus size={13} />
        </button>

        {/* Camera Mode Toggle (hidden in 2D planar mode) */}
        {!is2DMode && (
          <button
            onClick={() =>
              setCameraMode(cameraMode === 'perspective' ? 'orthographic' : 'perspective')
            }
            className="flex items-center gap-1 px-1.5 py-1 rounded-[8px] text-[11px] font-bold"
            style={{
              background: 'var(--bg-pill)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
            title="Toggle Perspective / Orthographic Camera"
          >
            <Camera size={12} style={{ color: 'var(--accent-secondary)' }} />
            <span>{cameraMode === 'perspective' ? 'Persp' : 'Ortho'}</span>
          </button>
        )}

        {/* Label Display Mode & Auto Arrange */}
        <select
          value={getEffectiveLabelMode(activeScene)}
          onChange={(e) =>
            updateSceneSettings({ labelDisplayMode: e.target.value as LabelDisplayMode }, true)
          }
          className="hidden md:block max-w-[84px] min-[1440px]:max-w-[98px] px-1.5 py-1 rounded-[8px] text-[11px] font-semibold"
          style={{
            background: 'var(--bg-pill)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
          aria-label="Labels view"
          title="Filter visible canvas labels"
        >
          <option value="all">Labels: All</option>
          <option value="nodes">Labels: Nodes</option>
          <option value="selected">Labels: Selected</option>
          <option value="none">Labels: None</option>
        </select>

        <button
          onClick={() => autoArrangeLabels()}
          className="hidden md:flex items-center gap-1 p-1.5 min-[1440px]:px-2 min-[1440px]:py-1 rounded-[8px] text-[11px] font-bold whitespace-nowrap"
          style={{
            background: 'var(--bg-accent-soft)',
            border: '1px solid var(--border-accent)',
            color: 'var(--accent-secondary)',
          }}
          title="Auto arrange labels (keeps manually moved labels where they are)"
          aria-label="Auto arrange labels"
        >
          <Sparkles size={12} />
          <span className="hidden min-[1440px]:inline">Arrange</span>
        </button>

        {/* Camera Preset Quick Select (hidden in 2D mode) */}
        {!is2DMode && (
          <select
            value={cameraPreset}
            onChange={(e) => setCameraPreset(e.target.value as CameraPreset)}
            className="hidden md:block px-1 2xl:px-1.5 py-1 rounded-[8px] text-[11px] font-semibold"
            style={{
              background: 'var(--bg-pill)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
            aria-label="Camera preset"
          >
            <option value="isometric">Iso</option>
            <option value="top">Top</option>
            <option value="front">Front</option>
            <option value="side">Side</option>
          </select>
        )}

        {/* Export / Import JSON */}
        <button
          onClick={handleExport}
          className="p-1 2xl:p-1.5 rounded-[8px]"
          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          title="Export Project JSON"
          aria-label="Export Project JSON"
        >
          <Download size={13} />
        </button>
        <button
          onClick={() => fileInputRef.current?.click()}
          className="p-1 2xl:p-1.5 rounded-[8px]"
          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          title="Import Project JSON"
          aria-label="Import Project JSON"
        >
          <Upload size={13} />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImport}
          aria-label="Import Project JSON file"
          className="hidden"
        />

        {/* Theme Toggle (Dark Charcoal / Warm Paper matching reference) */}
        <button
          onClick={toggleTheme}
          className="p-1 2xl:p-1.5 rounded-[8px]"
          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          title={`Switch to ${theme === 'dark' ? 'Warm Paper' : 'Dark Charcoal'} theme`}
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
        </button>

        {onOpenShortcuts && (
          <button
            onClick={onOpenShortcuts}
            className="hidden sm:flex p-1 2xl:p-1.5 rounded-[8px]"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            title="Keyboard shortcuts"
            aria-label="Keyboard shortcuts"
          >
            <HelpCircle size={13} />
          </button>
        )}

        {/* Present View (Fullscreen Flow Showcase) */}
        <button
          onClick={handleEnterPresent}
          className="tactile-btn flex items-center gap-1 px-2 2xl:px-2.5 py-1 rounded-[8px] text-[11px] 2xl:text-[11.5px] font-bold whitespace-nowrap"
          style={{
            background: 'var(--bg-pill-active)',
            borderColor: 'var(--accent-primary)',
            color: 'var(--text-primary)',
          }}
          title="Present Flow Fullscreen (Shift+P)"
          aria-label="Present flow fullscreen"
        >
          <Presentation size={13} style={{ color: 'var(--accent-secondary)' }} />
          <span className="hidden sm:inline">Present</span>
        </button>
      </div>
    </header>
  );
};
