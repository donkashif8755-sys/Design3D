import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ThreeEvent, useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import { SceneNode, Vec3 } from '../../types/workspace';
import { computeCornerResizeUpdates } from '../../engine/pathGeometry';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

/**
 * Computes an approximate local 3D bounding box for a SceneNode based on its type & config.
 */
export function getNodeLocalBounds(node: SceneNode): { min: Vec3; max: Vec3 } {
  const cfg = node.config;
  let w = 1.45;
  let h = 1.05;
  let d = 1.35;

  if (cfg.kind === 'server') {
    const layersH = cfg.layers.reduce((acc, l) => acc + Math.max(0.16, l.height) + 0.03, 0.16);
    const count = Math.max(1, Math.min(4, cfg.serverCount ?? 1));
    w = (Math.max(0.6, cfg.width) + 0.35) * (count > 1 ? 1 + (count - 1) * 0.55 : 1);
    h = Math.max(0.6, layersH);
    d = Math.max(0.6, cfg.depth) + 0.35;
  } else if (cfg.kind === 'user_group') {
    const spreadFactor =
      cfg.groupSize === 'compact' ? 0.58 : cfg.groupSize === 'spread' ? 1.15 : 0.85;
    const count = Math.max(1, Math.min(100, cfg.userCount));
    const plinth = 1.45 * spreadFactor + (count > 20 ? 0.35 : 0);
    w = plinth;
    h = 0.85;
    d = plinth;
  } else if (cfg.kind === 'database') {
    const r = Math.max(0.32, cfg.cylinderRadius);
    const layers = Math.max(1, cfg.storageLayers.length);
    const totalH = Math.max(0.45, cfg.cylinderHeight);
    const repExtra = (cfg.replicas ?? 0) > 0 ? 0.55 : 0;
    w = r * 2.35 + repExtra;
    h = totalH + layers * 0.05 + 0.32;
    d = r * 2.35;
  } else if (cfg.kind === 'api_gateway') {
    w = 1.75;
    h = 0.95;
    d = 1.5;
  } else if (cfg.kind === 'custom' && (cfg.geometryType === 'text' || cfg.geometryType === 'text_2d')) {
    w = Math.max(0.8, cfg.width + 0.16);
    h = Math.max(0.42, cfg.height + 0.14);
    d = Math.max(0.28, cfg.depth * 0.45 + 0.12);
  } else if (cfg.kind === 'custom') {
    w = Math.max(1.0, cfg.width + 0.3);
    h = Math.max(0.5, cfg.height + 0.28);
    d = Math.max(1.0, cfg.depth + 0.3);
  } else if (cfg.kind === 'computing' && node.type === 'mobile') {
    w = 1.12;
    h = 1.08;
    d = 1.12;
  } else if (cfg.kind === 'software') {
    w = 1.45;
    h = 1.08;
    d = 1.35;
  }

  return {
    min: [-w / 2, 0, -d / 2],
    max: [w / 2, h, d / 2],
  };
}

export function getNodeWorldBox(node: SceneNode): THREE.Box3 {
  const { min, max } = getNodeLocalBounds(node);
  const corners = [
    new THREE.Vector3(min[0], min[1], min[2]),
    new THREE.Vector3(max[0], min[1], min[2]),
    new THREE.Vector3(min[0], max[1], min[2]),
    new THREE.Vector3(max[0], max[1], min[2]),
    new THREE.Vector3(min[0], min[1], max[2]),
    new THREE.Vector3(max[0], min[1], max[2]),
    new THREE.Vector3(min[0], max[1], max[2]),
    new THREE.Vector3(max[0], max[1], max[2]),
  ];
  const euler = new THREE.Euler(node.rotation[0], node.rotation[1], node.rotation[2], 'XYZ');
  const scale = new THREE.Vector3(...node.scale);
  const pos = new THREE.Vector3(...node.position);
  const box = new THREE.Box3();
  for (const c of corners) {
    c.multiply(scale).applyEuler(euler).add(pos);
    box.expandByPoint(c);
  }
  return box;
}

function boxEdges(min: Vec3, max: Vec3): Array<[Vec3, Vec3]> {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  return [
    // bottom
    [[x0, y0, z0], [x1, y0, z0]],
    [[x1, y0, z0], [x1, y0, z1]],
    [[x1, y0, z1], [x0, y0, z1]],
    [[x0, y0, z1], [x0, y0, z0]],
    // top
    [[x0, y1, z0], [x1, y1, z0]],
    [[x1, y1, z0], [x1, y1, z1]],
    [[x1, y1, z1], [x0, y1, z1]],
    [[x0, y1, z1], [x0, y1, z0]],
    // verticals
    [[x0, y0, z0], [x0, y1, z0]],
    [[x1, y0, z0], [x1, y1, z0]],
    [[x1, y0, z1], [x1, y1, z1]],
    [[x0, y0, z1], [x0, y1, z1]],
  ];
}

interface WireframeBoxProps {
  min: Vec3;
  max: Vec3;
  color: string;
  lineWidth?: number;
  dashed?: boolean;
  opacity?: number;
}

export const WireframeBox3D: React.FC<WireframeBoxProps> = ({
  min,
  max,
  color,
  lineWidth = 1.5,
  dashed = false,
  opacity = 0.9,
}) => {
  const segments = useMemo(() => boxEdges(min, max), [min, max]);
  return (
    <group>
      {segments.map((pts, i) => (
        <Line
          key={i}
          points={pts}
          color={color}
          lineWidth={lineWidth}
          dashed={dashed}
          dashSize={0.14}
          gapSize={0.08}
          transparent
          opacity={opacity}
        />
      ))}
    </group>
  );
};

interface SelectionHandlesProps {
  selectedNodes: SceneNode[];
  onHandleDragChange: (dragging: boolean) => void;
}

/**
 * Renders Figma-adapted 3D bounding box, corner/height resize handles,
 * and a top Y-axis rotation handle around the active selection.
 */
export const SelectionBoundsOverlay: React.FC<SelectionHandlesProps> = ({
  selectedNodes,
  onHandleDragChange,
}) => {
  const { camera, gl } = useThree();
  const transformMode = useWorkspaceStore((s) => s.transformMode);
  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const updateNodesBatch = useWorkspaceStore((s) => s.updateNodesBatch);
  const pushHistorySnapshot = useWorkspaceStore((s) => s.pushHistorySnapshot);

  const dragStateRef = useRef<{
    kind: 'corner' | 'height' | 'rotate';
    cornerSign?: [number, number];
    startMin: THREE.Vector3;
    startMax: THREE.Vector3;
    startCenter: THREE.Vector3;
    startBoxSize: THREE.Vector3;
    startNodes: Array<{ id: string; position: Vec3; rotation: Vec3; scale: Vec3 }>;
    startAngle?: number;
  } | null>(null);

  const combinedBox = useMemo(() => {
    const box = new THREE.Box3();
    for (const n of selectedNodes) {
      if (n.visible === false) continue;
      box.union(getNodeWorldBox(n));
    }
    return box;
  }, [selectedNodes]);

  if (selectedNodes.length === 0 || combinedBox.isEmpty()) return null;

  const min: Vec3 = [combinedBox.min.x, combinedBox.min.y, combinedBox.min.z];
  const max: Vec3 = [combinedBox.max.x, combinedBox.max.y, combinedBox.max.z];
  const center = combinedBox.getCenter(new THREE.Vector3());
  const size = combinedBox.getSize(new THREE.Vector3());
  const anyLocked = selectedNodes.some((n) => n.locked);
  const showHandles =
    !anyLocked && (transformMode === 'select' || transformMode === 'universal');

  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -center.y);

  const projectPointerToPlane = (clientX: number, clientY: number, plane: THREE.Plane) => {
    const rect = gl.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    const out = new THREE.Vector3();
    raycaster.ray.intersectPlane(plane, out);
    return out;
  };

  const beginCornerResize = (e: ThreeEvent<PointerEvent>, sx: number, sz: number) => {
    e.stopPropagation();
    if (e.button !== 0 || anyLocked) return;
    pushHistorySnapshot();
    onHandleDragChange(true);
    dragStateRef.current = {
      kind: 'corner',
      cornerSign: [sx, sz],
      startMin: combinedBox.min.clone(),
      startMax: combinedBox.max.clone(),
      startCenter: center.clone(),
      startBoxSize: size.clone(),
      startNodes: selectedNodes.map((n) => ({
        id: n.id,
        position: [...n.position],
        rotation: [...n.rotation],
        scale: [...n.scale],
      })),
    };

    const dragPlaneY = Number.isFinite(e.point?.y) ? e.point.y : center.y;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -dragPlaneY);
    const onMove = (ev: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds || ds.kind !== 'corner' || !ds.cornerSign) return;
      const hit = projectPointerToPlane(ev.clientX, ev.clientY, plane);
      if (!hit) return;

      const updates = computeCornerResizeUpdates({
        startMin: [ds.startMin.x, ds.startMin.y, ds.startMin.z],
        startMax: [ds.startMax.x, ds.startMax.y, ds.startMax.z],
        cornerSign: ds.cornerSign,
        hitPoint: [hit.x, hit.y, hit.z],
        uniform: ev.shiftKey,
        snapToGrid: activeScene.snapToGrid && !ev.altKey,
        startNodes: ds.startNodes,
      });
      updateNodesBatch(updates, false);
    };

    const onUp = () => {
      dragStateRef.current = null;
      onHandleDragChange(false);
      document.body.style.cursor = 'auto';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    document.body.style.cursor = 'nwse-resize';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const beginHeightResize = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.button !== 0 || anyLocked) return;
    pushHistorySnapshot();
    onHandleDragChange(true);
    const startY = e.clientY;
    const startNodes = selectedNodes.map((n) => ({
      id: n.id,
      scale: [...n.scale] as Vec3,
    }));

    const onMove = (ev: PointerEvent) => {
      const dyPixels = startY - ev.clientY;
      let factor = Math.max(0.3, 1 + dyPixels / 140);
      if (activeScene.snapToGrid && !ev.altKey) {
        factor = Math.round(factor * 10) / 10;
      }
      updateNodesBatch(
        startNodes.map((sn) => ({
          id: sn.id,
          patch: {
            scale: [
              sn.scale[0],
              Number(Math.max(0.25, sn.scale[1] * factor).toFixed(2)),
              sn.scale[2],
            ],
          },
        })),
        false
      );
    };

    const onUp = () => {
      onHandleDragChange(false);
      document.body.style.cursor = 'auto';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    document.body.style.cursor = 'ns-resize';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const beginRotate = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.button !== 0 || anyLocked) return;
    pushHistorySnapshot();
    onHandleDragChange(true);
    const hit0 = projectPointerToPlane(e.clientX, e.clientY, groundPlane);
    const startAngle = hit0 ? Math.atan2(hit0.x - center.x, hit0.z - center.z) : 0;
    const startNodes = selectedNodes.map((n) => ({
      id: n.id,
      position: [...n.position] as Vec3,
      rotation: [...n.rotation] as Vec3,
    }));

    const onMove = (ev: PointerEvent) => {
      const hit = projectPointerToPlane(ev.clientX, ev.clientY, groundPlane);
      if (!hit) return;
      let deltaAngle = Math.atan2(hit.x - center.x, hit.z - center.z) - startAngle;
      if (activeScene.snapToGrid && !ev.altKey) {
        const step = Math.PI / 12; // 15 deg
        deltaAngle = Math.round(deltaAngle / step) * step;
      }
      const cosA = Math.cos(deltaAngle);
      const sinA = Math.sin(deltaAngle);
      updateNodesBatch(
        startNodes.map((sn) => {
          const dx = sn.position[0] - center.x;
          const dz = sn.position[2] - center.z;
          const rx = dx * cosA + dz * sinA;
          const rz = -dx * sinA + dz * cosA;
          return {
            id: sn.id,
            patch: {
              position: [
                Number((center.x + rx).toFixed(2)),
                sn.position[1],
                Number((center.z + rz).toFixed(2)),
              ],
              rotation: [
                sn.rotation[0],
                Number((sn.rotation[1] + deltaAngle).toFixed(3)),
                sn.rotation[2],
              ],
            },
          };
        }),
        false
      );
    };

    const onUp = () => {
      onHandleDragChange(false);
      document.body.style.cursor = 'auto';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    document.body.style.cursor = 'grabbing';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const corners: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];

  return (
    <group>
      {/* Multi-selection or single selection outer 3D bounding box */}
      {selectedNodes.length > 1 && (
        <WireframeBox3D min={min} max={max} color="#a78bfa" lineWidth={1.6} dashed opacity={0.95} />
      )}

      {showHandles && (
        <>
          {/* 4 XZ Corner Resize Handles */}
          {corners.map(([sx, sz], idx) => {
            const hx = sx < 0 ? min[0] : max[0];
            const hz = sz < 0 ? min[2] : max[2];
            return (
              <mesh
                key={idx}
                position={[hx, min[1] + 0.06, hz]}
                onPointerDown={(e) => beginCornerResize(e, sx, sz)}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  document.body.style.cursor = 'nwse-resize';
                }}
                onPointerOut={() => {
                  document.body.style.cursor = 'auto';
                }}
              >
                <boxGeometry args={[0.14, 0.14, 0.14]} />
                <meshBasicMaterial color="#ffffff" />
              </mesh>
            );
          })}

          {/* Top Height Handle */}
          <mesh
            position={[center.x, max[1] + 0.06, center.z]}
            onPointerDown={beginHeightResize}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'ns-resize';
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto';
            }}
          >
            <boxGeometry args={[0.14, 0.14, 0.14]} />
            <meshBasicMaterial color="#c084fc" />
          </mesh>

          {/* Figma-style Lollipop Rotation Handle */}
          <Line
            points={[
              [center.x, max[1] + 0.06, center.z],
              [center.x, max[1] + 0.44, center.z],
            ]}
            color="#a78bfa"
            lineWidth={1.5}
          />
          <mesh
            position={[center.x, max[1] + 0.48, center.z]}
            onPointerDown={beginRotate}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'grab';
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto';
            }}
          >
            <sphereGeometry args={[0.1, 14, 14]} />
            <meshStandardMaterial
              color="#a78bfa"
              emissive="#8b5cf6"
              emissiveIntensity={0.8}
            />
          </mesh>
        </>
      )}
    </group>
  );
};
