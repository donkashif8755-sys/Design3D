import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cable,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Grid as GridIcon,
  Hand,
  Keyboard,
  Layers,
  Maximize2,
  Minimize2,
  MousePointer,
  Move,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Scaling,
  Type,
  X,
} from 'lucide-react';
import { TopToolbar } from './components/layout/TopToolbar';
import { LeftComponentLibrary } from './components/layout/LeftComponentLibrary';
import { ContextMenu } from './components/layout/ContextMenu';
import { RightInspector } from './components/inspector/RightInspector';
import { SceneCanvas } from './components/scene/SceneCanvas';
import { Canvas2DView } from './components/scene/Canvas2DView';
import { AnimationTimeline } from './components/timeline/AnimationTimeline';
import { CommandSearchModal } from './components/layout/CommandSearchModal';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { useWorkspaceStore } from './store/useWorkspaceStore';
import { TransformMode } from './types/workspace';

const SimTimeReadout: React.FC = () => {
  const currentTime = useWorkspaceStore((s) => s.currentTime);
  return <>{currentTime.toFixed(1)}s</>;
};

const PresentTimelineScrubber: React.FC = () => {
  const currentTime = useWorkspaceStore((s) => s.currentTime);
  const timelineDuration = useWorkspaceStore((s) => s.timelineDuration);
  const setCurrentTime = useWorkspaceStore((s) => s.setCurrentTime);
  return (
    <input
      type="range"
      min={0}
      max={timelineDuration}
      step={0.05}
      value={currentTime}
      onChange={(e) => setCurrentTime(parseFloat(e.target.value))}
      aria-label="Presentation timeline playhead"
      className="w-24 sm:w-36 h-1.5 cursor-pointer"
    />
  );
};

export function App() {
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [leftWidth, setLeftWidth] = useState(248);
  const [rightWidth, setRightWidth] = useState(300);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const activeProject = useWorkspaceStore((s) => s.getActiveProject());
  const playbackState = useWorkspaceStore((s) => s.playbackState);
  const speedMultiplier = useWorkspaceStore((s) => s.speedMultiplier);
  const loopPlayback = useWorkspaceStore((s) => s.loopPlayback);
  const cameraMode = useWorkspaceStore((s) => s.cameraMode);
  const transformMode = useWorkspaceStore((s) => s.transformMode);
  const isPresenting = useWorkspaceStore((s) => s.isPresenting);
  const presentAutoOrbit = useWorkspaceStore((s) => s.presentAutoOrbit);

  const setTransformMode = useWorkspaceStore((s) => s.setTransformMode);
  const setCameraMode = useWorkspaceStore((s) => s.setCameraMode);
  const updateSceneSettings = useWorkspaceStore((s) => s.updateSceneSettings);
  const setSpeedMultiplier = useWorkspaceStore((s) => s.setSpeedMultiplier);
  const setLoopPlayback = useWorkspaceStore((s) => s.setLoopPlayback);
  const switchScene = useWorkspaceStore((s) => s.switchScene);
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
  const enterPresentMode = useWorkspaceStore((s) => s.enterPresentMode);
  const exitPresentMode = useWorkspaceStore((s) => s.exitPresentMode);
  const setPresentAutoOrbit = useWorkspaceStore((s) => s.setPresentAutoOrbit);
  const toggleSceneDimension = useWorkspaceStore((s) => s.toggleSceneDimension);
  const recoveryNotice = useWorkspaceStore((s) => s.recoveryNotice);
  const corruptedBackupRaw = useWorkspaceStore((s) => s.corruptedBackupRaw);
  const storageWarning = useWorkspaceStore((s) => s.storageWarning);
  const dismissRecoveryNotice = useWorkspaceStore((s) => s.dismissRecoveryNotice);
  const clearStorageWarning = useWorkspaceStore((s) => s.clearStorageWarning);

  const enteredNativeFsRef = useRef(false);

  const handleExitPresent = () => {
    exitPresentMode();
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Sync native browser Fullscreen API lifecycle with Present View
  useEffect(() => {
    if (!isPresenting) {
      enteredNativeFsRef.current = false;
      return;
    }
    const onFsChange = () => {
      if (document.fullscreenElement) {
        enteredNativeFsRef.current = true;
      } else if (enteredNativeFsRef.current) {
        enteredNativeFsRef.current = false;
        exitPresentMode();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [isPresenting, exitPresentMode]);

  const downloadRawBackup = () => {
    if (!corruptedBackupRaw) return;
    const blob = new Blob([corruptedBackupRaw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus3d-corrupted-backup-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Global Figma + 3D Windows + Present keyboard shortcuts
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
      const stNow = useWorkspaceStore.getState();

      if (stNow.isEditingText) {
        return;
      }

      if (e.shiftKey && !ctrl && key === 'p') {
        e.preventDefault();
        if (stNow.isPresenting) {
          exitPresentMode();
          if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
        } else {
          enterPresentMode();
          if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen?.().catch(() => {});
          }
        }
        return;
      }

      if (stNow.isPresenting) {
        if (e.key === 'Escape') {
          e.preventDefault();
          exitPresentMode();
          if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
          return;
        }
        if (e.code === 'Space') {
          e.preventDefault();
          if (stNow.playbackState === 'playing') pause();
          else play();
          return;
        }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          const scenes = stNow.getActiveProject().scenes;
          if (scenes.length > 1) {
            const idx = scenes.findIndex((sc) => sc.id === stNow.getActiveScene().id);
            const delta = e.key === 'ArrowRight' ? 1 : -1;
            const nextIdx = (idx + delta + scenes.length) % scenes.length;
            switchScene(scenes[nextIdx].id);
          }
        }
        return;
      }

      if (shortcutsOpen && e.key === 'Escape') {
        e.preventDefault();
        setShortcutsOpen(false);
        return;
      }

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
        const inLayers = leftOpen && st.leftSidebarTab === 'layers';
        if (st.selectedConnectionId) {
          e.preventDefault();
          setRenamingTarget({
            kind: 'path',
            id: st.selectedConnectionId,
            source: inLayers ? 'layers' : 'viewport',
          });
          return;
        }
        if (st.selectedGroupIds.length === 1) {
          e.preventDefault();
          setLeftOpen(true);
          setLeftSidebarTab('layers');
          setRenamingTarget({ kind: 'group', id: st.selectedGroupIds[0], source: 'layers' });
          return;
        }
        if (st.selectedNodeIds.length === 1) {
          e.preventDefault();
          setRenamingTarget({
            kind: 'node',
            id: st.selectedNodeIds[0],
            source: inLayers ? 'layers' : 'viewport',
          });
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
        if (st.reconnectingEndpoint) {
          st.cancelReconnectingEndpoint();
        } else if (st.connectingFrom) {
          cancelConnecting();
        } else if (searchOpen) {
          setSearchOpen(false);
        } else if (st.selectedConnectionId || st.selectedNodeIds.length > 0) {
          clearSelection();
          if (st.transformMode !== 'select') setTransformMode('select');
        } else if (st.transformMode !== 'select') {
          setTransformMode('select');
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
        else if (key === 't') {
          setTransformMode(
            e.shiftKey || stNow.getActiveScene().dimension === '2d' ? 'text_2d' : 'text'
          );
        }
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
    enterPresentMode,
    exitPresentMode,
    focusLayerSearch,
    groupSelection,
    leftOpen,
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
    shortcutsOpen,
    switchScene,
    triggerCameraCommand,
    undo,
    ungroupSelection,
  ]);

  const startResizeLeft = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = leftWidth;
    const prevSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    const onMove = (ev: PointerEvent) => {
      setLeftWidth(Math.max(190, Math.min(380, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      document.body.style.userSelect = prevSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startResizeRight = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightWidth;
    const prevSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    const onMove = (ev: PointerEvent) => {
      setRightWidth(Math.max(220, Math.min(520, startW - (ev.clientX - startX))));
    };
    const onUp = () => {
      document.body.style.userSelect = prevSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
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

  // Fullscreen Present View (pure showcase of 3D flow without authoring panels)
  if (isPresenting) {
    const scenes = activeProject.scenes;
    const sceneIdx = Math.max(0, scenes.findIndex((s) => s.id === activeScene.id));
    const speedOpts = [0.5, 1, 2, 4];
    const nextSpeed = speedOpts[(speedOpts.indexOf(speedMultiplier) + 1) % speedOpts.length];

    return (
      <div
        role="region"
        aria-label="Present View"
        className="fixed inset-0 w-screen h-screen z-[70] overflow-hidden"
        style={{ background: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
      >
        <ErrorBoundary scope="Present Viewport">
          {activeScene.dimension === '2d' ? <Canvas2DView /> : <SceneCanvas />}
        </ErrorBoundary>

        {/* Top-Left Minimal Presentation Scene Badge */}
        <div
          className="pointer-events-none fixed top-3 left-3 z-[80] flex items-center gap-2 px-3 py-1.5 rounded-full text-[11.5px]"
          style={{
            background: 'var(--bg-panel)',
            border: '1px solid var(--border-strong)',
            boxShadow: 'var(--shadow-panel)',
            opacity: 0.92,
          }}
        >
          <span className="font-bold" style={{ color: 'var(--accent-secondary)' }}>
            {activeProject.name}
          </span>
          <span style={{ color: 'var(--text-muted)' }}>/</span>
          <span className="font-extrabold" style={{ color: 'var(--text-primary)' }}>
            {activeScene.name}
          </span>
          <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
            · {activeScene.nodes.length}N · {activeScene.connections.length}P
          </span>
        </div>

        {/* Bottom-Center Floating Flow Presentation Control Bar */}
        <div
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[80] max-w-[96vw] overflow-x-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full"
          style={{
            background: 'var(--bg-panel)',
            border: '1.5px solid var(--border-strong)',
            boxShadow: 'var(--shadow-panel)',
          }}
        >
          {scenes.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => switchScene(scenes[(sceneIdx - 1 + scenes.length) % scenes.length].id)}
                className="p-1.5 rounded-full"
                style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
                title="Previous Scene (Left Arrow)"
                aria-label="Previous scene"
              >
                <ChevronLeft size={13} />
              </button>
              <span className="text-[10.5px] font-bold px-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {sceneIdx + 1}/{scenes.length}
              </span>
              <button
                type="button"
                onClick={() => switchScene(scenes[(sceneIdx + 1) % scenes.length].id)}
                className="p-1.5 rounded-full"
                style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
                title="Next Scene (Right Arrow)"
                aria-label="Next scene"
              >
                <ChevronRight size={13} />
              </button>
              <div className="w-[1px] h-4 mx-0.5" style={{ background: 'var(--border-subtle)' }} />
            </>
          )}

          <button
            type="button"
            onClick={playbackState === 'playing' ? pause : play}
            className="tactile-btn flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold"
            style={{ background: 'var(--bg-pill-active)', color: 'var(--text-primary)' }}
            aria-label={playbackState === 'playing' ? 'Pause flow' : 'Play flow'}
          >
            {playbackState === 'playing' ? <Pause size={12} /> : <Play size={12} />}
            {playbackState === 'playing' ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            onClick={() => {
              resetTimeline();
              play();
            }}
            className="p-1.5 rounded-full"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            title="Restart Flow"
            aria-label="Restart flow"
          >
            <RotateCcw size={12} />
          </button>

          <PresentTimelineScrubber />

          <span className="text-[11px] font-semibold tabular-nums px-1 whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
            <SimTimeReadout />
          </span>

          <button
            type="button"
            onClick={() => setSpeedMultiplier(nextSpeed)}
            className="px-2 py-0.5 rounded-full text-[10.5px] font-bold"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            title="Cycle playback speed"
            aria-label="Playback speed"
          >
            {speedMultiplier}x
          </button>

          <button
            type="button"
            onClick={() => setLoopPlayback(!loopPlayback)}
            className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold"
            style={{
              background: !loopPlayback ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
              border: '1px solid var(--border-subtle)',
              color: !loopPlayback ? 'var(--accent-secondary)' : 'var(--text-secondary)',
            }}
            title={
              loopPlayback
                ? 'Global: Individual (uses each component setting; click for Global Once)'
                : 'Global: All Once (click for Individual per-component settings)'
            }
            aria-label={loopPlayback ? 'Global Individual animation mode' : 'Global Once animation mode'}
          >
            {loopPlayback ? <Repeat size={11} /> : <Repeat1 size={11} />}
            <span>{loopPlayback ? 'Individual' : 'Once'}</span>
          </button>

          <div className="w-[1px] h-4 mx-0.5" style={{ background: 'var(--border-subtle)' }} />

          <button
            type="button"
            onClick={() => setPresentAutoOrbit(!presentAutoOrbit)}
            className="flex items-center gap-1 px-2 py-1 rounded-full text-[10.5px] font-bold"
            style={{
              background: presentAutoOrbit ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
              border: '1px solid var(--border-subtle)',
              color: presentAutoOrbit ? 'var(--accent-secondary)' : 'var(--text-secondary)',
            }}
            title="Toggle turntable auto-orbit"
            aria-label="Toggle auto-orbit"
          >
            <RotateCw size={11} /> Orbit
          </button>

          <button
            type="button"
            onClick={() => updateSceneSettings({ showGrid: !activeScene.showGrid }, false)}
            className="flex items-center gap-1 px-2 py-1 rounded-full text-[10.5px] font-bold"
            style={{
              background: activeScene.showGrid ? 'var(--bg-pill-active)' : 'var(--bg-pill)',
              border: '1px solid var(--border-subtle)',
              color: activeScene.showGrid ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
            title="Toggle 3D grid"
            aria-label="Toggle grid"
          >
            <GridIcon size={11} />
          </button>

          <button
            type="button"
            onClick={toggleSceneDimension}
            className="px-2 py-1 rounded-full text-[10.5px] font-extrabold"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)', color: 'var(--accent-secondary)' }}
            title="Convert flow between 3D and 2D"
            aria-label="Toggle 2D and 3D presentation"
          >
            {activeScene.dimension === '2d' ? '2D' : '3D'}
          </button>

          {activeScene.dimension !== '2d' && (
            <button
              type="button"
              onClick={() =>
                setCameraMode(cameraMode === 'perspective' ? 'orthographic' : 'perspective')
              }
              className="flex items-center gap-1 px-2 py-1 rounded-full text-[10.5px] font-bold"
              style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
              title="Toggle camera mode"
              aria-label="Toggle camera mode"
            >
              <Camera size={11} style={{ color: 'var(--accent-secondary)' }} />
              {cameraMode === 'perspective' ? 'Persp' : 'Ortho'}
            </button>
          )}

          <button
            type="button"
            onClick={() => triggerCameraCommand('fit')}
            className="p-1.5 rounded-full"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
            title="Fit scene in view"
            aria-label="Fit scene"
          >
            <Maximize2 size={12} />
          </button>

          <div className="w-[1px] h-4 mx-0.5" style={{ background: 'var(--border-subtle)' }} />

          <button
            type="button"
            onClick={handleExitPresent}
            className="tactile-btn flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap"
            style={{
              background: 'var(--bg-card)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
            title="Exit Present View (Esc)"
            aria-label="Exit present view"
          >
            <Minimize2 size={12} /> Exit
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen lg:h-screen w-full flex flex-col overflow-x-hidden lg:overflow-hidden"
      style={{ background: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <TopToolbar
        onToggleMobileLibrary={() => setMobileDrawerOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      {(recoveryNotice || storageWarning) && (
        <div
          role="status"
          className="w-full px-3 py-1 text-[11px] flex flex-wrap items-center justify-between gap-2 border-b flex-shrink-0"
          style={{
            background: 'var(--bg-warning-soft)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={13} className="text-amber-400 flex-shrink-0" />
            <span className="truncate">{recoveryNotice ?? storageWarning}</span>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {corruptedBackupRaw && (
              <button
                type="button"
                onClick={downloadRawBackup}
                className="flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-semibold"
                style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-subtle)' }}
              >
                <Download size={11} /> Backup Raw JSON
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                dismissRecoveryNotice();
                clearStorageWarning();
              }}
              aria-label="Dismiss storage notice"
              className="p-0.5 rounded opacity-75 hover:opacity-100"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Mobile / Tablet Slide-Over Component Library Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-[90] lg:hidden flex"
          style={{ background: 'rgba(0,0,0,0.55)' }}
          onClick={() => setMobileDrawerOpen(false)}
        >
          <aside
            className="w-[270px] h-full flex flex-col relative pt-[16px] pr-[12px] pb-[14px] pl-[16px]"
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

      {/* Main Upper 3-Pane Studio Workbench (Assets/Layers | Edge-to-Edge 3D Stage | Inspector) */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* LEFT: Component & Layer Dock */}
        {leftOpen ? (
          <aside
            aria-label="Assets and Layers sidebar"
            className="hidden lg:flex flex-col flex-shrink-0 relative border-r pt-[14px] pr-[10px] pb-[10px] pl-[14px]"
            style={{
              width: leftWidth,
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <LeftComponentLibrary onCollapse={() => setLeftOpen(false)} />
            <div
              onPointerDown={startResizeLeft}
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize left sidebar"
              title="Drag to resize left sidebar"
              className="absolute top-0 -right-1 z-20 w-2 h-full cursor-col-resize hover:bg-purple-500/40 transition-colors"
            />
          </aside>
        ) : (
          <div
            className="hidden lg:flex flex-col items-center py-2.5 px-1 border-r flex-shrink-0"
            style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              onClick={() => setLeftOpen(true)}
              className="p-1.5 rounded-[7px]"
              style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
              title="Expand component library"
              aria-label="Expand left sidebar"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        )}

        {/* CENTER: Full-Height Edge-to-Edge 3D / 2D Viewport Stage */}
        <main className="flex-1 flex flex-col min-w-0 min-h-[360px] lg:min-h-0 relative p-1.5">
          <div className="relative flex-1 min-h-0 w-full">
            <ErrorBoundary scope="Viewport">
              {activeScene.dimension === '2d' ? <Canvas2DView /> : <SceneCanvas />}
            </ErrorBoundary>

            {/* Minimal Studio Corner HUD Overlay (top-left) */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 z-20 flex flex-wrap items-start justify-between gap-2">
              <div
                className="pointer-events-auto flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-[11px]"
                style={{
                  background: 'var(--bg-panel)',
                  border: '1px solid var(--border-strong)',
                  boxShadow: 'var(--shadow-panel)',
                  opacity: 0.94,
                }}
              >
                <span
                  className="px-1.5 py-0.2 rounded text-[9.5px] font-extrabold uppercase"
                  style={{
                    background: 'var(--bg-accent-soft)',
                    color: 'var(--accent-secondary)',
                  }}
                >
                  {activeScene.dimension === '2d' ? '2D' : '3D'}
                </span>
                <span className="font-extrabold" style={{ color: 'var(--text-primary)' }}>
                  {activeScene.name}
                </span>
                <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  <Layers size={10} /> {activeScene.nodes.length}N
                </span>
                <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  <Cable size={10} /> {activeScene.connections.length}P ({activeFlowsCount} active)
                </span>
                <span
                  className="font-semibold tabular-nums"
                  style={{ color: 'var(--accent-secondary)' }}
                >
                  <SimTimeReadout />
                </span>
                <span
                  className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold"
                  style={{ color: storageWarning ? '#fbbf24' : '#4ade80' }}
                  title={storageWarning ?? 'Saved to browser storage'}
                >
                  {storageWarning ? <AlertTriangle size={10} /> : <CheckCircle2 size={10} />}
                  {storageWarning ? 'Warn' : 'Saved'}
                </span>
                <button
                  onClick={() => setRightOpen(!rightOpen)}
                  className="hidden lg:inline-flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded text-[10.5px] font-semibold"
                  style={{
                    background: 'var(--bg-pill)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                  title="Toggle inspector"
                >
                  {rightOpen ? <PanelRightClose size={11} /> : <PanelRightOpen size={11} />}
                  Inspector
                </button>
              </div>

              {/* Compact Tool Switcher HUD for <xl viewports */}
              <div
                className="pointer-events-auto flex xl:hidden items-center gap-1 px-1.5 py-1 rounded-[8px]"
                style={{
                  background: 'var(--bg-panel)',
                  border: '1px solid var(--border-strong)',
                }}
              >
                {(
                  [
                    ['select', <MousePointer size={12} key="v" />],
                    ['hand', <Hand size={12} key="h" />],
                    ['translate', <Move size={12} key="g" />],
                    ['rotate', <RotateCw size={12} key="r" />],
                    ['scale', <Scaling size={12} key="s" />],
                    ['universal', <Compass size={12} key="u" />],
                    ['connect', <Cable size={12} key="c" />],
                    ['text', <Type size={12} key="t" />],
                    ['text_2d', <span key="t2" className="text-[10px] font-extrabold">T2</span>],
                  ] as Array<[TransformMode, React.ReactNode]>
                ).map(([m, ic]) => (
                  <button
                    key={m}
                    onClick={() => setTransformMode(m)}
                    className="p-1 rounded-[6px]"
                    style={{
                      background: transformMode === m ? 'var(--bg-pill-active)' : 'transparent',
                    }}
                    title={m}
                  >
                    {ic}
                  </button>
                ))}
              </div>
            </div>

            {/* Subtle Bottom-Left Viewport Flow Key Pill */}
            <div
              className="pointer-events-none absolute bottom-2.5 left-2.5 z-20 flex items-center gap-2.5 px-2.5 py-1 rounded-full text-[10.5px]"
              style={{
                background: 'var(--bg-panel)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
                opacity: 0.9,
              }}
            >
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-purple-400" /> req
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400" /> res
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full border border-sky-400" /> bidir
              </span>
              <span style={{ color: 'var(--text-muted)' }}>
                · Grid {activeScene.gridSize}m · {activeScene.snapToGrid ? 'Snap' : 'Free'}
              </span>
            </div>
          </div>
        </main>

        {/* RIGHT: Contextual Inspector Dock (Desktop collapsible + resizable; stacked below on tablet/phone) */}
        {rightOpen && (
          <aside
            aria-label="Inspector sidebar"
            className="inspector-aside flex-shrink-0 flex flex-col relative border-t lg:border-t-0 lg:border-l pt-[10px] px-[10px] pb-2.5 lg:pt-[12px] lg:px-[12px] lg:pb-[12px]"
            style={{
              '--right-panel-width': `${rightWidth}px`,
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border-subtle)',
            } as React.CSSProperties}
          >
            <div
              onPointerDown={startResizeRight}
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize right inspector sidebar"
              title="Drag to resize inspector"
              className="hidden lg:block absolute top-0 -left-1 z-20 w-2 h-full cursor-col-resize hover:bg-purple-500/40 transition-colors"
            />
            <RightInspector />
          </aside>
        )}
      </div>

      {/* Full-Width Bottom Video-Editor NLE Timeline Sequencer */}
      <AnimationTimeline />

      {/* Keyboard Shortcuts Reference Modal (? button in toolbar) */}
      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center p-4"
          style={{ background: 'rgba(10, 9, 8, 0.65)', backdropFilter: 'blur(3px)' }}
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard shortcuts"
            className="w-full max-w-md rounded-xl p-4 space-y-3"
            style={{
              background: 'var(--bg-panel)',
              border: '1.5px solid var(--border-strong)',
              boxShadow: 'var(--shadow-panel)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-2 text-[12px] font-extrabold uppercase tracking-wider">
                <Keyboard size={14} style={{ color: 'var(--accent-secondary)' }} />
                Studio Shortcuts
              </div>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close shortcuts"
                className="p-1 opacity-75 hover:opacity-100"
              >
                <X size={14} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>V / H</kbd> Select / Hand</div>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>G / R / S / U</kbd> Transform</div>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>C</kbd> Connect Ports</div>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>T / Shift+T</kbd> 3D / 2D Text</div>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Space+Drag</kbd> Pan Canvas</div>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Shift+Space</kbd> Play / Pause</div>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Shift+P</kbd> Present Fullscreen</div>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Ctrl+Click</kbd> Deep Select</div>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Shift+1 / 2</kbd> Fit / Focus</div>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Ctrl+G / ⇧G</kbd> Group / Ungroup</div>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Ctrl+C/V/D</kbd> Copy / Paste / Dup</div>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Ctrl+Z / Y</kbd> Undo / Redo</div>
              <div><kbd className="font-bold" style={{ color: 'var(--text-primary)' }}>Ctrl+K / F / ↵</kbd> Search / Layer / Rename</div>
            </div>
          </div>
        </div>
      )}

      <CommandSearchModal />
      <ContextMenu />
    </div>
  );
}

export default App;
