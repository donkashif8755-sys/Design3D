import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import {
  Grid,
  Line,
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
  TransformControls,
} from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import {
  CameraMode,
  CameraPreset,
  ComponentTemplate,
  ComponentType,
  SceneNode,
  Vec3,
} from '../../types/workspace';
import { Node3DRenderer } from './Node3DRenderer';
import { Connection3DRenderer } from './Connection3DRenderer';
import { SelectionBoundsOverlay, getNodeWorldBox } from './SelectionBounds3D';
import { findNearestCandidatePort, getPortWorldPosition } from '../../engine/pathGeometry';
import { LabelLayoutContext, RegisteredLabelEntry } from './LabelLayoutContext';
import {
  LabelLayoutCandidate,
  ScreenRect,
  computeZoomLabelScale,
  estimateLabelSizePx,
  getNodeScreenFootprint,
  projectPointToScreen,
  registerActiveViewportProvider,
  resolveFixedAnchorLabelVisibility,
} from '../../engine/labelLayout';

const PRESET_POSITIONS: Record<CameraPreset, Vec3> = {
  isometric: [11.2, 9.4, 11.2],
  top: [0.01, 16.5, 0.01],
  front: [0, 4.2, 14.5],
  side: [14.5, 4.2, 0],
  free: [11.2, 9.4, 11.2],
};

interface AlignmentGuide {
  points: [Vec3, Vec3];
}

interface MarqueeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SceneControllerProps {
  containerRef: React.RefObject<HTMLDivElement>;
  nodeObjects: React.MutableRefObject<Record<string, THREE.Group | null>>;
  isTransforming: boolean;
  setIsTransforming: (v: boolean) => void;
  cursorPoint: THREE.Vector3 | null;
  setCursorPoint: (p: THREE.Vector3 | null) => void;
  altHeld: boolean;
  marqueeTriggerRef: React.MutableRefObject<((rect: MarqueeRect, additive: boolean) => void) | null>;
  dropRaycasterRef: React.MutableRefObject<((clientX: number, clientY: number, planeY?: number) => Vec3 | null) | null>;
  snapPortMatcherRef: React.MutableRefObject<
    ((clientX: number, clientY: number, excludeNodeId: string, planeY?: number) => {
      hit: Vec3 | null;
      match: ReturnType<typeof findNearestCandidatePort>;
    }) | null
  >;
  onStartDirectDrag: (nodeId: string, e: ThreeEvent<PointerEvent>) => void;
  onNodeRightDown: (nodeId: string, e: ThreeEvent<PointerEvent>) => void;
  onEmptyGroundPointerDown: (e: ThreeEvent<PointerEvent>) => void;
  onStartPortDrag: (nodeId: string, portId: string, clientX: number, clientY: number) => void;
  isWireDragging: boolean;
  alignmentGuides: AlignmentGuide[];
}

const TimelineClockDriver: React.FC = () => {
  const advanceTime = useWorkspaceStore((s) => s.advanceTime);
  // Run at priority -1 so the authoritative timeline clock advances strictly
  // before priority-0 node/connection useFrame renderers in the same frame.
  useFrame((_, delta) => {
    advanceTime(delta);
  }, -1);
  return null;
};

const SceneController: React.FC<SceneControllerProps> = ({
  containerRef,
  nodeObjects,
  isTransforming,
  setIsTransforming,
  cursorPoint,
  setCursorPoint,
  altHeld,
  marqueeTriggerRef,
  dropRaycasterRef,
  snapPortMatcherRef,
  onStartDirectDrag,
  onNodeRightDown,
  onEmptyGroundPointerDown,
  onStartPortDrag,
  isWireDragging,
  alignmentGuides,
}) => {
  const orbitRef = useRef<OrbitControlsImpl>(null);
  const multiPivotRef = useRef<THREE.Group>(null);
  const labelRegistryRef = useRef<Map<string, RegisteredLabelEntry>>(new Map());
  const [isLabelInteracting, setIsLabelInteracting] = useState(false);
  const { camera, gl, size } = useThree();

  const labelLayoutCtx = useMemo(
    () => ({
      registerLabel: (entry: RegisteredLabelEntry) => {
        labelRegistryRef.current.set(entry.key, entry);
      },
      unregisterLabel: (key: string) => {
        labelRegistryRef.current.delete(key);
      },
      setLabelInteracting: (interacting: boolean) => {
        setIsLabelInteracting(interacting);
      },
    }),
    []
  );

  useEffect(() => {
    registerActiveViewportProvider(() => ({
      camera,
      width: Math.max(1, size.width),
      height: Math.max(1, size.height),
    }));
    return () => registerActiveViewportProvider(null);
  }, [camera, size.width, size.height]);

  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const selectedNodeIds = useWorkspaceStore((s) => s.selectedNodeIds);
  const selectedConnectionId = useWorkspaceStore((s) => s.selectedConnectionId);
  const transformMode = useWorkspaceStore((s) => s.transformMode);
  const isSpaceHandActive = useWorkspaceStore((s) => s.isSpaceHandActive);
  const isEditingText = useWorkspaceStore((s) => s.isEditingText);
  const isPresenting = useWorkspaceStore((s) => s.isPresenting);
  const presentAutoOrbit = useWorkspaceStore((s) => s.presentAutoOrbit);
  const cameraMode = useWorkspaceStore((s) => s.cameraMode);
  const cameraPreset = useWorkspaceStore((s) => s.cameraPreset);
  const cameraTrigger = useWorkspaceStore((s) => s.cameraTrigger);
  const cameraCommand = useWorkspaceStore((s) => s.cameraCommand);
  const clearCameraCommand = useWorkspaceStore((s) => s.clearCameraCommand);
  const selectConnection = useWorkspaceStore((s) => s.selectConnection);
  const connectingFrom = useWorkspaceStore((s) => s.connectingFrom);
  const cancelConnecting = useWorkspaceStore((s) => s.cancelConnecting);
  const reconnectingEndpoint = useWorkspaceStore((s) => s.reconnectingEndpoint);
  const hoveredSnapTarget = useWorkspaceStore((s) => s.hoveredSnapTarget);
  const setHoveredSnapTarget = useWorkspaceStore((s) => s.setHoveredSnapTarget);
  const placeTextNode = useWorkspaceStore((s) => s.placeTextNode);
  const place2DTextNode = useWorkspaceStore((s) => s.place2DTextNode);
  const setSelectedNodes = useWorkspaceStore((s) => s.setSelectedNodes);
  const updateNode = useWorkspaceStore((s) => s.updateNode);
  const updateNodesBatch = useWorkspaceStore((s) => s.updateNodesBatch);
  const pushHistorySnapshot = useWorkspaceStore((s) => s.pushHistorySnapshot);
  const theme = useWorkspaceStore((s) => s.theme);

  const transitionPos = useRef<THREE.Vector3 | null>(null);
  const transitionTarget = useRef<THREE.Vector3 | null>(null);
  const lastHandledCmdNonceRef = useRef<number>(0);
  const lastHandledPresetKeyRef = useRef<string>(`${cameraPreset}:${cameraTrigger}`);
  const lastPathClickRef = useRef<{ x: number; y: number } | null>(null);
  const viewportHeightRef = useRef<number>(Math.max(200, size.height || 600));
  viewportHeightRef.current = Math.max(200, size.height || 600);
  const syncedModeRef = useRef<CameraMode>(cameraMode);
  const lastCamPoseRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    orthoZoom: number;
  }>({
    pos: new THREE.Vector3(11.2, 9.4, 11.2),
    target: new THREE.Vector3(0, 0, 0),
    orthoZoom: 42,
  });

  const isHandMode = isSpaceHandActive || transformMode === 'hand';

  // Preserve camera position, orbit target, and zoom ONLY across Persp <-> Ortho mode switches
  useLayoutEffect(() => {
    if (syncedModeRef.current === cameraMode) return;
    const cameraMatchesMode =
      (cameraMode === 'orthographic' && camera instanceof THREE.OrthographicCamera) ||
      (cameraMode === 'perspective' && camera instanceof THREE.PerspectiveCamera);
    if (!cameraMatchesMode) return;

    const prev = lastCamPoseRef.current;
    const target = prev.target.clone();
    const offset = prev.pos.clone().sub(target);
    if (offset.lengthSq() < 0.001) offset.set(11.2, 9.4, 11.2);
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(42) / 2);
    const vh = viewportHeightRef.current;

    if (camera instanceof THREE.OrthographicCamera) {
      const dist = Math.max(2, offset.length());
      const zoom = Math.max(10, Math.min(180, vh / (2 * dist * tanHalfFov)));
      camera.position.copy(prev.pos);
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    } else {
      const dist = Math.max(2, Math.min(75, vh / (2 * Math.max(10, prev.orthoZoom) * tanHalfFov)));
      camera.position.copy(target).add(offset.normalize().multiplyScalar(dist));
      camera.updateProjectionMatrix();
    }

    if (orbitRef.current) {
      orbitRef.current.target.copy(target);
      orbitRef.current.update();
    }

    syncedModeRef.current = cameraMode;
    lastCamPoseRef.current = {
      pos: camera.position.clone(),
      target,
      orthoZoom: camera instanceof THREE.OrthographicCamera ? camera.zoom : prev.orthoZoom,
    };
  }, [cameraMode, camera]);

  // Camera Preset Transitions (only run when preset or trigger genuinely changes)
  useEffect(() => {
    const key = `${cameraPreset}:${cameraTrigger}`;
    if (key === lastHandledPresetKeyRef.current) return;
    lastHandledPresetKeyRef.current = key;
    if (cameraPreset !== 'free') {
      const targetPos = PRESET_POSITIONS[cameraPreset];
      transitionPos.current = new THREE.Vector3(...targetPos);
      transitionTarget.current = new THREE.Vector3(0, 0.3, 0);
    }
  }, [cameraPreset, cameraTrigger]);

  // Camera Commands: one-time execution for Fit (Shift+1), Focus (Shift+2), Zoom In/Out, Reset
  useEffect(() => {
    if (!cameraCommand || !orbitRef.current) return;
    if (cameraCommand.nonce === lastHandledCmdNonceRef.current) return;
    lastHandledCmdNonceRef.current = cameraCommand.nonce;
    const cmd = cameraCommand.type;
    clearCameraCommand();

    const storeState = useWorkspaceStore.getState();
    const sceneNodes = storeState.getActiveScene().nodes;
    const selIds = storeState.selectedNodeIds;

    if (cmd === 'zoomIn' || cmd === 'zoomOut') {
      const factor = cmd === 'zoomIn' ? 0.8 : 1.25;
      if (camera instanceof THREE.OrthographicCamera) {
        camera.zoom = Math.max(10, Math.min(180, camera.zoom / factor));
        camera.updateProjectionMatrix();
      } else {
        const offset = camera.position.clone().sub(orbitRef.current.target);
        offset.multiplyScalar(factor);
        if (offset.length() >= 2 && offset.length() <= 75) {
          transitionPos.current = orbitRef.current.target.clone().add(offset);
          transitionTarget.current = orbitRef.current.target.clone();
        }
      }
      return;
    }

    if (cmd === 'reset') {
      transitionPos.current = new THREE.Vector3(...PRESET_POSITIONS.isometric);
      transitionTarget.current = new THREE.Vector3(0, 0.3, 0);
      return;
    }

    // Fit or Focus
    const targetNodes =
      cmd === 'focus' && selIds.length > 0
        ? sceneNodes.filter((n) => selIds.includes(n.id) && n.visible !== false)
        : sceneNodes.filter((n) => n.visible !== false);

    if (targetNodes.length === 0) {
      transitionPos.current = new THREE.Vector3(...PRESET_POSITIONS.isometric);
      transitionTarget.current = new THREE.Vector3(0, 0.3, 0);
      return;
    }

    const box = new THREE.Box3();
    targetNodes.forEach((n) => box.union(getNodeWorldBox(n)));
    const center = box.getCenter(new THREE.Vector3());
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(1.2, sphere.radius);

    const dir = camera.position.clone().sub(orbitRef.current.target);
    if (dir.lengthSq() < 0.01) dir.set(1, 0.8, 1);
    dir.normalize();

    const dist = Math.max(4, Math.min(42, radius * 2.75));
    transitionTarget.current = center.clone();
    transitionPos.current = center.clone().add(dir.multiplyScalar(dist));

    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = Math.max(16, Math.min(120, 220 / Math.max(1.5, radius)));
      camera.updateProjectionMatrix();
    }
  }, [cameraCommand, camera, clearCameraCommand]);

  // Register 2D Marquee Projection Callback
  useEffect(() => {
    marqueeTriggerRef.current = (rect: MarqueeRect, additive: boolean) => {
      const el = containerRef.current;
      if (!el) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      const hitIds: string[] = [];

      for (const node of activeScene.nodes) {
        if (node.visible === false || node.locked) continue;
        const box = getNodeWorldBox(node);
        const center = box.getCenter(new THREE.Vector3());
        const projected = center.project(camera);
        if (projected.z > 1) continue; // behind camera
        const sx = (projected.x * 0.5 + 0.5) * w;
        const sy = (-projected.y * 0.5 + 0.5) * h;

        const inside =
          sx >= rect.x &&
          sx <= rect.x + rect.w &&
          sy >= rect.y &&
          sy <= rect.y + rect.h;
        if (inside) {
          hitIds.push(node.id);
        }
      }

      if (additive) {
        const merged = Array.from(new Set([...selectedNodeIds, ...hitIds]));
        setSelectedNodes(merged);
      } else {
        setSelectedNodes(hitIds);
      }
    };
  }, [activeScene.nodes, camera, containerRef, marqueeTriggerRef, selectedNodeIds, setSelectedNodes]);

  // Register Horizontal Plane Raycaster for Drag-and-Drop (y=0) and Direct XZ Drag (y=startPoint.y)
  useEffect(() => {
    dropRaycasterRef.current = (clientX: number, clientY: number, planeY = 0): Vec3 | null => {
      const rect = gl.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
      const out = new THREE.Vector3();
      const hit = raycaster.ray.intersectPlane(plane, out);
      if (hit) {
        return [Number(out.x.toFixed(2)), Number(planeY.toFixed(2)), Number(out.z.toFixed(2))];
      }
      return null;
    };

    snapPortMatcherRef.current = (
      clientX: number,
      clientY: number,
      excludeNodeId: string,
      planeY = 0.4
    ) => {
      const rect = gl.domElement.getBoundingClientRect();
      const hit = dropRaycasterRef.current?.(clientX, clientY, planeY) ??
        dropRaycasterRef.current?.(clientX, clientY, 0) ??
        null;
      const sceneNodes = useWorkspaceStore.getState().getActiveScene().nodes;

      // Primary: project 3D candidate ports to screen space so elevated/rotated nodes snap reliably
      if (rect.width > 0 && rect.height > 0) {
        camera.updateMatrixWorld();
        const lx = clientX - rect.left;
        const ly = clientY - rect.top;
        let bestScreenMatch: ReturnType<typeof findNearestCandidatePort> = null;
        let bestScreenDist = 34;

        for (const n of sceneNodes) {
          if (n.visible === false || n.id === excludeNodeId) continue;
          for (const port of n.ports) {
            const wp = getPortWorldPosition(n, port.id);
            const proj = wp.clone().project(camera);
            if (proj.z < -1 || proj.z > 1) continue;
            const sx = (proj.x * 0.5 + 0.5) * rect.width;
            const sy = (-proj.y * 0.5 + 0.5) * rect.height;
            const sd = Math.hypot(sx - lx, sy - ly);
            if (sd <= bestScreenDist) {
              bestScreenDist = sd;
              bestScreenMatch = {
                nodeId: n.id,
                portId: port.id,
                worldPos: wp,
                distance: hit ? Math.hypot(wp.x - hit[0], wp.z - hit[2]) : sd,
              };
            }
          }
        }
        if (bestScreenMatch) {
          return { hit, match: bestScreenMatch };
        }
      }

      if (!hit) return { hit: null, match: null };
      const worldMatch = findNearestCandidatePort(
        sceneNodes,
        { x: hit[0], y: hit[1], z: hit[2] },
        excludeNodeId,
        0.95,
        { planarXZ: true }
      );
      return { hit, match: worldMatch };
    };
  }, [camera, dropRaycasterRef, gl.domElement, snapPortMatcherRef]);

  // Ctrl + Mouse Wheel smooth zoom toward cursor
  useEffect(() => {
    const dom = gl.domElement;
    const onWheel = (e: WheelEvent) => {
      // Any user wheel zoom cancels any running camera transition
      transitionPos.current = null;
      transitionTarget.current = null;
      if (!(e.ctrlKey || e.metaKey) || !orbitRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      const factor = e.deltaY > 0 ? 1.12 : 0.89;
      if (camera instanceof THREE.OrthographicCamera) {
        camera.zoom = Math.max(10, Math.min(180, camera.zoom / factor));
        camera.updateProjectionMatrix();
      } else {
        const offset = camera.position.clone().sub(orbitRef.current.target);
        const nextLen = Math.max(2, Math.min(75, offset.length() * factor));
        offset.setLength(nextLen);
        camera.position.copy(orbitRef.current.target.clone().add(offset));
        orbitRef.current.update();
      }
    };
    dom.addEventListener('wheel', onWheel, { passive: false });
    return () => dom.removeEventListener('wheel', onWheel);
  }, [camera, gl.domElement]);

  useFrame((_, delta) => {
    const cameraMatchesMode =
      (cameraMode === 'orthographic' && camera instanceof THREE.OrthographicCamera) ||
      (cameraMode === 'perspective' && camera instanceof THREE.PerspectiveCamera);
    if (syncedModeRef.current === cameraMode && cameraMatchesMode && orbitRef.current) {
      lastCamPoseRef.current = {
        pos: camera.position.clone(),
        target: orbitRef.current.target.clone(),
        orthoZoom: camera instanceof THREE.OrthographicCamera ? camera.zoom : lastCamPoseRef.current.orthoZoom,
      };
    }

    if (transitionPos.current && transitionTarget.current && orbitRef.current) {
      const k = Math.min(1, delta * 8);
      camera.position.lerp(transitionPos.current, k);
      orbitRef.current.target.lerp(transitionTarget.current, k);
      orbitRef.current.update();
      if (
        camera.position.distanceTo(transitionPos.current) < 0.04 &&
        orbitRef.current.target.distanceTo(transitionTarget.current) < 0.04
      ) {
        transitionPos.current = null;
        transitionTarget.current = null;
      }
    }

    // Live zoom scaling & screen-space overlap resolution across all active labels
    if (labelRegistryRef.current.size > 0 && size.width > 0 && size.height > 0) {
      camera.updateMatrixWorld();
      const vw = size.width;
      const vh = size.height;
      const isOrtho = camera instanceof THREE.OrthographicCamera;
      const orthoZoom = isOrtho ? camera.zoom : 42;

      const footprints = activeScene.nodes
        .filter((n) => n.visible !== false)
        .map((n) => getNodeScreenFootprint(n, camera, vw, vh))
        .filter((x): x is ScreenRect & { nodeId: string } => x !== null);

      const candidates: LabelLayoutCandidate[] = [];
      const scales: Record<string, number> = {};
      const entries = Array.from(labelRegistryRef.current.values());

      for (const entry of entries) {
        const el = entry.elRef.current;
        const screen = projectPointToScreen(entry.labelWorldPos, camera, vw, vh);
        if (!screen.visible) {
          if (el) {
            el.style.visibility = 'hidden';
            el.style.pointerEvents = 'none';
          }
          continue;
        }
        const dist = camera.position.distanceTo(
          new THREE.Vector3(entry.labelWorldPos[0], entry.labelWorldPos[1], entry.labelWorldPos[2])
        );
        const zoomScale = computeZoomLabelScale(dist, isOrtho, orthoZoom);
        scales[entry.key] = zoomScale;
        const est = estimateLabelSizePx(entry.text, entry.style, zoomScale);
        candidates.push({
          key: entry.key,
          kind: entry.kind,
          nodeId: entry.nodeId,
          screenX: screen.x,
          screenY: screen.y,
          width: est.width,
          height: est.height,
          selected: entry.selected,
          hovered: entry.hovered,
          editing: entry.editing,
          manuallyPositioned: entry.manuallyPositioned,
          zoomScale,
        });
      }

      const resolved = resolveFixedAnchorLabelVisibility(candidates, footprints);
      for (const entry of entries) {
        const el = entry.elRef.current;
        if (!el) continue;
        const res = resolved[entry.key];
        const scale = scales[entry.key];
        if (!res || scale === undefined) continue;
        el.style.transform = `scale(${scale.toFixed(3)})`;
        el.style.visibility = res.hiddenByCrowding ? 'hidden' : 'visible';
        el.style.pointerEvents = res.hiddenByCrowding ? 'none' : 'auto';
      }
    }
  });

  // Selected Nodes & Multi-Selection Pivot Setup
  const selectedNodes = useMemo(
    () => activeScene.nodes.filter((n) => selectedNodeIds.includes(n.id) && n.visible !== false),
    [activeScene.nodes, selectedNodeIds]
  );
  const anySelectedLocked = selectedNodes.some((n) => n.locked);
  const singleSelectedId = selectedNodes.length === 1 ? selectedNodes[0].id : null;
  const singleSelectedIdRef = useRef<string | null>(singleSelectedId);
  singleSelectedIdRef.current = singleSelectedId;
  const [singleSelectedObj, setSingleSelectedObj] = useState<THREE.Group | null>(null);

  const handleRegisterNodeObject = useCallback(
    (id: string, obj: THREE.Group | null) => {
      if (obj) {
        nodeObjects.current[id] = obj;
      } else {
        delete nodeObjects.current[id];
      }
      if (id === singleSelectedIdRef.current) {
        setSingleSelectedObj((prev) => (prev === obj ? prev : obj));
      }
    },
    [nodeObjects]
  );

  useLayoutEffect(() => {
    const nextObj = singleSelectedId ? nodeObjects.current[singleSelectedId] ?? null : null;
    setSingleSelectedObj((prev) => (prev === nextObj ? prev : nextObj));
  }, [singleSelectedId, nodeObjects]);

  const gizmoMode: 'translate' | 'rotate' | 'scale' | null =
    transformMode === 'translate' || transformMode === 'rotate' || transformMode === 'scale'
      ? transformMode
      : transformMode === 'universal'
      ? 'translate'
      : null;

  // Keep multiPivotRef centered at centroid of multi-selection
  const multiCentroid = useMemo(() => {
    if (selectedNodes.length <= 1) return new THREE.Vector3();
    const c = new THREE.Vector3();
    selectedNodes.forEach((n) => c.add(new THREE.Vector3(...n.position)));
    c.divideScalar(selectedNodes.length);
    return c;
  }, [selectedNodes]);

  useEffect(() => {
    if (multiPivotRef.current && selectedNodes.length > 1 && !isTransforming) {
      multiPivotRef.current.position.copy(multiCentroid);
      multiPivotRef.current.rotation.set(0, 0, 0);
      multiPivotRef.current.scale.set(1, 1, 1);
    }
  }, [multiCentroid, selectedNodes.length, isTransforming]);

  const multiStartSnapshot = useRef<{
    pivotPos: THREE.Vector3;
    nodes: Array<{ id: string; position: THREE.Vector3; rotation: THREE.Euler; scale: THREE.Vector3 }>;
  } | null>(null);

  const handleMultiTransformChange = () => {
    if (!multiPivotRef.current || !multiStartSnapshot.current) return;
    const pivot = multiPivotRef.current;
    const snap = multiStartSnapshot.current;
    const deltaPos = pivot.position.clone().sub(snap.pivotPos);
    const deltaQuat = pivot.quaternion.clone();
    const deltaScale = pivot.scale.clone();

    snap.nodes.forEach((sn) => {
      const obj = nodeObjects.current[sn.id];
      if (!obj) return;
      const rel = sn.position.clone().sub(snap.pivotPos);
      rel.multiply(deltaScale).applyQuaternion(deltaQuat);
      obj.position.copy(snap.pivotPos).add(deltaPos).add(rel);
      obj.position.y = Math.max(0, obj.position.y);

      const q = deltaQuat.clone().multiply(new THREE.Quaternion().setFromEuler(sn.rotation));
      obj.rotation.setFromQuaternion(q);

      obj.scale.set(
        Math.max(0.2, sn.scale.x * deltaScale.x),
        Math.max(0.2, sn.scale.y * deltaScale.y),
        Math.max(0.2, sn.scale.z * deltaScale.z)
      );
    });
  };

  const liveWirePreview = useMemo(() => {
    if (connectingFrom) {
      const node = activeScene.nodes.find((n) => n.id === connectingFrom.nodeId);
      if (!node) return null;
      const snapNode = hoveredSnapTarget
        ? activeScene.nodes.find((n) => n.id === hoveredSnapTarget.nodeId)
        : null;
      return {
        fixedPos: getPortWorldPosition(node, connectingFrom.portId),
        endPos:
          snapNode && hoveredSnapTarget
            ? getPortWorldPosition(snapNode, hoveredSnapTarget.portId)
            : cursorPoint,
        pointTowardFixed: false,
        snapped: Boolean(snapNode && hoveredSnapTarget),
      };
    }
    if (reconnectingEndpoint) {
      const fixedNode = activeScene.nodes.find((n) => n.id === reconnectingEndpoint.fixedNodeId);
      if (!fixedNode) return null;
      const snapNode = hoveredSnapTarget
        ? activeScene.nodes.find((n) => n.id === hoveredSnapTarget.nodeId)
        : null;
      return {
        fixedPos: getPortWorldPosition(fixedNode, reconnectingEndpoint.fixedPortId),
        endPos:
          snapNode && hoveredSnapTarget
            ? getPortWorldPosition(snapNode, hoveredSnapTarget.portId)
            : cursorPoint,
        pointTowardFixed: reconnectingEndpoint.endpoint === 'source',
        snapped: Boolean(snapNode && hoveredSnapTarget),
      };
    }
    return null;
  }, [activeScene.nodes, connectingFrom, reconnectingEndpoint, hoveredSnapTarget, cursorPoint]);

  const handleGroundPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (connectingFrom && !isWireDragging) {
      const { match } =
        snapPortMatcherRef.current?.(e.clientX, e.clientY, connectingFrom.nodeId, 0.4) ?? {
          match: null,
        };
      if (match) {
        setHoveredSnapTarget({ nodeId: match.nodeId, portId: match.portId });
        setCursorPoint(match.worldPos.clone());
      } else {
        setHoveredSnapTarget(null);
        setCursorPoint(e.point.clone());
      }
    }
  };

  const handleGroundPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (isHandMode) return;
    if ((transformMode === 'text' || transformMode === 'text_2d') && e.button === 0) {
      e.stopPropagation();
      const pt: Vec3 = [e.point.x, Math.max(0, e.point.y), e.point.z];
      const opts = { bypassSnap: e.altKey || altHeld };
      if (transformMode === 'text_2d') place2DTextNode(pt, opts);
      else placeTextNode(pt, opts);
      return;
    }
    if (connectingFrom && e.button === 0) {
      cancelConnecting();
      return;
    }
    onEmptyGroundPointerDown(e);
  };

  const gridCellColor = theme === 'dark' ? '#2c2824' : '#e2d7c7';
  const gridSectionColor = theme === 'dark' ? '#494158' : '#cabca8';
  const snapActive = activeScene.snapToGrid && !altHeld;

  const orbitMouseButtons = useMemo(() => {
    if (isPresenting) {
      return {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    }
    if (isHandMode) {
      return {
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    }
    if (altHeld && !isTransforming) {
      return {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    }
    return {
      LEFT: undefined as unknown as THREE.MOUSE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
  }, [isPresenting, isHandMode, altHeld, isTransforming]);

  const gizmoTargetObj =
    selectedNodes.length === 1
      ? singleSelectedObj
      : selectedNodes.length > 1
      ? multiPivotRef.current
      : null;

  return (
    <LabelLayoutContext.Provider value={labelLayoutCtx}>
      <TimelineClockDriver />
      {cameraMode === 'perspective' ? (
        <PerspectiveCamera makeDefault position={[11.2, 9.4, 11.2]} fov={42} near={0.1} far={250} />
      ) : (
        <OrthographicCamera makeDefault position={[12, 10, 12]} zoom={42} near={-100} far={250} />
      )}

      <OrbitControls
        ref={orbitRef}
        makeDefault
        enabled={!isTransforming && !isEditingText && !isLabelInteracting && !isWireDragging}
        enableDamping
        dampingFactor={0.08}
        autoRotate={isPresenting && presentAutoOrbit}
        autoRotateSpeed={0.85}
        zoomToCursor
        mouseButtons={orbitMouseButtons}
        maxPolarAngle={Math.PI / 2 - 0.03}
        minDistance={2}
        maxDistance={75}
        onStart={() => {
          transitionPos.current = null;
          transitionTarget.current = null;
        }}
      />

      {/* Clean Studio Lighting */}
      <ambientLight intensity={theme === 'dark' ? 0.62 : 0.88} />
      <directionalLight
        position={[10, 16, 10]}
        intensity={theme === 'dark' ? 1.35 : 1.15}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-near={1}
        shadow-camera-far={45}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={15}
        shadow-camera-bottom={-15}
      />
      <directionalLight
        position={[-10, 8, -8]}
        intensity={theme === 'dark' ? 0.45 : 0.35}
        color="#c4b5fd"
      />

      {/* Infinite-feeling 3D Engineering Grid */}
      {activeScene.showGrid && (
        <Grid
          position={[0, 0, 0]}
          args={[80, 80]}
          cellSize={activeScene.gridSize}
          cellThickness={0.65}
          cellColor={gridCellColor}
          sectionSize={activeScene.gridSize * 5}
          sectionThickness={1.2}
          sectionColor={gridSectionColor}
          fadeDistance={42}
          fadeStrength={1.3}
          infiniteGrid
        />
      )}

      {/* Subtle Axis Origin Guides (hidden during Present View) */}
      {!isPresenting && (
        <group position={[0, 0.005, 0]}>
          <Line points={[[-3, 0, 0], [3, 0, 0]]} color="#ef4444" lineWidth={1} transparent opacity={0.35} />
          <Line points={[[0, 0, -3], [0, 0, 3]]} color="#3b82f6" lineWidth={1} transparent opacity={0.35} />
        </group>
      )}

      {/* Live Alignment Guides during drag */}
      {alignmentGuides.map((g, idx) => (
        <Line
          key={idx}
          points={g.points}
          color="#c084fc"
          lineWidth={1.6}
          dashed
          dashSize={0.22}
          gapSize={0.1}
        />
      ))}

      {/* Invisible Ground Raycast Plane */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.005, 0]}
        receiveShadow
        onPointerMove={handleGroundPointerMove}
        onPointerDown={handleGroundPointerDown}
      >
        <planeGeometry args={[240, 240]} />
        <shadowMaterial transparent opacity={theme === 'dark' ? 0.28 : 0.1} />
      </mesh>

      {/* Render Scene Nodes */}
      {activeScene.nodes.map((node) => (
        <Node3DRenderer
          key={node.id}
          node={node}
          isSelected={!isPresenting && selectedNodeIds.includes(node.id)}
          showLabels={activeScene.showLabels}
          onRegisterObject={handleRegisterNodeObject}
          onStartDirectDrag={onStartDirectDrag}
          onNodeRightDown={onNodeRightDown}
          onStartPortDrag={onStartPortDrag}
          onHoverConnectionPoint={(pt) => {
            if (connectingFrom || reconnectingEndpoint) setCursorPoint(pt);
          }}
        />
      ))}

      {/* Multi-selection virtual pivot */}
      <group ref={multiPivotRef} />

      {/* Figma-Style 3D Bounding Box Resize & Rotation Handles */}
      {!isPresenting && (
        <SelectionBoundsOverlay
          selectedNodes={selectedNodes}
          onHandleDragChange={setIsTransforming}
        />
      )}

      {/* Render Connections */}
      {activeScene.connections.map((conn) => {
        const src = activeScene.nodes.find((n) => n.id === conn.sourceId);
        const dst = activeScene.nodes.find((n) => n.id === conn.targetId);
        if (src?.visible === false || dst?.visible === false) return null;
        return (
          <Connection3DRenderer
            key={conn.id}
            connection={conn}
            nodes={activeScene.nodes}
            isSelected={!isPresenting && selectedConnectionId === conn.id}
            showLabels={activeScene.showLabels}
            defaultTitleSize={activeScene.defaultPathTitleSize ?? 12}
            onSelectPathHit={(e, fallbackId) => {
              const hitConnIds: string[] = [];
              for (const hit of e.intersections ?? []) {
                const cid = hit.object.userData?.connectionId as string | undefined;
                if (cid && !hitConnIds.includes(cid)) {
                  hitConnIds.push(cid);
                }
              }
              if (hitConnIds.length === 0) hitConnIds.push(fallbackId);

              const sameSpot =
                lastPathClickRef.current !== null &&
                Math.hypot(
                  e.clientX - lastPathClickRef.current.x,
                  e.clientY - lastPathClickRef.current.y
                ) <= 6;

              let chosenId = hitConnIds[0];
              if (sameSpot && hitConnIds.length > 1 && selectedConnectionId) {
                const idx = hitConnIds.indexOf(selectedConnectionId);
                if (idx >= 0) {
                  chosenId = hitConnIds[(idx + 1) % hitConnIds.length];
                }
              }
              lastPathClickRef.current = { x: e.clientX, y: e.clientY };
              selectConnection(chosenId);
            }}
          />
        );
      })}

      {/* Live Connection Rubber-Band Preview */}
      {liveWirePreview &&
        liveWirePreview.endPos &&
        (() => {
          const a = liveWirePreview.fixedPos;
          const b = liveWirePreview.endPos;
          const mid = new THREE.Vector3(
            (a.x + b.x) / 2,
            Math.max(a.y, b.y) + 0.85,
            (a.z + b.z) / 2
          );
          const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
          const wirePts = curve.getPoints(24);
          const tipT = liveWirePreview.pointTowardFixed ? 0.06 : 0.94;
          const tipPos = curve.getPointAt(tipT);
          const tangent = curve.getTangentAt(tipT);
          if (liveWirePreview.pointTowardFixed) tangent.negate();
          const arrowQuat = new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            tangent.lengthSq() > 1e-6 ? tangent.normalize() : new THREE.Vector3(0, 1, 0)
          );
          const wireColor = liveWirePreview.snapped ? '#4ade80' : '#c084fc';
          return (
            <group>
              <Line
                points={wirePts}
                color={wireColor}
                lineWidth={liveWirePreview.snapped ? 3.2 : 2.5}
                dashed={!liveWirePreview.snapped}
                dashSize={0.22}
                gapSize={0.12}
              />
              <mesh position={tipPos} quaternion={arrowQuat}>
                <coneGeometry args={[0.1, 0.24, 12]} />
                <meshStandardMaterial color={wireColor} emissive={wireColor} emissiveIntensity={1.5} />
              </mesh>
              {liveWirePreview.snapped && (
                <mesh position={b} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.24, 0.032, 10, 28]} />
                  <meshStandardMaterial color="#4ade80" emissive="#4ade80" emissiveIntensity={1.8} />
                </mesh>
              )}
            </group>
          );
        })()}

      {/* Interactive 3D XYZ Transform Gizmo (Single or Multi-Selection) */}
      {!isPresenting && gizmoTargetObj && gizmoMode && !anySelectedLocked && (
        <TransformControls
          object={gizmoTargetObj}
          mode={gizmoMode}
          size={0.78}
          translationSnap={snapActive ? activeScene.gridSize * 0.5 : null}
          rotationSnap={snapActive ? Math.PI / 12 : null}
          scaleSnap={snapActive ? 0.1 : null}
          onMouseDown={() => {
            setIsTransforming(true);
            pushHistorySnapshot();
            if (selectedNodes.length > 1 && multiPivotRef.current) {
              multiStartSnapshot.current = {
                pivotPos: multiPivotRef.current.position.clone(),
                nodes: selectedNodes.map((n) => ({
                  id: n.id,
                  position: new THREE.Vector3(...n.position),
                  rotation: new THREE.Euler(...n.rotation),
                  scale: new THREE.Vector3(...n.scale),
                })),
              };
            }
          }}
          onObjectChange={() => {
            if (selectedNodes.length > 1) {
              handleMultiTransformChange();
            }
          }}
          onMouseUp={() => {
            setIsTransforming(false);
            if (selectedNodes.length === 1 && singleSelectedId && singleSelectedObj) {
              updateNode(
                singleSelectedId,
                {
                  position: [
                    Number(singleSelectedObj.position.x.toFixed(2)),
                    Number(Math.max(0, singleSelectedObj.position.y).toFixed(2)),
                    Number(singleSelectedObj.position.z.toFixed(2)),
                  ],
                  rotation: [
                    Number(singleSelectedObj.rotation.x.toFixed(3)),
                    Number(singleSelectedObj.rotation.y.toFixed(3)),
                    Number(singleSelectedObj.rotation.z.toFixed(3)),
                  ],
                  scale: [
                    Number(Math.max(0.2, singleSelectedObj.scale.x).toFixed(2)),
                    Number(Math.max(0.2, singleSelectedObj.scale.y).toFixed(2)),
                    Number(Math.max(0.2, singleSelectedObj.scale.z).toFixed(2)),
                  ],
                },
                false
              );
            } else if (selectedNodes.length > 1) {
              const updates = selectedNodes
                .map((n) => {
                  const obj = nodeObjects.current[n.id];
                  if (!obj) return null;
                  return {
                    id: n.id,
                    patch: {
                      position: [
                        Number(obj.position.x.toFixed(2)),
                        Number(Math.max(0, obj.position.y).toFixed(2)),
                        Number(obj.position.z.toFixed(2)),
                      ] as Vec3,
                      rotation: [
                        Number(obj.rotation.x.toFixed(3)),
                        Number(obj.rotation.y.toFixed(3)),
                        Number(obj.rotation.z.toFixed(3)),
                      ] as Vec3,
                      scale: [
                        Number(Math.max(0.2, obj.scale.x).toFixed(2)),
                        Number(Math.max(0.2, obj.scale.y).toFixed(2)),
                        Number(Math.max(0.2, obj.scale.z).toFixed(2)),
                      ] as Vec3,
                    },
                  };
                })
                .filter(Boolean) as Array<{ id: string; patch: Partial<SceneNode> }>;
              updateNodesBatch(updates, false);
              multiStartSnapshot.current = null;
            }
          }}
        />
      )}
    </LabelLayoutContext.Provider>
  );
};

export const SceneCanvas: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const nodeObjects = useRef<Record<string, THREE.Group | null>>({});
  const marqueeTriggerRef = useRef<((rect: MarqueeRect, additive: boolean) => void) | null>(null);
  const dropRaycasterRef = useRef<((clientX: number, clientY: number, planeY?: number) => Vec3 | null) | null>(null);
  const snapPortMatcherRef = useRef<
    ((clientX: number, clientY: number, excludeNodeId: string, planeY?: number) => {
      hit: Vec3 | null;
      match: ReturnType<typeof findNearestCandidatePort>;
    }) | null
  >(null);

  const [isTransforming, setIsTransforming] = useState(false);
  const [cursorPoint, setCursorPoint] = useState<THREE.Vector3 | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [altHeld, setAltHeld] = useState(false);
  const [isPanningDrag, setIsPanningDrag] = useState(false);
  const [marqueeBox, setMarqueeBox] = useState<MarqueeRect | null>(null);
  const [alignmentGuides, setAlignmentGuides] = useState<AlignmentGuide[]>([]);

  const addNode = useWorkspaceStore((s) => s.addNode);
  const loadAuthFlowTemplate = useWorkspaceStore((s) => s.loadAuthFlowTemplate);
  const activeProject = useWorkspaceStore((s) => s.getActiveProject());
  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const transformMode = useWorkspaceStore((s) => s.transformMode);
  const isSpaceHandActive = useWorkspaceStore((s) => s.isSpaceHandActive);
  const isPresenting = useWorkspaceStore((s) => s.isPresenting);
  const connectingFrom = useWorkspaceStore((s) => s.connectingFrom);
  const cancelConnecting = useWorkspaceStore((s) => s.cancelConnecting);
  const completeConnection = useWorkspaceStore((s) => s.completeConnection);
  const reconnectingEndpoint = useWorkspaceStore((s) => s.reconnectingEndpoint);
  const cancelReconnectingEndpoint = useWorkspaceStore((s) => s.cancelReconnectingEndpoint);
  const completeReconnectingEndpoint = useWorkspaceStore((s) => s.completeReconnectingEndpoint);
  const setHoveredSnapTarget = useWorkspaceStore((s) => s.setHoveredSnapTarget);
  const [isPortDragging, setIsPortDragging] = useState(false);
  const clearSelection = useWorkspaceStore((s) => s.clearSelection);
  const updateNodesBatch = useWorkspaceStore((s) => s.updateNodesBatch);
  const pushHistorySnapshot = useWorkspaceStore((s) => s.pushHistorySnapshot);
  const setContextMenu = useWorkspaceStore((s) => s.setContextMenu);
  const selectNode = useWorkspaceStore((s) => s.selectNode);
  const setCanvasTransformMode = useWorkspaceStore((s) => s.setTransformMode);

  const isHandMode = isSpaceHandActive || transformMode === 'hand';

  // Track Alt modifier for snap-bypass and Alt+Orbit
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

  const handleStartPortDrag = useCallback(
    (sourceNodeId: string, sourcePortId: string, startX: number, startY: number) => {
      const scene0 = useWorkspaceStore.getState().getActiveScene();
      const srcNode = scene0.nodes.find((n) => n.id === sourceNodeId);
      const planeY = srcNode ? Math.max(0.25, getPortWorldPosition(srcNode, sourcePortId).y) : 0.4;
      if (srcNode) {
        setCursorPoint(getPortWorldPosition(srcNode, sourcePortId));
      }
      setIsPortDragging(true);
      let maxMoved = 0;

      const resolveMatch = (clientX: number, clientY: number) => {
        if (snapPortMatcherRef.current) {
          return snapPortMatcherRef.current(clientX, clientY, sourceNodeId, planeY);
        }
        const hit =
          dropRaycasterRef.current?.(clientX, clientY, planeY) ??
          dropRaycasterRef.current?.(clientX, clientY, 0);
        if (!hit) return { hit: null, match: null };
        const st = useWorkspaceStore.getState();
        const match = findNearestCandidatePort(
          st.getActiveScene().nodes,
          { x: hit[0], y: hit[1], z: hit[2] },
          sourceNodeId,
          0.95,
          { planarXZ: true }
        );
        return { hit, match };
      };

      const onMove = (ev: PointerEvent) => {
        maxMoved = Math.max(maxMoved, Math.hypot(ev.clientX - startX, ev.clientY - startY));
        if (maxMoved <= 6) return;
        const { hit, match } = resolveMatch(ev.clientX, ev.clientY);
        if (match) {
          setHoveredSnapTarget({ nodeId: match.nodeId, portId: match.portId });
          setCursorPoint(match.worldPos.clone());
        } else {
          setHoveredSnapTarget(null);
          if (hit) setCursorPoint(new THREE.Vector3(hit[0], hit[1], hit[2]));
        }
      };

      const cleanup = () => {
        setIsPortDragging(false);
        document.body.style.cursor = 'auto';
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      };

      const onUp = (ev: PointerEvent) => {
        cleanup();
        if (maxMoved > 6) {
          const { match } = resolveMatch(ev.clientX, ev.clientY);
          const fallbackSnap = useWorkspaceStore.getState().hoveredSnapTarget;
          const target = match ?? fallbackSnap;
          if (target) {
            completeConnection(target.nodeId, target.portId);
          } else {
            cancelConnecting();
          }
          setCursorPoint(null);
        }
      };

      const onCancel = () => {
        cleanup();
        cancelConnecting();
        setCursorPoint(null);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    },
    [cancelConnecting, completeConnection, setHoveredSnapTarget]
  );

  useEffect(() => {
    if (!reconnectingEndpoint) return;
    const st0 = useWorkspaceStore.getState();
    const scene0 = st0.getActiveScene();
    const conn0 = scene0.connections.find((c) => c.id === reconnectingEndpoint.connectionId);
    let planeY = 0.4;
    if (conn0) {
      const movingNodeId =
        reconnectingEndpoint.endpoint === 'source' ? conn0.sourceId : conn0.targetId;
      const movingPortId =
        reconnectingEndpoint.endpoint === 'source' ? conn0.sourcePortId : conn0.targetPortId;
      const movingNode = scene0.nodes.find((n) => n.id === movingNodeId);
      if (movingNode) {
        const startWorld = getPortWorldPosition(movingNode, movingPortId);
        planeY = Math.max(0.25, startWorld.y);
        setCursorPoint(startWorld);
      }
    }

    document.body.style.cursor = 'grabbing';
    let firstMovePos: { x: number; y: number } | null = null;

    const resolveSnap = (clientX: number, clientY: number) => {
      if (snapPortMatcherRef.current) {
        return snapPortMatcherRef.current(
          clientX,
          clientY,
          reconnectingEndpoint.fixedNodeId,
          planeY
        );
      }
      const hit =
        dropRaycasterRef.current?.(clientX, clientY, planeY) ??
        dropRaycasterRef.current?.(clientX, clientY, 0);
      if (!hit) return { hit: null, match: null };
      const st = useWorkspaceStore.getState();
      const match = findNearestCandidatePort(
        st.getActiveScene().nodes,
        { x: hit[0], y: hit[1], z: hit[2] },
        reconnectingEndpoint.fixedNodeId,
        0.95,
        { planarXZ: true }
      );
      return { hit, match };
    };

    const onMove = (ev: PointerEvent) => {
      if (!firstMovePos) {
        firstMovePos = { x: ev.clientX, y: ev.clientY };
      }
      const { hit, match } = resolveSnap(ev.clientX, ev.clientY);
      if (match) {
        setHoveredSnapTarget({ nodeId: match.nodeId, portId: match.portId });
        setCursorPoint(match.worldPos.clone());
      } else {
        setHoveredSnapTarget(null);
        if (hit) setCursorPoint(new THREE.Vector3(hit[0], hit[1], hit[2]));
      }
    };

    const onUp = (ev: PointerEvent) => {
      document.body.style.cursor = 'auto';
      const { match } = resolveSnap(ev.clientX, ev.clientY);
      const fallback = useWorkspaceStore.getState().hoveredSnapTarget;
      const target = match ?? fallback;
      if (target && firstMovePos !== null) {
        completeReconnectingEndpoint(target.nodeId, target.portId);
      } else {
        cancelReconnectingEndpoint();
      }
      setCursorPoint(null);
    };

    const onCancel = () => {
      document.body.style.cursor = 'auto';
      cancelReconnectingEndpoint();
      setCursorPoint(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      document.body.style.cursor = 'auto';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [
    reconnectingEndpoint,
    cancelReconnectingEndpoint,
    completeReconnectingEndpoint,
    setHoveredSnapTarget,
  ]);

  // Right-click tracking so Orbit drag (>5px) does NOT trigger context menu
  const rightDownRef = useRef<{ x: number; y: number; nodeId?: string } | null>(null);

  const handleNodeRightDown = useCallback((nodeId: string, e: ThreeEvent<PointerEvent>) => {
    if (useWorkspaceStore.getState().isPresenting) return;
    rightDownRef.current = { x: e.clientX, y: e.clientY, nodeId };
  }, []);

  const handleContainerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (useWorkspaceStore.getState().isPresenting) return;
    setContextMenu(null);
    if (isHandMode && e.button === 0) {
      setIsPanningDrag(true);
    }
    if (e.button === 2 && !rightDownRef.current) {
      rightDownRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handleContainerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsPanningDrag(false);
    if (useWorkspaceStore.getState().isPresenting) {
      rightDownRef.current = null;
      return;
    }
    if (e.button === 2 && rightDownRef.current) {
      const dist = Math.hypot(e.clientX - rightDownRef.current.x, e.clientY - rightDownRef.current.y);
      const targetNodeId = rightDownRef.current.nodeId;
      rightDownRef.current = null;
      if (dist < 5) {
        if (targetNodeId) {
          const state = useWorkspaceStore.getState();
          if (!state.selectedNodeIds.includes(targetNodeId)) {
            selectNode(targetNodeId, false);
          }
          setContextMenu({
            x: e.clientX,
            y: e.clientY,
            targetKind: 'node',
            targetId: targetNodeId,
          });
        } else {
          setContextMenu({
            x: e.clientX,
            y: e.clientY,
            targetKind: 'canvas',
          });
        }
      }
    }
  };

  // Empty Ground PointerDown -> Marquee selection or Deselect
  const handleEmptyGroundPointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (useWorkspaceStore.getState().isPresenting || useWorkspaceStore.getState().isEditingText) return;
      if (e.button !== 0 || isHandMode || altHeld || isTransforming) return;
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const startX = e.clientX - rect.left;
      const startY = e.clientY - rect.top;
      const additive = e.shiftKey;
      let dragging = false;

      const onMove = (ev: PointerEvent) => {
        const curX = ev.clientX - rect.left;
        const curY = ev.clientY - rect.top;
        if (!dragging && Math.hypot(curX - startX, curY - startY) > 5) {
          dragging = true;
        }
        if (dragging) {
          setMarqueeBox({
            x: Math.min(startX, curX),
            y: Math.min(startY, curY),
            w: Math.abs(curX - startX),
            h: Math.abs(curY - startY),
          });
        }
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        if (dragging) {
          const curX = ev.clientX - rect.left;
          const curY = ev.clientY - rect.top;
          const finalRect: MarqueeRect = {
            x: Math.min(startX, curX),
            y: Math.min(startY, curY),
            w: Math.abs(curX - startX),
            h: Math.abs(curY - startY),
          };
          setMarqueeBox(null);
          marqueeTriggerRef.current?.(finalRect, additive);
        } else if (!additive) {
          clearSelection();
        }
      };

      const onCancel = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        setMarqueeBox(null);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    },
    [altHeld, clearSelection, isHandMode, isTransforming]
  );

  // Direct XZ Node Dragging in Select Mode with Grid Snap + Alignment Guides
  const handleStartDirectDrag = useCallback(
    (primaryNodeId: string, e: ThreeEvent<PointerEvent>) => {
      if (useWorkspaceStore.getState().isPresenting || useWorkspaceStore.getState().isEditingText) return;
      const startScreen = { x: e.clientX, y: e.clientY };
      const startPoint = e.point.clone();
      let started = false;

      const initialState = useWorkspaceStore.getState();
      const scene = initialState.getActiveScene();
      const dragIds = initialState.selectedNodeIds.includes(primaryNodeId)
        ? initialState.selectedNodeIds
        : [primaryNodeId];
      const draggedNodes = scene.nodes.filter((n) => dragIds.includes(n.id) && !n.locked);
      if (draggedNodes.length === 0) return;

      const primaryOrig = draggedNodes.find((n) => n.id === primaryNodeId) ?? draggedNodes[0];
      const otherNodes = scene.nodes.filter(
        (n) => !dragIds.includes(n.id) && n.visible !== false
      );
      const origPositions = new Map(draggedNodes.map((n) => [n.id, [...n.position] as Vec3]));

      const onMove = (ev: PointerEvent) => {
        if (!started && Math.hypot(ev.clientX - startScreen.x, ev.clientY - startScreen.y) < 4) {
          return;
        }
        if (!started) {
          started = true;
          setIsTransforming(true);
          pushHistorySnapshot();
        }
        const hit = dropRaycasterRef.current?.(ev.clientX, ev.clientY, startPoint.y);
        if (!hit) return;

        let dx = hit[0] - startPoint.x;
        let dz = hit[2] - startPoint.z;

        const targetPrimaryX = primaryOrig.position[0] + dx;
        const targetPrimaryZ = primaryOrig.position[2] + dz;

        let snappedX = targetPrimaryX;
        let snappedZ = targetPrimaryZ;
        const snapEnabled = scene.snapToGrid && !ev.altKey;
        if (snapEnabled) {
          const step = scene.gridSize * 0.5;
          snappedX = Math.round(targetPrimaryX / step) * step;
          snappedZ = Math.round(targetPrimaryZ / step) * step;
        }

        // Figma-style Alignment Guides (snap within 0.22m to nearby nodes' X or Z)
        const guides: AlignmentGuide[] = [];
        if (!ev.altKey) {
          let bestXMatch: SceneNode | null = null;
          let bestXDist = 0.22;
          let bestZMatch: SceneNode | null = null;
          let bestZDist = 0.22;

          for (const other of otherNodes) {
            const distX = Math.abs(other.position[0] - snappedX);
            if (distX < bestXDist) {
              bestXDist = distX;
              bestXMatch = other;
            }
            const distZ = Math.abs(other.position[2] - snappedZ);
            if (distZ < bestZDist) {
              bestZDist = distZ;
              bestZMatch = other;
            }
          }

          if (bestXMatch) {
            snappedX = bestXMatch.position[0];
            guides.push({
              points: [
                [snappedX, 0.03, Math.min(snappedZ, bestXMatch.position[2]) - 1],
                [snappedX, 0.03, Math.max(snappedZ, bestXMatch.position[2]) + 1],
              ],
            });
          }
          if (bestZMatch) {
            snappedZ = bestZMatch.position[2];
            guides.push({
              points: [
                [Math.min(snappedX, bestZMatch.position[0]) - 1, 0.03, snappedZ],
                [Math.max(snappedX, bestZMatch.position[0]) + 1, 0.03, snappedZ],
              ],
            });
          }
        }
        setAlignmentGuides(guides);

        dx = snappedX - primaryOrig.position[0];
        dz = snappedZ - primaryOrig.position[2];

        const updates = draggedNodes.map((dn) => {
          const orig = origPositions.get(dn.id)!;
          return {
            id: dn.id,
            patch: {
              position: [
                Number((orig[0] + dx).toFixed(2)),
                orig[1],
                Number((orig[2] + dz).toFixed(2)),
              ] as Vec3,
            },
          };
        });
        updateNodesBatch(updates, false);
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setIsTransforming(false);
        setAlignmentGuides([]);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [pushHistorySnapshot, updateNodesBatch]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragOver(false);
      const raw = e.dataTransfer.getData('application/nexus-component');
      if (!raw || !containerRef.current) return;

      try {
        const payload = JSON.parse(raw) as {
          type: ComponentType;
          templateId?: string;
        };
        const dropPos: Vec3 =
          dropRaycasterRef.current?.(e.clientX, e.clientY, 0) ?? [0, 0, 0];

        const tpl: ComponentTemplate | undefined = payload.templateId
          ? activeProject.componentTemplates.find((t) => t.id === payload.templateId)
          : undefined;
        addNode(payload.type, dropPos, tpl);
      } catch {
        // Ignore invalid drop data
      }
    },
    [activeProject.componentTemplates, addNode]
  );

  const cursorStyle = isPresenting
    ? 'grab'
    : reconnectingEndpoint || isPortDragging
    ? 'grabbing'
    : isHandMode
    ? isPanningDrag
      ? 'grabbing'
      : 'grab'
    : transformMode === 'text' || transformMode === 'text_2d'
    ? 'text'
    : transformMode === 'connect'
    ? 'crosshair'
    : 'default';

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => {
        if (isPresenting) return;
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        if (!isPresenting) handleDrop(e);
      }}
      onPointerDown={handleContainerPointerDown}
      onPointerUp={handleContainerPointerUp}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative z-0 w-full h-full overflow-hidden select-none ${
        isPresenting ? 'rounded-none' : 'rounded-[8px]'
      }`}
      style={{
        isolation: 'isolate',
        cursor: cursorStyle,
        background: `radial-gradient(circle at 50% 48%, var(--bg-canvas-radial) 0%, var(--bg-canvas) 75%)`,
        border: isPresenting
          ? 'none'
          : `1px solid ${isDragOver ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
      }}
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        gl={{ antialias: true, preserveDrawingBuffer: true }}
      >
        <SceneController
          containerRef={containerRef}
          nodeObjects={nodeObjects}
          isTransforming={isTransforming}
          setIsTransforming={setIsTransforming}
          cursorPoint={cursorPoint}
          setCursorPoint={setCursorPoint}
          altHeld={altHeld}
          marqueeTriggerRef={marqueeTriggerRef}
          dropRaycasterRef={dropRaycasterRef}
          snapPortMatcherRef={snapPortMatcherRef}
          onStartDirectDrag={handleStartDirectDrag}
          onNodeRightDown={handleNodeRightDown}
          onEmptyGroundPointerDown={handleEmptyGroundPointerDown}
          onStartPortDrag={handleStartPortDrag}
          isWireDragging={Boolean(reconnectingEndpoint || isPortDragging)}
          alignmentGuides={alignmentGuides}
        />
      </Canvas>

      {/* 2D Figma-style Selection Marquee Overlay */}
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
            borderRadius: '2px',
          }}
        />
      )}

      {/* Hand Tool / Space Pan Indicator */}
      {isHandMode && (
        <div
          className="pointer-events-none absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full text-[11px] font-bold"
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--accent-primary)',
            color: 'var(--accent-secondary)',
          }}
        >
          ✋ Hand Pan {isSpaceHandActive ? '(Release Space to exit)' : '(H)'}
        </div>
      )}

      {/* Alt Snap Bypass Indicator */}
      {altHeld && !isHandMode && (
        <div
          className="pointer-events-none absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full text-[11px] font-bold"
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-secondary)',
          }}
        >
          Alt: Snap Disabled / Orbit Ready
        </div>
      )}

      {/* Active Connect Mode Banner */}
      {connectingFrom && (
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
          Drag or click any destination component point to connect
          <button
            onClick={cancelConnecting}
            className="ml-1 px-1.5 py-0.5 rounded text-[10.5px] font-bold"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          >
            ESC
          </button>
        </div>
      )}

      {/* Active Reconnect Endpoint Banner */}
      {reconnectingEndpoint && (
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
          Drop endpoint onto any highlighted component point to reconnect
          <button
            onClick={cancelReconnectingEndpoint}
            className="ml-1 px-1.5 py-0.5 rounded text-[10.5px] font-bold"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          >
            ESC
          </button>
        </div>
      )}

      {/* Active Text Placement Banner */}
      {(transformMode === 'text' || transformMode === 'text_2d') && !isPresenting && !connectingFrom && (
        <div
          role="status"
          aria-label="Text placement mode"
          className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap"
          style={{
            background: 'var(--bg-card)',
            border: '1.5px solid var(--accent-primary)',
            boxShadow: 'var(--shadow-tactile)',
            color: 'var(--text-primary)',
          }}
        >
          <span
            className={`w-2 h-2 rounded-full animate-pulse ${
              transformMode === 'text_2d' ? 'bg-sky-400' : 'bg-purple-400'
            }`}
          />
          {transformMode === 'text_2d'
            ? 'Click anywhere in 3D space to place 2D Text'
            : 'Click anywhere in 3D space to place Text'}
          <button
            onClick={() => setCanvasTransformMode('select')}
            className="ml-1 px-1.5 py-0.5 rounded text-[10.5px] font-bold"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-subtle)' }}
          >
            ESC
          </button>
        </div>
      )}

      {/* Subtle Bottom-Right Viewport Controls Hint (hidden in Present View) */}
      {!isPresenting && (
        <div
          className="pointer-events-none hidden md:flex items-center gap-2 absolute bottom-2 right-2.5 z-10 px-2 py-0.5 rounded text-[10px]"
          style={{
            background: 'rgba(20,19,18,0.65)',
            color: 'var(--text-muted)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <span>Drag empty: Marquee</span>
          <span>·</span>
          <span>Right-drag / Alt+drag: Orbit</span>
          <span>·</span>
          <span>Space+drag: Pan</span>
          <span>·</span>
          <span>Right-click: Menu</span>
        </div>
      )}

      {/* Helpful Empty State Overlay (hidden while placing Text with T tool) */}
      {activeScene.nodes.length === 0 && transformMode !== 'text' && transformMode !== 'text_2d' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
          <div
            className="pointer-events-auto max-w-md rounded-xl px-5 py-4"
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-panel)',
            }}
          >
            <div
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider mb-2"
              style={{
                background: 'var(--bg-accent-soft)',
                color: 'var(--accent-secondary)',
                border: '1px solid var(--border-accent)',
              }}
            >
              Blank 3D Engineering Canvas
            </div>
            <h3 className="text-[14px] font-bold mb-1" style={{ color: 'var(--text-primary)' }}>
              Start Building From Scratch
            </h3>
            <p className="text-[11.5px] leading-relaxed mb-3" style={{ color: 'var(--text-secondary)' }}>
              Drag any 3D component from the left library onto the grid, or quick-spawn nodes below.
              Drag to marquee, Space+drag to pan, Right-drag to orbit, and connect ports in 3D.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2.5">
              <button
                onClick={() => loadAuthFlowTemplate(false)}
                className="tactile-btn px-3 py-1.5 rounded-[8px] text-[11.5px] font-bold"
                style={{
                  background: 'var(--bg-accent-soft)',
                  border: '1.5px solid var(--border-accent)',
                  color: 'var(--accent-secondary)',
                }}
              >
                ✨ Load Auth & Onboarding Template
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {(
                [
                  ['user_group', '+ User Group'],
                  ['server', '+ Multi-Layer Server'],
                  ['api_gateway', '+ API Gateway'],
                  ['postgresql', '+ Database'],
                  ['custom_shape', '+ Custom 3D'],
                  ['text_object', '+ 3D Text (T)'],
                ] as Array<[ComponentType, string]>
              ).map(([t, label]) => (
                <button
                  key={t}
                  onClick={() => addNode(t)}
                  className="tactile-btn px-2.5 py-1 rounded-[7px] text-[11px] font-semibold"
                  style={{
                    background: 'var(--bg-pill)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
