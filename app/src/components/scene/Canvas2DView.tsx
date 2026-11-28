import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ComponentTemplate,
  ComponentType,
  FlowConfig,
  SceneNode,
  Vec3,
  WorkspaceConnection,
} from '../../types/workspace';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { COMPONENT_SCHEMAS } from '../../schema/componentRegistry';
import { getNodeLocalBounds, getNodeWorldBox } from './SelectionBounds3D';
import {
  applyEasing,
  evaluateFlowPacketFrame,
  findClosestPortId,
  findNearestCandidatePort,
  getEffectiveFlowDelay,
  getPortWorldPosition,
} from '../../engine/pathGeometry';
import { hexToRgba, resolveTextStyle } from '../inspector/TextStyleSection';
import { InlineTextEditor } from '../common/InlineTextEditor';
import { getEffectiveLabelMode } from '../../engine/labelLayout';

interface AlignmentGuide2D {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

interface MarqueeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ViewState2D {
  cx: number;
  cz: number;
  pxPerMeter: number;
}

interface Computed2DPath {
  d: string;
  sample: (t: number) => [number, number];
  startTangent: [number, number];
  endTangent: [number, number];
  midPoint: [number, number];
}

function getNodePrimaryColor(node: SceneNode): string {
  const cfg = node.config;
  if (cfg.kind === 'api_gateway') return cfg.gatewayColor;
  if ('bodyColor' in cfg && cfg.bodyColor) return cfg.bodyColor;
  return COMPONENT_SCHEMAS[node.type]?.accentColor ?? '#8b5cf6';
}

function normalize2DVec(x: number, y: number): [number, number] {
  const len = Math.hypot(x, y);
  return len < 1e-5 ? [1, 0] : [x / len, y / len];
}

function build2DSvgPath(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  geometry: WorkspaceConnection['pathGeometry'],
  parallelOffsetPx: number,
  controlOffsetPx: [number, number]
): Computed2DPath {
  const dx = ex - sx;
  const dy = ey - sy;
  const len = Math.max(1, Math.hypot(dx, dy));
  const [px, py] = normalize2DVec(-dy, dx);
  const p0x = sx + px * parallelOffsetPx;
  const p0y = sy + py * parallelOffsetPx;
  const p1x = ex + px * parallelOffsetPx;
  const p1y = ey + py * parallelOffsetPx;

  if (geometry === 'straight') {
    const mx = (p0x + p1x) / 2;
    const my = (p0y + p1y) / 2;
    const t = normalize2DVec(p1x - p0x, p1y - p0y);
    return {
      d: `M ${p0x.toFixed(1)} ${p0y.toFixed(1)} L ${p1x.toFixed(1)} ${p1y.toFixed(1)}`,
      sample: (u) => [p0x + (p1x - p0x) * u, p0y + (p1y - p0y) * u],
      startTangent: t,
      endTangent: t,
      midPoint: [mx, my],
    };
  }

  if (geometry === 'multi_bend') {
    const midX = (p0x + p1x) / 2 + controlOffsetPx[0];
    const pts: Array<[number, number]> = [
      [p0x, p0y],
      [midX, p0y],
      [midX, p1y],
      [p1x, p1y],
    ];
    const segLens = [
      Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]),
      Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]),
      Math.hypot(pts[3][0] - pts[2][0], pts[3][1] - pts[2][1]),
    ];
    const total = Math.max(1, segLens[0] + segLens[1] + segLens[2]);
    return {
      d: `M ${p0x.toFixed(1)} ${p0y.toFixed(1)} L ${midX.toFixed(1)} ${p0y.toFixed(1)} L ${midX.toFixed(1)} ${p1y.toFixed(1)} L ${p1x.toFixed(1)} ${p1y.toFixed(1)}`,
      sample: (u) => {
        let target = Math.max(0, Math.min(1, u)) * total;
        for (let i = 0; i < 3; i++) {
          const sl = segLens[i];
          if (target <= sl || i === 2) {
            const frac = sl > 1e-4 ? target / sl : 0;
            return [
              pts[i][0] + (pts[i + 1][0] - pts[i][0]) * frac,
              pts[i][1] + (pts[i + 1][1] - pts[i][1]) * frac,
            ];
          }
          target -= sl;
        }
        return pts[3];
      },
      startTangent: normalize2DVec(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]),
      endTangent: normalize2DVec(pts[3][0] - pts[2][0], pts[3][1] - pts[2][1]),
      midPoint: [midX, (p0y + p1y) / 2],
    };
  }

  if (geometry === 'bezier') {
    const c1x = p0x + (p1x - p0x) * 0.35 + px * Math.min(48, len * 0.16) + controlOffsetPx[0];
    const c1y = p0y + (p1y - p0y) * 0.35 + py * Math.min(48, len * 0.16) + controlOffsetPx[1];
    const c2x = p0x + (p1x - p0x) * 0.65 - px * Math.min(48, len * 0.16);
    const c2y = p0y + (p1y - p0y) * 0.65 - py * Math.min(48, len * 0.16);
    const sample = (u: number): [number, number] => {
      const m = 1 - u;
      return [
        m * m * m * p0x + 3 * m * m * u * c1x + 3 * m * u * u * c2x + u * u * u * p1x,
        m * m * m * p0y + 3 * m * m * u * c1y + 3 * m * u * u * c2y + u * u * u * p1y,
      ];
    };
    return {
      d: `M ${p0x.toFixed(1)} ${p0y.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p1x.toFixed(1)} ${p1y.toFixed(1)}`,
      sample,
      startTangent: normalize2DVec(c1x - p0x, c1y - p0y),
      endTangent: normalize2DVec(p1x - c2x, p1y - c2y),
      midPoint: sample(0.5),
    };
  }

  // 'curved': smooth 2D quadratic arc perpendicular to chord
  const bulge = Math.min(54, Math.max(18, len * 0.14));
  const cx = (p0x + p1x) / 2 + px * bulge + controlOffsetPx[0];
  const cy = (p0y + p1y) / 2 + py * bulge + controlOffsetPx[1];
  const sample = (u: number): [number, number] => {
    const m = 1 - u;
    return [m * m * p0x + 2 * m * u * cx + u * u * p1x, m * m * p0y + 2 * m * u * cy + u * u * p1y];
  };
  return {
    d: `M ${p0x.toFixed(1)} ${p0y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${p1x.toFixed(1)} ${p1y.toFixed(1)}`,
    sample,
    startTangent: normalize2DVec(cx - p0x, cy - p0y),
    endTangent: normalize2DVec(p1x - cx, p1y - cy),
    midPoint: sample(0.5),
  };
}

interface PacketTrackDescriptor {
  id: string;
  flow: FlowConfig;
  effectiveDelay: number;
  waitBeforeDelay?: boolean;
  sample: (t: number) => [number, number];
}

/**
 * Isolated 60fps 2D timeline driver & SVG packet animator (zero parent React re-renders).
 */
const Canvas2DPacketDriver: React.FC<{
  tracks: PacketTrackDescriptor[];
  dimmedMap: Record<string, boolean>;
}> = ({ tracks, dimmedMap }) => {
  const circleRefs = useRef<Record<string, SVGCircleElement | null>>({});

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      const store = useWorkspaceStore.getState();
      store.advanceTime(dt);
      const after = useWorkspaceStore.getState();
      const elapsed = after.currentTime;
      const totalElapsed = after.totalElapsedTime;
      const globalLoop = after.loopPlayback;

      for (const tr of tracks) {
        const f = tr.flow;
        if (!f.enabled) continue;
        const count =
          f.animationPreset === 'data_stream'
            ? Math.max(4, f.packetCount)
            : f.animationPreset === 'multi_packets'
            ? Math.max(2, f.packetCount)
            : Math.max(1, f.packetCount);

        for (let pIdx = 0; pIdx < count; pIdx++) {
          const el = circleRefs.current[`${tr.id}_p_${pIdx}`];
          if (!el) continue;
          const { visible, normalizedT } = evaluateFlowPacketFrame({
            flow: f,
            effectiveDelay: tr.effectiveDelay,
            currentTime: elapsed,
            totalElapsedTime: totalElapsed,
            globalLoopPlayback: globalLoop,
            packetIndex: pIdx,
            packetCount: count,
            waitBeforeDelay: Boolean(tr.waitBeforeDelay),
          });
          if (!visible) {
            el.style.display = 'none';
            continue;
          }
          el.style.display = '';
          const eased = applyEasing(normalizedT, f.easing);
          const u = f.direction === 'reverse' ? 1 - eased : eased;
          const [x, y] = tr.sample(Math.max(0, Math.min(1, u)));
          el.setAttribute('cx', x.toFixed(1));
          el.setAttribute('cy', y.toFixed(1));
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [tracks]);

  return (
    <g className="pointer-events-none">
      {tracks.map((tr) => {
        if (!tr.flow.enabled) return null;
        const f = tr.flow;
        const count =
          f.animationPreset === 'data_stream'
            ? Math.max(4, f.packetCount)
            : f.animationPreset === 'multi_packets'
            ? Math.max(2, f.packetCount)
            : Math.max(1, f.packetCount);
        const radius = Math.max(4, f.packetSize * 38);
        const opacity = dimmedMap[tr.id] ? f.opacity * 0.25 : f.opacity;
        return Array.from({ length: count }).map((_, pIdx) => {
          const key = `${tr.id}_p_${pIdx}`;
          const [ix, iy] = tr.sample(0);
          return (
            <circle
              key={key}
              ref={(el) => {
                circleRefs.current[key] = el;
              }}
              cx={ix}
              cy={iy}
              r={radius}
              fill={f.packetColor}
              fillOpacity={opacity}
              stroke="#ffffff"
              strokeOpacity={opacity * 0.65}
              strokeWidth={1.2}
            />
          );
        });
      })}
    </g>
  );
};

function ArrowHead2D({
  x,
  y,
  tx,
  ty,
  color,
  opacity,
}: {
  x: number;
  y: number;
  tx: number;
  ty: number;
  color: string;
  opacity: number;
}) {
  const angleDeg = (Math.atan2(ty, tx) * 180) / Math.PI;
  return (
    <polygon
      points="0,0 -10,-4.5 -10,4.5"
      transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`}
      fill={color}
      fillOpacity={opacity}
    />
  );
}

/**
 * Interactive 2D Vector Flow Studio Canvas synced 1:1 with the authoritative store:
 * - Converts/edits nodes, ports, connections, 2D Text (T / Shift+T), and animated flows in planar 2D
 * - Supports pan/zoom, marquee selection, grid snap, alignment guides, resize/rotate handles, & Present View
 */
export const Canvas2DView: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 960, h: 640 });
  const [view, setView] = useState<ViewState2D>({ cx: 0, cz: 0, pxPerMeter: 56 });
  const [marqueeBox, setMarqueeBox] = useState<MarqueeRect | null>(null);
  const [guides, setGuides] = useState<AlignmentGuide2D[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [altHeld, setAltHeld] = useState(false);
  const [cursorWorld, setCursorWorld] = useState<[number, number] | null>(null);
  const [isPortDragging, setIsPortDragging] = useState(false);
  const rightDownRef = useRef<{ x: number; y: number; nodeId?: string } | null>(null);
  const lastHandledCmdNonceRef = useRef(0);
  const initialFitDoneRef = useRef(false);

  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const activeProject = useWorkspaceStore((s) => s.getActiveProject());
  const isPresenting = useWorkspaceStore((s) => s.isPresenting);
  const transformMode = useWorkspaceStore((s) => s.transformMode);
  const setTransformMode = useWorkspaceStore((s) => s.setTransformMode);
  const isSpaceHandActive = useWorkspaceStore((s) => s.isSpaceHandActive);
  const selectedNodeIds = useWorkspaceStore((s) => s.selectedNodeIds);
  const hoveredNodeId = useWorkspaceStore((s) => s.hoveredNodeId);
  const selectedConnectionId = useWorkspaceStore((s) => s.selectedConnectionId);
  const hoveredConnectionId = useWorkspaceStore((s) => s.hoveredConnectionId);
  const setHoveredNode = useWorkspaceStore((s) => s.setHoveredNode);
  const setHoveredConnection = useWorkspaceStore((s) => s.setHoveredConnection);
  const selectNode = useWorkspaceStore((s) => s.selectNode);
  const setSelectedNodes = useWorkspaceStore((s) => s.setSelectedNodes);
  const selectConnection = useWorkspaceStore((s) => s.selectConnection);
  const clearSelection = useWorkspaceStore((s) => s.clearSelection);
  const addNode = useWorkspaceStore((s) => s.addNode);
  const placeTextNode = useWorkspaceStore((s) => s.placeTextNode);
  const place2DTextNode = useWorkspaceStore((s) => s.place2DTextNode);
  const updateNode = useWorkspaceStore((s) => s.updateNode);
  const updateNodesBatch = useWorkspaceStore((s) => s.updateNodesBatch);
  const renameNode = useWorkspaceStore((s) => s.renameNode);
  const renamePathTitle = useWorkspaceStore((s) => s.renamePathTitle);
  const renamingTarget = useWorkspaceStore((s) => s.renamingTarget);
  const setRenamingTarget = useWorkspaceStore((s) => s.setRenamingTarget);
  const pushHistorySnapshot = useWorkspaceStore((s) => s.pushHistorySnapshot);
  const connectingFrom = useWorkspaceStore((s) => s.connectingFrom);
  const startConnecting = useWorkspaceStore((s) => s.startConnecting);
  const cancelConnecting = useWorkspaceStore((s) => s.cancelConnecting);
  const completeConnection = useWorkspaceStore((s) => s.completeConnection);
  const reconnectingEndpoint = useWorkspaceStore((s) => s.reconnectingEndpoint);
  const startReconnectingEndpoint = useWorkspaceStore((s) => s.startReconnectingEndpoint);
  const cancelReconnectingEndpoint = useWorkspaceStore((s) => s.cancelReconnectingEndpoint);
  const completeReconnectingEndpoint = useWorkspaceStore((s) => s.completeReconnectingEndpoint);
  const hoveredSnapTarget = useWorkspaceStore((s) => s.hoveredSnapTarget);
  const setHoveredSnapTarget = useWorkspaceStore((s) => s.setHoveredSnapTarget);
  const setContextMenu = useWorkspaceStore((s) => s.setContextMenu);
  const loadAuthFlowTemplate = useWorkspaceStore((s) => s.loadAuthFlowTemplate);
  const cameraCommand = useWorkspaceStore((s) => s.cameraCommand);
  const clearCameraCommand = useWorkspaceStore((s) => s.clearCameraCommand);

  const isHandMode = isSpaceHandActive || transformMode === 'hand';
  const labelMode = getEffectiveLabelMode(activeScene);

  // Measure container dynamically for exact center projection
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      setViewportSize({
        w: Math.max(200, el.clientWidth),
        h: Math.max(180, el.clientHeight),
      });
    };
    updateSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltHeld(false);
    };
    const onBlur = () => setAltHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const fitNodesInView = useCallback(
    (targetNodes: SceneNode[]) => {
      const visible = targetNodes.filter((n) => n.visible !== false);
      if (visible.length === 0) {
        setView({ cx: 0, cz: 0, pxPerMeter: 56 });
        return;
      }
      const box = new THREE.Box3();
      visible.forEach((n) => box.union(getNodeWorldBox(n)));
      const spanX = Math.max(2.5, box.max.x - box.min.x + 2.6);
      const spanZ = Math.max(2.5, box.max.z - box.min.z + 2.6);
      const fitScale = Math.min(
        (viewportSize.w * 0.82) / spanX,
        (viewportSize.h * 0.78) / spanZ
      );
      setView({
        cx: (box.min.x + box.max.x) / 2,
        cz: (box.min.z + box.max.z) / 2,
        pxPerMeter: Math.max(18, Math.min(110, fitScale)),
      });
    },
    [viewportSize.h, viewportSize.w]
  );

  // Initial fit to flow bounds once viewport size settles
  useEffect(() => {
    if (initialFitDoneRef.current) return;
    if (viewportSize.w > 220 && activeScene.nodes.length > 0) {
      initialFitDoneRef.current = true;
      fitNodesInView(activeScene.nodes);
    }
  }, [activeScene.nodes, fitNodesInView, viewportSize.w]);

  // Camera commands (Fit / Focus / Zoom In / Zoom Out / Reset)
  useEffect(() => {
    if (!cameraCommand || cameraCommand.nonce === lastHandledCmdNonceRef.current) return;
    lastHandledCmdNonceRef.current = cameraCommand.nonce;
    clearCameraCommand();
    const cmd = cameraCommand.type;
    if (cmd === 'zoomIn') {
      setView((v) => ({ ...v, pxPerMeter: Math.min(150, v.pxPerMeter * 1.2) }));
      return;
    }
    if (cmd === 'zoomOut') {
      setView((v) => ({ ...v, pxPerMeter: Math.max(14, v.pxPerMeter / 1.2) }));
      return;
    }
    if (cmd === 'focus' && selectedNodeIds.length > 0) {
      const subset = activeScene.nodes.filter((n) => selectedNodeIds.includes(n.id));
      fitNodesInView(subset);
      return;
    }
    fitNodesInView(activeScene.nodes);
  }, [activeScene.nodes, cameraCommand, clearCameraCommand, fitNodesInView, selectedNodeIds]);

  const toScreen = useCallback(
    (wx: number, wz: number): [number, number] => [
      viewportSize.w / 2 + (wx - view.cx) * view.pxPerMeter,
      viewportSize.h / 2 + (wz - view.cz) * view.pxPerMeter,
    ],
    [view, viewportSize.h, viewportSize.w]
  );

  const toWorld = useCallback(
    (sx: number, sy: number): [number, number] => [
      view.cx + (sx - viewportSize.w / 2) / view.pxPerMeter,
      view.cz + (sy - viewportSize.h / 2) / view.pxPerMeter,
    ],
    [view, viewportSize.h, viewportSize.w]
  );

  const clientToLocal = (clientX: number, clientY: number): [number, number] => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return [0, 0];
    return [clientX - rect.left, clientY - rect.top];
  };

  const findSnapIn2D = useCallback(
    (clientX: number, clientY: number, excludeNodeId: string) => {
      const rect = containerRef.current?.getBoundingClientRect();
      const lx = rect ? clientX - rect.left : clientX;
      const ly = rect ? clientY - rect.top : clientY;
      const [wx, wz] = toWorld(lx, ly);
      const st = useWorkspaceStore.getState();
      const maxWorldDist = Math.max(0.75, 28 / view.pxPerMeter);
      const match = findNearestCandidatePort(
        st.getActiveScene().nodes,
        { x: wx, y: 0.4, z: wz },
        excludeNodeId,
        maxWorldDist,
        { planarXZ: true }
      );
      return { lx, ly, match };
    },
    [toWorld, view.pxPerMeter]
  );

  const handleStart2DPortDrag = useCallback(
    (sourceNodeId: string, sourcePortId: string, startX: number, startY: number) => {
      const scene0 = useWorkspaceStore.getState().getActiveScene();
      const srcNode = scene0.nodes.find((n) => n.id === sourceNodeId);
      if (srcNode) {
        const pt = getPortWorldPosition(srcNode, sourcePortId);
        setCursorWorld(toScreen(pt.x, pt.z));
      }
      setIsPortDragging(true);
      let maxMoved = 0;

      const onMove = (ev: PointerEvent) => {
        maxMoved = Math.max(maxMoved, Math.hypot(ev.clientX - startX, ev.clientY - startY));
        if (maxMoved <= 6) return;
        const { lx, ly, match } = findSnapIn2D(ev.clientX, ev.clientY, sourceNodeId);
        if (match) {
          setHoveredSnapTarget({ nodeId: match.nodeId, portId: match.portId });
          setCursorWorld(toScreen(match.worldPos.x, match.worldPos.z));
        } else {
          setHoveredSnapTarget(null);
          setCursorWorld([lx, ly]);
        }
      };

      const cleanup = () => {
        setIsPortDragging(false);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      };

      const onUp = (ev: PointerEvent) => {
        cleanup();
        if (maxMoved > 6) {
          const { match } = findSnapIn2D(ev.clientX, ev.clientY, sourceNodeId);
          const target = match ?? useWorkspaceStore.getState().hoveredSnapTarget;
          if (target) {
            completeConnection(target.nodeId, target.portId);
          } else {
            cancelConnecting();
          }
          setCursorWorld(null);
        }
      };

      const onCancel = () => {
        cleanup();
        cancelConnecting();
        setCursorWorld(null);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    },
    [cancelConnecting, completeConnection, findSnapIn2D, setHoveredSnapTarget, toScreen]
  );

  useEffect(() => {
    if (!reconnectingEndpoint) return;
    const scene0 = useWorkspaceStore.getState().getActiveScene();
    const conn0 = scene0.connections.find((c) => c.id === reconnectingEndpoint.connectionId);
    if (conn0) {
      const movingNodeId =
        reconnectingEndpoint.endpoint === 'source' ? conn0.sourceId : conn0.targetId;
      const movingPortId =
        reconnectingEndpoint.endpoint === 'source' ? conn0.sourcePortId : conn0.targetPortId;
      const movingNode = scene0.nodes.find((n) => n.id === movingNodeId);
      if (movingNode) {
        const pt = getPortWorldPosition(movingNode, movingPortId);
        setCursorWorld(toScreen(pt.x, pt.z));
      }
    }

    let sawMove = false;
    const onMove = (ev: PointerEvent) => {
      sawMove = true;
      const { lx, ly, match } = findSnapIn2D(
        ev.clientX,
        ev.clientY,
        reconnectingEndpoint.fixedNodeId
      );
      if (match) {
        setHoveredSnapTarget({ nodeId: match.nodeId, portId: match.portId });
        setCursorWorld(toScreen(match.worldPos.x, match.worldPos.z));
      } else {
        setHoveredSnapTarget(null);
        setCursorWorld([lx, ly]);
      }
    };

    const onUp = (ev: PointerEvent) => {
      const { match } = findSnapIn2D(ev.clientX, ev.clientY, reconnectingEndpoint.fixedNodeId);
      const target = match ?? useWorkspaceStore.getState().hoveredSnapTarget;
      if (target && sawMove) {
        completeReconnectingEndpoint(target.nodeId, target.portId);
      } else {
        cancelReconnectingEndpoint();
      }
      setCursorWorld(null);
    };

    const onCancel = () => {
      cancelReconnectingEndpoint();
      setCursorWorld(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [
    reconnectingEndpoint,
    cancelReconnectingEndpoint,
    completeReconnectingEndpoint,
    findSnapIn2D,
    setHoveredSnapTarget,
    toScreen,
  ]);

  // Precompute all 2D connection SVG curves & packet tracks
  const connectionData = useMemo(() => {
    const nodeMap = new Map(activeScene.nodes.map((n) => [n.id, n]));
    const anyFocused = !isPresenting && Boolean(selectedConnectionId || hoveredConnectionId);
    const items: Array<{
      conn: WorkspaceConnection;
      reqPath: Computed2DPath;
      resPath: Computed2DPath;
      isSelected: boolean;
      isDimmed: boolean;
      midScreen: [number, number];
      labelText: string;
    }> = [];
    const tracks: PacketTrackDescriptor[] = [];
    const dimmedMap: Record<string, boolean> = {};

    for (const c of activeScene.connections) {
      if (!c.enabled) continue;
      const src = nodeMap.get(c.sourceId);
      const dst = nodeMap.get(c.targetId);
      if (!src || !dst || src.visible === false || dst.visible === false) continue;

      const sW = getPortWorldPosition(src, c.sourcePortId);
      const eW = getPortWorldPosition(dst, c.targetPortId);
      const [sx, sy] = toScreen(sW.x, sW.z);
      const [ex, ey] = toScreen(eW.x, eW.z);

      const cp0 = c.controlPoints[0] ?? [0, 0, 0];
      const reqPath = build2DSvgPath(
        sx,
        sy,
        ex,
        ey,
        c.pathGeometry,
        (c.parallelOffset + c.request.parallelOffset) * view.pxPerMeter,
        [cp0[0] * view.pxPerMeter, cp0[2] * view.pxPerMeter]
      );
      const resPath = build2DSvgPath(
        sx,
        sy,
        ex,
        ey,
        c.pathGeometry,
        (c.parallelOffset + c.response.parallelOffset) * view.pxPerMeter,
        [cp0[0] * view.pxPerMeter, cp0[2] * view.pxPerMeter]
      );

      const isSel = !isPresenting && selectedConnectionId === c.id;
      const isHov = !isPresenting && hoveredConnectionId === c.id;
      const isDimmed = anyFocused && !isSel && !isHov;

      const ts = c.titleSettings;
      const fallback = c.request.payloadLabel || (isSel ? c.request.name : '');
      const labelText = ts?.text !== undefined ? ts.text : fallback;

      items.push({
        conn: c,
        reqPath,
        resPath,
        isSelected: isSel,
        isDimmed,
        midScreen: reqPath.midPoint,
        labelText,
      });

      if (c.request.enabled) {
        const key = `${c.id}_req`;
        dimmedMap[key] = isDimmed;
        tracks.push({
          id: key,
          flow: c.request,
          effectiveDelay: c.request.delay,
          sample: reqPath.sample,
        });
      }
      if (c.bidirectional && c.response.enabled) {
        const key = `${c.id}_res`;
        dimmedMap[key] = isDimmed;
        tracks.push({
          id: key,
          flow: c.response,
          effectiveDelay: getEffectiveFlowDelay(c, c.response),
          waitBeforeDelay: Boolean(c.animateResponseAfterRequest),
          sample: resPath.sample,
        });
      }
      c.extraAnimations.forEach((exFlow) => {
        if (!exFlow.enabled) return;
        const exPath = build2DSvgPath(
          sx,
          sy,
          ex,
          ey,
          c.pathGeometry,
          (c.parallelOffset + exFlow.parallelOffset) * view.pxPerMeter,
          [cp0[0] * view.pxPerMeter, cp0[2] * view.pxPerMeter]
        );
        const key = `${c.id}_ex_${exFlow.id}`;
        dimmedMap[key] = isDimmed;
        tracks.push({
          id: key,
          flow: exFlow,
          effectiveDelay: exFlow.delay,
          sample: exPath.sample,
        });
      });
    }
    return { items, tracks, dimmedMap };
  }, [
    activeScene.connections,
    activeScene.nodes,
    hoveredConnectionId,
    isPresenting,
    selectedConnectionId,
    toScreen,
    view.pxPerMeter,
  ]);

  const startPan = (startClientX: number, startClientY: number) => {
    setIsPanning(true);
    const origCx = view.cx;
    const origCz = view.cz;
    const onMove = (ev: PointerEvent) => {
      setView((v) => ({
        ...v,
        cx: origCx - (ev.clientX - startClientX) / v.pxPerMeter,
        cz: origCz - (ev.clientY - startClientY) / v.pxPerMeter,
      }));
    };
    const onUp = () => {
      setIsPanning(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleBackgroundPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPresenting) {
      if (e.button === 0 || e.button === 2) startPan(e.clientX, e.clientY);
      return;
    }
    setContextMenu(null);

    if (e.button === 2) {
      rightDownRef.current = { x: e.clientX, y: e.clientY };
      startPan(e.clientX, e.clientY);
      return;
    }

    if (e.button === 1 || isHandMode) {
      startPan(e.clientX, e.clientY);
      return;
    }

    if (e.button !== 0) return;

    const [lx, ly] = clientToLocal(e.clientX, e.clientY);
    const [wx, wz] = toWorld(lx, ly);

    if (transformMode === 'text_2d' || transformMode === 'text') {
      if (transformMode === 'text') {
        placeTextNode([wx, 0, wz], { bypassSnap: e.altKey || altHeld });
      } else {
        place2DTextNode([wx, 0, wz], { bypassSnap: e.altKey || altHeld });
      }
      return;
    }

    if (connectingFrom) {
      cancelConnecting();
      return;
    }

    const additive = e.shiftKey;
    let dragging = false;

    const onMove = (ev: PointerEvent) => {
      const [cx, cy] = clientToLocal(ev.clientX, ev.clientY);
      if (!dragging && Math.hypot(cx - lx, cy - ly) > 5) dragging = true;
      if (dragging) {
        setMarqueeBox({
          x: Math.min(lx, cx),
          y: Math.min(ly, cy),
          w: Math.abs(cx - lx),
          h: Math.abs(cy - ly),
        });
      }
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (dragging) {
        const [cx, cy] = clientToLocal(ev.clientX, ev.clientY);
        const box: MarqueeRect = {
          x: Math.min(lx, cx),
          y: Math.min(ly, cy),
          w: Math.abs(cx - lx),
          h: Math.abs(cy - ly),
        };
        setMarqueeBox(null);
        const hits: string[] = [];
        for (const n of activeScene.nodes) {
          if (n.visible === false || n.locked) continue;
          const [sx, sy] = toScreen(n.position[0], n.position[2]);
          if (sx >= box.x && sx <= box.x + box.w && sy >= box.y && sy <= box.y + box.h) {
            hits.push(n.id);
          }
        }
        if (additive) {
          setSelectedNodes(Array.from(new Set([...selectedNodeIds, ...hits])));
        } else {
          setSelectedNodes(hits);
        }
      } else if (!additive) {
        clearSelection();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleNodePointerDown = (node: SceneNode, e: React.PointerEvent<HTMLDivElement>) => {
    if (isPresenting || useWorkspaceStore.getState().isEditingText) return;
    if (e.button === 2) {
      e.stopPropagation();
      rightDownRef.current = { x: e.clientX, y: e.clientY, nodeId: node.id };
      if (!selectedNodeIds.includes(node.id)) selectNode(node.id, false);
      return;
    }
    if (e.button !== 0 || isHandMode) return;
    e.stopPropagation();

    const [lx, ly] = clientToLocal(e.clientX, e.clientY);
    const [wx, wz] = toWorld(lx, ly);

    if (transformMode === 'text_2d' || transformMode === 'text') {
      place2DTextNode([wx, 0, wz], { bypassSnap: e.altKey || altHeld });
      return;
    }

    if (transformMode === 'connect') {
      const pt = new THREE.Vector3(wx, 0, wz);
      const pid = findClosestPortId(node, pt);
      if (!connectingFrom) {
        startConnecting(node.id, pid);
        handleStart2DPortDrag(node.id, pid, e.clientX, e.clientY);
      } else if (connectingFrom.nodeId !== node.id) {
        completeConnection(node.id, pid);
      }
      return;
    }

    const additive = e.shiftKey;
    const deep = e.ctrlKey || e.metaKey;
    const isSel = selectedNodeIds.includes(node.id);
    if (!isSel || additive || deep) {
      selectNode(node.id, { additive, deep });
    }
    if (node.locked || additive || deep) return;

    const state = useWorkspaceStore.getState();
    const dragIds = state.selectedNodeIds.includes(node.id) ? state.selectedNodeIds : [node.id];
    const draggedNodes = activeScene.nodes.filter((n) => dragIds.includes(n.id) && !n.locked);
    if (draggedNodes.length === 0) return;

    const primaryOrig = draggedNodes.find((n) => n.id === node.id) ?? draggedNodes[0];
    const otherNodes = activeScene.nodes.filter((n) => !dragIds.includes(n.id) && n.visible !== false);
    const origPos = new Map(draggedNodes.map((n) => [n.id, [...n.position] as Vec3]));
    const startX = e.clientX;
    const startY = e.clientY;
    let started = false;

    const onMove = (ev: PointerEvent) => {
      if (!started && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return;
      if (!started) {
        started = true;
        pushHistorySnapshot();
      }
      const dxM = (ev.clientX - startX) / view.pxPerMeter;
      const dzM = (ev.clientY - startY) / view.pxPerMeter;
      let targetX = primaryOrig.position[0] + dxM;
      let targetZ = primaryOrig.position[2] + dzM;
      if (activeScene.snapToGrid && !ev.altKey) {
        const step = activeScene.gridSize * 0.5;
        targetX = Math.round(targetX / step) * step;
        targetZ = Math.round(targetZ / step) * step;
      }

      const nextGuides: AlignmentGuide2D[] = [];
      if (!ev.altKey) {
        let bestX: SceneNode | null = null;
        let bestXDist = 0.25;
        let bestZ: SceneNode | null = null;
        let bestZDist = 0.25;
        for (const other of otherNodes) {
          const ax = Math.abs(other.position[0] - targetX);
          if (ax < bestXDist) {
            bestXDist = ax;
            bestX = other;
          }
          const az = Math.abs(other.position[2] - targetZ);
          if (az < bestZDist) {
            bestZDist = az;
            bestZ = other;
          }
        }
        if (bestX) {
          targetX = bestX.position[0];
          nextGuides.push({ x1: targetX, z1: bestX.position[2], x2: targetX, z2: targetZ });
        }
        if (bestZ) {
          targetZ = bestZ.position[2];
          nextGuides.push({ x1: bestZ.position[0], z1: targetZ, x2: targetX, z2: targetZ });
        }
      }
      setGuides(nextGuides);

      const ddx = targetX - primaryOrig.position[0];
      const ddz = targetZ - primaryOrig.position[2];
      updateNodesBatch(
        draggedNodes.map((dn) => {
          const p = origPos.get(dn.id)!;
          return {
            id: dn.id,
            patch: {
              position: [
                Number((p[0] + ddx).toFixed(2)),
                p[1],
                Number((p[2] + ddz).toFixed(2)),
              ] as Vec3,
            },
          };
        }),
        false
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setGuides([]);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleCornerResize = (node: SceneNode, sxSign: number, szSign: number, e: React.PointerEvent) => {
    e.stopPropagation();
    if (e.button !== 0 || node.locked) return;
    pushHistorySnapshot();
    const startX = e.clientX;
    const startY = e.clientY;
    const origScale = [...node.scale] as Vec3;

    const onMove = (ev: PointerEvent) => {
      const dx = ((ev.clientX - startX) / view.pxPerMeter) * sxSign;
      const dz = ((ev.clientY - startY) / view.pxPerMeter) * szSign;
      let nextSx = Math.max(0.35, origScale[0] + dx * 0.65);
      let nextSz = Math.max(0.35, origScale[2] + dz * 0.65);
      if (activeScene.snapToGrid && !ev.altKey) {
        nextSx = Math.round(nextSx * 10) / 10;
        nextSz = Math.round(nextSz * 10) / 10;
      }
      updateNode(
        node.id,
        { scale: [Number(nextSx.toFixed(2)), origScale[1], Number(nextSz.toFixed(2))] },
        false
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handle2DRotate = (node: SceneNode, cxScreen: number, cyScreen: number, e: React.PointerEvent) => {
    e.stopPropagation();
    if (e.button !== 0 || node.locked) return;
    pushHistorySnapshot();
    const [lx0, ly0] = clientToLocal(e.clientX, e.clientY);
    const startAngle = Math.atan2(ly0 - cyScreen, lx0 - cxScreen);
    const origYaw = node.rotation[1];

    const onMove = (ev: PointerEvent) => {
      const [lx, ly] = clientToLocal(ev.clientX, ev.clientY);
      let delta = startAngle - Math.atan2(ly - cyScreen, lx - cxScreen);
      let nextYaw = origYaw + delta;
      if (activeScene.snapToGrid && !ev.altKey) {
        const step = Math.PI / 12;
        nextYaw = Math.round(nextYaw / step) * step;
      }
      updateNode(
        node.id,
        { rotation: [node.rotation[0], Number(nextYaw.toFixed(3)), node.rotation[2]] },
        false
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (isPresenting) return;
    const raw = e.dataTransfer.getData('application/nexus-component');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as { type: ComponentType; templateId?: string };
      const [lx, ly] = clientToLocal(e.clientX, e.clientY);
      const [wx, wz] = toWorld(lx, ly);
      const tpl: ComponentTemplate | undefined = payload.templateId
        ? activeProject.componentTemplates.find((t) => t.id === payload.templateId)
        : undefined;
      addNode(payload.type, [wx, 0, wz], tpl);
    } catch {
      // ignore invalid drag data
    }
  };

  const gridMinorPx = Math.max(8, activeScene.gridSize * view.pxPerMeter);
  const gridMajorPx = gridMinorPx * 5;
  const gridOffsetX = (((viewportSize.w / 2 - view.cx * view.pxPerMeter) % gridMinorPx) + gridMinorPx) % gridMinorPx;
  const gridOffsetY = (((viewportSize.h / 2 - view.cz * view.pxPerMeter) % gridMinorPx) + gridMinorPx) % gridMinorPx;
  const [originX, originY] = toScreen(0, 0);

  const cursorStyle = reconnectingEndpoint || isPortDragging
    ? 'grabbing'
    : isPresenting || isHandMode
    ? isPanning
      ? 'grabbing'
      : 'grab'
    : transformMode === 'text_2d' || transformMode === 'text'
    ? 'text'
    : transformMode === 'connect'
    ? 'crosshair'
    : 'default';

  const connectingStart = useMemo(() => {
    if (!connectingFrom) return null;
    const src = activeScene.nodes.find((n) => n.id === connectingFrom.nodeId);
    if (!src) return null;
    const pt = getPortWorldPosition(src, connectingFrom.portId);
    return toScreen(pt.x, pt.z);
  }, [activeScene.nodes, connectingFrom, toScreen]);

  const reconnectingFixedScreen = useMemo(() => {
    if (!reconnectingEndpoint) return null;
    const fixedNode = activeScene.nodes.find((n) => n.id === reconnectingEndpoint.fixedNodeId);
    if (!fixedNode) return null;
    const pt = getPortWorldPosition(fixedNode, reconnectingEndpoint.fixedPortId);
    return toScreen(pt.x, pt.z);
  }, [activeScene.nodes, reconnectingEndpoint, toScreen]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="2D Flow Canvas"
      onDragOver={(e) => {
        if (isPresenting) return;
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
      onWheel={(e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.9 : 1.11;
        const [lx, ly] = clientToLocal(e.clientX, e.clientY);
        const [wxBefore, wzBefore] = toWorld(lx, ly);
        setView((v) => {
          const nextScale = Math.max(14, Math.min(160, v.pxPerMeter * factor));
          const nextCx = wxBefore - (lx - viewportSize.w / 2) / nextScale;
          const nextCz = wzBefore - (ly - viewportSize.h / 2) / nextScale;
          return { cx: nextCx, cz: nextCz, pxPerMeter: nextScale };
        });
      }}
      onPointerMove={(e) => {
        if (connectingFrom && !isPortDragging) {
          const { lx, ly, match } = findSnapIn2D(e.clientX, e.clientY, connectingFrom.nodeId);
          if (match) {
            setHoveredSnapTarget({ nodeId: match.nodeId, portId: match.portId });
            setCursorWorld(toScreen(match.worldPos.x, match.worldPos.z));
          } else {
            setHoveredSnapTarget(null);
            setCursorWorld([lx, ly]);
          }
        }
      }}
      onPointerDown={handleBackgroundPointerDown}
      onPointerUp={(e) => {
        if (!isPresenting && e.button === 2 && rightDownRef.current) {
          const d = Math.hypot(e.clientX - rightDownRef.current.x, e.clientY - rightDownRef.current.y);
          const tid = rightDownRef.current.nodeId;
          rightDownRef.current = null;
          if (d < 5) {
            setContextMenu({
              x: e.clientX,
              y: e.clientY,
              targetKind: tid ? 'node' : 'canvas',
              ...(tid ? { targetId: tid } : {}),
            });
          }
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative z-0 w-full h-full overflow-hidden select-none ${
        isPresenting ? 'rounded-none' : 'rounded-[8px]'
      }`}
      style={{
        cursor: cursorStyle,
        background: `radial-gradient(circle at 50% 48%, var(--bg-canvas-radial) 0%, var(--bg-canvas) 75%)`,
        border: isPresenting
          ? 'none'
          : `1px solid ${isDragOver ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
      }}
    >
      {/* 2D Vector Grid & SVG Flow Layer */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none" width={viewportSize.w} height={viewportSize.h}>
        <defs>
          <pattern id="grid2d_minor" width={gridMinorPx} height={gridMinorPx} patternUnits="userSpaceOnUse" x={gridOffsetX} y={gridOffsetY}>
            <path d={`M ${gridMinorPx} 0 L 0 0 0 ${gridMinorPx}`} fill="none" stroke="var(--grid-line)" strokeWidth="1" />
          </pattern>
          <pattern id="grid2d_major" width={gridMajorPx} height={gridMajorPx} patternUnits="userSpaceOnUse" x={gridOffsetX} y={gridOffsetY}>
            <path d={`M ${gridMajorPx} 0 L 0 0 0 ${gridMajorPx}`} fill="none" stroke="var(--grid-section)" strokeWidth="1.2" opacity="0.65" />
          </pattern>
        </defs>

        {activeScene.showGrid && (
          <>
            <rect width="100%" height="100%" fill="url(#grid2d_minor)" />
            <rect width="100%" height="100%" fill="url(#grid2d_major)" />
          </>
        )}

        {!isPresenting && (
          <g opacity="0.35">
            <line x1={originX - 180} y1={originY} x2={originX + 180} y2={originY} stroke="#ef4444" strokeWidth="1" />
            <line x1={originX} y1={originY - 180} x2={originX} y2={originY + 180} stroke="#3b82f6" strokeWidth="1" />
          </g>
        )}

        {guides.map((g, i) => {
          const [sx1, sy1] = toScreen(g.x1, g.z1);
          const [sx2, sy2] = toScreen(g.x2, g.z2);
          return (
            <line
              key={i}
              x1={sx1}
              y1={sy1}
              x2={sx2}
              y2={sy2}
              stroke="#c084fc"
              strokeWidth="1.5"
              strokeDasharray="5 3"
            />
          );
        })}

        {/* Connection Curves & Hit Paths */}
        <g className="pointer-events-auto">
          {connectionData.items.map(({ conn, reqPath, resPath, isSelected, isDimmed }) => {
            const isReconnectingThis = reconnectingEndpoint?.connectionId === conn.id;
            const strokeColor = isSelected ? '#c084fc' : conn.request.flowColor;
            const resStrokeColor = isSelected ? '#4ade80' : conn.response.pathColor;
            const strokeW = Math.max(1.8, conn.thickness * view.pxPerMeter * 1.45) + (isSelected ? 1.2 : 0);
            const op = isReconnectingThis ? 0.16 : isDimmed ? 0.28 : 0.92;
            const [endX, endY] = reqPath.sample(0.97);
            const [resStartX, resStartY] = resPath.sample(0.03);
            return (
              <g key={conn.id}>
                {conn.request.enabled && (
                  <>
                    <path
                      d={reqPath.d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={16}
                      style={{ cursor: 'pointer' }}
                      onPointerEnter={() => setHoveredConnection(conn.id)}
                      onPointerLeave={() => {
                        if (hoveredConnectionId === conn.id) setHoveredConnection(null);
                      }}
                      onPointerDown={(e) => {
                        if (isPresenting || e.button !== 0 || isHandMode) return;
                        e.stopPropagation();
                        selectConnection(conn.id);
                      }}
                    />
                    <path
                      d={reqPath.d}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={strokeW}
                      strokeOpacity={op}
                      strokeDasharray={conn.request.animationPreset === 'flowing_dashed' ? '7 4' : undefined}
                      className="pointer-events-none"
                    />
                    <ArrowHead2D
                      x={endX}
                      y={endY}
                      tx={reqPath.endTangent[0]}
                      ty={reqPath.endTangent[1]}
                      color={strokeColor}
                      opacity={op}
                    />
                  </>
                )}
                {conn.bidirectional && conn.response.enabled && (
                  <>
                    <path
                      d={resPath.d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                      style={{ cursor: 'pointer' }}
                      onPointerEnter={() => setHoveredConnection(conn.id)}
                      onPointerLeave={() => {
                        if (hoveredConnectionId === conn.id) setHoveredConnection(null);
                      }}
                      onPointerDown={(e) => {
                        if (isPresenting || e.button !== 0 || isHandMode) return;
                        e.stopPropagation();
                        selectConnection(conn.id);
                      }}
                    />
                    <path
                      d={resPath.d}
                      fill="none"
                      stroke={resStrokeColor}
                      strokeWidth={Math.max(1.4, strokeW * 0.85)}
                      strokeOpacity={op * 0.9}
                      strokeDasharray={conn.response.animationPreset === 'flowing_dashed' ? '6 4' : undefined}
                      className="pointer-events-none"
                    />
                    <ArrowHead2D
                      x={resStartX}
                      y={resStartY}
                      tx={-resPath.startTangent[0]}
                      ty={-resPath.startTangent[1]}
                      color={resStrokeColor}
                      opacity={op}
                    />
                  </>
                )}
              </g>
            );
          })}
        </g>

        <Canvas2DPacketDriver tracks={connectionData.tracks} dimmedMap={connectionData.dimmedMap} />
      </svg>

      {/* Path Title Badges in 2D */}
      {connectionData.items.map(({ conn, midScreen, isSelected, isDimmed, labelText }) => {
        const isEditingPath =
          !isPresenting &&
          renamingTarget?.kind === 'path' &&
          renamingTarget.id === conn.id &&
          renamingTarget.source === 'viewport';
        const showPathLabel =
          isEditingPath ||
          (activeScene.showLabels &&
            conn.titleSettings?.visible !== false &&
            (labelMode === 'all' || (labelMode === 'selected' && isSelected)) &&
            Boolean(labelText));
        if (!showPathLabel) return null;
        return (
          <div
            key={`lbl_${conn.id}`}
            onPointerDown={(e) => {
              if (!isPresenting) e.stopPropagation();
            }}
            onClick={(e) => {
              if (!isPresenting) {
                e.stopPropagation();
                selectConnection(conn.id);
              }
            }}
            onDoubleClick={(e) => {
              if (isPresenting) return;
              e.stopPropagation();
              setRenamingTarget({ kind: 'path', id: conn.id, source: 'viewport' });
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-10 px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap"
            style={{
              left: midScreen[0],
              top: midScreen[1],
              opacity: isDimmed ? 0.35 : 0.95,
              background: 'var(--bg-card)',
              border: `1px solid ${isSelected ? 'var(--accent-primary)' : conn.request.flowColor}`,
              color: 'var(--text-primary)',
            }}
          >
            <InlineTextEditor
              value={labelText || conn.request.name}
              editing={isEditingPath}
              allowMultiline={false}
              onStartEdit={() => setRenamingTarget({ kind: 'path', id: conn.id, source: 'viewport' })}
              onCommit={(nextVal) => {
                renamePathTitle(conn.id, nextVal);
                setRenamingTarget(null);
              }}
              onCancel={() => setRenamingTarget(null)}
              inputClassName="min-w-[80px] text-[10px] font-semibold outline-none bg-transparent"
            />
          </div>
        );
      })}

      {/* 2D Nodes & 2D Text Elements */}
      {activeScene.nodes.map((node) => {
        if (node.visible === false) return null;
        const [sx, sy] = toScreen(node.position[0], node.position[2]);
        const isSel = !isPresenting && selectedNodeIds.includes(node.id);
        const isTextNode =
          node.config.kind === 'custom' &&
          (node.config.geometryType === 'text' || node.config.geometryType === 'text_2d');
        const bounds = getNodeLocalBounds(node);
        const rawW = (bounds.max[0] - bounds.min[0]) * node.scale[0] * view.pxPerMeter;
        const rawH = isTextNode && node.config.kind === 'custom'
          ? node.config.height * node.scale[2] * view.pxPerMeter * 1.15
          : (bounds.max[2] - bounds.min[2]) * node.scale[2] * view.pxPerMeter;
        const w = Math.max(isTextNode ? 88 : 98, rawW);
        const h = Math.max(isTextNode ? 36 : 48, rawH);
        const accent = getNodePrimaryColor(node);
        const yawDeg = -((node.rotation[1] * 180) / Math.PI);
        const isEditingHere =
          !isPresenting &&
          renamingTarget?.kind === 'node' &&
          renamingTarget.id === node.id &&
          renamingTarget.source === 'viewport';
        const ts = resolveTextStyle(node.textStyle, activeScene.defaultNodeLabelSize ?? 12);
        const displayText =
          node.config.kind === 'custom' && (node.config.geometryType === 'text' || node.config.geometryType === 'text_2d')
            ? node.config.textContent || node.name
            : node.name;
        const schemaLabel = COMPONENT_SCHEMAS[node.type]?.label ?? node.type;
        const showHandles = isSel && !node.locked && selectedNodeIds.length === 1;

        return (
          <div
            key={node.id}
            data-node-2d={node.id}
            onPointerDown={(e) => handleNodePointerDown(node, e)}
            onDoubleClick={(e) => {
              if (isPresenting || node.locked) return;
              e.stopPropagation();
              setRenamingTarget({ kind: 'node', id: node.id, source: 'viewport' });
            }}
            onPointerEnter={() => setHoveredNode(node.id)}
            onPointerLeave={() => setHoveredNode(null)}
            className="absolute z-10 flex items-center justify-center transition-shadow"
            style={{
              left: sx,
              top: sy,
              width: w,
              height: h,
              opacity: node.opacity ?? 1,
              transform: `translate(-50%, -50%) rotate(${yawDeg.toFixed(2)}deg)`,
              cursor: node.locked ? 'not-allowed' : isHandMode ? 'grab' : 'move',
            }}
          >
            {isTextNode ? (
              <div
                className="w-full h-full flex items-center rounded-[7px] overflow-hidden"
                style={{
                  padding: `${ts.padding ?? 3}px ${(ts.padding ?? 3) + 4}px`,
                  width: ts.boxWidth ? `${ts.boxWidth}px` : '100%',
                  background:
                    node.textStyle
                      ? hexToRgba(ts.bgColor, ts.bgOpacity)
                      : node.config.kind === 'custom' && node.config.geometryType === 'text_2d'
                      ? 'rgba(24, 22, 20, 0.55)'
                      : 'var(--bg-card)',
                  border: isSel
                    ? `1.5px solid ${node.locked ? '#f59e0b' : 'var(--accent-primary)'}`
                    : ts.showBorder !== false
                    ? `1px solid ${accent}66`
                    : '1px solid transparent',
                  boxShadow: isSel ? '0 0 0 2px rgba(139, 92, 246, 0.25)' : 'none',
                  justifyContent:
                    ts.align === 'left' ? 'flex-start' : ts.align === 'right' ? 'flex-end' : 'center',
                  alignItems:
                    ts.vAlign === 'top' ? 'flex-start' : ts.vAlign === 'bottom' ? 'flex-end' : 'center',
                  color: node.textStyle ? hexToRgba(ts.color, ts.colorOpacity ?? 1) : accent,
                  fontSize: `${Math.max(10, Math.min(28, ts.size))}px`,
                  fontWeight: ts.bold ? 700 : 600,
                  fontStyle: ts.italic ? 'italic' : 'normal',
                }}
              >
                <InlineTextEditor
                  value={displayText}
                  editing={isEditingHere}
                  allowMultiline={true}
                  onStartEdit={() => setRenamingTarget({ kind: 'node', id: node.id, source: 'viewport' })}
                  onCommit={(nextVal) => {
                    renameNode(node.id, nextVal);
                    setRenamingTarget(null);
                  }}
                  onCancel={() => setRenamingTarget(null)}
                  className="text-center leading-tight"
                  inputClassName="w-full text-center bg-transparent outline-none resize-none"
                />
              </div>
            ) : (
              <div
                className="w-full h-full rounded-[9px] px-2 py-1.5 flex flex-col justify-between overflow-hidden"
                style={{
                  background: 'var(--bg-card)',
                  border: `1.5px solid ${isSel ? (node.locked ? '#f59e0b' : 'var(--accent-primary)') : 'var(--border-strong)'}`,
                  borderLeft: `4px solid ${accent}`,
                  boxShadow: isSel
                    ? '0 0 0 2px rgba(139, 92, 246, 0.25), var(--shadow-tactile)'
                    : 'var(--shadow-tactile)',
                }}
              >
                <div className="flex items-center justify-between gap-1 text-[9px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  <span className="truncate">{schemaLabel}</span>
                  {node.locked && <span title="Locked">🔒</span>}
                </div>
                <div className="text-[11px] font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                  <InlineTextEditor
                    value={displayText}
                    editing={isEditingHere}
                    allowMultiline={false}
                    onStartEdit={() => setRenamingTarget({ kind: 'node', id: node.id, source: 'viewport' })}
                    onCommit={(nextVal) => {
                      renameNode(node.id, nextVal);
                      setRenamingTarget(null);
                    }}
                    onCancel={() => setRenamingTarget(null)}
                    inputClassName="w-full text-[11px] font-bold bg-transparent outline-none"
                  />
                </div>
              </div>
            )}

            {/* Interactive 2D Port Anchors */}
            {!isPresenting &&
              (isSel ||
                hoveredNodeId === node.id ||
                transformMode === 'connect' ||
                connectingFrom !== null ||
                reconnectingEndpoint !== null) &&
              node.ports.map((port) => {
                const isOriginPort =
                  (connectingFrom?.nodeId === node.id && connectingFrom?.portId === port.id) ||
                  (reconnectingEndpoint?.fixedNodeId === node.id &&
                    reconnectingEndpoint?.fixedPortId === port.id);
                const isBlockedSelfPort =
                  (connectingFrom !== null && connectingFrom.nodeId === node.id && !isOriginPort) ||
                  (reconnectingEndpoint !== null &&
                    reconnectingEndpoint.fixedNodeId === node.id &&
                    !isOriginPort);
                if (isBlockedSelfPort) return null;

                const pw = getPortWorldPosition(node, port.id);
                const [psx, psy] = toScreen(pw.x, pw.z);
                const relLeft = w / 2 + (psx - sx);
                const relTop = h / 2 + (psy - sy);
                const activeOriginId =
                  connectingFrom?.nodeId ?? reconnectingEndpoint?.fixedNodeId ?? null;
                const isCandidate = activeOriginId !== null && activeOriginId !== node.id;
                const isSnapped =
                  hoveredSnapTarget?.nodeId === node.id && hoveredSnapTarget?.portId === port.id;
                return (
                  <button
                    key={port.id}
                    type="button"
                    data-port-2d={`${node.id}:${port.id}`}
                    data-snapped={isSnapped ? 'true' : undefined}
                    title={`${node.name} · ${port.label}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (reconnectingEndpoint) {
                        if (reconnectingEndpoint.fixedNodeId !== node.id) {
                          completeReconnectingEndpoint(node.id, port.id);
                        }
                        return;
                      }
                      if (!connectingFrom) {
                        startConnecting(node.id, port.id);
                        handleStart2DPortDrag(node.id, port.id, e.clientX, e.clientY);
                      } else if (connectingFrom.nodeId !== node.id) {
                        completeConnection(node.id, port.id);
                      } else if (connectingFrom.portId === port.id) {
                        cancelConnecting();
                      } else {
                        startConnecting(node.id, port.id);
                        handleStart2DPortDrag(node.id, port.id, e.clientX, e.clientY);
                      }
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform ${
                      isSnapped
                        ? 'w-3.5 h-3.5 scale-125 ring-2 ring-emerald-300'
                        : isCandidate
                        ? 'w-3 h-3 hover:scale-125'
                        : 'w-2.5 h-2.5 hover:scale-125'
                    }`}
                    style={{
                      left: relLeft,
                      top: relTop,
                      background: isOriginPort
                        ? '#c084fc'
                        : isSnapped
                        ? '#4ade80'
                        : '#38bdf8',
                      border: '1.5px solid #090807',
                      boxShadow: isSnapped ? '0 0 8px #4ade80' : undefined,
                    }}
                  />
                );
              })}

            {/* 2D Selection Resize Corners & Lollipop Rotation Handle */}
            {showHandles && (
              <>
                {(
                  [
                    [-1, -1, '0%', '0%', 'nwse-resize'],
                    [1, -1, '100%', '0%', 'nesw-resize'],
                    [-1, 1, '0%', '100%', 'nesw-resize'],
                    [1, 1, '100%', '100%', 'nwse-resize'],
                  ] as const
                ).map(([kx, kz, lp, tp, cur], idx) => (
                  <div
                    key={idx}
                    onPointerDown={(e) => handleCornerResize(node, kx, kz, e)}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-[2px] bg-white border border-purple-500"
                    style={{ left: lp, top: tp, cursor: cur }}
                    title="Drag to resize"
                  />
                ))}
                <div
                  className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-5 w-[1.5px] h-5"
                  style={{ background: 'var(--accent-primary)' }}
                />
                <div
                  onPointerDown={(e) => handle2DRotate(node, sx, sy, e)}
                  className="absolute left-1/2 -translate-x-1/2 -top-7 w-3 h-3 rounded-full border border-white cursor-grab"
                  style={{ background: 'var(--accent-primary)' }}
                  title="Drag to rotate 2D"
                />
              </>
            )}
          </div>
        );
      })}

      {/* Elevated SVG Layer for Arrow Endpoint Drag Handles & Live Wire Preview */}
      {!isPresenting && (
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full z-[15]"
          width={viewportSize.w}
          height={viewportSize.h}
        >
          {!isHandMode &&
            !connectingFrom &&
            !reconnectingEndpoint &&
            connectionData.items.map(({ conn, reqPath, resPath, isSelected }) => {
              const isHovered = hoveredConnectionId === conn.id;
              const primaryPath =
                conn.request.enabled || !(conn.bidirectional && conn.response.enabled)
                  ? reqPath
                  : resPath;
              const [p0x, p0y] = primaryPath.sample(0);
              const [p1x, p1y] = primaryPath.sample(1);
              const chordPx = Math.hypot(p1x - p0x, p1y - p0y);
              const epInsetT = Math.min(0.24, Math.max(0.05, 13 / Math.max(24, chordPx)));
              const [startEpX, startEpY] = primaryPath.sample(epInsetT);
              const [endEpX, endEpY] = primaryPath.sample(1 - epInsetT);
              const showResponseHits =
                conn.request.enabled && conn.bidirectional && conn.response.enabled;
              const [resStartEpX, resStartEpY] = resPath.sample(epInsetT);
              const [resEndEpX, resEndEpY] = resPath.sample(1 - epInsetT);
              return (
                <g key={`ep_group_${conn.id}`} className="pointer-events-auto">
                  {showResponseHits &&
                    (
                      [
                        { key: 'source' as const, x: resStartEpX, y: resStartEpY },
                        { key: 'target' as const, x: resEndEpX, y: resEndEpY },
                      ] as const
                    ).map((rep) => (
                      <circle
                        key={`res_ep_${rep.key}`}
                        data-response-endpoint-handle={`${conn.id}:${rep.key}`}
                        cx={rep.x}
                        cy={rep.y}
                        r={9}
                        fill="transparent"
                        style={{ cursor: 'grab' }}
                        onPointerEnter={() => setHoveredConnection(conn.id)}
                        onPointerLeave={() => {
                          if (hoveredConnectionId === conn.id) setHoveredConnection(null);
                        }}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          selectConnection(conn.id);
                          startReconnectingEndpoint(conn.id, rep.key);
                        }}
                      />
                    ))}
                  {(
                    [
                      {
                        key: 'source' as const,
                        x: startEpX,
                        y: startEpY,
                        color: '#a78bfa',
                        label: `Drag start of ${conn.label}`,
                      },
                      {
                        key: 'target' as const,
                        x: endEpX,
                        y: endEpY,
                        color: '#4ade80',
                        label: `Drag end of ${conn.label}`,
                      },
                    ]
                  ).map((ep) => (
                    <g
                      key={ep.key}
                      data-endpoint-handle={`${conn.id}:${ep.key}`}
                      role="button"
                      aria-label={ep.label}
                      style={{ cursor: 'grab' }}
                      onPointerEnter={() => setHoveredConnection(conn.id)}
                      onPointerLeave={() => {
                        if (hoveredConnectionId === conn.id) setHoveredConnection(null);
                      }}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        selectConnection(conn.id);
                        startReconnectingEndpoint(conn.id, ep.key);
                      }}
                    >
                      <circle cx={ep.x} cy={ep.y} r={9} fill="transparent" />
                      <circle
                        cx={ep.x}
                        cy={ep.y}
                        r={isSelected || isHovered ? 5.5 : 4}
                        fill={ep.color}
                        stroke="#090807"
                        strokeWidth="1.5"
                        opacity={isSelected || isHovered ? 0.96 : 0}
                      />
                    </g>
                  ))}
                </g>
              );
            })}

          {(() => {
            const originPt = connectingFrom
              ? connectingStart
              : reconnectingEndpoint
              ? reconnectingFixedScreen
              : null;
            if (!originPt || !cursorWorld) return null;
            const snapped = Boolean(hoveredSnapTarget);
            const pointTowardFixed = reconnectingEndpoint?.endpoint === 'source';
            const p1x = pointTowardFixed ? cursorWorld[0] : originPt[0];
            const p1y = pointTowardFixed ? cursorWorld[1] : originPt[1];
            const p2x = pointTowardFixed ? originPt[0] : cursorWorld[0];
            const p2y = pointTowardFixed ? originPt[1] : cursorWorld[1];
            const dx = p2x - p1x;
            const dy = p2y - p1y;
            const len = Math.max(1, Math.hypot(dx, dy));
            const nx = -dy / len;
            const ny = dx / len;
            const bend = Math.min(48, len * 0.2);
            const ctrlX = (p1x + p2x) / 2 + nx * bend;
            const ctrlY = (p1y + p2y) / 2 + ny * bend;
            const color = snapped ? '#4ade80' : '#c084fc';
            const [ntx, nty] = normalize2DVec(p2x - ctrlX, p2y - ctrlY);
            return (
              <g className="pointer-events-none">
                <path
                  d={`M ${p1x.toFixed(1)} ${p1y.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`}
                  fill="none"
                  stroke={color}
                  strokeWidth={snapped ? 2.8 : 2}
                  strokeDasharray={snapped ? undefined : '6 4'}
                />
                <ArrowHead2D x={p2x} y={p2y} tx={ntx} ty={nty} color={color} opacity={0.95} />
                {snapped && (
                  <circle
                    cx={cursorWorld[0]}
                    cy={cursorWorld[1]}
                    r={10}
                    fill="none"
                    stroke="#4ade80"
                    strokeWidth="2"
                  />
                )}
              </g>
            );
          })()}
        </svg>
      )}

      {/* 2D Marquee Box */}
      {marqueeBox && (
        <div
          className="pointer-events-none absolute z-30"
          style={{
            left: marqueeBox.x,
            top: marqueeBox.y,
            width: marqueeBox.w,
            height: marqueeBox.h,
            background: 'rgba(139, 92, 246, 0.14)',
            border: '1.5px solid #a78bfa',
          }}
        />
      )}

      {/* Mode Banners */}
      {transformMode === 'text_2d' && !isPresenting && !connectingFrom && !reconnectingEndpoint && (
        <div
          role="status"
          aria-label="2D Text placement mode"
          className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap"
          style={{
            background: 'var(--bg-card)',
            border: '1.5px solid var(--accent-primary)',
            boxShadow: 'var(--shadow-tactile)',
            color: 'var(--text-primary)',
          }}
        >
          <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
          Click anywhere on 2D canvas to place 2D Text
          <button
            onClick={() => setTransformMode('select')}
            className="ml-1 px-1.5 py-0.5 rounded text-[10.5px] font-bold"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          >
            ESC
          </button>
        </div>
      )}

      {connectingFrom && !isPresenting && (
        <div
          className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap"
          style={{
            background: 'var(--bg-card)',
            border: '1.5px solid var(--accent-primary)',
            boxShadow: 'var(--shadow-tactile)',
            color: 'var(--text-primary)',
          }}
        >
          <span className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
          Drag or click any destination component point to connect in 2D
          <button
            onClick={cancelConnecting}
            className="ml-1 px-1.5 py-0.5 rounded text-[10.5px] font-bold"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          >
            ESC
          </button>
        </div>
      )}

      {reconnectingEndpoint && !isPresenting && (
        <div
          className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap"
          style={{
            background: 'var(--bg-card)',
            border: '1.5px solid #4ade80',
            boxShadow: 'var(--shadow-tactile)',
            color: 'var(--text-primary)',
          }}
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          Drop endpoint onto any highlighted 2D component point to reconnect
          <button
            onClick={cancelReconnectingEndpoint}
            className="ml-1 px-1.5 py-0.5 rounded text-[10.5px] font-bold"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          >
            ESC
          </button>
        </div>
      )}

      {!isPresenting && (
        <div
          className="pointer-events-none hidden md:flex items-center gap-2 absolute bottom-2 right-2.5 z-10 px-2 py-0.5 rounded text-[10px]"
          style={{
            background: 'rgba(20,19,18,0.65)',
            color: 'var(--text-muted)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <span>2D Mode</span>
          <span>·</span>
          <span>Drag empty: Marquee</span>
          <span>·</span>
          <span>Right-drag / Space+drag: Pan</span>
          <span>·</span>
          <span>Wheel: Zoom</span>
        </div>
      )}

      {activeScene.nodes.length === 0 && transformMode !== 'text_2d' && transformMode !== 'text' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
          <div
            className="pointer-events-auto max-w-md rounded-xl px-5 py-4"
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-panel)',
            }}
          >
            <h3 className="text-[14px] font-bold mb-1" style={{ color: 'var(--text-primary)' }}>
              Blank 2D Architecture Canvas
            </h3>
            <p className="text-[11.5px] leading-relaxed mb-3" style={{ color: 'var(--text-secondary)' }}>
              Drag components from the left dock, press T to place 2D Text anywhere, or load a starter flow.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                onClick={() => loadAuthFlowTemplate(false)}
                className="tactile-btn px-3 py-1.5 rounded-[8px] text-[11.5px] font-bold"
                style={{
                  background: 'var(--bg-accent-soft)',
                  border: '1.5px solid var(--border-accent)',
                  color: 'var(--accent-secondary)',
                }}
              >
                ✨ Load Auth Flow
              </button>
              <button
                onClick={() => setTransformMode('text_2d')}
                className="tactile-btn px-2.5 py-1.5 rounded-[8px] text-[11px] font-semibold"
                style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)' }}
              >
                + 2D Text (T)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
