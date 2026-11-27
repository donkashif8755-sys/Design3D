import * as THREE from 'three';
import {
  DEFAULT_TEXT_STYLE,
  LabelDisplayMode,
  SceneNode,
  TextStyle,
  Vec3,
  WorkspaceConnection,
  WorkspaceScene,
} from '../types/workspace';
import { getNodeWorldBox } from '../components/scene/SelectionBounds3D';
import { buildConnectionPath, getPortWorldPosition } from './pathGeometry';

export const MIN_LABEL_SCALE = 0.72;
export const MAX_LABEL_SCALE = 1.25;

let activeViewportProvider:
  | (() => { camera: THREE.Camera; width: number; height: number } | null)
  | null = null;

export function registerActiveViewportProvider(
  provider: (() => { camera: THREE.Camera; width: number; height: number } | null) | null
): void {
  activeViewportProvider = provider;
}

export function getActiveViewport(): { camera: THREE.Camera; width: number; height: number } | null {
  return activeViewportProvider ? activeViewportProvider() : null;
}

export function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function resolveLabelStyle(
  partial?: Partial<TextStyle> | null,
  fallbackSize = DEFAULT_TEXT_STYLE.size
): TextStyle {
  return {
    visible: partial?.visible ?? DEFAULT_TEXT_STYLE.visible ?? true,
    color: partial?.color ?? DEFAULT_TEXT_STYLE.color,
    colorOpacity: clampNum(partial?.colorOpacity ?? DEFAULT_TEXT_STYLE.colorOpacity ?? 1, 0, 1),
    size: clampNum(partial?.size ?? fallbackSize, 10, 32),
    bold: partial?.bold ?? DEFAULT_TEXT_STYLE.bold,
    italic: partial?.italic ?? DEFAULT_TEXT_STYLE.italic,
    align: partial?.align ?? DEFAULT_TEXT_STYLE.align ?? 'center',
    vAlign: partial?.vAlign ?? DEFAULT_TEXT_STYLE.vAlign ?? 'middle',
    bgColor: partial?.bgColor ?? DEFAULT_TEXT_STYLE.bgColor,
    bgOpacity: clampNum(partial?.bgOpacity ?? DEFAULT_TEXT_STYLE.bgOpacity, 0, 1),
    boxWidth:
      partial?.boxWidth != null && Number.isFinite(partial.boxWidth)
        ? clampNum(partial.boxWidth, 60, 360)
        : null,
    padding: clampNum(partial?.padding ?? DEFAULT_TEXT_STYLE.padding ?? 3, 1, 16),
    showBorder: partial?.showBorder ?? DEFAULT_TEXT_STYLE.showBorder ?? true,
  };
}

export function getEffectiveLabelMode(scene: WorkspaceScene): LabelDisplayMode {
  if (scene.labelDisplayMode) return scene.labelDisplayMode;
  return scene.showLabels === false ? 'none' : 'all';
}

export function isVec3NonZero(v?: Vec3 | null, eps = 0.04): boolean {
  if (!v) return false;
  return Math.hypot(v[0], v[1], v[2]) > eps;
}

/**
 * Computes the anchor above the node's 3D bounding box (never inside/on top of the mesh)
 * and the actual label world position including any offset.
 */
export function getNodeLabelPositions(node: SceneNode): { anchor: Vec3; labelPos: Vec3 } {
  const box = getNodeWorldBox(node);
  const cx = (box.min.x + box.max.x) * 0.5;
  const cz = (box.min.z + box.max.z) * 0.5;
  const topY = box.max.y + 0.24;
  const anchor: Vec3 = [cx, topY, cz];
  const off = node.labelOffset;
  const labelPos: Vec3 = off
    ? [anchor[0] + off[0], anchor[1] + off[1], anchor[2] + off[2]]
    : anchor;
  return { anchor, labelPos };
}

/**
 * Computes the anchor point along a connection curve and the label's 3D world position.
 */
export function getConnectionLabelPositions(
  connection: WorkspaceConnection,
  nodes: SceneNode[]
): { anchor: Vec3; labelPos: Vec3 } | null {
  const sourceNode = nodes.find((n) => n.id === connection.sourceId);
  const targetNode = nodes.find((n) => n.id === connection.targetId);
  if (!sourceNode || !targetNode) return null;

  const start = getPortWorldPosition(sourceNode, connection.sourcePortId);
  const end = getPortWorldPosition(targetNode, connection.targetPortId);
  const activeFlow = connection.request.enabled ? connection.request : connection.response;
  const computed = buildConnectionPath(
    start,
    end,
    connection.pathGeometry,
    connection.pathHeight + activeFlow.pathHeightOffset,
    connection.parallelOffset + activeFlow.parallelOffset,
    connection.controlPoints
  );

  const t = clampNum(connection.titleSettings?.position ?? 0.5, 0.08, 0.92);
  const pt = computed.curve.getPointAt(t);
  const anchor: Vec3 = [pt.x, pt.y, pt.z];
  const off = connection.titleSettings?.offset;
  const labelPos: Vec3 = off
    ? [anchor[0] + off[0], anchor[1] + off[1], anchor[2] + off[2]]
    : [anchor[0], anchor[1] + 0.14, anchor[2]];
  return { anchor, labelPos };
}

/**
 * Scales labels smoothly with zoom between MIN_LABEL_SCALE and MAX_LABEL_SCALE.
 */
export function computeZoomLabelScale(
  distanceToCamera: number,
  isOrtho: boolean,
  orthoZoom = 42
): number {
  if (isOrtho) {
    return clampNum(orthoZoom / 42, MIN_LABEL_SCALE, MAX_LABEL_SCALE);
  }
  return clampNum(14.5 / Math.max(4, distanceToCamera), MIN_LABEL_SCALE, MAX_LABEL_SCALE);
}

/**
 * Estimates the visual CSS pixel dimensions of a label box including wrapping & scale.
 */
export function estimateLabelSizePx(
  text: string,
  style: TextStyle,
  scale: number
): { width: number; height: number } {
  const pad = clampNum(style.padding ?? 3, 1, 16);
  const fontSize = clampNum(style.size ?? 12, 10, 32);
  const rawLines = (text || 'Label').split('\n');
  const maxChars = Math.max(1, ...rawLines.map((l) => l.length));
  const avgCharW = fontSize * 0.62;

  let cssW: number;
  let lineCount: number;
  if (style.boxWidth && style.boxWidth > 0) {
    cssW = clampNum(style.boxWidth, 60, 360);
    const innerW = Math.max(24, cssW - pad * 2 - 4);
    lineCount = rawLines.reduce(
      (sum, l) => sum + Math.max(1, Math.ceil((Math.max(1, l.length) * avgCharW) / innerW)),
      0
    );
  } else {
    cssW = clampNum(maxChars * avgCharW + pad * 2 + 12, 34, 260);
    const innerW = Math.max(24, cssW - pad * 2 - 4);
    lineCount = rawLines.reduce(
      (sum, l) => sum + Math.max(1, Math.ceil((Math.max(1, l.length) * avgCharW) / innerW)),
      0
    );
  }

  const cssH = lineCount * fontSize * 1.25 + pad * 2 + 4;
  return {
    width: cssW * scale,
    height: cssH * scale,
  };
}

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface LabelLayoutCandidate {
  key: string;
  kind: 'node' | 'path';
  nodeId?: string;
  screenX: number;
  screenY: number;
  width: number;
  height: number;
  selected: boolean;
  hovered: boolean;
  editing: boolean;
  manuallyPositioned: boolean;
  zoomScale: number;
}

export interface LabelLayoutResult {
  dxPx: number;
  dyPx: number;
  hiddenByCrowding: boolean;
}

const AABB_EDGES: ReadonlyArray<[number, number]> = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

function getViewSpaceNearLimitZ(camera: THREE.Camera): number {
  if (camera instanceof THREE.OrthographicCamera) {
    return -camera.near;
  }
  const persp = camera as THREE.PerspectiveCamera;
  return -Math.max(0.05, typeof persp.near === 'number' ? persp.near : 0.1);
}

export function projectPointToScreen(
  worldPos: Vec3,
  camera: THREE.Camera,
  viewportW: number,
  viewportH: number
): { x: number; y: number; visible: boolean } {
  camera.updateMatrixWorld();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  const camPos = new THREE.Vector3(worldPos[0], worldPos[1], worldPos[2]).applyMatrix4(
    camera.matrixWorldInverse
  );
  const nearLimitZ = getViewSpaceNearLimitZ(camera);
  const farLimitZ =
    camera instanceof THREE.PerspectiveCamera || camera instanceof THREE.OrthographicCamera
      ? -camera.far
      : -Infinity;
  if (camPos.z > nearLimitZ || camPos.z < farLimitZ) {
    return { x: 0, y: 0, visible: false };
  }

  const ndc = camPos.clone().applyMatrix4(camera.projectionMatrix);
  const visible =
    Number.isFinite(ndc.x) &&
    Number.isFinite(ndc.y) &&
    Number.isFinite(ndc.z) &&
    ndc.z >= -1 &&
    ndc.z <= 1;
  return {
    x: (ndc.x * 0.5 + 0.5) * viewportW,
    y: (-ndc.y * 0.5 + 0.5) * viewportH,
    visible,
  };
}

export function getNodeScreenFootprint(
  node: SceneNode,
  camera: THREE.Camera,
  viewportW: number,
  viewportH: number
): (ScreenRect & { nodeId: string }) | null {
  camera.updateMatrixWorld();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

  const box = getNodeWorldBox(node);
  const viewCorners = [
    new THREE.Vector3(box.min.x, box.min.y, box.min.z).applyMatrix4(camera.matrixWorldInverse),
    new THREE.Vector3(box.max.x, box.min.y, box.min.z).applyMatrix4(camera.matrixWorldInverse),
    new THREE.Vector3(box.min.x, box.max.y, box.min.z).applyMatrix4(camera.matrixWorldInverse),
    new THREE.Vector3(box.max.x, box.max.y, box.min.z).applyMatrix4(camera.matrixWorldInverse),
    new THREE.Vector3(box.min.x, box.min.y, box.max.z).applyMatrix4(camera.matrixWorldInverse),
    new THREE.Vector3(box.max.x, box.min.y, box.max.z).applyMatrix4(camera.matrixWorldInverse),
    new THREE.Vector3(box.min.x, box.max.y, box.max.z).applyMatrix4(camera.matrixWorldInverse),
    new THREE.Vector3(box.max.x, box.max.y, box.max.z).applyMatrix4(camera.matrixWorldInverse),
  ];

  // Clip the 3D AABB against the camera near plane in view space (z <= nearLimitZ)
  // so perspective division never inverts behind-camera vertices.
  const nearLimitZ = getViewSpaceNearLimitZ(camera);
  const clippedViewPts: THREE.Vector3[] = [];

  for (const vc of viewCorners) {
    if (vc.z <= nearLimitZ) {
      clippedViewPts.push(vc);
    }
  }

  for (const [i, j] of AABB_EDGES) {
    const a = viewCorners[i];
    const b = viewCorners[j];
    const aInFront = a.z <= nearLimitZ;
    const bInFront = b.z <= nearLimitZ;
    if (aInFront !== bInFront && Math.abs(b.z - a.z) > 1e-6) {
      const t = (nearLimitZ - a.z) / (b.z - a.z);
      clippedViewPts.push(
        new THREE.Vector3(
          a.x + (b.x - a.x) * t,
          a.y + (b.y - a.y) * t,
          nearLimitZ
        )
      );
    }
  }

  if (clippedViewPts.length === 0) return null;

  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;

  for (const vp of clippedViewPts) {
    const ndc = vp.clone().applyMatrix4(camera.projectionMatrix);
    if (!Number.isFinite(ndc.x) || !Number.isFinite(ndc.y)) continue;
    const sx = (ndc.x * 0.5 + 0.5) * viewportW;
    const sy = (-ndc.y * 0.5 + 0.5) * viewportH;
    if (sx < left) left = sx;
    if (sx > right) right = sx;
    if (sy < top) top = sy;
    if (sy > bottom) bottom = sy;
  }

  if (!Number.isFinite(left) || right < 0 || left > viewportW || bottom < 0 || top > viewportH) {
    return null;
  }
  return { nodeId: node.id, left, top, right, bottom };
}

function rectsOverlap(a: ScreenRect, b: ScreenRect, margin = 4): boolean {
  return !(
    a.right + margin <= b.left ||
    a.left >= b.right + margin ||
    a.bottom + margin <= b.top ||
    a.top >= b.bottom + margin
  );
}

function overlapArea(a: ScreenRect, b: ScreenRect, margin = 4): number {
  const ox = Math.max(0, Math.min(a.right + margin, b.right) - Math.max(a.left - margin, b.left));
  const oy = Math.max(0, Math.min(a.bottom + margin, b.bottom) - Math.max(a.top - margin, b.top));
  return ox * oy;
}

function makeCenteredRect(cx: number, cy: number, w: number, h: number): ScreenRect {
  return {
    left: cx - w * 0.5,
    right: cx + w * 0.5,
    top: cy - h * 0.5,
    bottom: cy + h * 0.5,
  };
}

/**
 * Resolves 2D screen-space label overlaps cleanly across nodes, node labels, and path labels.
 * - Manually moved or actively edited labels keep their exact position.
 * - Node labels are placed first and nudged clear of all 3D node rects and prior labels.
 * - Path labels look for a clear nearby spot; if none exists and the path is not selected, hovered,
 *   editing, or zoomed-in, it hides cleanly until hover, selection, or zoom-in.
 */
export function resolveScreenLabelCollisions(
  candidates: LabelLayoutCandidate[],
  nodeFootprints: Array<ScreenRect & { nodeId: string }>
): Record<string, LabelLayoutResult> {
  const results: Record<string, LabelLayoutResult> = {};
  const placedRects: ScreenRect[] = [];

  // 1. Reserve manually positioned & editing labels first so auto-layout steers around them
  for (const c of candidates) {
    if (c.manuallyPositioned || c.editing) {
      results[c.key] = { dxPx: 0, dyPx: 0, hiddenByCrowding: false };
      placedRects.push(makeCenteredRect(c.screenX, c.screenY, c.width, c.height));
    }
  }

  // 2. Partition remaining into nodes (higher priority) then paths
  const nodeCands = candidates
    .filter((c) => c.kind === 'node' && !c.manuallyPositioned && !c.editing)
    .sort((a, b) => {
      const pa = (a.selected ? 2 : 0) + (a.hovered ? 1 : 0);
      const pb = (b.selected ? 2 : 0) + (b.hovered ? 1 : 0);
      if (pb !== pa) return pb - pa;
      return a.screenY - b.screenY;
    });

  const pathCands = candidates
    .filter((c) => c.kind === 'path' && !c.manuallyPositioned && !c.editing)
    .sort((a, b) => {
      const pa = (a.selected ? 2 : 0) + (a.hovered ? 1 : 0);
      const pb = (b.selected ? 2 : 0) + (b.hovered ? 1 : 0);
      if (pb !== pa) return pb - pa;
      return a.screenX - b.screenX;
    });

  const nodeOffsets: Array<[number, number]> = [
    [0, 0],
    [0, -14],
    [0, -28],
    [-28, -14],
    [28, -14],
    [0, -44],
    [-46, -24],
    [46, -24],
    [0, -60],
    [-64, -14],
    [64, -14],
    [-48, -48],
    [48, -48],
    [0, -78],
    [-82, -28],
    [82, -28],
    [-64, -64],
    [64, -64],
    [0, -96],
    [-100, -40],
    [100, -40],
    [0, -116],
    [0, 40],
    [-80, 36],
    [80, 36],
  ];

  for (const c of nodeCands) {
    let bestDx = 0;
    let bestDy = 0;
    let bestScore = Infinity;

    for (const [dx, dy] of nodeOffsets) {
      const rect = makeCenteredRect(c.screenX + dx, c.screenY + dy, c.width, c.height);
      let penalty = Math.hypot(dx, dy) * 0.25;
      let hasCollision = false;

      for (const nr of nodeFootprints) {
        if (rectsOverlap(rect, nr, 3)) {
          hasCollision = true;
          penalty += 1000 + overlapArea(rect, nr, 3);
        }
      }
      for (const pr of placedRects) {
        if (rectsOverlap(rect, pr, 5)) {
          hasCollision = true;
          penalty += 800 + overlapArea(rect, pr, 5);
        }
      }

      if (!hasCollision) {
        bestDx = dx;
        bestDy = dy;
        bestScore = 0;
        break;
      }
      if (penalty < bestScore) {
        bestScore = penalty;
        bestDx = dx;
        bestDy = dy;
      }
    }

    const chosenRect = makeCenteredRect(c.screenX + bestDx, c.screenY + bestDy, c.width, c.height);
    placedRects.push(chosenRect);
    results[c.key] = { dxPx: bestDx, dyPx: bestDy, hiddenByCrowding: false };
  }

  const pathOffsets: Array<[number, number]> = [
    [0, 0],
    [0, -18],
    [0, 18],
    [-36, 0],
    [36, 0],
    [-36, -18],
    [36, -18],
    [-36, 18],
    [36, 18],
    [0, -34],
    [0, 34],
    [-60, 0],
    [60, 0],
  ];

  for (const c of pathCands) {
    let bestDx = 0;
    let bestDy = 0;
    let bestPenalty = Infinity;
    let foundClear = false;

    for (const [dx, dy] of pathOffsets) {
      const rect = makeCenteredRect(c.screenX + dx, c.screenY + dy, c.width, c.height);
      let hasCollision = false;
      let penalty = Math.hypot(dx, dy) * 0.25;

      for (const nr of nodeFootprints) {
        if (rectsOverlap(rect, nr, 3)) {
          hasCollision = true;
          penalty += 1000 + overlapArea(rect, nr, 3);
        }
      }
      for (const pr of placedRects) {
        if (rectsOverlap(rect, pr, 5)) {
          hasCollision = true;
          penalty += 900 + overlapArea(rect, pr, 5);
        }
      }

      if (!hasCollision) {
        bestDx = dx;
        bestDy = dy;
        foundClear = true;
        break;
      }
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestDx = dx;
        bestDy = dy;
      }
    }

    const forceShow = c.selected || c.hovered || c.editing || c.zoomScale >= 1.1;
    if (!foundClear && !forceShow) {
      results[c.key] = { dxPx: 0, dyPx: 0, hiddenByCrowding: true };
    } else {
      placedRects.push(makeCenteredRect(c.screenX + bestDx, c.screenY + bestDy, c.width, c.height));
      results[c.key] = { dxPx: bestDx, dyPx: bestDy, hiddenByCrowding: false };
    }
  }

  return results;
}

/**
 * Fixed-anchor live label resolver:
 * - Never shifts labels in 2D screen space when the camera rotates/changes perspective
 *   (all labels remain locked to their 3D world positions).
 * - Hides overlapping path labels when crowded unless selected, hovered, edited,
 *   manually positioned, or zoomed in.
 */
export function resolveFixedAnchorLabelVisibility(
  candidates: LabelLayoutCandidate[],
  nodeFootprints: Array<ScreenRect & { nodeId: string }>
): Record<string, LabelLayoutResult> {
  const results: Record<string, LabelLayoutResult> = {};
  const occupiedRects: ScreenRect[] = [];

  // Node labels & active/manual labels stay anchored and reserve their boxes first
  for (const c of candidates) {
    if (c.kind === 'node' || c.selected || c.hovered || c.editing || c.manuallyPositioned) {
      results[c.key] = { dxPx: 0, dyPx: 0, hiddenByCrowding: false };
      occupiedRects.push(makeCenteredRect(c.screenX, c.screenY, c.width, c.height));
    }
  }

  // Remaining path labels stay at their 3D point or hide cleanly if crowded
  const pathCands = candidates
    .filter((c) => c.kind === 'path' && !c.selected && !c.hovered && !c.editing && !c.manuallyPositioned)
    .sort((a, b) => a.screenX - b.screenX);

  for (const c of pathCands) {
    const rect = makeCenteredRect(c.screenX, c.screenY, c.width, c.height);
    let crowded = false;

    for (const nr of nodeFootprints) {
      if (rectsOverlap(rect, nr, 2)) {
        crowded = true;
        break;
      }
    }
    if (!crowded) {
      for (const pr of occupiedRects) {
        if (rectsOverlap(rect, pr, 4)) {
          crowded = true;
          break;
        }
      }
    }

    const forceShow = c.zoomScale >= 1.1;
    if (crowded && !forceShow) {
      results[c.key] = { dxPx: 0, dyPx: 0, hiddenByCrowding: true };
    } else {
      occupiedRects.push(rect);
      results[c.key] = { dxPx: 0, dyPx: 0, hiddenByCrowding: false };
    }
  }

  return results;
}

/**
 * Converts a screen-space pixel offset (dxPx, dyPx) at a world anchor into a 3D world offset.
 */
export function screenDeltaToWorldOffset(
  anchorWorld: Vec3,
  dxPx: number,
  dyPx: number,
  camera: THREE.Camera,
  viewportW: number,
  viewportH: number
): Vec3 {
  if (dxPx === 0 && dyPx === 0) return [0, 0, 0];
  const anchorVec = new THREE.Vector3(anchorWorld[0], anchorWorld[1], anchorWorld[2]);
  const ndc = anchorVec.clone().project(camera);
  const shiftedNdc = new THREE.Vector3(
    ndc.x + (dxPx / Math.max(1, viewportW)) * 2,
    ndc.y - (dyPx / Math.max(1, viewportH)) * 2,
    ndc.z
  );
  const worldShifted = shiftedNdc.unproject(camera);
  const delta = worldShifted.sub(anchorVec);
  return [
    Number(delta.x.toFixed(3)),
    Number(delta.y.toFixed(3)),
    Number(delta.z.toFixed(3)),
  ];
}

export function createDefaultAuthCamera(aspect = 1440 / 900): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(42, aspect, 0.1, 250);
  cam.position.set(11.2, 9.4, 11.2);
  cam.lookAt(0, 0.3, 0);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

/**
 * Computes auto-arranged 3D offsets for all non-manuallyPositioned node & path labels in a scene.
 */
export function computeAutoArrangedScene(
  scene: WorkspaceScene,
  camera: THREE.Camera = createDefaultAuthCamera(),
  viewportW = 1280,
  viewportH = 720
): {
  nodeOffsets: Record<string, Vec3>;
  pathOffsets: Record<string, Vec3>;
} {
  camera.updateMatrixWorld();

  const nodeFootprints = scene.nodes
    .filter((n) => n.visible !== false)
    .map((n) => getNodeScreenFootprint(n, camera, viewportW, viewportH))
    .filter((x): x is ScreenRect & { nodeId: string } => x !== null);

  const candidates: LabelLayoutCandidate[] = [];
  const anchors: Record<string, Vec3> = {};

  for (const n of scene.nodes) {
    if (n.visible === false) continue;
    const { anchor, labelPos } = getNodeLabelPositions(n);
    const usePos = n.labelManuallyPositioned ? labelPos : anchor;
    const screen = projectPointToScreen(usePos, camera, viewportW, viewportH);
    if (!screen.visible) continue;
    const dist = camera.position.distanceTo(new THREE.Vector3(...usePos));
    const zoomScale = computeZoomLabelScale(
      dist,
      camera instanceof THREE.OrthographicCamera,
      camera instanceof THREE.OrthographicCamera ? camera.zoom : 42
    );
    const style = resolveLabelStyle(
      n.textStyle,
      scene.defaultNodeLabelSize ?? DEFAULT_TEXT_STYLE.size
    );
    if (style.visible === false) continue;
    const sz = estimateLabelSizePx(n.name, style, zoomScale);
    const key = `node:${n.id}`;
    anchors[key] = anchor;
    candidates.push({
      key,
      kind: 'node',
      nodeId: n.id,
      screenX: screen.x,
      screenY: screen.y,
      width: sz.width,
      height: sz.height,
      selected: false,
      hovered: false,
      editing: false,
      manuallyPositioned: Boolean(n.labelManuallyPositioned),
      zoomScale,
    });
  }

  for (const c of scene.connections) {
    if (!c.enabled) continue;
    const ts = c.titleSettings;
    const text = ts?.text !== undefined ? ts.text : c.request.payloadLabel || '';
    if (!text) continue;
    const style = resolveLabelStyle(
      {
        visible: ts?.visible ?? ts?.style?.visible ?? true,
        color: ts?.style?.color ?? ts?.color,
        size: ts?.style?.size ?? ts?.size,
        bold: ts?.style?.bold,
        italic: ts?.style?.italic,
        bgColor: ts?.style?.bgColor,
        bgOpacity: ts?.style?.bgOpacity ?? ts?.bgOpacity,
        boxWidth: ts?.style?.boxWidth,
        padding: ts?.style?.padding,
        showBorder: ts?.style?.showBorder,
      },
      scene.defaultPathTitleSize ?? DEFAULT_TEXT_STYLE.size
    );
    if (style.visible === false) continue;
    const pos = getConnectionLabelPositions(c, scene.nodes);
    if (!pos) continue;
    const usePos = ts?.manuallyPositioned ? pos.labelPos : ([pos.anchor[0], pos.anchor[1] + 0.14, pos.anchor[2]] as Vec3);
    const screen = projectPointToScreen(usePos, camera, viewportW, viewportH);
    if (!screen.visible) continue;
    const dist = camera.position.distanceTo(new THREE.Vector3(...usePos));
    const zoomScale = computeZoomLabelScale(
      dist,
      camera instanceof THREE.OrthographicCamera,
      camera instanceof THREE.OrthographicCamera ? camera.zoom : 42
    );
    const sz = estimateLabelSizePx(text, style, zoomScale);
    const key = `path:${c.id}`;
    anchors[key] = [pos.anchor[0], pos.anchor[1] + 0.14, pos.anchor[2]];
    candidates.push({
      key,
      kind: 'path',
      screenX: screen.x,
      screenY: screen.y,
      width: sz.width,
      height: sz.height,
      selected: false,
      hovered: false,
      editing: false,
      manuallyPositioned: Boolean(ts?.manuallyPositioned),
      zoomScale,
    });
  }

  const resolved = resolveScreenLabelCollisions(candidates, nodeFootprints);
  const nodeOffsets: Record<string, Vec3> = {};
  const pathOffsets: Record<string, Vec3> = {};

  for (const c of candidates) {
    if (c.manuallyPositioned) continue;
    const res = resolved[c.key];
    if (!res) continue;
    const off = screenDeltaToWorldOffset(
      anchors[c.key],
      res.dxPx,
      res.dyPx,
      camera,
      viewportW,
      viewportH
    );
    if (c.kind === 'node') {
      nodeOffsets[c.key.slice(5)] = off;
    } else {
      const prev = anchors[c.key];
      const conn = scene.connections.find((x) => x.id === c.key.slice(5));
      const baseAnchor = conn ? getConnectionLabelPositions(conn, scene.nodes)?.anchor : prev;
      const liftY = baseAnchor ? prev[1] - baseAnchor[1] : 0.14;
      pathOffsets[c.key.slice(5)] = [
        off[0],
        Number((off[1] + liftY).toFixed(3)),
        off[2],
      ];
    }
  }

  return { nodeOffsets, pathOffsets };
}
