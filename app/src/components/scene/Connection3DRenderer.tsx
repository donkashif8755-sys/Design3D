import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import { FlowConfig, SceneNode, WorkspaceConnection } from '../../types/workspace';
import { applyEasing, buildConnectionPath, getPortWorldPosition } from '../../engine/pathGeometry';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

interface FlowRunnerProps {
  flow: FlowConfig;
  curve: THREE.Curve<THREE.Vector3>;
  showLabel: boolean;
  isSelected?: boolean;
}

const FlowRunner: React.FC<FlowRunnerProps> = ({ flow, curve, showLabel, isSelected = false }) => {
  const packetsRef = useRef<THREE.Group>(null);
  const beamRef = useRef<THREE.Mesh>(null);

  const currentTime = useWorkspaceStore((s) => s.currentTime);
  const playbackState = useWorkspaceStore((s) => s.playbackState);

  const packetCount =
    flow.animationPreset === 'data_stream'
      ? Math.max(4, flow.packetCount)
      : flow.animationPreset === 'multi_packets'
      ? Math.max(2, flow.packetCount)
      : Math.max(1, flow.packetCount);

  const trailDots = flow.trailLength > 0.05 ? 3 : 0;

  useFrame((state) => {
    if (!flow.enabled) return;
    const elapsed =
      playbackState === 'playing'
        ? state.clock.elapsedTime
        : currentTime;

    const effectiveDuration = Math.max(0.4, flow.duration / Math.max(0.15, flow.speed * 0.5));
    const tShifted = Math.max(0, elapsed - flow.delay);

    if (beamRef.current) {
      const mat = beamRef.current.material as THREE.MeshStandardMaterial;
      if (flow.animationPreset === 'pulsating') {
        const p = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * flow.speed * 3));
        mat.emissiveIntensity = flow.glowIntensity * p;
        mat.opacity = flow.opacity * (0.4 + 0.6 * p);
      } else if (flow.animationPreset === 'energy_beam') {
        mat.emissiveIntensity = flow.glowIntensity * 1.4;
        mat.opacity = flow.opacity * 0.85;
      } else {
        mat.emissiveIntensity = flow.glowIntensity * 0.3;
        mat.opacity = flow.opacity * 0.5;
      }
    }

    if (!packetsRef.current) return;
    const children = packetsRef.current.children;
    const stride = 1 + trailDots;

    for (let pIdx = 0; pIdx < packetCount; pIdx++) {
      const phaseOffset = pIdx / packetCount;
      let rawT = (tShifted / effectiveDuration + phaseOffset) % 1;
      if (!flow.loop && tShifted / effectiveDuration >= 1) {
        rawT = 1;
      }
      const easedT = applyEasing(rawT, flow.easing);
      const u = flow.direction === 'reverse' ? 1 - easedT : easedT;
      const clampedU = Math.max(0, Math.min(1, u));

      const headObj = children[pIdx * stride];
      if (headObj) {
        const pos = curve.getPointAt(clampedU);
        if (flow.animationPreset === 'wave') {
          pos.y += Math.sin(clampedU * Math.PI * 6 + elapsed * 5) * 0.14;
        }
        headObj.position.copy(pos);

        // Start/End fade behavior
        let scale = 1;
        if (flow.startEndBehavior === 'fade') {
          const edge = Math.min(clampedU, 1 - clampedU);
          scale = Math.min(1, edge * 6);
        } else if (flow.startEndBehavior === 'bounce_end') {
          scale = 1 + Math.sin(clampedU * Math.PI) * 0.25;
        }
        headObj.scale.setScalar(Math.max(0.01, scale));
      }

      // Trail spheres
      for (let tr = 1; tr <= trailDots; tr++) {
        const trailObj = children[pIdx * stride + tr];
        if (!trailObj) continue;
        const lag = tr * (flow.trailLength * 0.08);
        const trailU =
          flow.direction === 'reverse'
            ? Math.min(1, clampedU + lag)
            : Math.max(0, clampedU - lag);
        const tPos = curve.getPointAt(trailU);
        trailObj.position.copy(tPos);
        trailObj.scale.setScalar(Math.max(0.15, 1 - tr * 0.25));
      }
    }
  });

  const tubeGeom = useMemo(() => {
    if (!flow.enabled || (flow.animationPreset !== 'energy_beam' && flow.animationPreset !== 'pulsating'))
      return null;
    return new THREE.TubeGeometry(curve, 44, flow.packetSize * 0.35, 8, false);
  }, [curve, flow.enabled, flow.animationPreset, flow.packetSize]);

  const labelPos = useMemo(() => curve.getPointAt(0.5), [curve]);

  if (!flow.enabled) return null;

  return (
    <group>
      {tubeGeom && (
        <mesh ref={beamRef} geometry={tubeGeom}>
          <meshStandardMaterial
            color={flow.flowColor}
            emissive={flow.packetColor}
            emissiveIntensity={flow.glowIntensity}
            transparent
            opacity={flow.opacity * 0.65}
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
                opacity={flow.opacity}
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
                  opacity={flow.opacity * 0.5}
                />
              </mesh>
            ))}
          </React.Fragment>
        ))}
      </group>

      {showLabel && (isSelected ? (flow.payloadLabel || flow.httpMethod || flow.statusLabel || flow.name) : flow.payloadLabel) && (
        <Html position={[labelPos.x, labelPos.y + 0.22, labelPos.z]} center distanceFactor={12} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
          <div
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text-primary)',
              border: `1px solid ${flow.packetColor}`,
              borderRadius: '6px',
              padding: isSelected ? '1px 6px' : '1px 5px',
              fontSize: isSelected ? '10px' : '9.5px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              fontFamily: '"JetBrains Mono", monospace',
              opacity: isSelected ? 0.96 : 0.85,
            }}
          >
            {flow.httpMethod ? `${flow.httpMethod} · ` : ''}
            {flow.statusLabel ? `${flow.statusLabel} · ` : ''}
            {flow.payloadLabel || flow.name}
          </div>
        </Html>
      )}
    </group>
  );
};

interface Connection3DRendererProps {
  connection: WorkspaceConnection;
  nodes: SceneNode[];
  isSelected: boolean;
  showLabels: boolean;
}

export const Connection3DRenderer: React.FC<Connection3DRendererProps> = ({
  connection,
  nodes,
  isSelected,
  showLabels,
}) => {
  const selectConnection = useWorkspaceStore((s) => s.selectConnection);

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

  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        selectConnection(connection.id);
      }}
    >
      {/* Request Path Line */}
      {connection.request.enabled && (
        <>
          <Line
            points={reqPath.points}
            color={isSelected ? '#c084fc' : connection.request.pathColor}
            lineWidth={Math.max(1.5, connection.thickness * 80)}
            dashed={connection.request.animationPreset === 'flowing_dashed'}
            dashSize={0.25}
            gapSize={0.14}
            transparent
            opacity={connection.request.opacity}
          />
          {(connection.directionIndicator === 'forward' ||
            connection.directionIndicator === 'bidirectional') && (
            <mesh position={reqEndPos} quaternion={reqArrowQuat}>
              <coneGeometry args={[0.08, 0.22, 10]} />
              <meshStandardMaterial
                color={connection.request.pathColor}
                emissive={connection.request.pathColor}
                emissiveIntensity={0.6}
              />
            </mesh>
          )}
          <FlowRunner
            flow={connection.request}
            curve={reqPath.curve}
            showLabel={showLabels && (isSelected || Boolean(connection.request.payloadLabel))}
            isSelected={isSelected}
          />
        </>
      )}

      {/* Response Path Line */}
      {connection.bidirectional && connection.response.enabled && (
        <>
          <Line
            points={resPath.points}
            color={isSelected ? '#4ade80' : connection.response.pathColor}
            lineWidth={Math.max(1.5, connection.thickness * 70)}
            dashed={connection.response.animationPreset === 'flowing_dashed'}
            dashSize={0.22}
            gapSize={0.14}
            transparent
            opacity={connection.response.opacity}
          />
          {(connection.directionIndicator === 'reverse' ||
            connection.directionIndicator === 'bidirectional') && (
            <mesh position={resStartPos} quaternion={resArrowQuat}>
              <coneGeometry args={[0.075, 0.2, 10]} />
              <meshStandardMaterial
                color={connection.response.pathColor}
                emissive={connection.response.pathColor}
                emissiveIntensity={0.6}
              />
            </mesh>
          )}
          <FlowRunner flow={connection.response} curve={resPath.curve} showLabel={showLabels && isSelected} />
        </>
      )}

      {/* Extra Simultaneous Animations */}
      {extraPaths.map(({ flow, computed }) => (
        <React.Fragment key={flow.id}>
          {flow.enabled && (
            <>
              <Line
                points={computed.points}
                color={flow.pathColor}
                lineWidth={1.6}
                dashed
                dashSize={0.18}
                gapSize={0.12}
                transparent
                opacity={flow.opacity * 0.85}
              />
              <FlowRunner flow={flow} curve={computed.curve} showLabel={false} />
            </>
          )}
        </React.Fragment>
      ))}
    </group>
  );
};
