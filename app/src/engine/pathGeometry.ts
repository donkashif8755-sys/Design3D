import * as THREE from 'three';
import {
  EasingType,
  FlowConfig,
  PathGeometryType,
  SceneNode,
  Vec3,
  WorkspaceConnection,
  WorkspaceScene,
} from '../types/workspace';

export function getPortWorldPosition(node: SceneNode, portId: string): THREE.Vector3 {
  const port = node.ports.find((p) => p.id === portId) ?? node.ports[0];
  const local = port ? new THREE.Vector3(...port.localOffset) : new THREE.Vector3(0, 0.4, 0);

  // Apply node scale, Euler rotation, and world position
  local.multiply(new THREE.Vector3(...node.scale));
  local.applyEuler(new THREE.Euler(node.rotation[0], node.rotation[1], node.rotation[2], 'XYZ'));
  local.add(new THREE.Vector3(...node.position));
  return local;
}

export function findClosestPortId(node: SceneNode, worldPoint: THREE.Vector3): string {
  if (!node.ports || node.ports.length === 0) return 'south';
  let bestId = node.ports[0].id;
  let bestDistSq = Infinity;
  for (const p of node.ports) {
    const pos = getPortWorldPosition(node, p.id);
    const dSq = pos.distanceToSquared(worldPoint);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestId = p.id;
    }
  }
  return bestId;
}

export function applyEasing(t: number, easing: EasingType): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'easeIn':
      return x * x;
    case 'easeOut':
      return 1 - (1 - x) * (1 - x);
    case 'easeInOut':
      return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) {
        const y = x - 1.5 / d1;
        return n1 * y * y + 0.75;
      }
      if (x < 2.5 / d1) {
        const y = x - 2.25 / d1;
        return n1 * y * y + 0.9375;
      }
      const y = x - 2.625 / d1;
      return n1 * y * y + 0.984375;
    }
    case 'pulse':
      return 0.5 - 0.5 * Math.cos(x * Math.PI);
    case 'linear':
    default:
      return x;
  }
}

export interface ComputedPath {
  points: THREE.Vector3[];
  curve: THREE.Curve<THREE.Vector3>;
}

/**
 * Computes a 3D path curve between start and end world positions supporting
 * straight, curved, bezier, and multi-bend topologies with custom control points,
 * path height, and perpendicular parallel lane offsets.
 */
export function buildConnectionPath(
  start: THREE.Vector3,
  end: THREE.Vector3,
  pathGeometry: PathGeometryType,
  pathHeight: number,
  parallelOffset: number,
  controlPoints: Vec3[]
): ComputedPath {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = Math.max(0.001, dir.length());
  // Perpendicular vector on XZ plane for parallel lanes
  const perp = new THREE.Vector3(-dir.z, 0, dir.x);
  if (perp.lengthSq() < 1e-6) {
    perp.set(1, 0, 0);
  } else {
    perp.normalize();
  }

  const offsetVec = perp.clone().multiplyScalar(parallelOffset);
  const p0 = start.clone().add(offsetVec);
  const pEnd = end.clone().add(offsetVec);
  const endpointsCoincident = p0.distanceToSquared(pEnd) < 1e-6;
  const safeEnd = endpointsCoincident ? p0.clone().add(new THREE.Vector3(0.01, 0, 0)) : pEnd;

  if (pathGeometry === 'straight') {
    const mid = new THREE.Vector3().lerpVectors(p0, safeEnd, 0.5);
    mid.y += pathHeight * 0.15;
    const curve = new THREE.LineCurve3(p0, safeEnd);
    return {
      points: curve.getPoints(24),
      curve,
    };
  }

  if (pathGeometry === 'curved') {
    const mid = new THREE.Vector3().lerpVectors(p0, safeEnd, 0.5);
    mid.y += pathHeight + Math.min(1.5, len * 0.12);
    if (controlPoints[0]) {
      mid.add(new THREE.Vector3(...controlPoints[0]));
    }
    if (mid.distanceToSquared(p0) < 1e-6) {
      mid.y += 0.01;
    }
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, safeEnd);
    return {
      points: curve.getPoints(48),
      curve,
    };
  }

  if (pathGeometry === 'bezier') {
    const cp1 = new THREE.Vector3().lerpVectors(p0, safeEnd, 0.28);
    const cp2 = new THREE.Vector3().lerpVectors(p0, safeEnd, 0.72);
    cp1.y += pathHeight;
    cp2.y += pathHeight;
    if (controlPoints[0]) cp1.add(new THREE.Vector3(...controlPoints[0]));
    if (controlPoints[1]) cp2.add(new THREE.Vector3(...controlPoints[1]));
    if (cp1.distanceToSquared(p0) < 1e-6) cp1.y += 0.01;
    if (cp2.distanceToSquared(safeEnd) < 1e-6) cp2.y += 0.01;
    const curve = new THREE.CubicBezierCurve3(p0, cp1, cp2, safeEnd);
    return {
      points: curve.getPoints(56),
      curve,
    };
  }

  // multi_bend: crisp rounded orthogonal/routed waypoints
  const liftY = Math.max(p0.y, safeEnd.y) + (endpointsCoincident && Math.abs(pathHeight) < 1e-4 ? 0.01 : pathHeight);
  const wp1 = new THREE.Vector3(p0.x, liftY, p0.z);
  const mid = new THREE.Vector3().lerpVectors(p0, safeEnd, 0.5);
  mid.y = liftY;
  if (controlPoints[0]) mid.add(new THREE.Vector3(...controlPoints[0]));
  const wp2 = new THREE.Vector3(safeEnd.x, liftY, safeEnd.z);
  if (controlPoints[1]) wp2.add(new THREE.Vector3(...controlPoints[1]));

  const curve = new THREE.CatmullRomCurve3([p0, wp1, mid, wp2, safeEnd], false, 'catmullrom', 0.25);
  return {
    points: curve.getPoints(64),
    curve,
  };
}

export interface CornerResizeInput {
  startMin: Vec3;
  startMax: Vec3;
  cornerSign: [number, number];
  hitPoint: Vec3;
  uniform: boolean;
  snapToGrid: boolean;
  startNodes: Array<{ id: string; position: Vec3; scale: Vec3 }>;
}

/**
 * Pure opposite-corner-anchored XZ resize calculation for single and multi-selection bounds.
 */
export function computeCornerResizeUpdates({
  startMin,
  startMax,
  cornerSign,
  hitPoint,
  uniform,
  snapToGrid,
  startNodes,
}: CornerResizeInput): Array<{ id: string; patch: { position: Vec3; scale: Vec3 } }> {
  const [sx, sz] = cornerSign;
  const anchorX = sx > 0 ? startMin[0] : startMax[0];
  const anchorZ = sz > 0 ? startMin[2] : startMax[2];
  const origW = Math.max(0.3, startMax[0] - startMin[0]);
  const origD = Math.max(0.3, startMax[2] - startMin[2]);

  const spanX = (hitPoint[0] - anchorX) * sx;
  const spanZ = (hitPoint[2] - anchorZ) * sz;
  let rx = Math.max(0.25, spanX / origW);
  let rz = Math.max(0.25, spanZ / origD);

  if (uniform) {
    const uni = (rx + rz) / 2;
    rx = uni;
    rz = uni;
  }
  if (snapToGrid) {
    rx = Math.round(rx * 10) / 10;
    rz = Math.round(rz * 10) / 10;
  }

  return startNodes.map((sn) => {
    const dx = sn.position[0] - anchorX;
    const dz = sn.position[2] - anchorZ;
    return {
      id: sn.id,
      patch: {
        position: [
          Number((anchorX + dx * rx).toFixed(2)),
          sn.position[1],
          Number((anchorZ + dz * rz).toFixed(2)),
        ] as Vec3,
        scale: [
          Number(Math.max(0.25, sn.scale[0] * rx).toFixed(2)),
          sn.scale[1],
          Number(Math.max(0.25, sn.scale[2] * rz).toFixed(2)),
        ] as Vec3,
      },
    };
  });
}

export function getEffectiveFlowDuration(flow: Pick<FlowConfig, 'duration' | 'speed'>): number {
  return Math.max(0.4, flow.duration / Math.max(0.15, flow.speed * 0.5));
}

export function getEffectiveFlowDelay(
  conn: Pick<WorkspaceConnection, 'request' | 'animateResponseAfterRequest'>,
  flow: Pick<FlowConfig, 'role' | 'delay'>
): number {
  if (flow.role === 'response' && conn.animateResponseAfterRequest) {
    const reqEnd = conn.request.delay + getEffectiveFlowDuration(conn.request);
    return Math.max(flow.delay, reqEnd);
  }
  return flow.delay;
}

export function resolveFlowShouldRepeat(
  flow: Pick<FlowConfig, 'loop' | 'playMode'>,
  globalLoopPlayback: boolean
): boolean {
  // Global "Once" overrides all flows to animate once without altering their saved individual config
  if (!globalLoopPlayback) return false;
  // Global "Individual" uses each flow's saved configuration
  if (flow.playMode === 'once' || !flow.loop) return false;
  return true;
}

/**
 * Computes packet visibility and normalized [0..1] progress along its curve.
 * Handles sequential Response-after-Request timing as well as Once vs Repeat playback
 * using `totalElapsedTime` so an individual Once flow never replays on timeline loop wraps.
 */
export function evaluateFlowPacketFrame(opts: {
  flow: FlowConfig;
  effectiveDelay: number;
  currentTime: number;
  totalElapsedTime: number;
  globalLoopPlayback: boolean;
  packetIndex: number;
  packetCount: number;
  waitBeforeDelay?: boolean;
}): { visible: boolean; normalizedT: number } {
  const {
    flow,
    effectiveDelay,
    currentTime,
    totalElapsedTime,
    globalLoopPlayback,
    packetIndex,
    packetCount,
    waitBeforeDelay = false,
  } = opts;
  const effDur = getEffectiveFlowDuration(flow);
  const repeats = resolveFlowShouldRepeat(flow, globalLoopPlayback);
  const clock = repeats ? currentTime : totalElapsedTime;

  if (waitBeforeDelay && clock < effectiveDelay) {
    return { visible: false, normalizedT: 0 };
  }

  const shifted = Math.max(0, clock - effectiveDelay);
  const phaseOffset = packetCount > 1 ? packetIndex / packetCount : 0;
  const progress = shifted / effDur + phaseOffset;

  if (!repeats && progress >= 1) {
    return { visible: false, normalizedT: 1 };
  }

  const rawT = progress % 1;
  return { visible: true, normalizedT: rawT };
}

/**
 * Resolves the animation time fed into a 3D SceneNode's internal animation (spin, pulse, bob, fans, rotor).
 */
export function resolveNodeAnimClock(
  animationLoop: SceneNode['animationLoop'],
  currentTime: number,
  totalElapsedTime: number,
  timelineDuration: number,
  globalLoopPlayback: boolean
): number {
  const savedMode = animationLoop ?? 'inherit';
  // Global "Once" plays all components once while preserving saved individual `animationLoop`
  const repeats = globalLoopPlayback && savedMode !== 'once';
  if (repeats) {
    return totalElapsedTime || currentTime;
  }
  // Once: animate across one timeline cycle and settle cleanly until Stop/Reset/Scrub
  return Math.min(totalElapsedTime, Math.max(1, timelineDuration));
}

export interface OrderedTrackRef {
  key: string;
  connId: string;
  connLabel: string;
  role: 'request' | 'response' | 'extra';
  flow: FlowConfig;
  conn: WorkspaceConnection;
}

/**
 * Returns active timeline tracks sorted by the scene's `timelineTrackOrder`
 * (falling back to natural connection order for any newly added tracks).
 */
export function getOrderedSceneTrackRefs(scene: WorkspaceScene): OrderedTrackRef[] {
  const raw: OrderedTrackRef[] = [];
  for (const c of scene.connections) {
    if (!c.enabled) continue;
    if (c.request.enabled) {
      raw.push({
        key: `${c.id}:request:${c.request.id}`,
        connId: c.id,
        connLabel: c.label,
        role: 'request',
        flow: c.request,
        conn: c,
      });
    }
    if (c.bidirectional && c.response.enabled) {
      raw.push({
        key: `${c.id}:response:${c.response.id}`,
        connId: c.id,
        connLabel: c.label,
        role: 'response',
        flow: c.response,
        conn: c,
      });
    }
    for (const ex of c.extraAnimations) {
      if (ex.enabled) {
        raw.push({
          key: `${c.id}:extra:${ex.id}`,
          connId: c.id,
          connLabel: c.label,
          role: 'extra',
          flow: ex,
          conn: c,
        });
      }
    }
  }
  const order = scene.timelineTrackOrder;
  if (!order || order.length === 0) return raw;
  const rank = new Map(order.map((k, idx) => [k, idx]));
  return raw
    .map((item, naturalIdx) => ({ item, naturalIdx }))
    .sort((a, b) => {
      const ra = rank.get(a.item.key);
      const rb = rank.get(b.item.key);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return a.naturalIdx - b.naturalIdx;
    })
    .map((entry) => entry.item);
}

export interface CandidatePortMatch {
  nodeId: string;
  portId: string;
  worldPos: THREE.Vector3;
  distance: number;
}

/**
 * Finds the closest visible port on any candidate node (excluding `excludeNodeId`)
 * within `maxDistance` so dragging an arrow endpoint or wire magnetically snaps and highlights targets.
 */
export function findNearestCandidatePort(
  nodes: SceneNode[],
  targetPoint: { x: number; y?: number; z: number },
  excludeNodeId: string | null,
  maxDistance = 0.95,
  opts: { planarXZ?: boolean } = {}
): CandidatePortMatch | null {
  let best: CandidatePortMatch | null = null;
  const planarXZ = opts.planarXZ ?? true;
  const ty = targetPoint.y ?? 0;

  for (const node of nodes) {
    if (node.visible === false || node.id === excludeNodeId) continue;
    for (const port of node.ports) {
      const wp = getPortWorldPosition(node, port.id);
      const dist = planarXZ
        ? Math.hypot(wp.x - targetPoint.x, wp.z - targetPoint.z)
        : Math.hypot(wp.x - targetPoint.x, wp.y - ty, wp.z - targetPoint.z);
      if (dist <= maxDistance && (!best || dist < best.distance)) {
        best = {
          nodeId: node.id,
          portId: port.id,
          worldPos: wp,
          distance: dist,
        };
      }
    }
  }
  return best;
}
