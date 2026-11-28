import React, { useCallback, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import { RoundedBox, Text } from '@react-three/drei';
import {
  ApiGatewayConfig,
  ComputingDeviceConfig,
  CustomObjectConfig,
  DatabaseConfig,
  NetworkDeviceConfig,
  SceneNode,
  ServerConfig,
  SoftwareServiceConfig,
  UserGroupConfig,
} from '../../types/workspace';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { WireframeBox3D, getNodeLocalBounds } from './SelectionBounds3D';
import {
  findClosestPortId,
  getPortWorldPosition,
  resolveNodeAnimClock,
} from '../../engine/pathGeometry';
import { resolveTextStyle } from '../inspector/TextStyleSection';
import { CanvasLabelBox } from './CanvasLabelBox';
import {
  getEffectiveLabelMode,
  getNodeLabelPositions,
  isVec3NonZero,
} from '../../engine/labelLayout';

const readNodeAnimClock = (animationLoop?: SceneNode['animationLoop']): number => {
  const st = useWorkspaceStore.getState();
  return resolveNodeAnimClock(
    animationLoop,
    st.currentTime,
    st.totalElapsedTime,
    st.timelineDuration,
    st.loopPlayback
  );
};

interface Node3DRendererProps {
  node: SceneNode;
  isSelected: boolean;
  showLabels: boolean;
  onRegisterObject: (id: string, obj: THREE.Group | null) => void;
  onStartDirectDrag?: (nodeId: string, e: ThreeEvent<PointerEvent>) => void;
  onNodeRightDown?: (nodeId: string, e: ThreeEvent<PointerEvent>) => void;
  onStartPortDrag?: (nodeId: string, portId: string, clientX: number, clientY: number) => void;
  onHoverConnectionPoint?: (pt: THREE.Vector3) => void;
}

const getMaterialProps = (
  materialType: string,
  color: string,
  emissive = '#000000',
  emissiveIntensity = 0,
  opacity = 1
) => {
  switch (materialType) {
    case 'metallic':
      return {
        color,
        metalness: 0.72,
        roughness: 0.25,
        emissive,
        emissiveIntensity,
        transparent: opacity < 1,
        opacity,
      };
    case 'glass':
      return {
        color,
        metalness: 0.1,
        roughness: 0.12,
        emissive,
        emissiveIntensity,
        transparent: true,
        opacity: Math.min(opacity, 0.72),
      };
    case 'anodized':
      return {
        color,
        metalness: 0.45,
        roughness: 0.38,
        emissive,
        emissiveIntensity,
        transparent: opacity < 1,
        opacity,
      };
    case 'wireframe':
      return {
        color,
        wireframe: true,
        emissive,
        emissiveIntensity,
        transparent: opacity < 1,
        opacity,
      };
    case 'matte':
    default:
      return {
        color,
        metalness: 0.08,
        roughness: 0.72,
        emissive,
        emissiveIntensity,
        transparent: opacity < 1,
        opacity,
      };
  }
};

// ---------------- SERVER 3D MODEL ----------------
const ServerModel: React.FC<{
  config: ServerConfig;
  nodeOpacity?: number;
  materialOverride?: string;
  animationLoop?: SceneNode['animationLoop'];
}> = ({
  config,
  nodeOpacity = 1,
  materialOverride,
  animationLoop,
}) => {
  const fanGroupRef = useRef<THREE.Group>(null);
  const layers = config.layers.length > 0 ? config.layers : [];
  const totalLayerHeight = layers.reduce((acc, l) => acc + l.height, 0);
  const w = Math.max(0.6, config.width);
  const d = Math.max(0.6, config.depth);
  const isOnline = config.powerStatus === 'online';
  const glow = isOnline ? config.glowIntensity * 0.45 : 0.05;
  const effectiveMat = materialOverride ?? config.materialType;
  const serverCount = Math.max(1, Math.min(4, config.serverCount ?? 1));

  useFrame(() => {
    if (!fanGroupRef.current) return;
    if (!config.fanAnimations || !isOnline) {
      fanGroupRef.current.children.forEach((fan) => {
        fan.rotation.z = 0;
      });
      return;
    }
    const t = readNodeAnimClock(animationLoop);
    fanGroupRef.current.children.forEach((fan, idx) => {
      fan.rotation.z = t * (6 + idx * 0.7);
    });
  });

  let currentY = 0.14;
  const clusterWidth = w * (serverCount > 1 ? 1 + (serverCount - 1) * 0.52 : 1);

  return (
    <group>
      {/* Plinth */}
      <RoundedBox args={[clusterWidth + 0.35, 0.14, d + 0.35]} radius={0.05} position={[0, 0.07, 0]} castShadow receiveShadow>
        <meshStandardMaterial {...getMaterialProps(effectiveMat, config.bodyColor, '#000000', 0, nodeOpacity)} />
      </RoundedBox>

      {/* Dynamic Stacked Server Layers */}
      {layers.map((layer, idx) => {
        const lh = Math.max(0.16, layer.height);
        const yPos = currentY + lh / 2;
        currentY += lh + 0.03;
        const mat = getMaterialProps(
          effectiveMat,
          layer.color,
          layer.active && isOnline ? config.ledColor : '#000000',
          layer.active && isOnline ? glow * 0.25 : 0,
          nodeOpacity
        );

        return (
          <group key={layer.id} position={[0, yPos, 0]}>
            <RoundedBox
              args={[w, lh, d]}
              radius={config.borderStyle === 'bevel' ? 0.04 : 0.015}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial {...mat} wireframe={config.borderStyle === 'wireframe'} />
            </RoundedBox>

            {/* Front panel design */}
            {config.frontPanelDesign === 'blades' && (
              <group position={[0, 0, d / 2 + 0.01]}>
                {[-0.28, 0, 0.28].map((xOff, bIdx) => (
                  <mesh key={bIdx} position={[xOff * w, 0, 0]}>
                    <boxGeometry args={[w * 0.22, lh * 0.45, 0.02]} />
                    <meshStandardMaterial color="#141218" roughness={0.5} metalness={0.5} />
                  </mesh>
                ))}
              </group>
            )}
            {config.frontPanelDesign === 'mesh' && (
              <mesh position={[0, 0, d / 2 + 0.01]}>
                <boxGeometry args={[w * 0.82, lh * 0.62, 0.015]} />
                <meshStandardMaterial color="#15141a" roughness={0.9} wireframe />
              </mesh>
            )}
            {config.frontPanelDesign === 'telemetry' && (
              <mesh position={[-w * 0.15, 0, d / 2 + 0.012]}>
                <boxGeometry args={[w * 0.5 * (layer.loadPct / 100), lh * 0.35, 0.015]} />
                <meshStandardMaterial
                  color={config.ledColor}
                  emissive={config.ledColor}
                  emissiveIntensity={isOnline ? 0.9 : 0.1}
                />
              </mesh>
            )}

            {/* LED Indicators */}
            {config.ledIndicators && (
              <group position={[w / 2 - 0.12, 0, d / 2 + 0.015]}>
                <mesh>
                  <sphereGeometry args={[0.028, 10, 10]} />
                  <meshStandardMaterial
                    color={layer.active && isOnline ? config.ledColor : '#52525b'}
                    emissive={layer.active && isOnline ? config.ledColor : '#000000'}
                    emissiveIntensity={layer.active && isOnline ? 1.4 * config.glowIntensity : 0}
                  />
                </mesh>
                {config.rackUnits > 1 && idx === 0 && (
                  <mesh position={[-0.08, 0, 0]}>
                    <sphereGeometry args={[0.022, 8, 8]} />
                    <meshStandardMaterial
                      color={isOnline ? '#34d399' : '#ef4444'}
                      emissive={isOnline ? '#34d399' : '#ef4444'}
                      emissiveIntensity={1}
                    />
                  </mesh>
                )}
              </group>
            )}
          </group>
        );
      })}

      {/* Additional Server Cluster Units when serverCount > 1 */}
      {serverCount > 1 &&
        Array.from({ length: serverCount - 1 }).map((_, cIdx) => (
          <RoundedBox
            key={`srv_unit_${cIdx}`}
            args={[w * 0.42, Math.max(0.45, totalLayerHeight * 0.9), d * 0.88]}
            radius={0.03}
            position={[w * 0.65 + cIdx * (w * 0.48) - (serverCount - 2) * (w * 0.15), 0.14 + Math.max(0.45, totalLayerHeight * 0.9) / 2, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              {...getMaterialProps(effectiveMat, config.bodyColor, config.ledColor, isOnline ? 0.12 : 0, nodeOpacity)}
            />
          </RoundedBox>
        ))}

      {/* Rear / Top Fans */}
      <group ref={fanGroupRef} position={[0, Math.max(0.35, totalLayerHeight * 0.55), -d / 2 - 0.02]}>
        {Array.from({ length: Math.min(4, Math.max(0, config.fanCount)) }).map((_, i, arr) => {
          const span = w * 0.72;
          const x = arr.length === 1 ? 0 : -span / 2 + (i / (arr.length - 1)) * span;
          return (
            <group key={i} position={[x, 0, 0]}>
              <mesh>
                <cylinderGeometry args={[0.13, 0.13, 0.03, 14]} />
                <meshStandardMaterial color="#18181b" metalness={0.5} roughness={0.4} />
              </mesh>
              <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.02]}>
                <boxGeometry args={[0.2, 0.03, 0.02]} />
                <meshStandardMaterial color={config.ledColor} />
              </mesh>
              <mesh rotation={[Math.PI / 2, 0, Math.PI / 2]} position={[0, 0, -0.02]}>
                <boxGeometry args={[0.2, 0.03, 0.02]} />
                <meshStandardMaterial color={config.ledColor} />
              </mesh>
            </group>
          );
        })}
      </group>
    </group>
  );
};

// ---------------- USER GROUP 3D MODEL ----------------
const UserGroupModel: React.FC<{
  config: UserGroupConfig;
  animationLoop?: SceneNode['animationLoop'];
}> = ({
  config,
  animationLoop,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const count = Math.max(1, Math.min(100, config.userCount));
  // Render up to 16 distinct 3D figures cleanly for 1..100 scale without lag
  const visualCount = count <= 12 ? count : Math.min(18, 8 + Math.floor((count - 12) / 9));
  const spreadFactor =
    config.groupSize === 'compact' ? 0.58 : config.groupSize === 'spread' ? 1.15 : 0.85;
  const plinthSize = 1.45 * spreadFactor + (count > 20 ? 0.35 : 0);

  const positions = useMemo(() => {
    if (visualCount === 1) return [[0, 0]] as Array<[number, number]>;
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < visualCount; i++) {
      const ring = i < 6 ? 0 : 1;
      const idxInRing = ring === 0 ? i : i - 6;
      const totalInRing = ring === 0 ? Math.min(6, visualCount) : visualCount - 6;
      const radius = (ring === 0 ? 0.38 : 0.72) * spreadFactor;
      const angle = (idxInRing / totalInRing) * Math.PI * 2 + ring * 0.4;
      pts.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
    }
    return pts;
  }, [visualCount, spreadFactor]);

  useFrame(() => {
    if (!groupRef.current) return;
    if (config.activityStatus === 'offline' || config.animationStyle === 'static') {
      groupRef.current.rotation.y = 0;
      groupRef.current.scale.set(1, 1, 1);
      groupRef.current.children.forEach((child) => {
        child.position.y = 0.14;
      });
      return;
    }
    const t = readNodeAnimClock(animationLoop);
    if (config.animationStyle === 'idle_bob') {
      groupRef.current.rotation.y = 0;
      groupRef.current.scale.set(1, 1, 1);
      groupRef.current.children.forEach((child, i) => {
        child.position.y = 0.14 + Math.sin(t * 2.5 + i * 0.7) * 0.04;
      });
    } else if (config.animationStyle === 'orbit') {
      groupRef.current.scale.set(1, 1, 1);
      groupRef.current.children.forEach((child) => {
        child.position.y = 0.14;
      });
      groupRef.current.rotation.y = t * 0.55;
    } else if (config.animationStyle === 'pulse') {
      groupRef.current.rotation.y = 0;
      groupRef.current.children.forEach((child) => {
        child.position.y = 0.14;
      });
      const s = 1 + Math.sin(t * 3.2) * 0.06;
      groupRef.current.scale.set(s, s, s);
    }
  });

  const statusColor =
    config.activityStatus === 'burst'
      ? '#f59e0b'
      : config.activityStatus === 'offline'
      ? '#52525b'
      : config.activityStatus === 'idle'
      ? '#60a5fa'
      : config.bodyColor;

  return (
    <group>
      {/* Plinth */}
      <RoundedBox args={[plinthSize, 0.14, plinthSize]} radius={0.06} position={[0, 0.07, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#24202b" roughness={0.65} metalness={0.18} />
      </RoundedBox>

      {/* Ring aura for active crowd */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.145, 0]}>
        <ringGeometry args={[plinthSize * 0.36, plinthSize * 0.42, 32]} />
        <meshStandardMaterial
          color={statusColor}
          emissive={statusColor}
          emissiveIntensity={config.activityStatus === 'offline' ? 0 : 0.6}
          side={THREE.DoubleSide}
        />
      </mesh>

      <group ref={groupRef}>
        {config.representation === 'icon_plinth' ? (
          <group position={[0, 0.14, 0]}>
            <mesh position={[0, 0.32, 0]} castShadow>
              <cylinderGeometry args={[0.32, 0.36, 0.5, 24]} />
              <meshStandardMaterial color={statusColor} roughness={0.35} metalness={0.3} />
            </mesh>
            <mesh position={[0, 0.72, 0]} castShadow>
              <sphereGeometry args={[0.2, 20, 20]} />
              <meshStandardMaterial color="#f4efe6" roughness={0.3} />
            </mesh>
          </group>
        ) : (
          positions.map(([x, z], idx) => (
            <group key={idx} position={[x, 0.14, z]} scale={count > 20 ? 0.78 : 0.95}>
              {config.representation === 'cluster_nodes' ? (
                <mesh position={[0, 0.25, 0]} castShadow>
                  <octahedronGeometry args={[0.16, 0]} />
                  <meshStandardMaterial
                    color={statusColor}
                    emissive={statusColor}
                    emissiveIntensity={0.35}
                    roughness={0.3}
                  />
                </mesh>
              ) : (
                <>
                  {/* Stylized 3D Person Figure */}
                  <mesh position={[0, 0.18, 0]} castShadow>
                    <capsuleGeometry args={[0.09, 0.18, 6, 12]} />
                    <meshStandardMaterial color={statusColor} roughness={0.45} metalness={0.15} />
                  </mesh>
                  <mesh position={[0, 0.43, 0]} castShadow>
                    <sphereGeometry args={[0.085, 14, 14]} />
                    <meshStandardMaterial
                      color={config.representation === 'isometric_avatars' ? '#f4efe6' : '#e2d9f3'}
                      roughness={0.35}
                    />
                  </mesh>
                </>
              )}
            </group>
          ))
        )}
      </group>
    </group>
  );
};

// ---------------- DATABASE 3D MODEL ----------------
const DatabaseModel: React.FC<{
  config: DatabaseConfig;
  nodeOpacity?: number;
  materialOverride?: string;
  animationLoop?: SceneNode['animationLoop'];
}> = ({
  config,
  nodeOpacity = 1,
  materialOverride,
  animationLoop,
}) => {
  const ringRef = useRef<THREE.Mesh>(null);
  const radius = Math.max(0.32, config.cylinderRadius);
  const totalH = Math.max(0.45, config.cylinderHeight);
  const layers = config.storageLayers.length > 0 ? config.storageLayers : [];
  const platterH = totalH / Math.max(1, layers.length);
  const replicas = Math.max(0, Math.min(4, config.replicas ?? 0));
  const effectiveMat = materialOverride ?? 'anodized';

  useFrame(() => {
    if (!ringRef.current) return;
    if (!config.queryAnimation) {
      ringRef.current.rotation.z = 0;
      ringRef.current.scale.set(1, 1, 1);
      return;
    }
    const t = readNodeAnimClock(animationLoop);
    ringRef.current.rotation.z = t * 1.8;
    const pulse = 1 + Math.sin(t * 4) * 0.06;
    ringRef.current.scale.set(pulse, pulse, 1);
  });

  const rwColor =
    config.rwIndicator === 'read'
      ? '#38bdf8'
      : config.rwIndicator === 'write'
      ? '#f59e0b'
      : config.rwIndicator === 'read_write'
      ? '#34d399'
      : '#64748b';

  return (
    <group>
      <RoundedBox args={[radius * 2.35, 0.14, radius * 2.35]} radius={0.05} position={[0, 0.07, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={config.bodyColor} roughness={0.6} metalness={0.25} />
      </RoundedBox>

      {layers.map((layer, idx) => {
        const y = 0.16 + idx * (platterH + 0.04) + platterH / 2;
        return (
          <group key={layer.id} position={[0, y, 0]}>
            <mesh castShadow receiveShadow>
              <cylinderGeometry args={[radius, radius, platterH * 0.88, 28]} />
              <meshStandardMaterial
                {...getMaterialProps(
                  effectiveMat,
                  layer.color || config.layerColor,
                  layer.active && config.activeStatus === 'online' ? layer.color : '#000',
                  layer.active ? 0.18 : 0,
                  nodeOpacity
                )}
              />
            </mesh>
            {/* Ring groove */}
            <mesh position={[0, platterH * 0.44, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[radius * 0.98, 0.018, 8, 28]} />
              <meshStandardMaterial color="#141312" metalness={0.6} roughness={0.3} transparent={nodeOpacity < 1} opacity={nodeOpacity} />
            </mesh>
          </group>
        );
      })}

      {/* Visual Replica Nodes */}
      {replicas > 0 &&
        Array.from({ length: replicas }).map((_, rIdx) => {
          const rz = replicas === 1 ? 0 : -0.35 + (rIdx / Math.max(1, replicas - 1)) * 0.7;
          return (
            <mesh key={`rep_${rIdx}`} position={[radius + 0.28, 0.28, rz]} castShadow>
              <cylinderGeometry args={[radius * 0.32, radius * 0.32, 0.38, 18]} />
              <meshStandardMaterial
                {...getMaterialProps(effectiveMat, config.layerColor, rwColor, 0.25, nodeOpacity)}
              />
            </mesh>
          );
        })}

      {/* Data Capacity / R-W Indicator Ring */}
      <mesh
        ref={ringRef}
        position={[0, 0.18 + layers.length * (platterH + 0.04) + 0.04, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[radius * 0.45, radius * 0.72, 24, 1, 0, (Math.PI * 2 * config.storageUsedPct) / 100]} />
        <meshStandardMaterial
          color={rwColor}
          emissive={rwColor}
          emissiveIntensity={config.activeStatus === 'offline' ? 0 : 0.85}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
};

// ---------------- API GATEWAY 3D MODEL ----------------
const ApiGatewayModel: React.FC<{
  config: ApiGatewayConfig;
  animationLoop?: SceneNode['animationLoop'];
}> = ({
  config,
  animationLoop,
}) => {
  const rotorRef = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (!rotorRef.current) return;
    if (!config.processingAnimation) {
      rotorRef.current.rotation.y = 0;
      return;
    }
    rotorRef.current.rotation.y = readNodeAnimClock(animationLoop) * 1.4;
  });

  const ingress = Math.min(6, Math.max(1, config.entryPoints));
  const egress = Math.min(6, Math.max(1, config.outgoingConnections));

  return (
    <group>
      <RoundedBox args={[1.65, 0.14, 1.45]} radius={0.05} position={[0, 0.07, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#231f2e" roughness={0.6} metalness={0.25} />
      </RoundedBox>
      {/* Main Hex Hub */}
      <mesh position={[0, 0.44, 0]} castShadow>
        <cylinderGeometry args={[0.52, 0.58, 0.56, 6]} />
        <meshStandardMaterial color={config.gatewayColor} metalness={0.45} roughness={0.3} />
      </mesh>
      {/* Rotating Routing Halo */}
      <mesh ref={rotorRef} position={[0, 0.76, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.42, 0.035, 8, 6]} />
        <meshStandardMaterial
          color="#e9d5ff"
          emissive={config.gatewayColor}
          emissiveIntensity={1.1}
        />
      </mesh>
      {/* Entry Point Pylons (West/Ingress) */}
      {Array.from({ length: ingress }).map((_, i) => {
        const z = ingress === 1 ? 0 : -0.42 + (i / (ingress - 1)) * 0.84;
        return (
          <mesh key={`in_${i}`} position={[-0.68, 0.28, z]} castShadow>
            <boxGeometry args={[0.14, 0.28, 0.12]} />
            <meshStandardMaterial color="#60a5fa" emissive="#60a5fa" emissiveIntensity={0.4} />
          </mesh>
        );
      })}
      {/* Outgoing Pylons (East/Egress) */}
      {Array.from({ length: egress }).map((_, i) => {
        const z = egress === 1 ? 0 : -0.45 + (i / (egress - 1)) * 0.9;
        return (
          <mesh key={`out_${i}`} position={[0.68, 0.28, z]} castShadow>
            <boxGeometry args={[0.14, 0.28, 0.12]} />
            <meshStandardMaterial color="#34d399" emissive="#34d399" emissiveIntensity={0.4} />
          </mesh>
        );
      })}
    </group>
  );
};

// ---------------- NETWORK / COMPUTING / SOFTWARE / CUSTOM MODELS ----------------
const GenericSpecializedModel: React.FC<{
  node: SceneNode;
  isSelected?: boolean;
  nodeOpacity?: number;
  materialOverride?: string;
}> = ({ node, isSelected = false, nodeOpacity = 1, materialOverride }) => {
  const animRef = useRef<THREE.Group>(null);
  const frontTextRef = useRef<THREE.Group>(null);
  const backTextRef = useRef<THREE.Group>(null);
  const { config, type } = node;

  useFrame((state) => {
    if (!animRef.current) return;
    if (config.kind === 'custom' && config.geometryType === 'text') {
      if (frontTextRef.current && backTextRef.current) {
        const camLocalZ = animRef.current.worldToLocal(state.camera.position.clone()).z;
        const showFront = camLocalZ >= 0;
        frontTextRef.current.visible = showFront;
        backTextRef.current.visible = !showFront;
      }
    }
    const t = readNodeAnimClock(node.animationLoop);
    if (config.kind === 'custom') {
      const baseY =
        config.geometryType === 'text'
          ? Math.max(0.32, config.height) / 2 + 0.06
          : 0.16 + config.height / 2;
      if (config.animationBehavior !== 'spin' && config.animationBehavior !== 'orbit') {
        animRef.current.rotation.y = 0;
      }
      if (config.animationBehavior !== 'float') {
        animRef.current.position.y = baseY;
      }
      if (config.animationBehavior !== 'pulse') {
        animRef.current.scale.set(1, 1, 1);
      }
      if (config.animationBehavior === 'spin') animRef.current.rotation.y = t * 1.2;
      if (config.animationBehavior === 'float') {
        animRef.current.position.y = baseY + Math.sin(t * 2.2) * 0.1;
      }
      if (config.animationBehavior === 'pulse') {
        const s = 1 + Math.sin(t * 3) * 0.08;
        animRef.current.scale.set(s, s, s);
      }
      if (config.animationBehavior === 'orbit') animRef.current.rotation.y = t * 1.4;
    } else if (config.kind === 'software') {
      animRef.current.rotation.y = config.processingAnimation ? t * 0.65 : 0;
    } else if (config.kind === 'network') {
      if (config.pulseAnimation) {
        const s = 1 + Math.sin(t * 2.5) * 0.03;
        animRef.current.scale.set(s, 1, s);
      } else {
        animRef.current.scale.set(1, 1, 1);
      }
    }
  });

  if (config.kind === 'custom') {
    const c = config as CustomObjectConfig;
    if (c.geometryType === 'text_2d') {
      const plaqueW = Math.max(0.6, c.width);
      const plaqueH = Math.max(0.32, c.height);
      return (
        <group>
          <mesh position={[0, plaqueH / 2 + 0.04, 0]} userData={{ isOverlayHelper: true }}>
            <boxGeometry args={[plaqueW, plaqueH, 0.24]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        </group>
      );
    }

    if (c.geometryType === 'text') {
      const ts = resolveTextStyle(node.textStyle);
      const textColor = node.textStyle?.color ?? c.bodyColor;
      const textOpacity = Math.min(nodeOpacity, c.opacity, ts.colorOpacity ?? 1);
      const plaqueW = Math.max(0.6, c.width);
      const plaqueH = Math.max(0.32, c.height);
      const plaqueD = Math.max(0.06, c.depth * 0.35);
      const bgAlpha = node.textStyle ? ts.bgOpacity : 0.65;
      const showPlaque = bgAlpha > 0.02 || (materialOverride ?? c.materialType) === 'wireframe';
      const plaqueMat = getMaterialProps(
        materialOverride ?? c.materialType,
        node.textStyle ? ts.bgColor : '#1f1c24',
        isSelected ? '#8b5cf6' : '#000000',
        isSelected ? 0.14 : 0,
        Math.min(nodeOpacity, c.opacity, bgAlpha * 0.9)
      );
      const glyphScaleX = Math.max(0.35, plaqueW / 1.8);
      const glyphScaleY = Math.max(0.35, plaqueH / 0.6);
      const glyphText = c.textContent || c.objectName;
      const frontZ = showPlaque ? plaqueD / 2 + 0.014 : 0.002;

      return (
        <group>
          <group ref={animRef} position={[0, plaqueH / 2 + 0.06, 0]}>
            {/* Full WxHxD hit volume so dragging/selecting text in 3D hits anywhere on the box */}
            <mesh userData={{ isOverlayHelper: true }}>
              <boxGeometry args={[plaqueW, plaqueH, Math.max(0.24, plaqueD)]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>

            {showPlaque && (
              <RoundedBox args={[plaqueW, plaqueH, plaqueD]} radius={0.04} castShadow receiveShadow>
                <meshStandardMaterial {...plaqueMat} />
              </RoundedBox>
            )}

            <group scale={[glyphScaleX, glyphScaleY, 1]}>
              <group ref={frontTextRef}>
                <Text
                  position={[0, 0, frontZ]}
                  fontSize={0.25 * (ts.size / 12)}
                  maxWidth={ts.boxWidth ? (ts.boxWidth / 140) * 1.72 : 1.72}
                  color={textColor}
                  fillOpacity={textOpacity}
                  fontWeight={ts.bold ? 700 : 600}
                  fontStyle={ts.italic ? 'italic' : 'normal'}
                  textAlign={ts.align ?? 'center'}
                  anchorX="center"
                  anchorY="middle"
                  outlineWidth={0.012}
                  outlineColor="#141312"
                >
                  {glyphText}
                </Text>
              </group>
              <group ref={backTextRef} visible={false}>
                <Text
                  position={[0, 0, -frontZ]}
                  rotation={[0, Math.PI, 0]}
                  fontSize={0.25 * (ts.size / 12)}
                  maxWidth={ts.boxWidth ? (ts.boxWidth / 140) * 1.72 : 1.72}
                  color={textColor}
                  fillOpacity={textOpacity}
                  fontWeight={ts.bold ? 700 : 600}
                  fontStyle={ts.italic ? 'italic' : 'normal'}
                  textAlign={ts.align ?? 'center'}
                  anchorX="center"
                  anchorY="middle"
                  outlineWidth={0.012}
                  outlineColor="#141312"
                >
                  {glyphText}
                </Text>
              </group>
            </group>
          </group>
        </group>
      );
    }

    const mat = getMaterialProps(
      materialOverride ?? c.materialType,
      c.bodyColor,
      c.accentColor,
      (materialOverride ?? c.materialType) === 'wireframe' ? 0.5 : 0.15,
      Math.min(nodeOpacity, c.opacity)
    );
    return (
      <group>
        <RoundedBox args={[Math.max(1, c.width + 0.3), 0.12, Math.max(1, c.depth + 0.3)]} radius={0.04} position={[0, 0.06, 0]} receiveShadow>
          <meshStandardMaterial color="#221f26" roughness={0.7} />
        </RoundedBox>
        <group ref={animRef} position={[0, 0.16 + c.height / 2, 0]}>
          {c.geometryType === 'empty' ? (
            <mesh>
              <boxGeometry args={[c.width, c.height, c.depth]} />
              <meshStandardMaterial color={c.bodyColor} wireframe transparent opacity={0.5} />
            </mesh>
          ) : (
            <mesh castShadow receiveShadow>
              {c.geometryType === 'box' && <boxGeometry args={[c.width, c.height, c.depth]} />}
              {c.geometryType === 'cylinder' && (
                <cylinderGeometry args={[c.width * 0.45, c.width * 0.45, c.height, 24]} />
              )}
              {c.geometryType === 'sphere' && <sphereGeometry args={[c.width * 0.45, 24, 24]} />}
              {c.geometryType === 'cone' && <coneGeometry args={[c.width * 0.48, c.height, 24]} />}
              {c.geometryType === 'torus' && (
                <torusGeometry args={[c.width * 0.38, c.height * 0.16, 14, 28]} />
              )}
              {c.geometryType === 'octahedron' && <octahedronGeometry args={[c.width * 0.5, 0]} />}
              <meshStandardMaterial {...mat} />
            </mesh>
          )}
        </group>
      </group>
    );
  }

  if (config.kind === 'computing') {
    const c = config as ComputingDeviceConfig;
    // Laptop matching the reference aesthetic!
    if (type === 'laptop') {
      return (
        <group>
          <RoundedBox args={[1.45, 0.16, 1.35]} radius={0.07} position={[0, 0.08, 0]} castShadow receiveShadow>
            <meshStandardMaterial color="#e7e0d6" roughness={0.7} metalness={0.05} />
          </RoundedBox>
          {/* Laptop base */}
          <RoundedBox args={[0.92, 0.06, 0.66]} radius={0.02} position={[0, 0.19, 0.08]} castShadow>
            <meshStandardMaterial color={c.bodyColor} roughness={0.4} metalness={0.35} />
          </RoundedBox>
          {/* Keyboard pad */}
          <mesh position={[0, 0.225, 0.03]}>
            <boxGeometry args={[0.72, 0.01, 0.34]} />
            <meshStandardMaterial color="#3b3632" roughness={0.8} />
          </mesh>
          {/* Hinged Screen */}
          <group position={[0, 0.22, -0.23]} rotation={[-(Math.PI - (c.lidAngle * Math.PI) / 180), 0, 0]}>
            <RoundedBox args={[0.92, 0.62, 0.04]} radius={0.02} position={[0, 0.31, 0]} castShadow>
              <meshStandardMaterial color="#201d1a" roughness={0.35} metalness={0.4} />
            </RoundedBox>
            <mesh position={[0, 0.31, 0.022]}>
              <planeGeometry args={[0.82, 0.52]} />
              <meshStandardMaterial
                color={c.screenColor}
                emissive={c.screenColor}
                emissiveIntensity={c.activeStatus === 'offline' ? 0 : 0.45}
              />
            </mesh>
          </group>
        </group>
      );
    }

    if (type === 'mobile') {
      return (
        <group>
          <RoundedBox args={[1.1, 0.14, 1.1]} radius={0.06} position={[0, 0.07, 0]} castShadow receiveShadow>
            <meshStandardMaterial color="#25222a" roughness={0.65} />
          </RoundedBox>
          <RoundedBox args={[0.48, 0.88, 0.09]} radius={0.03} position={[0, 0.58, 0]} castShadow>
            <meshStandardMaterial color={c.bodyColor} metalness={0.45} roughness={0.3} />
          </RoundedBox>
          <mesh position={[0, 0.58, 0.048]}>
            <planeGeometry args={[0.4, 0.74]} />
            <meshStandardMaterial color={c.screenColor} emissive={c.screenColor} emissiveIntensity={0.5} />
          </mesh>
        </group>
      );
    }

    // Desktop / VM / Container / Cloud Server / Microservice
    const count = Math.min(4, Math.max(1, c.instancesCount));
    return (
      <group>
        <RoundedBox args={[1.45, 0.14, 1.3]} radius={0.06} position={[0, 0.07, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#242229" roughness={0.6} />
        </RoundedBox>
        {Array.from({ length: count }).map((_, i) => {
          const x = count === 1 ? 0 : -0.36 + (i % 2) * 0.72;
          const z = count <= 2 ? 0 : i < 2 ? -0.28 : 0.28;
          return (
            <group key={i} position={[x, 0.38, z]}>
              <RoundedBox args={[count > 1 ? 0.56 : 0.88, 0.46, count > 2 ? 0.44 : 0.72]} radius={0.04} castShadow>
                <meshStandardMaterial
                  color={c.bodyColor}
                  metalness={type === 'container' ? 0.55 : 0.3}
                  roughness={0.35}
                  transparent={type === 'virtual_machine'}
                  opacity={type === 'virtual_machine' ? 0.8 : 1}
                />
              </RoundedBox>
              <mesh position={[0, 0.24, 0]}>
                <boxGeometry args={[0.32, 0.03, 0.32]} />
                <meshStandardMaterial color={c.accentColor} emissive={c.accentColor} emissiveIntensity={0.8} />
              </mesh>
            </group>
          );
        })}
      </group>
    );
  }

  if (config.kind === 'network') {
    const c = config as NetworkDeviceConfig;
    return (
      <group>
        <RoundedBox args={[1.45, 0.14, 1.25]} radius={0.06} position={[0, 0.07, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#1f232c" roughness={0.6} />
        </RoundedBox>
        <group ref={animRef}>
          <RoundedBox args={[1.15, 0.32, 0.85]} radius={0.04} position={[0, 0.3, 0]} castShadow>
            <meshStandardMaterial color={c.bodyColor} metalness={0.45} roughness={0.35} />
          </RoundedBox>
          {/* Port indicator bar */}
          {Array.from({ length: Math.min(8, c.portCount) }).map((_, i, arr) => (
            <mesh key={i} position={[-0.4 + (i / Math.max(1, arr.length - 1)) * 0.8, 0.3, 0.43]}>
              <boxGeometry args={[0.06, 0.06, 0.02]} />
              <meshStandardMaterial color={c.accentColor} emissive={c.accentColor} emissiveIntensity={0.9} />
            </mesh>
          ))}
          {/* Antennas for Router/DNS */}
          {Array.from({ length: Math.min(4, c.antennaCount) }).map((_, i, arr) => (
            <mesh key={`ant_${i}`} position={[-0.36 + (i / Math.max(1, arr.length - 1)) * 0.72, 0.64, -0.28]}>
              <cylinderGeometry args={[0.02, 0.03, 0.42, 8]} />
              <meshStandardMaterial color={c.accentColor} metalness={0.6} roughness={0.3} />
            </mesh>
          ))}
          {/* Firewall Shield */}
          {c.shieldActive && (
            <mesh position={[0, 0.52, 0.48]}>
              <boxGeometry args={[1.05, 0.65, 0.04]} />
              <meshStandardMaterial
                color={c.accentColor}
                emissive={c.accentColor}
                emissiveIntensity={0.5}
                transparent
                opacity={0.42}
              />
            </mesh>
          )}
        </group>
      </group>
    );
  }

  // Software Components
  const s = config as SoftwareServiceConfig;
  return (
    <group>
      <RoundedBox args={[1.4, 0.14, 1.3]} radius={0.06} position={[0, 0.07, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#1f2128" roughness={0.6} />
      </RoundedBox>
      <RoundedBox args={[0.96, 0.48, 0.82]} radius={0.05} position={[0, 0.38, 0]} castShadow>
        <meshStandardMaterial color={s.bodyColor} metalness={0.3} roughness={0.4} />
      </RoundedBox>
      <group ref={animRef} position={[0, 0.76, 0]}>
        {type === 'ai_agent' || type === 'mcp_server' ? (
          <mesh castShadow>
            <icosahedronGeometry args={[0.22, 0]} />
            <meshStandardMaterial
              color={s.accentColor}
              emissive={s.accentColor}
              emissiveIntensity={0.7}
              metalness={0.4}
              roughness={0.2}
            />
          </mesh>
        ) : type === 'queue' ? (
          <group>
            {[-0.24, 0, 0.24].map((x, idx) => (
              <mesh key={idx} position={[x, 0, 0]} castShadow>
                <boxGeometry args={[0.16, 0.16, 0.32]} />
                <meshStandardMaterial color={s.accentColor} emissive={s.accentColor} emissiveIntensity={0.4} />
              </mesh>
            ))}
          </group>
        ) : (
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.24, 0.045, 10, 24]} />
            <meshStandardMaterial color={s.accentColor} emissive={s.accentColor} emissiveIntensity={0.75} />
          </mesh>
        )}
      </group>
    </group>
  );
};

// ---------------- MAIN NODE 3D WRAPPER ----------------
export const Node3DRenderer: React.FC<Node3DRendererProps> = ({
  node,
  isSelected,
  showLabels,
  onRegisterObject,
  onStartDirectDrag,
  onNodeRightDown,
  onStartPortDrag,
  onHoverConnectionPoint,
}) => {
  const [localHovered, setLocalHovered] = useState(false);
  const [hoveredPortId, setHoveredPortId] = useState<string | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);

  const selectNode = useWorkspaceStore((s) => s.selectNode);
  const transformMode = useWorkspaceStore((s) => s.transformMode);
  const isSpaceHandActive = useWorkspaceStore((s) => s.isSpaceHandActive);
  const isPresenting = useWorkspaceStore((s) => s.isPresenting);
  const connectingFrom = useWorkspaceStore((s) => s.connectingFrom);
  const reconnectingEndpoint = useWorkspaceStore((s) => s.reconnectingEndpoint);
  const hoveredSnapTarget = useWorkspaceStore((s) => s.hoveredSnapTarget);
  const startConnecting = useWorkspaceStore((s) => s.startConnecting);
  const cancelConnecting = useWorkspaceStore((s) => s.cancelConnecting);
  const completeConnection = useWorkspaceStore((s) => s.completeConnection);
  const completeReconnectingEndpoint = useWorkspaceStore((s) => s.completeReconnectingEndpoint);
  const setHoveredSnapTarget = useWorkspaceStore((s) => s.setHoveredSnapTarget);
  const placeTextNode = useWorkspaceStore((s) => s.placeTextNode);
  const place2DTextNode = useWorkspaceStore((s) => s.place2DTextNode);
  const hoveredNodeId = useWorkspaceStore((s) => s.hoveredNodeId);
  const hoveredGroupId = useWorkspaceStore((s) => s.hoveredGroupId);
  const setHoveredNode = useWorkspaceStore((s) => s.setHoveredNode);
  const renamingTarget = useWorkspaceStore((s) => s.renamingTarget);
  const setRenamingTarget = useWorkspaceStore((s) => s.setRenamingTarget);
  const renameNode = useWorkspaceStore((s) => s.renameNode);
  const updateNodeLabelPlacement = useWorkspaceStore((s) => s.updateNodeLabelPlacement);
  const updateNodeTextStyle = useWorkspaceStore((s) => s.updateNodeTextStyle);
  const activeScene = useWorkspaceStore((s) => s.getActiveScene());

  const isEditingHere =
    renamingTarget?.kind === 'node' &&
    renamingTarget.id === node.id &&
    renamingTarget.source === 'viewport';
  const defaultNodeSize = activeScene.defaultNodeLabelSize ?? 12;
  const resolvedText = resolveTextStyle(node.textStyle, defaultNodeSize);
  const labelMode = getEffectiveLabelMode(activeScene);

  const isHovered =
    !isPresenting &&
    (localHovered ||
      hoveredNodeId === node.id ||
      (hoveredGroupId !== null && node.groupId === hoveredGroupId));
  const isHandBlocked = isSpaceHandActive || transformMode === 'hand' || isPresenting;
  const isWireActive = connectingFrom !== null || reconnectingEndpoint !== null;
  const showPorts =
    !isPresenting &&
    !isHandBlocked &&
    (isSelected || isHovered || transformMode === 'connect' || isWireActive);

  const localBounds = useMemo(() => getNodeLocalBounds(node), [node]);

  // Apply general opacity / material override cleanly across child meshes when set on SceneNode
  const nodeOpacity = node.opacity ?? 1;
  const materialOverride = node.materialOverride;
  const nodeRenderOrder = node.renderOrder ?? 0;

  React.useLayoutEffect(() => {
    if (!groupRef.current) return;
    groupRef.current.renderOrder = nodeRenderOrder;
    groupRef.current.traverse((obj) => {
      obj.renderOrder = obj.userData?.isOverlayHelper ? nodeRenderOrder + 1 : nodeRenderOrder;
    });
  }, [nodeRenderOrder, node.config, node.type, isSelected, isHovered, showPorts]);

  React.useLayoutEffect(() => {
    if (!groupRef.current) return;
    groupRef.current.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (mesh.userData?.isOverlayHelper) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if (!m || !(m instanceof THREE.MeshStandardMaterial)) return;
          if (!materialOverride && nodeOpacity >= 1) {
            if (m.userData.__overrideApplied && m.userData.__baseMatProps) {
              const base = m.userData.__baseMatProps as {
                transparent: boolean;
                opacity: number;
                wireframe: boolean;
                metalness: number;
                roughness: number;
              };
              m.transparent = base.transparent;
              m.opacity = base.opacity;
              m.wireframe = base.wireframe;
              m.metalness = base.metalness;
              m.roughness = base.roughness;
              m.needsUpdate = true;
            }
            m.userData.__overrideApplied = false;
            delete m.userData.__baseMatProps;
            return;
          }

          if (!m.userData.__baseMatProps) {
            m.userData.__baseMatProps = {
              transparent: m.transparent,
              opacity: m.opacity,
              wireframe: m.wireframe,
              metalness: m.metalness,
              roughness: m.roughness,
            };
          }
          const base = m.userData.__baseMatProps as {
            transparent: boolean;
            opacity: number;
            wireframe: boolean;
            metalness: number;
            roughness: number;
          };
          m.transparent = base.transparent;
          m.opacity = base.opacity;
          m.wireframe = base.wireframe;
          m.metalness = base.metalness;
          m.roughness = base.roughness;

          if (nodeOpacity < 1) {
            m.transparent = true;
            m.opacity = Math.min(base.opacity, nodeOpacity);
          }
          if (materialOverride) {
            if (materialOverride === 'wireframe') {
              m.wireframe = true;
            } else {
              m.wireframe = false;
              if (materialOverride === 'metallic') {
                m.metalness = 0.78;
                m.roughness = 0.22;
              } else if (materialOverride === 'glass') {
                m.metalness = 0.1;
                m.roughness = 0.1;
                m.transparent = true;
                m.opacity = Math.min(nodeOpacity, 0.65);
              } else if (materialOverride === 'anodized') {
                m.metalness = 0.45;
                m.roughness = 0.36;
              } else if (materialOverride === 'matte') {
                m.metalness = 0.08;
                m.roughness = 0.75;
              }
            }
          }
          m.userData.__overrideApplied = true;
          m.needsUpdate = true;
        });
      }
    });
  }, [nodeOpacity, materialOverride, node.config, node.type]);

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (isHandBlocked) return;
    if (e.button === 2) {
      e.stopPropagation();
      onNodeRightDown?.(node.id, e);
      return;
    }
    if (e.button !== 0) return;
    e.stopPropagation();

    if (transformMode === 'text') {
      placeTextNode([e.point.x, Math.max(0, e.point.y), e.point.z], {
        bypassSnap: e.altKey,
      });
      return;
    }

    if (transformMode === 'text_2d') {
      place2DTextNode([e.point.x, Math.max(0, e.point.y), e.point.z], {
        bypassSnap: e.altKey,
      });
      return;
    }

    if (transformMode === 'connect') {
      const closestPort = findClosestPortId(node, e.point);
      if (!connectingFrom) {
        startConnecting(node.id, closestPort);
        onStartPortDrag?.(node.id, closestPort, e.clientX, e.clientY);
      } else if (connectingFrom.nodeId !== node.id) {
        completeConnection(node.id, closestPort);
      }
      return;
    }

    const deep = e.ctrlKey || e.metaKey;
    const additive = e.shiftKey;

    // If clicking an already-selected node without modifier in Select mode, allow immediate group/selection drag without collapsing multi-selection
    if (!isSelected || additive || deep) {
      selectNode(node.id, { additive, deep });
    }

    if (transformMode === 'select' && !node.locked && !additive && !deep) {
      onStartDirectDrag?.(node.id, e);
    }
  };

  const handlePortPointerDown = (e: ThreeEvent<PointerEvent>, portId: string) => {
    if (isHandBlocked || e.button !== 0) return;
    e.stopPropagation();
    if (reconnectingEndpoint) {
      if (reconnectingEndpoint.fixedNodeId !== node.id) {
        completeReconnectingEndpoint(node.id, portId);
      }
      return;
    }
    if (!connectingFrom) {
      startConnecting(node.id, portId);
      onStartPortDrag?.(node.id, portId, e.clientX, e.clientY);
    } else if (connectingFrom.nodeId !== node.id) {
      completeConnection(node.id, portId);
    } else if (connectingFrom.portId === portId) {
      cancelConnecting();
    } else {
      startConnecting(node.id, portId);
      onStartPortDrag?.(node.id, portId, e.clientX, e.clientY);
    }
  };

  const setNodeGroupRef = useCallback(
    (el: THREE.Group | null) => {
      groupRef.current = el;
      onRegisterObject(node.id, el);
    },
    [node.id, onRegisterObject]
  );

  if (node.visible === false) return null;

  const is3DTextObjectNode =
    node.config.kind === 'custom' && node.config.geometryType === 'text';
  const is2DTextObjectNode =
    node.config.kind === 'custom' && node.config.geometryType === 'text_2d';
  const badgeText = is2DTextObjectNode
    ? node.config.kind === 'custom'
      ? node.config.textContent || node.name
      : node.name
    : node.config.kind === 'user_group'
    ? `${node.name} (×${node.config.userCount})`
    : node.config.kind === 'server'
    ? `${node.name} (${node.config.layers.length}L)`
    : node.name;

  const nodeLabelPos = getNodeLabelPositions(node);

  const modeAllowsNodeLabel =
    labelMode === 'all' ||
    labelMode === 'nodes' ||
    (labelMode === 'selected' && (isSelected || isHovered));
  const shouldRenderNodeLabel =
    isEditingHere ||
    (is2DTextObjectNode && resolvedText.visible !== false) ||
    (!is3DTextObjectNode && showLabels && modeAllowsNodeLabel && resolvedText.visible !== false);

  return (
    <>
      <group
        ref={setNodeGroupRef}
        renderOrder={nodeRenderOrder}
        position={node.position}
        rotation={node.rotation}
        scale={node.scale}
        onPointerDown={handlePointerDown}
      onDoubleClick={(e) => {
        if (isHandBlocked || node.locked) return;
        e.stopPropagation();
        setRenamingTarget({ kind: 'node', id: node.id, source: 'viewport' });
      }}
      onPointerMove={(e) => {
        if (connectingFrom && connectingFrom.nodeId !== node.id) {
          onHoverConnectionPoint?.(e.point.clone());
        }
      }}
      onPointerOver={(e) => {
        if (isHandBlocked) return;
        e.stopPropagation();
        setLocalHovered(true);
        setHoveredNode(node.id);
      }}
      onPointerOut={() => {
        setLocalHovered(false);
        if (hoveredNodeId === node.id) setHoveredNode(null);
      }}
    >
      {/* Figma-Style 3D Bounding Box Outline on Selection or Hover */}
      {!isPresenting && (isSelected || isHovered) && (
        <group>
          <WireframeBox3D
            min={localBounds.min}
            max={localBounds.max}
            color={isSelected ? (node.locked ? '#f59e0b' : '#a78bfa') : '#64748b'}
            lineWidth={isSelected ? 1.8 : 1.1}
            dashed={!isSelected}
            opacity={isSelected ? 0.95 : 0.65}
          />
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} userData={{ isOverlayHelper: true }}>
            <ringGeometry args={[1.05, 1.11, 32]} />
            <meshBasicMaterial
              color={isSelected ? (node.locked ? '#f59e0b' : '#a78bfa') : '#64748b'}
              side={THREE.DoubleSide}
              transparent
              opacity={isSelected ? 0.45 : 0.25}
            />
          </mesh>
        </group>
      )}

      {/* Specialized 3D Model */}
      {node.config.kind === 'server' ? (
        <ServerModel
          config={node.config}
          nodeOpacity={nodeOpacity}
          materialOverride={materialOverride}
          animationLoop={node.animationLoop}
        />
      ) : node.config.kind === 'user_group' ? (
        <UserGroupModel config={node.config} animationLoop={node.animationLoop} />
      ) : node.config.kind === 'database' ? (
        <DatabaseModel
          config={node.config}
          nodeOpacity={nodeOpacity}
          materialOverride={materialOverride}
          animationLoop={node.animationLoop}
        />
      ) : node.config.kind === 'api_gateway' ? (
        <ApiGatewayModel config={node.config} animationLoop={node.animationLoop} />
      ) : (
        <GenericSpecializedModel
          node={node}
          isSelected={isSelected}
          nodeOpacity={nodeOpacity}
          materialOverride={materialOverride}
        />
      )}

      {/* Interactive Connection Ports */}
      {showPorts &&
        node.ports.map((port) => {
          const isSourcePort =
            (connectingFrom?.nodeId === node.id && connectingFrom?.portId === port.id) ||
            (reconnectingEndpoint?.fixedNodeId === node.id &&
              reconnectingEndpoint?.fixedPortId === port.id);
          const isBlockedSelfPort =
            (connectingFrom !== null && connectingFrom.nodeId === node.id && !isSourcePort) ||
            (reconnectingEndpoint !== null &&
              reconnectingEndpoint.fixedNodeId === node.id &&
              !isSourcePort);
          if (isBlockedSelfPort) return null;

          const activeOriginNodeId = connectingFrom?.nodeId ?? reconnectingEndpoint?.fixedNodeId ?? null;
          const isValidCandidate = activeOriginNodeId !== null && activeOriginNodeId !== node.id;
          const isSnappedHere =
            hoveredSnapTarget?.nodeId === node.id && hoveredSnapTarget?.portId === port.id;
          const isTargetHovered = hoveredPortId === port.id;
          const isTargetCandidate = isValidCandidate && (isSnappedHere || isTargetHovered);
          const portColor = isSourcePort
            ? '#c084fc'
            : isTargetCandidate
            ? '#4ade80'
            : isValidCandidate
            ? '#38bdf8'
            : isTargetHovered
            ? '#a78bfa'
            : '#38bdf8';
          const portRadius = isSnappedHere
            ? 0.145
            : isSourcePort || isTargetHovered
            ? 0.125
            : isValidCandidate
            ? 0.105
            : 0.09;
          return (
            <group key={port.id} position={port.localOffset}>
              <mesh
                userData={{ isOverlayHelper: true }}
                onPointerDown={(e) => handlePortPointerDown(e, port.id)}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setHoveredPortId(port.id);
                  document.body.style.cursor = 'crosshair';
                  if (isValidCandidate) {
                    setHoveredSnapTarget({ nodeId: node.id, portId: port.id });
                    onHoverConnectionPoint?.(getPortWorldPosition(node, port.id));
                  }
                }}
                onPointerOut={() => {
                  setHoveredPortId((prev) => (prev === port.id ? null : prev));
                  if (!useWorkspaceStore.getState().reconnectingEndpoint) {
                    document.body.style.cursor = 'auto';
                  }
                }}
              >
                <sphereGeometry args={[0.19, 12, 12]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
              <mesh userData={{ isOverlayHelper: true }} raycast={() => null}>
                <sphereGeometry args={[portRadius, 14, 14]} />
                <meshStandardMaterial
                  color={portColor}
                  emissive={portColor}
                  emissiveIntensity={
                    isSnappedHere ? 2.1 : isSourcePort || isTargetHovered ? 1.6 : isValidCandidate ? 1.35 : 1.15
                  }
                />
              </mesh>
              {(isTargetCandidate || isSourcePort) && (
                <mesh
                  rotation={[Math.PI / 2, 0, 0]}
                  userData={{ isOverlayHelper: true }}
                  raycast={() => null}
                >
                  <torusGeometry args={[portRadius + 0.065, 0.02, 8, 24]} />
                  <meshStandardMaterial
                    color={portColor}
                    emissive={portColor}
                    emissiveIntensity={1.5}
                    transparent
                    opacity={isSnappedHere ? 0.95 : 0.7}
                  />
                </mesh>
              )}
            </group>
          );
        })}
      </group>

      {/* World-space Floating Label Box above Node (untransformed by node rotation/scale) */}
      {shouldRenderNodeLabel && (
        <CanvasLabelBox
          labelKey={`node:${node.id}`}
          kind="node"
          nodeId={node.id}
          text={badgeText}
          editValue={
            node.config.kind === 'custom' &&
            (node.config.geometryType === 'text' || node.config.geometryType === 'text_2d')
              ? node.config.textContent || node.name
              : node.name
          }
          style={resolvedText}
          anchorWorld={nodeLabelPos.anchor}
          labelWorldPos={nodeLabelPos.labelPos}
          currentOffset={node.labelOffset}
          borderColor={isSelected ? 'var(--accent-primary)' : 'var(--border-strong)'}
          selected={isSelected}
          hovered={isHovered}
          editing={isEditingHere}
          blocked={isHandBlocked}
          dragLocked={Boolean(node.locked)}
          manuallyPositioned={Boolean(node.labelManuallyPositioned)}
          hasMovedOffset={isVec3NonZero(node.labelOffset)}
          roundedFull={!resolvedText.boxWidth}
          prefixNode={node.locked ? <span title="Locked">🔒</span> : undefined}
          titleHint={
            node.locked
              ? 'Locked (click to select · unlock in inspector to edit or move)'
              : 'Click to select · Drag to move · Double-click to rename'
          }
          onSelect={(e) => {
            if (isHandBlocked) return;
            selectNode(node.id, { additive: e.shiftKey, deep: e.ctrlKey || e.metaKey });
          }}
          onStartEdit={() => {
            if (isHandBlocked || node.locked) return;
            setRenamingTarget({ kind: 'node', id: node.id, source: 'viewport' });
          }}
          onCommitEdit={(nextVal) => {
            renameNode(node.id, nextVal);
            setRenamingTarget(null);
          }}
          onCancelEdit={() => setRenamingTarget(null)}
          onHoverChange={(hov) => {
            if (hov) {
              setLocalHovered(true);
              setHoveredNode(node.id);
            } else {
              setLocalHovered(false);
              if (hoveredNodeId === node.id) setHoveredNode(null);
            }
          }}
          onUpdateOffset={(nextOffset, recordHistory) =>
            updateNodeLabelPlacement(node.id, nextOffset, true, recordHistory)
          }
          onUpdateWidth={(nextWidth, recordHistory) =>
            updateNodeTextStyle(node.id, { boxWidth: nextWidth }, recordHistory)
          }
        />
      )}
    </>
  );
};
