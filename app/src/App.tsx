import React, { useEffect, useState } from 'react';
import {
  Activity,
  Box,
  Cable,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  Grid as GridIcon,
  Hand,
  Layers,
  MousePointer,
  Move,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Scaling,
} from 'lucide-react';
import { TopToolbar } from './components/layout/TopToolbar';
import { LeftComponentLibrary } from './components/layout/LeftComponentLibrary';
import { ContextMenu } from './components/layout/ContextMenu';
import { RightInspector } from './components/inspector/RightInspector';
import { SceneCanvas } from './components/scene/SceneCanvas';
import { AnimationTimeline } from './components/timeline/AnimationTimeline';
import { CommandSearchModal } from './components/layout/CommandSearchModal';
import { useWorkspaceStore } from './store/useWorkspaceStore';
import { TransformMode } from './types/workspace';

export function App() {
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [leftWidth, setLeftWidth] = useState(255);
  const [rightWidth, setRightWidth] = useState(324);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const activeProject = useWorkspaceStore((s) => s.getActiveProject());
  const playbackState = useWorkspaceStore((s) => s.playbackState);
  const currentTime = useWorkspaceStore((s) => s.currentTime);
  const cameraMode = useWorkspaceStore((s) => s.cameraMode);
  const transformMode = useWorkspaceStore((s) => s.transformMode);
  const setTransformMode = useWorkspaceStore((s) => s.setTransformMode);
  const play = useWorkspaceStore((s) => s.play);
  const pause = useWorkspaceStore((s) => s.pause);
  const resetTimeline = useWorkspaceStore((s) => s.resetTimeline);
  const undo = useWorkspaceStore((s) => s.undo);
  const redo = useWorkspaceStore((s) => s.redo);
  const duplicateSelection = useWorkspaceStore((s) => s.duplicateSelection);
  const copySelection = useWorkspaceStore((s) => s.copySelection);
  const pasteClipboard = useWorkspaceStore((s) => s.pasteClipboard);
  const deleteSelection = useWorkspaceStore((s) => s.deleteSelection);
  const selectAll = useWorkspaceStore((s) => s.selectAll);
  const clearSelection = useWorkspaceStore((s) => s.clearSelection);
  const groupSelection = useWorkspaceStore((s) => s.groupSelection);
  const ungroupSelection = useWorkspaceStore((s) => s.ungroupSelection);
  const activateSpaceHand = useWorkspaceStore((s) => s.activateSpaceHand);
  const releaseSpaceHand = useWorkspaceStore((s) => s.releaseSpaceHand);
  const triggerCameraCommand = useWorkspaceStore((s) => s.triggerCameraCommand);
  const focusLayerSearch = useWorkspaceStore((s) => s.focusLayerSearch);
  const setRenamingTarget = useWorkspaceStore((s) => s.setRenamingTarget);
  const setLeftSidebarTab = useWorkspaceStore((s) => s.setLeftSidebarTab);
  const setContextMenu = useWorkspaceStore((s) => s.setContextMenu);
  const cancelConnecting = useWorkspaceStore((s) => s.cancelConnecting);
  const setSearchOpen = useWorkspaceStore((s) => s.setSearchOpen);
  const searchOpen = useWorkspaceStore((s) => s.searchOpen);

  // Global Figma + 3D Windows keyboard shortcuts
  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        el.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (ctrl && key === 'k') {
        e.preventDefault();
        setSearchOpen(!searchOpen);
        return;
      }

      if (isEditableTarget(e.target)) {
        if (e.key === 'Escape') {
          (e.target as HTMLElement).blur();
        }
        return;
      }

      // Space: hold for temporary Hand tool; Shift+Space toggles timeline playback
      if (e.code === 'Space') {
        e.preventDefault();
        if (e.shiftKey) {
          if (playbackState === 'playing') pause();
          else play();
        } else if (!e.repeat) {
          activateSpaceHand();
        }
        return;
      }

      if (ctrl && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (ctrl && key === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (ctrl && key === 'd') {
        e.preventDefault();
        duplicateSelection();
        return;
      }
      if (ctrl && key === 'c') {
        e.preventDefault();
        copySelection();
        return;
      }
      if (ctrl && key === 'v') {
        e.preventDefault();
        pasteClipboard();
        return;
      }
      if (ctrl && key === 'a') {
        e.preventDefault();
        selectAll();
        return;
      }
      if (ctrl && key === 'g') {
        e.preventDefault();
        if (e.shiftKey) ungroupSelection();
        else groupSelection();
        return;
      }
      if (ctrl && key === 'f') {
        e.preventDefault();
        setLeftOpen(true);
        focusLayerSearch();
        return;
      }
      if (ctrl && (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd')) {
        e.preventDefault();
        triggerCameraCommand('zoomIn');
        return;
      }
      if (ctrl && (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract')) {
        e.preventDefault();
        triggerCameraCommand('zoomOut');
        return;
      }

      if (e.shiftKey && e.code === 'Digit1') {
        e.preventDefault();
        triggerCameraCommand('fit');
        return;
      }
      if (e.shiftKey && e.code === 'Digit2') {
        e.preventDefault();
        triggerCameraCommand('focus');
        return;
      }

      if (e.key === 'Enter' && !ctrl) {
        const st = useWorkspaceStore.getState();
        if (st.selectedGroupIds.length === 1) {
          e.preventDefault();
          setLeftOpen(true);
          setLeftSidebarTab('layers');
          setRenamingTarget({ kind: 'group', id: st.selectedGroupIds[0] });
          return;
        }
        if (st.selectedNodeIds.length === 1) {
          e.preventDefault();
          setLeftOpen(true);
          setLeftSidebarTab('layers');
          setRenamingTarget({ kind: 'node', id: st.selectedNodeIds[0] });
          return;
        }
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelection();
        return;
      }

      if (e.key === 'Escape') {
        const st = useWorkspaceStore.getState();
        setContextMenu(null);
        if (st.connectingFrom) {
          cancelConnecting();
        } else if (searchOpen) {
          setSearchOpen(false);
        } else if (st.transformMode !== 'select') {
          setTransformMode('select');
        } else {
          clearSelection();
        }
        return;
      }

      if (!ctrl && !e.altKey) {
        if (key === 'v') setTransformMode('select');
        else if (key === 'h') setTransformMode('hand');
        else if (key === 'g') setTransformMode('translate');
        else if (key === 'r') setTransformMode('rotate');
        else if (key === 's') setTransformMode('scale');
        else if (key === 'u') setTransformMode('universal');
        else if (key === 'c') setTransformMode('connect');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        releaseSpaceHand();
      }
    };

    const onBlur = () => {
      releaseSpaceHand();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    activateSpaceHand,
    cancelConnecting,
    clearSelection,
    copySelection,
    deleteSelection,
    duplicateSelection,
    focusLayerSearch,
    groupSelection,
    pasteClipboard,
    pause,
    play,
    playbackState,
    redo,
    releaseSpaceHand,
    searchOpen,
    selectAll,
    setContextMenu,
    setLeftSidebarTab,
    setRenamingTarget,
    setSearchOpen,
    setTransformMode,
    triggerCameraCommand,
    undo,
    ungroupSelection,
  ]);

  const startResizeLeft = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = leftWidth;
    const onMove = (ev: MouseEvent) => {
      setLeftWidth(Math.max(210, Math.min(360, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeRight = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightWidth;
    const onMove = (ev: MouseEvent) => {
      setRightWidth(Math.max(260, Math.min(440, startW - (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const activeFlowsCount = activeScene.connections.reduce((acc, c) => {
    if (!c.enabled) return acc;
    return (
      acc +
      (c.request.enabled ? 1 : 0) +
      (c.bidirectional && c.response.enabled ? 1 : 0) +
      c.extraAnimations.filter((x) => x.enabled).length
    );
  }, 0);

  return (
    <div
      className="min-h-screen lg:h-screen w-full flex flex-col overflow-x-hidden lg:overflow-hidden"
      style={{ background: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <TopToolbar onToggleMobileLibrary={() => setMobileDrawerOpen(true)} />

      {/* Mobile / Tablet Slide-Over Component Library Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-[90] lg:hidden flex"
          style={{ background: 'rgba(0,0,0,0.55)' }}
          onClick={() => setMobileDrawerOpen(false)}
        >
          <aside
            className="w-[270px] h-full flex flex-col relative pt-[20px] pr-[13px] pb-[14px] pl-[18px]"
            style={{
              background: 'var(--bg-sidebar)',
              borderRight: '1px solid var(--border-strong)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <LeftComponentLibrary
              onCollapse={() => setMobileDrawerOpen(false)}
              onItemSpawned={() => setMobileDrawerOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Main 3-Column Workspace (Desktop) / Stacked (Tablet & Phone) */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* LEFT: Component Library (Desktop collapsible + resizable) */}
        {leftOpen ? (
          <aside
            className="hidden lg:flex flex-col flex-shrink-0 relative border-r pt-[26px] pr-[13px] pb-[14px] pl-[25px]"
            style={{
              width: leftWidth,
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <LeftComponentLibrary onCollapse={() => setLeftOpen(false)} />
            <div
              onMouseDown={startResizeLeft}
              className="absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-purple-500/40"
            />
          </aside>
        ) : (
          <div
            className="hidden lg:flex flex-col items-center py-3 px-1 border-r"
            style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              onClick={() => setLeftOpen(true)}
              className="p-1.5 rounded-[7px]"
              style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
              title="Expand component library"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        )}

        {/* CENTER: Main 3D Viewport + Live Telemetry + Bottom Timeline */}
        <main className="flex-1 flex flex-col min-w-0 px-[10px] pb-[10px] pt-0 lg:px-[16px] lg:pb-[16px] lg:pt-0 gap-2">
          {/* Header Row matching reference main header */}
          <div className="flex flex-wrap items-start justify-between gap-2 px-1">
            <div>
              <div className="text-[11px] font-medium mb-0.5" style={{ color: 'var(--text-muted)' }}>
                {activeProject.name} / {activeScene.name}
              </div>
              <h1 className="text-[25px] sm:text-[30px] font-extrabold tracking-tight leading-tight">
                {activeScene.name}
              </h1>
              <p className="text-[13px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Build your own interactive 3D architecture — drop nodes, customize layers, and animate flows.
              </p>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold"
                style={{
                  background: 'var(--bg-pill)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <Layers size={11} /> {activeScene.nodes.length} nodes
              </span>
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold"
                style={{
                  background: 'var(--bg-pill)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <Cable size={11} /> {activeScene.connections.length} paths
              </span>
              <span
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold"
                style={{
                  background: 'var(--bg-accent-soft)',
                  border: '1px solid var(--border-accent)',
                  color: 'var(--accent-secondary)',
                }}
              >
                <CheckCircle2 size={11} /> Autosaved
              </span>

              {/* Desktop Right Inspector toggle */}
              <button
                onClick={() => setRightOpen(!rightOpen)}
                className="hidden lg:flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold"
                style={{
                  background: 'var(--bg-pill)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
                title="Toggle inspector"
              >
                {rightOpen ? <PanelRightClose size={12} /> : <PanelRightOpen size={12} />}
                Inspector
              </button>
            </div>
          </div>

          {/* Compact Mode Switcher for <xl viewports */}
          <div className="flex items-center gap-1 xl:hidden px-1">
            {(
              [
                ['select', <MousePointer size={12} key="v" />],
                ['hand', <Hand size={12} key="h" />],
                ['translate', <Move size={12} key="g" />],
                ['rotate', <RotateCw size={12} key="r" />],
                ['scale', <Scaling size={12} key="s" />],
                ['universal', <Compass size={12} key="u" />],
                ['connect', <Cable size={12} key="c" />],
              ] as Array<[TransformMode, React.ReactNode]>
            ).map(([m, ic]) => (
              <button
                key={m}
                onClick={() => setTransformMode(m)}
                className="p-1.5 rounded-[7px]"
                style={{
                  background: transformMode === m ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
                  border: '1px solid var(--border-subtle)',
                }}
                title={m}
              >
                {ic}
              </button>
            ))}
          </div>

          {/* Framed 3D Viewport Section (matches reference central stage card with telemetry bar & legend) */}
          <section
            className="flex flex-col rounded-[12px] p-2.5 gap-2 lg:flex-1 lg:min-h-0"
            style={{
              background: 'var(--bg-panel)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {/* Top Telemetry Cards + Replay/Pause Row (matches reference) */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 flex-1 min-w-0">
                {[
                  { icon: <Box size={10} />, label: 'OBJECTS', value: `${activeScene.nodes.length}` },
                  { icon: <Cable size={10} />, label: 'PATHS', value: `${activeScene.connections.length}` },
                  { icon: <Activity size={10} />, label: 'ACTIVE FLOWS', value: `${activeFlowsCount}` },
                  { icon: <Clock size={10} />, label: 'SIM TIME', value: `${currentTime.toFixed(1)}s` },
                  { icon: <GridIcon size={10} />, label: 'CAMERA', value: cameraMode === 'perspective' ? 'Persp' : 'Ortho' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-[8px] px-2.5 py-1.5 min-w-0"
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div
                      className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider truncate"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {stat.icon}
                      <span className="truncate">{stat.label}</span>
                    </div>
                    <div className="text-[12.5px] font-bold mt-0.5 truncate" style={{ color: 'var(--text-primary)' }}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden sm:flex items-center gap-1.5 flex-shrink-0">
                <button
                  onClick={() => {
                    resetTimeline();
                    play();
                  }}
                  className="tactile-btn flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] text-[12px] font-semibold"
                  style={{ background: 'var(--bg-card)', color: 'var(--text-primary)' }}
                >
                  <RotateCcw size={12} /> Replay
                </button>
                <button
                  onClick={playbackState === 'playing' ? pause : play}
                  className="tactile-btn flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] text-[12px] font-semibold"
                  style={{ background: 'var(--bg-card)', color: 'var(--text-primary)' }}
                >
                  {playbackState === 'playing' ? <Pause size={12} /> : <Play size={12} />}
                  {playbackState === 'playing' ? 'Pause' : 'Play'}
                </button>
              </div>
            </div>

            {/* 3D Canvas Container */}
            <div className="h-[340px] md:h-[460px] lg:h-auto lg:flex-1 min-h-0">
              <SceneCanvas />
            </div>

            {/* Bottom-Left Flow Legend Row (matches reference legend) */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-purple-400" /> request
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" /> response
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full border border-sky-400" /> bidirectional
                </span>
              </div>
              <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                Grid: {activeScene.gridSize}m · {activeScene.snapToGrid ? 'Snap On' : 'Free'}
              </span>
            </div>
          </section>

          {/* Bottom Animation Timeline */}
          <AnimationTimeline />
        </main>

        {/* RIGHT: Contextual Inspector (Desktop collapsible + resizable; stacked below on tablet/phone) */}
        {rightOpen && (
          <aside
            className="w-full lg:w-auto flex-shrink-0 relative border-t lg:border-t-0 lg:border-l pt-[10px] px-[10px] pb-3 lg:pt-[12px] lg:px-[14px] lg:pb-[14px]"
            style={{
              width: typeof window !== 'undefined' && window.innerWidth >= 1024 ? rightWidth : '100%',
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div
              onMouseDown={startResizeRight}
              className="hidden lg:block absolute top-0 left-0 w-1 h-full cursor-col-resize hover:bg-purple-500/40"
            />
            <RightInspector />
          </aside>
        )}
      </div>

      <CommandSearchModal />
      <ContextMenu />
    </div>
  );
}

export default App;
