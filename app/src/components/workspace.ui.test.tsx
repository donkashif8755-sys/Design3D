// @vitest-environment jsdom
import React, { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useWorkspaceStore } from '../store/useWorkspaceStore';
import { LayersPanel } from './layout/LayersPanel';
import { RightInspector } from './inspector/RightInspector';
import { ComponentInspector } from './inspector/ComponentInspector';
import { ConnectionInspector } from './inspector/ConnectionInspector';
import { TopToolbar } from './layout/TopToolbar';
import { LeftComponentLibrary } from './layout/LeftComponentLibrary';
import { Canvas2DView } from './scene/Canvas2DView';
import { CommandSearchModal } from './layout/CommandSearchModal';
import { AnimationTimeline } from './timeline/AnimationTimeline';
import { ErrorBoundary } from './common/ErrorBoundary';

describe('NEXUS 3D UI Component Verification (jsdom + RTL)', () => {
  beforeEach(() => {
    localStorage.clear();
    useWorkspaceStore.getState().clearActiveScene();
    useWorkspaceStore.setState({ past: [], future: [], isPresenting: false });
  });

  afterEach(() => {
    cleanup();
  });

  it('AUDIT-002: isolates 60fps timeline ticks into leaf displays without re-rendering toolbar/timeline wrappers', () => {
    let toolbarRenders = 0;
    const ToolbarSpy: React.FC = () => {
      toolbarRenders += 1;
      return <TopToolbar onToggleMobileLibrary={() => {}} />;
    };

    const TimelineWrapperSpy: React.FC = () => {
      const rendersRef = useRef(0);
      rendersRef.current += 1;
      return (
        <div data-testid="timeline-host" data-renders={rendersRef.current}>
          <AnimationTimeline />
        </div>
      );
    };

    render(
      <>
        <ToolbarSpy />
        <TimelineWrapperSpy />
      </>
    );

    expect(toolbarRenders).toBe(1);
    const hostEl = screen.getByTestId('timeline-host');
    expect(hostEl.getAttribute('data-renders')).toBe('1');

    act(() => {
      useWorkspaceStore.getState().play();
      useWorkspaceStore.getState().advanceTime(0.05);
      useWorkspaceStore.getState().advanceTime(0.05);
      useWorkspaceStore.getState().advanceTime(0.05);
      useWorkspaceStore.getState().advanceTime(0.05);
    });

    // Neither TopToolbar nor the timeline wrapper re-rendered on clock advance
    expect(toolbarRenders).toBe(1);
    expect(hostEl.getAttribute('data-renders')).toBe('1');
    expect(screen.getByText(/0\.2s/)).toBeTruthy();

    // Adjusting timeline duration updates authoritative store duration
    const durInput = screen.getByLabelText('Timeline duration seconds') as HTMLInputElement;
    fireEvent.change(durInput, { target: { value: '18' } });
    expect(useWorkspaceStore.getState().timelineDuration).toBe(18);
  });

  it('PRESENT & NLE SEQUENCER: enters Present View playing flows cleanly, clears editing state, and exits back cleanly', () => {
    const store = useWorkspaceStore.getState();
    const a = store.addNode('server', [-3, 0, 0]);
    const b = store.addNode('postgresql', [3, 0, 0]);
    store.startConnecting(a.id, 'east');
    const conn = store.completeConnection(b.id, 'west')!;
    store.stop();
    store.setRenamingTarget({ kind: 'node', id: a.id, source: 'viewport' });

    // Entering Present View starts flow playback and clears authoring state
    act(() => {
      useWorkspaceStore.getState().enterPresentMode();
    });
    const presState = useWorkspaceStore.getState();
    expect(presState.isPresenting).toBe(true);
    expect(presState.playbackState).toBe('playing');
    expect(presState.currentTime).toBe(0);
    expect(presState.renamingTarget).toBeNull();
    expect(presState.connectingFrom).toBeNull();

    act(() => {
      useWorkspaceStore.getState().exitPresentMode();
    });
    expect(useWorkspaceStore.getState().isPresenting).toBe(false);

    // TopToolbar Present button triggers enterPresentMode
    render(<TopToolbar onToggleMobileLibrary={() => {}} />);
    fireEvent.click(screen.getByLabelText('Present flow fullscreen'));
    expect(useWorkspaceStore.getState().isPresenting).toBe(true);

    // NLE Timeline displays calibrated tracks & role prefix
    render(<AnimationTimeline />);
    expect(screen.getByLabelText('Timeline Sequencer')).toBeTruthy();
    expect(screen.getAllByText(conn.request.name).length).toBeGreaterThanOrEqual(1);
    act(() => {
      useWorkspaceStore.getState().exitPresentMode();
    });
  });

  it('NLE CLIP TRIM BARS: right edge adjusts duration/period, left edge trims delay with pinned end, body shifts delay, and Undo restores', () => {
    const store = useWorkspaceStore.getState();
    const a = store.addNode('server', [-3, 0, 0]);
    const b = store.addNode('postgresql', [3, 0, 0]);
    store.startConnecting(a.id, 'east');
    const conn = store.completeConnection(b.id, 'west')!;
    // speed = 2 => speedFactor = 1.0 => effDur === duration
    store.updateConnectionFlow(conn.id, 'request', conn.request.id, {
      name: 'Auth Packet',
      speed: 2,
      delay: 1.0,
      duration: 2.0,
    });
    store.setTimelineDuration(6);

    const { container } = render(<AnimationTimeline />);
    const laneOverlay = container.querySelector('.pointer-events-none.inset-y-0') as HTMLElement;
    Object.defineProperty(laneOverlay, 'clientWidth', { value: 600, configurable: true });

    const startHandle = screen.getByLabelText('Adjust start time for Auth Packet');
    const endHandle = screen.getByLabelText('Adjust duration for Auth Packet');
    const clipBody = container.querySelector('[data-clip-body="true"]') as HTMLElement;

    // 1. Right handle drag +150px on 600px/6s lane (+1.5s) => duration becomes 3.5s, delay stays 1.0s
    const past0 = useWorkspaceStore.getState().past.length;
    fireEvent.pointerDown(endHandle, { button: 0, clientX: 300 });
    fireEvent.pointerMove(window, { clientX: 450 });
    fireEvent.pointerUp(window, { clientX: 450 });
    let reqFlow = useWorkspaceStore.getState().getActiveScene().connections[0].request;
    expect(reqFlow.delay).toBe(1.0);
    expect(reqFlow.duration).toBe(3.5);
    expect(useWorkspaceStore.getState().past.length).toBe(past0 + 1);

    // 2. Left handle drag +100px (+1.0s) => delay becomes 2.0s, duration shrinks to 2.5s (end pinned at 4.5s)
    fireEvent.pointerDown(startHandle, { button: 0, clientX: 200 });
    fireEvent.pointerMove(window, { clientX: 300 });
    fireEvent.pointerUp(window, { clientX: 300 });
    reqFlow = useWorkspaceStore.getState().getActiveScene().connections[0].request;
    expect(reqFlow.delay).toBe(2.0);
    expect(reqFlow.duration).toBe(2.5);

    // 3. Body drag +200px (+2.0s) => delay shifts to 4.0s, duration stays 2.5s, timeline auto-expands to ceil(6.5) = 7s
    fireEvent.pointerDown(clipBody, { button: 0, clientX: 250 });
    fireEvent.pointerMove(window, { clientX: 450 });
    fireEvent.pointerUp(window, { clientX: 450 });
    reqFlow = useWorkspaceStore.getState().getActiveScene().connections[0].request;
    expect(reqFlow.delay).toBe(4.0);
    expect(reqFlow.duration).toBe(2.5);
    expect(useWorkspaceStore.getState().timelineDuration).toBe(7);

    // 4. Keyboard arrow nudge on focused right trim bar (+0.5s with Shift+ArrowRight)
    fireEvent.keyDown(endHandle, { key: 'ArrowRight', shiftKey: true });
    reqFlow = useWorkspaceStore.getState().getActiveScene().connections[0].request;
    expect(reqFlow.duration).toBe(3.0);

    // 5. Undo reverses the keyboard nudge cleanly
    act(() => {
      useWorkspaceStore.getState().undo();
    });
    expect(useWorkspaceStore.getState().getActiveScene().connections[0].request.duration).toBe(2.5);
  });

  it('TEXT BOX WIDTH TOGGLE: keeps Auto/Fixed button anchored in its place while revealing non-squished Fixed slider + 140px input row below', () => {
    const store = useWorkspaceStore.getState();
    const node = store.addNode('server', [0, 0, 0]);
    store.selectNode(node.id);

    render(<RightInspector />);

    const toFixedBtn = screen.getByRole('button', { name: 'Switch Box Width to Fixed' });
    expect(toFixedBtn.textContent).toBe('Auto');
    expect(screen.queryByLabelText('Box width pixels')).toBeNull();

    // Pressing Auto converts the same button slot to Fixed and opens the separate width controls row below
    fireEvent.click(toFixedBtn);
    const toAutoBtn = screen.getByRole('button', { name: 'Switch Box Width to Auto' });
    expect(toAutoBtn.textContent).toBe('Fixed');
    expect(toAutoBtn.parentElement?.className).toContain('justify-between');

    const widthInput = screen.getByLabelText('Box width pixels') as HTMLInputElement;
    expect(widthInput.value).toBe('140');
    fireEvent.change(widthInput, { target: { value: '240' } });
    expect(useWorkspaceStore.getState().getActiveScene().nodes[0].textStyle?.boxWidth).toBe(240);

    fireEvent.click(toAutoBtn);
    expect(useWorkspaceStore.getState().getActiveScene().nodes[0].textStyle?.boxWidth).toBeNull();
  });

  it('CLEAR INSPECTOR LABELS: removes compound slash labels and ensures every checkbox has an explicit adjacent text label', () => {
    const store = useWorkspaceStore.getState();
    const srv = store.addNode('server', [-3, 0, 0]);
    const db = store.addNode('postgresql', [3, 0, 0]);
    store.startConnecting(srv.id, 'east');
    const conn = store.completeConnection(db.id, 'west')!;

    // 1. Server ComponentInspector + TextStyleSection
    const { container: srvContainer, unmount: unmountSrv } = render(<ComponentInspector node={srv} />);
    expect(screen.queryByText('Padding / Border')).toBeNull();
    expect(screen.queryByText('Rack Units / Servers')).toBeNull();
    expect(screen.queryByText('CPU / RAM / Disk (GB)')).toBeNull();
    expect(screen.getByText('Padding')).toBeTruthy();
    expect(screen.getByText('Box Border')).toBeTruthy();

    srvContainer.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      expect(cb.getAttribute('role')).toBe('switch');
      expect(cb.className).toContain('sr-only');
      const label = cb.closest('label');
      expect(label?.textContent?.trim().length).toBeGreaterThan(0);
    });
    unmountSrv();

    // 2. ConnectionInspector Request & Path tabs
    const { container: connContainer } = render(<ConnectionInspector connection={conn} />);
    expect(screen.queryByText('Duration (s) / Delay (s)')).toBeNull();
    expect(screen.queryByText('Direction / Loop')).toBeNull();
    expect(screen.getByText('Flow Duration')).toBeTruthy();
    expect(screen.getByText('Start Delay')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Flow animation playback mode' })).toBeTruthy();

    connContainer.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      expect(cb.getAttribute('role')).toBe('switch');
      expect(cb.className).toContain('sr-only');
      const label = cb.closest('label');
      expect(label?.textContent?.trim().length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Path' }));
    expect(screen.queryByText('Thickness / Parallel')).toBeNull();
    expect(screen.queryByText('Direction / Bidirectional')).toBeNull();
    expect(screen.getByText('Path Thickness')).toBeTruthy();
    expect(screen.getByText('Parallel Offset')).toBeTruthy();
    expect(screen.getByText('Response Back')).toBeTruthy();
    expect(screen.getByText('Bidirectional')).toBeTruthy();
    connContainer.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      expect(cb.getAttribute('role')).toBe('switch');
      expect(cb.className).toContain('sr-only');
      const label = cb.closest('label');
      expect(label?.textContent?.trim().length).toBeGreaterThan(0);
    });
  });

  it('TEXT TOOL (T): TopToolbar button activates Text mode, ComponentInspector edits text & XYZ dimensions/directions seamlessly', () => {
    render(<TopToolbar onToggleMobileLibrary={() => {}} />);
    const textBtn = screen.getByTitle('Text (T)');
    fireEvent.click(textBtn);
    expect(useWorkspaceStore.getState().transformMode).toBe('text');

    let placed!: ReturnType<ReturnType<typeof useWorkspaceStore.getState>['placeTextNode']>;
    act(() => {
      placed = useWorkspaceStore.getState().placeTextNode([1.5, 2.0, -1.0], {
        startEditing: false,
      });
    });

    render(<ComponentInspector node={placed} />);
    const textInput = screen.getByLabelText('3D Text content') as HTMLInputElement;
    fireEvent.change(textInput, { target: { value: 'Core Cluster Zone' } });
    fireEvent.blur(textInput);

    const wInput = screen.getByLabelText('Custom width') as HTMLInputElement;
    const hInput = screen.getByLabelText('Custom height') as HTMLInputElement;
    const dInput = screen.getByLabelText('Custom depth') as HTMLInputElement;
    fireEvent.change(wInput, { target: { value: '2.8' } });
    fireEvent.change(hInput, { target: { value: '1.2' } });
    fireEvent.change(dInput, { target: { value: '0.9' } });

    const current = useWorkspaceStore.getState().getActiveScene().nodes[0];
    expect(current.name).toBe('Core Cluster Zone');
    expect(current.position).toEqual([1.5, 2.0, -1.0]);
    if (current.config.kind === 'custom') {
      expect(current.config.textContent).toBe('Core Cluster Zone');
      expect(current.config.width).toBe(2.8);
      expect(current.config.height).toBe(1.2);
      expect(current.config.depth).toBe(0.9);
    }
  });

  it('AUDIT-003: LayersPanel normal click single-selects ungrouped nodes while Ctrl+Click adds and locked rows block inline rename', () => {
    const store = useWorkspaceStore.getState();
    const a = store.addNode('server', [-2, 0, 0]);
    const b = store.addNode('redis', [2, 0, 0]);
    store.renameNode(a.id, 'Server Alpha');
    store.renameNode(b.id, 'Redis Beta');

    render(<LayersPanel />);

    fireEvent.click(screen.getByText('Server Alpha'));
    expect(useWorkspaceStore.getState().selectedNodeIds).toEqual([a.id]);

    // Normal click in LayersPanel must replace selection with single node b
    fireEvent.click(screen.getByText('Redis Beta'));
    expect(useWorkspaceStore.getState().selectedNodeIds).toEqual([b.id]);

    // Ctrl+click toggles/adds selection in LayersPanel
    fireEvent.click(screen.getByText('Server Alpha'), { ctrlKey: true });
    expect(useWorkspaceStore.getState().selectedNodeIds).toEqual([b.id, a.id]);

    // Double-clicking a locked node in LayersPanel must NOT enter rename mode
    act(() => {
      useWorkspaceStore.getState().toggleNodeLock(a.id);
    });
    fireEvent.doubleClick(screen.getByText('Server Alpha'));
    expect(useWorkspaceStore.getState().renamingTarget).toBeNull();
  });

  it('AUDIT-011: removes non-functional Group TextStyleSection and buffers Group Name into a single undo step', () => {
    const store = useWorkspaceStore.getState();
    const a = store.addNode('server', [-2, 0, 0]);
    const b = store.addNode('postgresql', [2, 0, 0]);
    store.setSelectedNodes([a.id, b.id]);
    store.groupSelection();

    render(<RightInspector />);

    // Non-functional Group TextStyleSection must not be rendered
    expect(screen.queryByLabelText('Text fill color')).toBeNull();
    expect(screen.queryByLabelText('Label background color')).toBeNull();

    const groupInput = screen.getByLabelText('Group name') as HTMLInputElement;
    const pastBefore = useWorkspaceStore.getState().past.length;
    fireEvent.change(groupInput, { target: { value: 'Core Cluster' } });
    // Keystrokes are buffered until blur/Enter
    expect(useWorkspaceStore.getState().past.length).toBe(pastBefore);

    fireEvent.blur(groupInput);
    expect(useWorkspaceStore.getState().getActiveScene().groups[0].name).toBe('Core Cluster');
    expect(useWorkspaceStore.getState().past.length).toBe(pastBefore + 1);
  });

  it('AUDIT-016: locked ComponentInspector disables edits/delete while remaining selectable and keeping Unlock enabled', () => {
    const store = useWorkspaceStore.getState();
    const node = store.addNode('server', [0, 0, 0]);
    store.toggleNodeLock(node.id);
    const lockedNode = useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === node.id)!;

    render(<ComponentInspector node={lockedNode} />);

    expect(screen.getByText('Component is locked')).toBeTruthy();
    const deleteBtn = screen.getByTitle('Unlock object before deleting') as HTMLButtonElement;
    expect(deleteBtn.disabled).toBe(true);

    const nameInput = screen.getByLabelText('Component name') as HTMLInputElement;
    expect(nameInput.disabled).toBe(true);

    // Header & banner Unlock button must remain enabled so user can unlock directly
    const unlockBtn = screen.getByRole('button', { name: 'Unlock' }) as HTMLButtonElement;
    expect(unlockBtn.disabled).toBe(false);
    fireEvent.click(unlockBtn);
    expect(useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === node.id)?.locked).toBe(false);
  });

  it('AUDIT-012: coalesces Flow Type edits into a single undo snapshot capturing pre-edit value', () => {
    const store = useWorkspaceStore.getState();
    const a = store.addNode('server', [-3, 0, 0]);
    const b = store.addNode('postgresql', [3, 0, 0]);
    store.startConnecting(a.id, 'east');
    const conn = store.completeConnection(b.id, 'west')!;
    const origFlowType = conn.request.flowType;

    render(<ConnectionInspector connection={conn} />);

    const flowTypeInput = screen.getByPlaceholderText('Pick or type flow...') as HTMLInputElement;
    const pastBefore = useWorkspaceStore.getState().past.length;

    fireEvent.focus(flowTypeInput);
    fireEvent.change(flowTypeInput, { target: { value: 'gRPC' } });
    fireEvent.change(flowTypeInput, { target: { value: 'gRPC Stream' } });
    fireEvent.blur(flowTypeInput);

    expect(useWorkspaceStore.getState().getActiveScene().connections[0].request.flowType).toBe('gRPC Stream');
    expect(useWorkspaceStore.getState().past.length).toBe(pastBefore + 1);

    act(() => {
      useWorkspaceStore.getState().undo();
    });
    expect(useWorkspaceStore.getState().getActiveScene().connections[0].request.flowType).toBe(origFlowType);
  });

  it('AUDIT-014 & AUDIT-001: dismisses dropdowns & CommandSearchModal cleanly and renders ErrorBoundary backup recovery UI', () => {
    render(
      <>
        <TopToolbar onToggleMobileLibrary={() => {}} />
        <CommandSearchModal />
      </>
    );

    // Compact Undo/Redo available even when centered nav collapses below xl
    expect(screen.getAllByLabelText('Undo').length).toBeGreaterThanOrEqual(1);

    // Open project dropdown, then click outside -> closes
    fireEvent.click(screen.getByTitle('Click for projects, double-click to rename'));
    expect(screen.getByText('Workspace Name')).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByText('Workspace Name')).toBeNull();

    // Open search modal, press Escape -> closes
    act(() => {
      useWorkspaceStore.getState().setSearchOpen(true);
    });
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useWorkspaceStore.getState().searchOpen).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();

    // ErrorBoundary catches render failure and presents recovery options
    const Bomb: React.FC = () => {
      throw new Error('Synthetic test crash');
    };
    const origErr = console.error;
    console.error = () => {};
    try {
      render(
        <ErrorBoundary scope="Viewport Test">
          <Bomb />
        </ErrorBoundary>
      );
      expect(screen.getByText(/Workspace Render Recovery \(Viewport Test\)/i)).toBeTruthy();
      expect(screen.getByRole('button', { name: /Download Raw Backup/i })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Retry Render/i })).toBeTruthy();
    } finally {
      console.error = origErr;
    }
  });

  it('TIMELINE & INSPECTOR CONTROLS: renders single playhead line, Global Repeat/Once toggle, dashed Temp Stop marker, Response Back + Animate After Request, and component Animation Playback', () => {
    const store = useWorkspaceStore.getState();
    const srv = store.addNode('server', [-3, 0, 0]);
    const db = store.addNode('postgresql', [3, 0, 0]);
    store.startConnecting(srv.id, 'east');
    const conn = store.completeConnection(db.id, 'west')!;

    render(
      <>
        <AnimationTimeline />
        <ConnectionInspector connection={conn} />
        <ComponentInspector node={srv} />
      </>
    );

    // Exactly ONE playhead line must render (never duplicate overlapping lines)
    expect(screen.getAllByTestId('timeline-playhead-line')).toHaveLength(1);

    // Individual flow Playback Mode on Request tab
    const flowGroup = screen.getByRole('group', { name: 'Flow animation playback mode' });
    fireEvent.click(flowGroup.querySelectorAll('button')[1]); // Once
    expect(useWorkspaceStore.getState().getActiveScene().connections[0].request.loop).toBe(false);
    expect(useWorkspaceStore.getState().getActiveScene().connections[0].request.playMode).toBe('once');

    // Switch to Path tab -> removed legacy direction controls; kept Response Back + After Request toggle
    fireEvent.click(screen.getByRole('button', { name: 'Path' }));
    expect(screen.queryByText('Arrow Indicator')).toBeNull();
    expect(screen.queryByText('Two-Way Path')).toBeNull();
    expect(screen.getByText('Response Back')).toBeTruthy();
    expect(screen.getByText('Response Timing')).toBeTruthy();
    expect(screen.getByText('After Request')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Animate response after request finishes'));
    expect(useWorkspaceStore.getState().getActiveScene().connections[0].animateResponseAfterRequest).toBe(true);

    // Global Individual/Once segmented control on left of speed buttons (without erasing component settings)
    const globalGroup = screen.getByRole('group', { name: 'Global animation mode' });
    const speedBtn = screen.getByRole('button', { name: '0.5x' });
    expect(Boolean(globalGroup.compareDocumentPosition(speedBtn) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    // Per-component Animation Playback mode (Repeat / Once saved individually)
    const compGroup = screen.getByRole('group', { name: 'Component animation playback mode' });
    fireEvent.click(compGroup.querySelectorAll('button')[1]); // Once
    expect(useWorkspaceStore.getState().getActiveScene().nodes[0].animationLoop).toBe('once');

    // Toggle Global mode Individual <-> Once and verify component config stays saved
    fireEvent.click(screen.getByLabelText('Global Once animation mode'));
    expect(useWorkspaceStore.getState().loopPlayback).toBe(false);
    expect(useWorkspaceStore.getState().getActiveScene().globalAnimationMode).toBe('once');
    expect(useWorkspaceStore.getState().getActiveScene().nodes[0].animationLoop).toBe('once');
    fireEvent.click(screen.getByLabelText('Global Individual animation mode'));
    expect(useWorkspaceStore.getState().loopPlayback).toBe(true);
    expect(useWorkspaceStore.getState().getActiveScene().globalAnimationMode).toBe('individual');

    fireEvent.click(compGroup.querySelectorAll('button')[0]); // Repeat
    expect(useWorkspaceStore.getState().getActiveScene().nodes[0].animationLoop).toBe('repeat');

    // Renaming path on canvas updates Timeline track name simultaneously
    act(() => {
      useWorkspaceStore.getState().renamePathTitle(conn.id, 'Email Verify');
    });
    expect(screen.getAllByText('Email Verify').length).toBeGreaterThanOrEqual(1);

    // Place and remove dashed Temporary Stop marker
    act(() => {
      useWorkspaceStore.getState().setCurrentTime(2.0);
    });
    fireEvent.click(screen.getByLabelText('Add temporary stop marker'));
    const marker = screen.getByTestId('stop-marker-2');
    expect(marker).toBeTruthy();
    fireEvent.click(marker);
    expect(screen.queryByTestId('stop-marker-2')).toBeNull();
  });

  it('2D CONVERTER & CANVAS 2D TEXT TOOL: toggles 3D <-> 2D dimension and places text_2d nodes on Canvas2DView', () => {
    render(
      <>
        <TopToolbar onToggleMobileLibrary={() => {}} />
        <Canvas2DView />
      </>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Convert to 2D' }));
    expect(useWorkspaceStore.getState().getActiveScene().dimension).toBe('2d');
    const canvas2d = screen.getByRole('region', { name: '2D Flow Canvas' });
    expect(canvas2d).toBeTruthy();

    const text2dBtn = screen.getByText('2D Text').closest('button')!;
    fireEvent.click(text2dBtn);
    expect(useWorkspaceStore.getState().transformMode).toBe('text_2d');

    fireEvent.pointerDown(canvas2d, { button: 0, clientX: 240, clientY: 160 });
    const nodes = useWorkspaceStore.getState().getActiveScene().nodes;
    expect(nodes.some((n) => n.type === 'text_2d')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Convert to 3D' }));
    expect(useWorkspaceStore.getState().getActiveScene().dimension).toBe('3d');
  });

  it('TIMELINE LAYER DRAG, STAIRCASE FLOW & TRY DEFAULT FLOWS: loads starter templates, cascades staircase flows, and reorders timeline layers via drag/drop', () => {
    render(
      <>
        <LeftComponentLibrary />
        <AnimationTimeline />
      </>
    );

    // Try Default Flows exposes rich design system starters in left sidebar
    expect(screen.getByText('Microservices API Gateway')).toBeTruthy();
    expect(screen.getByText('AI RAG Agent Pipeline')).toBeTruthy();
    expect(screen.getByText('Event-Driven Kafka Pipeline')).toBeTruthy();

    fireEvent.click(screen.getByText('Microservices API Gateway'));
    const loadedScene = useWorkspaceStore.getState().getActiveScene();
    expect(loadedScene.name).toBe('Microservices API Gateway');
    expect(loadedScene.nodes.length).toBeGreaterThanOrEqual(7);

    // Click Staircase button -> applies monotonic cascading step stagger across active tracks
    fireEvent.click(screen.getByRole('button', { name: 'Apply Staircase Flow' }));
    const connsAfterStaircase = useWorkspaceStore.getState().getActiveScene().connections;
    expect(connsAfterStaircase[0].request.delay).toBe(0);
    expect(connsAfterStaircase[1].request.delay).toBeGreaterThan(0);

    // Reorder timeline track rows via HTML5 drag/drop
    const trackRowsBefore = Array.from(document.querySelectorAll('[data-track-row]'));
    expect(trackRowsBefore.length).toBeGreaterThanOrEqual(3);
    const key0 = trackRowsBefore[0].getAttribute('data-track-row')!;
    const key2 = trackRowsBefore[2].getAttribute('data-track-row')!;
    const dtStore: Record<string, string> = {};
    fireEvent.dragStart(trackRowsBefore[2], {
      dataTransfer: {
        setData: (k: string, v: string) => {
          dtStore[k] = v;
        },
        getData: (k: string) => dtStore[k] ?? '',
        types: ['text/nexus-track-key'],
        effectAllowed: 'move',
      },
    });
    fireEvent.dragOver(trackRowsBefore[0], {
      clientY: 0,
      dataTransfer: { types: ['text/nexus-track-key'], dropEffect: 'move' },
    });
    fireEvent.drop(trackRowsBefore[0], {
      clientY: 0,
      dataTransfer: { getData: (k: string) => dtStore[k] ?? key2 },
    });

    const trackRowsAfter = Array.from(document.querySelectorAll('[data-track-row]'));
    expect(trackRowsAfter[0].getAttribute('data-track-row')).toBe(key2);
    expect(trackRowsAfter[1].getAttribute('data-track-row')).toBe(key0);
  });

  it('2D canvas reveals candidate ports and magnetically reconnects arrow endpoints on drag', () => {
    const store = useWorkspaceStore.getState();
    store.convertSceneTo2D();
    const nodeA = store.addNode('server', [-4, 0, 0]);
    const nodeB = store.addNode('api_gateway', [0, 0, 0]);
    const nodeC = store.addNode('postgresql', [4, 0, 0]);
    store.startConnecting(nodeA.id, 'east');
    const conn = store.completeConnection(nodeB.id, 'west')!;
    store.clearSelection();

    render(<Canvas2DView />);

    // Before dragging endpoint, node C's ports are hidden
    expect(document.querySelector(`[data-port-2d^="${nodeC.id}:"]`)).toBeNull();

    // Start dragging target endpoint handle of the arrow
    const targetHandle = document.querySelector(
      `[data-endpoint-handle="${conn.id}:target"]`
    ) as Element;
    expect(targetHandle).toBeTruthy();

    fireEvent.pointerDown(targetHandle, { button: 0, clientX: 460, clientY: 320 });
    expect(useWorkspaceStore.getState().reconnectingEndpoint?.connectionId).toBe(conn.id);
    expect(useWorkspaceStore.getState().reconnectingEndpoint?.endpoint).toBe('target');

    // Candidate ports on other nodes (C & B) immediately appear, while non-fixed ports on A stay hidden
    expect(document.querySelector(`[data-port-2d="${nodeC.id}:west"]`)).toBeTruthy();
    expect(document.querySelector(`[data-port-2d="${nodeA.id}:north"]`)).toBeNull();
    expect(document.querySelector(`[data-port-2d="${nodeA.id}:east"]`)).toBeTruthy();

    // Drag pointer to node C's rendered west port screen coordinates (handles responsive jsdom viewport)
    const nodeCEl = document.querySelector(`[data-node-2d="${nodeC.id}"]`) as HTMLElement;
    const cWestBtn = document.querySelector(`[data-port-2d="${nodeC.id}:west"]`) as HTMLElement;
    const snapClientX =
      parseFloat(nodeCEl.style.left) +
      (parseFloat(cWestBtn.style.left) - parseFloat(nodeCEl.style.width) / 2);
    const snapClientY =
      parseFloat(nodeCEl.style.top) +
      (parseFloat(cWestBtn.style.top) - parseFloat(nodeCEl.style.height) / 2);
    fireEvent.pointerMove(window, { clientX: snapClientX, clientY: snapClientY });

    expect(useWorkspaceStore.getState().hoveredSnapTarget).toEqual({
      nodeId: nodeC.id,
      portId: 'west',
    });
    expect(cWestBtn.getAttribute('data-snapped')).toBe('true');

    // Release pointer -> reconnects target end of arrow cleanly onto C's west port
    fireEvent.pointerUp(window, { clientX: snapClientX, clientY: snapClientY });
    const reconnected = useWorkspaceStore
      .getState()
      .getActiveScene()
      .connections.find((c) => c.id === conn.id)!;
    expect(reconnected.sourceId).toBe(nodeA.id);
    expect(reconnected.targetId).toBe(nodeC.id);
    expect(reconnected.targetPortId).toBe('west');
    expect(useWorkspaceStore.getState().reconnectingEndpoint).toBeNull();

    // Dragging source endpoint then clicking ESC cancels without altering endpoints
    const sourceHandle = document.querySelector(
      `[data-endpoint-handle="${conn.id}:source"]`
    ) as Element;
    fireEvent.pointerDown(sourceHandle, { button: 0, clientX: 50, clientY: 90 });
    expect(useWorkspaceStore.getState().reconnectingEndpoint?.endpoint).toBe('source');
    fireEvent.click(screen.getByRole('button', { name: 'ESC' }));
    expect(useWorkspaceStore.getState().reconnectingEndpoint).toBeNull();
    const stillConn = useWorkspaceStore
      .getState()
      .getActiveScene()
      .connections.find((c) => c.id === conn.id)!;
    expect(stillConn.sourceId).toBe(nodeA.id);
    expect(stillConn.targetId).toBe(nodeC.id);
  });
});
