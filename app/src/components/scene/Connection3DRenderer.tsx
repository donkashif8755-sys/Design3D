import React, { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import {
  FlowConfig,
  SceneNode,
  WorkspaceConnection,
} from '../../types/workspace';
import {
  applyEasing,
  buildConnectionPath,
  evaluateFlowPacketFrame,
  getEffectiveFlowDelay,
  getPortWorldPosition,
} from '../../engine/pathGeometry';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { resolveTextStyle } from '../inspector/TextStyleSection';
import { CanvasLabelBox } from './CanvasLabelBox';
import {
  clampNum,
  getEffectiveLabelMode,
  isVec3NonZero,
} from '../../engine/labelLayout';

interface FlowRunnerProps {
  flow: FlowConfig;
  curve: THREE.Curve<THREE.Vector3>;
  dimmed: boolean;
  effectiveDelay?: number;
  waitBeforeDelay?: boolean;
}

const FlowRunner: React.FC<FlowRunnerProps> = ({
  flow,
  curve,
  dimmed,
  effectiveDelay,
  waitBeforeDelay = false,
}) => {
  const packetsRef = useRef<THREE.Group>(null);
  const beamRef = useRef<THREE.Mesh>(null);

  const packetCount =
    flow.animationPreset === 'data_stream'
      ? Math.max(4, flow.packetCount)
      : flow.animationPreset === 'multi_packets'
      ? Math.max(2, flow.packetCount)
      : Math.max(1, flow.packetCount);

  const trailDots = flow.trailLength > 0.05 ? 3 : 0;

  useFrame(() => {
    if (!flow.enabled) return;
    const st = useWorkspaceStore.getState();
    const elapsed = st.currentTime;
    const totalElapsed = st.totalElapsedTime;
    const globalLoop = st.loopPlayback;
    const resolvedDelay = effectiveDelay ?? flow.delay;

    if (beamRef.current) {
      const mat = beamRef.current.material as THREE.MeshStandardMaterial;
      const dimMult = dimmed ? 0.28 : 1;
      if (flow.animationPreset === 'pulsating') {
        const p = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * flow.speed * 3));
        mat.emissiveIntensity = flow.glowIntensity * p * dimMult;
        mat.opacity = flow.opacity * (0.4 + 0.6 * p) * dimMult;
      } else if (flow.animationPreset === 'energy_beam') {
        mat.emissiveIntensity = flow.glowIntensity * 1.4 * dimMult;
        mat.opacity = flow.opacity * 0.85 * dimMult;
      } else {
        mat.emissiveIntensity = flow.glowIntensity * 0.3 * dimMult;
        mat.opacity = flow.opacity * 0.5 * dimMult;
      }
    }

    if (!packetsRef.current) return;
    const children = packetsRef.current.children;
    const stride = 1 + trailDots;

    for (let pIdx = 0; pIdx < packetCount; pIdx++) {
      const { visible: packetVisible, normalizedT: rawT } = evaluateFlowPacketFrame({
        flow,
        effectiveDelay: resolvedDelay,
        currentTime: elapsed,
        totalElapsedTime: totalElapsed,
        globalLoopPlayback: globalLoop,
        packetIndex: pIdx,
        packetCount,
        waitBeforeDelay,
      });

      const easedT = applyEasing(rawT, flow.easing);
      const u = flow.direction === 'reverse' ? 1 - easedT : easedT;
      const clampedU = Math.max(0, Math.min(1, u));

      const headObj = children[pIdx * stride];
      if (headObj) {
        headObj.visible = packetVisible;
        const pos = curve.getPointAt(clampedU);
        if (flow.animationPreset === 'wave') {
          pos.y += Math.sin(clampedU * Math.PI * 6 + elapsed * 5) * 0.14;
        }
        headObj.position.copy(pos);

        let scale = 1;
        if (flow.startEndBehavior === 'fade') {
          const edge = Math.min(clampedU, 1 - clampedU);
          scale = Math.min(1, edge * 6);
        } else if (flow.startEndBehavior === 'bounce_end') {
          scale = 1 + Math.sin(clampedU * Math.PI) * 0.25;
        }
        headObj.scale.setScalar(packetVisible ? Math.max(0.01, scale) : 0.001);
      }

      for (let tr = 1; tr <= trailDots; tr++) {
        const trailObj = children[pIdx * stride + tr];
        if (!trailObj) continue;
        trailObj.visible = packetVisible;
        const lag = tr * (flow.trailLength * 0.08);
        const trailU =
          flow.direction === 'reverse'
            ? Math.min(1, clampedU + lag)
            : Math.max(0, clampedU - lag);
        const tPos = curve.getPointAt(trailU);
        trailObj.position.copy(tPos);
        trailObj.scale.setScalar(packetVisible ? Math.max(0.15, 1 - tr * 0.25) : 0.001);
      }
    }
  });

  if (!flow.enabled) return null;

  const showBeam =
    flow.animationPreset === 'energy_beam' || flow.animationPreset === 'pulsating';
  const effectiveOpacity = dimmed ? flow.opacity * 0.28 : flow.opacity;

  return (
    <group>
      {showBeam && (
        <mesh ref={beamRef}>
          <tubeGeometry args={[curve, 44, flow.packetSize * 0.35, 8, false]} />
          <meshStandardMaterial
            color={flow.flowColor}
            emissive={flow.packetColor}
            emissiveIntensity={flow.glowIntensity}
            transparent
            opacity={effectiveOpacity * 0.65}
          />
        </mesh>
      )}

      <group ref={packetsRef}>
        {Array.from({ length: packetCount }).map((_, pIdx) => (
          <React.Fragment key={pIdx}>
            <mesh>
              <sphereGeometry
                args={[
                  flow.animationPreset === 'glowing_particle'
                    ? flow.packetSize * 1.15
                    : flow.packetSize,
                  14,
                  14,
                ]}
              />
              <meshStandardMaterial
                color={flow.packetColor}
                emissive={flow.packetColor}
                emissiveIntensity={Math.max(0.4, flow.glowIntensity * 1.5)}
                transparent
                opacity={effectiveOpacity}
              />
            </mesh>
            {Array.from({ length: trailDots }).map((__, trIdx) => (
              <mesh key={`tr_${pIdx}_${trIdx}`}>
                <sphereGeometry args={[flow.packetSize * 0.65, 10, 10]} />
                <meshStandardMaterial
                  color={flow.flowColor}
                  emissive={flow.flowColor}
                  emissiveIntensity={flow.glowIntensity * 0.8}
                  transparent
                  opacity={effectiveOpacity * 0.5}
                />
              </mesh>
            ))}
          </React.Fragment>
        ))}
      </group>
    </group>
  );
};

interface Connection3DRendererProps {
  connection: WorkspaceConnection;
  nodes: SceneNode[];
  isSelected: boolean;
  showLabels: boolean;
  defaultTitleSize?: number;
  onSelectPathHit?: (e: ThreeEvent<PointerEvent>, connectionId: string) => void;
}

export const Connection3DRenderer: React.FC<Connection3DRendererProps> = ({
  connection,
  nodes,
  isSelected,
  showLabels,
  defaultTitleSize = 12,
  onSelectPathHit,
}) => {
  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const selectConnection = useWorkspaceStore((s) => s.selectConnection);
  const selectedConnectionId = useWorkspaceStore((s) => s.selectedConnectionId);
  const hoveredConnectionId = useWorkspaceStore((s) => s.hoveredConnectionId);
  const setHoveredConnection = useWorkspaceStore((s) => s.setHoveredConnection);
  const renamingTarget = useWorkspaceStore((s) => s.renamingTarget);
  const setRenamingTarget = useWorkspaceStore((s) => s.setRenamingTarget);
  const renamePathTitle = useWorkspaceStore((s) => s.renamePathTitle);
  const updateConnection = useWorkspaceStore((s) => s.updateConnection);
  const transformMode = useWorkspaceStore((s) => s.transformMode);
  const isSpaceHandActive = useWorkspaceStore((s) => s.isSpaceHandActive);
  const isPresenting = useWorkspaceStore((s) => s.isPresenting);
  const connectingFrom = useWorkspaceStore((s) => s.connectingFrom);
  const reconnectingEndpoint = useWorkspaceStore((s) => s.reconnectingEndpoint);
  const startReconnectingEndpoint = useWorkspaceStore((s) => s.startReconnectingEndpoint);
  const [hoveredEndpoint, setHoveredEndpoint] = useState<'source' | 'target' | null>(null);

  const isEditingPathHere =
    !isPresenting &&
    renamingTarget?.kind === 'path' &&
    renamingTarget.id === connection.id &&
    renamingTarget.source === 'viewport';

  const labelMode = getEffectiveLabelMode(activeScene);

  const isHandBlocked = isSpaceHandActive || transformMode === 'hand' || isPresenting;
  const isHovered = !isPresenting && hoveredConnectionId === connection.id;
  const anyPathFocused = !isPresenting && Boolean(selectedConnectionId || hoveredConnectionId);
  const isDimmed = anyPathFocused && !isSelected && !isHovered;

  const sourceNode = nodes.find((n) => n.id === connection.sourceId);
  const targetNode = nodes.find((n) => n.id === connection.targetId);

  const paths = useMemo(() => {
    if (!sourceNode || !targetNode) return null;
    const start = getPortWorldPosition(sourceNode, connection.sourcePortId);
    const end = getPortWorldPosition(targetNode, connection.targetPortId);

    const reqPath = buildConnectionPath(
      start,
      end,
      connection.pathGeometry,
      connection.pathHeight + connection.request.pathHeightOffset,
      connection.parallelOffset + connection.request.parallelOffset,
      connection.controlPoints
    );

    const resPath = buildConnectionPath(
      start,
      end,
      connection.pathGeometry,
      connection.pathHeight + connection.response.pathHeightOffset,
      connection.parallelOffset + connection.response.parallelOffset,
      connection.controlPoints
    );

    const extraPaths = connection.extraAnimations.map((extra) => ({
      flow: extra,
      computed: buildConnectionPath(
        start,
        end,
        connection.pathGeometry,
        connection.pathHeight + extra.pathHeightOffset,
        connection.parallelOffset + extra.parallelOffset,
        connection.controlPoints
      ),
    }));

    return { start, end, reqPath, resPath, extraPaths };
  }, [sourceNode, targetNode, connection]);

  // Invisible wider hit tubes (~12px+ clickable width) for reliable path selection & cycling
  const hitRadius = Math.max(0.22, connection.thickness * 6.5);

  // Path title settings & unified TextStyle resolution
  const ts = connection.titleSettings;
  const fallbackText = connection.request.payloadLabel || (isSelected ? connection.request.name : '');
  const resolvedStyle = useMemo(
    () =>
      resolveTextStyle(
        {
          visible: ts?.style?.visible ?? ts?.visible ?? true,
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
        defaultTitleSize
      ),
    [ts, defaultTitleSize]
  );

  const titleCfg = useMemo(() => {
    return {
      visible: (ts?.visible ?? true) && resolvedStyle.visible !== false,
      text: ts?.text !== undefined ? ts.text : fallbackText,
      position: ts?.position ?? 0.5,
      style: resolvedStyle,
    };
  }, [ts, fallbackText, resolvedStyle]);

  const titlePositions = useMemo(() => {
    if (!paths) return null;
    const enabledExtra = paths.extraPaths.find((ep) => ep.flow.enabled);
    const primaryCurve = connection.request.enabled
      ? paths.reqPath.curve
      : connection.bidirectional && connection.response.enabled
      ? paths.resPath.curve
      : enabledExtra
      ? enabledExtra.computed.curve
      : paths.reqPath.curve;
    const t = clampNum(titleCfg.position, 0.08, 0.92);
    const pt = primaryCurve.getPointAt(t);
    const anchor: [number, number, number] = [pt.x, pt.y, pt.z];
    const off = ts?.offset;
    const labelPos: [number, number, number] = off
      ? [anchor[0] + off[0], anchor[1] + off[1], anchor[2] + off[2]]
      : [anchor[0], anchor[1] + 0.14, anchor[2]];
    return { anchor, labelPos };
  }, [paths, connection.request.enabled, connection.bidirectional, connection.response.enabled, titleCfg.position, ts?.offset]);

  if (!paths || !connection.enabled) return null;

  const { reqPath, resPath, extraPaths } = paths;

  const reqEndTangent = reqPath.curve.getTangentAt(0.95);
  const reqEndPos = reqPath.curve.getPointAt(0.95);
  const reqArrowQuat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    reqEndTangent.clone().normalize()
  );

  const resStartTangent = resPath.curve.getTangentAt(0.05).negate();
  const resStartPos = resPath.curve.getPointAt(0.05);
  const resArrowQuat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    resStartTangent.clone().normalize()
  );

  const isReconnectingThis = reconnectingEndpoint?.connectionId === connection.id;
  const canDragEndpoints =
    !isPresenting && !isHandBlocked && !connectingFrom && !reconnectingEndpoint;
  const primaryHandleCurve =
    connection.request.enabled || !(connection.bidirectional && connection.response.enabled)
      ? reqPath.curve
      : resPath.curve;
  const reqCurveLen = Math.max(0.5, primaryHandleCurve.getLength());
  const endpointHandleT = Math.min(0.14, 0.22 / reqCurveLen);
  const sourceHandlePos = primaryHandleCurve.getPointAt(endpointHandleT);
  const targetHandlePos = primaryHandleCurve.getPointAt(1 - endpointHandleT);
  const fixedAnchorPos =
    isReconnectingThis && reconnectingEndpoint
      ? primaryHandleCurve.getPointAt(reconnectingEndpoint.endpoint === 'source' ? 1 : 0)
      : null;

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (isHandBlocked || connectingFrom || reconnectingEndpoint || e.button !== 0) return;
    e.stopPropagation();
    if (onSelectPathHit) {
      onSelectPathHit(e, connection.id);
    } else {
      selectConnection(connection.id);
    }
  };

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    if (isHandBlocked || connectingFrom || reconnectingEndpoint) return;
    e.stopPropagation();
    setHoveredConnection(connection.id);
    document.body.style.cursor = 'pointer';
  };

  const handlePointerOut = () => {
    if (hoveredConnectionId === connection.id) {
      setHoveredConnection(null);
    }
    if (!useWorkspaceStore.getState().reconnectingEndpoint) {
      document.body.style.cursor = 'auto';
    }
  };

  const widthMult = isSelected ? 1.75 : isHovered ? 1.4 : isDimmed ? 0.75 : 1;
  const opacityMult = isReconnectingThis ? 0.16 : isSelected ? 1 : isHovered ? 1 : isDimmed ? 0.25 : 1;

  return (
    <group>
      {/* Request Path Line + Wide Hit Tube */}
      {connection.request.enabled && (
        <>
          <mesh
            userData={{ connectionId: connection.id, isOverlayHelper: true }}
            onPointerDown={handlePointerDown}
            onDoubleClick={(e) => {
              if (isHandBlocked || connectingFrom) return;
              e.stopPropagation();
              selectConnection(connection.id);
              setRenamingTarget({ kind: 'path', id: connection.id, source: 'viewport' });
            }}
            onPointerOver={handlePointerOver}
            onPointerOut={handlePointerOut}
          >
            <tubeGeometry args={[reqPath.curve, 36, hitRadius, 8, false]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
          <Line
            points={reqPath.points}
            color={
              isSelected
                ? '#c084fc'
                : isHovered
                ? '#e9d5ff'
                : connection.request.pathColor
            }
            lineWidth={Math.max(1.5, connection.thickness * 80 * widthMult)}
            dashed={connection.request.animationPreset === 'flowing_dashed'}
            dashSize={0.25}
            gapSize={0.14}
            transparent
            opacity={Math.min(1, connection.request.opacity * opacityMult)}
          />
          <mesh
            position={reqEndPos}
            quaternion={reqArrowQuat}
            onPointerDown={(e) => {
              if (!canDragEndpoints || e.button !== 0) return;
              e.stopPropagation();
              setHoveredEndpoint(null);
              selectConnection(connection.id);
              startReconnectingEndpoint(connection.id, 'target');
            }}
            onPointerOver={(e) => {
              if (!canDragEndpoints) return;
              e.stopPropagation();
              setHoveredEndpoint('target');
              setHoveredConnection(connection.id);
              document.body.style.cursor = 'grab';
            }}
            onPointerOut={() => {
              setHoveredEndpoint((prev) => (prev === 'target' ? null : prev));
              if (hoveredConnectionId === connection.id) setHoveredConnection(null);
              if (!useWorkspaceStore.getState().reconnectingEndpoint) {
                document.body.style.cursor = 'auto';
              }
            }}
          >
            <coneGeometry args={[isSelected ? 0.1 : 0.08, 0.22, 10]} />
            <meshStandardMaterial
              color={isSelected ? '#c084fc' : connection.request.pathColor}
              emissive={isSelected ? '#c084fc' : connection.request.pathColor}
              emissiveIntensity={isSelected || isHovered ? 1.1 : isDimmed ? 0.15 : 0.6}
              transparent
              opacity={opacityMult}
            />
          </mesh>
          <FlowRunner
            flow={connection.request}
            curve={reqPath.curve}
            dimmed={isDimmed}
            effectiveDelay={connection.request.delay}
          />
        </>
      )}

      {/* Response Path Line + Wide Hit Tube */}
      {connection.bidirectional && connection.response.enabled && (
        <>
          <mesh
            userData={{ connectionId: connection.id, isOverlayHelper: true }}
            onPointerDown={handlePointerDown}
            onPointerOver={handlePointerOver}
            onPointerOut={handlePointerOut}
          >
            <tubeGeometry args={[resPath.curve, 36, hitRadius, 8, false]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
          <Line
            points={resPath.points}
            color={
              isSelected
                ? '#4ade80'
                : isHovered
                ? '#86efac'
                : connection.response.pathColor
            }
            lineWidth={Math.max(1.5, connection.thickness * 70 * widthMult)}
            dashed={connection.response.animationPreset === 'flowing_dashed'}
            dashSize={0.22}
            gapSize={0.14}
            transparent
            opacity={Math.min(1, connection.response.opacity * opacityMult)}
          />
          <mesh
            position={resStartPos}
            quaternion={resArrowQuat}
            onPointerDown={(e) => {
              if (!canDragEndpoints || e.button !== 0) return;
              e.stopPropagation();
              setHoveredEndpoint(null);
              selectConnection(connection.id);
              startReconnectingEndpoint(connection.id, 'source');
            }}
            onPointerOver={(e) => {
              if (!canDragEndpoints) return;
              e.stopPropagation();
              setHoveredEndpoint('source');
              setHoveredConnection(connection.id);
              document.body.style.cursor = 'grab';
            }}
            onPointerOut={() => {
              setHoveredEndpoint((prev) => (prev === 'source' ? null : prev));
              if (hoveredConnectionId === connection.id) setHoveredConnection(null);
              if (!useWorkspaceStore.getState().reconnectingEndpoint) {
                document.body.style.cursor = 'auto';
              }
            }}
          >
            <coneGeometry args={[isSelected ? 0.095 : 0.075, 0.2, 10]} />
            <meshStandardMaterial
              color={isSelected ? '#4ade80' : connection.response.pathColor}
              emissive={isSelected ? '#4ade80' : connection.response.pathColor}
              emissiveIntensity={isSelected || isHovered ? 1.1 : isDimmed ? 0.15 : 0.6}
              transparent
              opacity={opacityMult}
            />
          </mesh>
          <FlowRunner
            flow={connection.response}
            curve={resPath.curve}
            dimmed={isDimmed}
            effectiveDelay={getEffectiveFlowDelay(connection, connection.response)}
            waitBeforeDelay={Boolean(connection.animateResponseAfterRequest)}
          />
        </>
      )}

      {/* Extra Simultaneous Animations */}
      {extraPaths.map(({ flow, computed }) => (
        <React.Fragment key={flow.id}>
          {flow.enabled && (
            <>
              <Line
                points={computed.points}
                color={isSelected ? '#c084fc' : flow.pathColor}
                lineWidth={1.6 * widthMult}
                dashed
                dashSize={0.18}
                gapSize={0.12}
                transparent
                opacity={flow.opacity * 0.85 * opacityMult}
              />
              <FlowRunner flow={flow} curve={computed.curve} dimmed={isDimmed} />
            </>
          )}
        </React.Fragment>
      ))}

      {/* Draggable Endpoint Handles for Reconnecting Source or Target */}
      {canDragEndpoints && (isSelected || isHovered) && (
        <>
          {(
            [
              {
                key: 'source' as const,
                pos: sourceHandlePos,
                color: hoveredEndpoint === 'source' ? '#f0abfc' : '#a78bfa',
                emissive: '#c084fc',
              },
              {
                key: 'target' as const,
                pos: targetHandlePos,
                color: hoveredEndpoint === 'target' ? '#86efac' : '#4ade80',
                emissive: '#4ade80',
              },
            ]
          ).map((ep) => {
            const epHovered = hoveredEndpoint === ep.key;
            return (
              <group key={`ep_${ep.key}`} position={ep.pos}>
                <mesh
                  userData={{ isOverlayHelper: true }}
                  onPointerDown={(e) => {
                    if (e.button !== 0 || isHandBlocked || connectingFrom) return;
                    e.stopPropagation();
                    setHoveredEndpoint(null);
                    selectConnection(connection.id);
                    startReconnectingEndpoint(connection.id, ep.key);
                  }}
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    setHoveredEndpoint(ep.key);
                    setHoveredConnection(connection.id);
                    document.body.style.cursor = 'grab';
                  }}
                  onPointerOut={() => {
                    setHoveredEndpoint((prev) => (prev === ep.key ? null : prev));
                    if (!useWorkspaceStore.getState().reconnectingEndpoint) {
                      document.body.style.cursor = 'auto';
                    }
                  }}
                >
                  <sphereGeometry args={[0.36, 12, 12]} />
                  <meshBasicMaterial transparent opacity={0} depthWrite={false} />
                </mesh>
                <mesh userData={{ isOverlayHelper: true }} raycast={() => null}>
                  <sphereGeometry args={[epHovered ? 0.115 : 0.085, 14, 14]} />
                  <meshStandardMaterial
                    color={ep.color}
                    emissive={ep.emissive}
                    emissiveIntensity={epHovered ? 1.9 : 1.25}
                  />
                </mesh>
                <mesh
                  rotation={[Math.PI / 2, 0, 0]}
                  userData={{ isOverlayHelper: true }}
                  raycast={() => null}
                >
                  <torusGeometry args={[epHovered ? 0.175 : 0.14, 0.018, 8, 24]} />
                  <meshStandardMaterial
                    color={ep.color}
                    emissive={ep.emissive}
                    emissiveIntensity={1.4}
                    transparent
                    opacity={epHovered ? 0.95 : 0.72}
                  />
                </mesh>
              </group>
            );
          })}
        </>
      )}

      {/* Fixed Anchor Highlight while Opposite Endpoint Is Being Reconnected */}
      {isReconnectingThis && fixedAnchorPos && (
        <group position={fixedAnchorPos}>
          <mesh rotation={[Math.PI / 2, 0, 0]} userData={{ isOverlayHelper: true }} raycast={() => null}>
            <torusGeometry args={[0.16, 0.025, 8, 24]} />
            <meshStandardMaterial color="#c084fc" emissive="#c084fc" emissiveIntensity={1.7} />
          </mesh>
        </group>
      )}

      {/* Clickable, Draggable, Resizable, Double-Click Editable Path Title Badge */}
      {(() => {
        const hasAnyVisiblePath =
          connection.request.enabled ||
          (connection.bidirectional && connection.response.enabled) ||
          extraPaths.some((ep) => ep.flow.enabled);
        const modeAllowsPath =
          labelMode === 'all' ||
          (labelMode === 'selected' && (isSelected || isHovered));
        const visibleHere =
          hasAnyVisiblePath &&
          (isEditingPathHere ||
            (showLabels &&
              modeAllowsPath &&
              titleCfg.visible &&
              Boolean(titleCfg.text)));
        if (!visibleHere || !titlePositions) return null;
        return (
          <CanvasLabelBox
            labelKey={`path:${connection.id}`}
            kind="path"
            text={titleCfg.text || ''}
            editValue={titleCfg.text || ''}
            style={titleCfg.style}
            anchorWorld={titlePositions.anchor}
            labelWorldPos={titlePositions.labelPos}
            currentOffset={ts?.offset}
            borderColor={
              isSelected
                ? '#c084fc'
                : isHovered
                ? '#e9d5ff'
                : connection.request.packetColor
            }
            selected={isSelected}
            hovered={isHovered}
            editing={isEditingPathHere}
            blocked={isHandBlocked || Boolean(connectingFrom)}
            manuallyPositioned={Boolean(ts?.manuallyPositioned)}
            hasMovedOffset={isVec3NonZero(ts?.offset)}
            dimmed={isDimmed}
            titleHint="Click to select path · Drag to move · Double-click to edit"
            onSelect={() => {
              if (isHandBlocked || connectingFrom) return;
              selectConnection(connection.id);
            }}
            onStartEdit={() => {
              if (isHandBlocked || connectingFrom) return;
              selectConnection(connection.id);
              setRenamingTarget({ kind: 'path', id: connection.id, source: 'viewport' });
            }}
            onCommitEdit={(nextVal) => {
              renamePathTitle(connection.id, nextVal);
              setRenamingTarget(null);
            }}
            onCancelEdit={() => setRenamingTarget(null)}
            onHoverChange={(hov) => {
              if (hov) {
                if (!isHandBlocked) setHoveredConnection(connection.id);
              } else {
                if (hoveredConnectionId === connection.id) setHoveredConnection(null);
              }
            }}
            onUpdateOffset={(nextOffset, recordHistory) => {
              updateConnection(
                connection.id,
                {
                  titleSettings: {
                    visible: ts?.visible ?? true,
                    text: titleCfg.text,
                    position: titleCfg.position,
                    style: titleCfg.style,
                    size: titleCfg.style.size,
                    color: titleCfg.style.color,
                    bgOpacity: titleCfg.style.bgOpacity,
                    offset: nextOffset,
                    manuallyPositioned: true,
                  },
                },
                recordHistory
              );
            }}
            onUpdateWidth={(nextWidth, recordHistory) => {
              const nextStyle = { ...titleCfg.style, boxWidth: nextWidth };
              updateConnection(
                connection.id,
                {
                  titleSettings: {
                    visible: ts?.visible ?? true,
                    text: titleCfg.text,
                    position: titleCfg.position,
                    offset: ts?.offset,
                    manuallyPositioned: ts?.manuallyPositioned,
                    style: nextStyle,
                    size: nextStyle.size,
                    color: nextStyle.color,
                    bgOpacity: nextStyle.bgOpacity,
                  },
                },
                recordHistory
              );
            }}
          />
        );
      })()}
    </group>
  );
};
