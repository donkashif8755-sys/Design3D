import { COMPONENT_SCHEMAS } from './componentRegistry';
import {
  ComponentType,
  FlowConfig,
  SceneNode,
  Vec3,
  WorkspaceConnection,
  WorkspaceScene,
} from '../types/workspace';

let templateUidSeq = 0;
const tid = (prefix: string, idx: number | string) =>
  `${prefix}_auth_${idx}_${Date.now().toString(36)}_${(++templateUidSeq).toString(36)}`;

function makeNode(
  idx: number,
  type: ComponentType,
  name: string,
  position: Vec3,
  accentOverride?: string
): SceneNode {
  const schema = COMPONENT_SCHEMAS[type];
  const config = schema.createDefaultConfig();

  if (config.kind === 'user_group') {
    config.userName = name;
    config.userCount = 1;
    config.label = name;
    if (accentOverride) config.bodyColor = accentOverride;
  } else if (config.kind === 'software') {
    config.serviceName = name;
    if (accentOverride) config.accentColor = accentOverride;
  } else if (config.kind === 'computing') {
    config.deviceName = name;
    if (accentOverride) config.accentColor = accentOverride;
  } else if (config.kind === 'network') {
    config.deviceName = name;
    if (accentOverride) config.accentColor = accentOverride;
  }

  return {
    id: tid('node', idx),
    type,
    category: schema.category,
    name,
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    ports: structuredClone(schema.defaultPorts),
    config,
    groupId: null,
    visible: true,
    locked: false,
    opacity: 1,
  };
}

function makeFlow(
  idx: number,
  name: string,
  payloadLabel: string,
  color: string,
  delay: number,
  speed = 2.0
): FlowConfig {
  return {
    id: tid('flow', idx),
    role: 'request',
    enabled: true,
    name,
    flowType: 'Auth Flow',
    flowColor: color,
    packetColor: color,
    pathColor: color,
    speed,
    packetSize: 0.13,
    glowIntensity: 1.15,
    trailLength: 0.35,
    packetCount: 1,
    payloadLabel,
    metadata: [],
    animationPreset: 'moving_packet',
    duration: 2.6,
    direction: 'forward',
    loop: true,
    delay,
    easing: 'easeInOut',
    opacity: 0.95,
    startEndBehavior: 'fade',
    pathHeightOffset: 0,
    parallelOffset: 0,
  };
}

function makeDisabledResponse(idx: number): FlowConfig {
  return {
    id: tid('res', idx),
    role: 'response',
    enabled: false,
    name: 'Ack',
    flowType: 'Response',
    statusLabel: '200 OK',
    flowColor: '#22c55e',
    packetColor: '#4ade80',
    pathColor: '#34d399',
    speed: 2.0,
    packetSize: 0.11,
    glowIntensity: 0.8,
    trailLength: 0.25,
    packetCount: 1,
    payloadLabel: '',
    metadata: [],
    animationPreset: 'glowing_particle',
    duration: 2.0,
    direction: 'reverse',
    loop: true,
    delay: 0.5,
    easing: 'easeInOut',
    opacity: 0.85,
    startEndBehavior: 'fade',
    pathHeightOffset: 0.15,
    parallelOffset: 0.15,
  };
}

function makeConn(
  idx: number,
  src: SceneNode,
  sourcePortId: string,
  dst: SceneNode,
  targetPortId: string,
  payloadLabel: string,
  color: string,
  opts: {
    pathGeometry?: WorkspaceConnection['pathGeometry'];
    pathHeight?: number;
    controlPoints?: Vec3[];
    delay?: number;
    speed?: number;
    parallelOffset?: number;
  } = {}
): WorkspaceConnection {
  return {
    id: tid('conn', idx),
    label: `${src.name} → ${dst.name} (${payloadLabel})`,
    sourceId: src.id,
    sourcePortId,
    targetId: dst.id,
    targetPortId,
    enabled: true,
    connectionType: 'http',
    pathGeometry: opts.pathGeometry ?? 'curved',
    controlPoints: opts.controlPoints ?? [],
    pathHeight: opts.pathHeight ?? 0.45,
    thickness: 0.034,
    bidirectional: false,
    animateResponseAfterRequest: false,
    parallelOffset: opts.parallelOffset ?? 0,
    request: makeFlow(
      idx,
      payloadLabel,
      payloadLabel,
      color,
      opts.delay ?? 0,
      opts.speed ?? 2.0
    ),
    response: makeDisabledResponse(idx),
    extraAnimations: [],
  };
}

/**
 * Builds the 3D Auth & Onboarding Flow template matching the user's sketch:
 * Green path: User -> Login -> form -> Token (to User) & Route -> Dashboard
 * Yellow path: Login <-> Registration -> form -> Route -> Verify Email -> Token (to User) & Route -> Device Setup -> Route -> Dashboard
 */
export function buildAuthFlowTemplateScene(name = 'Auth Flow Template'): WorkspaceScene {
  const user = makeNode(1, 'user_group', 'User', [-6.0, 0, -0.4], '#4ade80');
  const login = makeNode(2, 'auth_service', 'Login', [-3.1, 0, -0.4], '#22c55e');
  const registration = makeNode(3, 'auth_service', 'Registration', [-1.5, 0, -3.7], '#eab308');
  const form = makeNode(4, 'frontend', 'form', [-0.1, 0, -0.4], '#34d399');
  const verifyEmail = makeNode(5, 'worker', 'Verify Email', [3.5, 0, -0.4], '#eab308');
  const deviceSetup = makeNode(6, 'mobile', 'Device Setup', [7.0, 0, -0.4], '#eab308');
  const dashboard = makeNode(7, 'frontend', 'Dashboard', [7.0, 0, 3.0], '#22c55e');

  const GREEN = '#22c55e';
  const YELLOW = '#eab308';

  const nodes = [user, login, registration, form, verifyEmail, deviceSetup, dashboard];

  const connections: WorkspaceConnection[] = [
    // Green Login Flow (clean unlabeled entry hops, labeled Token & Route outputs matching sketch)
    makeConn(1, user, 'east', login, 'west', '', GREEN, {
      pathGeometry: 'straight',
      pathHeight: 0.15,
      delay: 0,
    }),
    makeConn(2, login, 'east', form, 'west', '', GREEN, {
      pathGeometry: 'straight',
      pathHeight: 0.15,
      delay: 0.4,
      parallelOffset: 0.14,
    }),
    makeConn(3, form, 'south', user, 'south', 'Token', GREEN, {
      pathGeometry: 'curved',
      pathHeight: 0.2,
      controlPoints: [[0, 0.12, 2.1]],
      delay: 1.0,
    }),
    makeConn(4, form, 'south', dashboard, 'west', 'Route', GREEN, {
      pathGeometry: 'curved',
      pathHeight: 0.2,
      controlPoints: [[0, 0.1, 1.3]],
      delay: 1.2,
    }),

    // Yellow Registration & Onboarding Flow
    makeConn(5, login, 'north', registration, 'west', '', YELLOW, {
      pathGeometry: 'curved',
      pathHeight: 0.4,
      delay: 0.2,
    }),
    makeConn(6, registration, 'west', login, 'north', '', YELLOW, {
      pathGeometry: 'curved',
      pathHeight: 0.72,
      delay: 0.5,
      parallelOffset: -0.24,
    }),
    makeConn(7, registration, 'east', form, 'north', '', YELLOW, {
      pathGeometry: 'curved',
      pathHeight: 0.4,
      delay: 0.7,
    }),
    makeConn(8, form, 'east', verifyEmail, 'west', 'Route', YELLOW, {
      pathGeometry: 'straight',
      pathHeight: 0.15,
      delay: 1.0,
    }),
    makeConn(9, verifyEmail, 'north', user, 'north', 'Token', YELLOW, {
      pathGeometry: 'curved',
      pathHeight: 0.85,
      controlPoints: [[0, 0.45, -3.9]],
      delay: 1.6,
    }),
    makeConn(10, verifyEmail, 'east', deviceSetup, 'west', 'Route', YELLOW, {
      pathGeometry: 'straight',
      pathHeight: 0.15,
      delay: 1.5,
    }),
    makeConn(11, deviceSetup, 'south', dashboard, 'north', 'Route', YELLOW, {
      pathGeometry: 'straight',
      pathHeight: 0.15,
      delay: 2.0,
    }),
  ];

  // Give timeline tracks readable names even when floating label is omitted
  connections[0].request.name = 'User Login';
  connections[1].request.name = 'Login Form';
  connections[4].request.name = 'Go to Registration';
  connections[5].request.name = 'Back to Login';
  connections[6].request.name = 'Signup Form';

  return {
    id: tid('scene', 'tpl'),
    name,
    nodes,
    connections,
    groups: [],
    layerOrder: nodes.map((n) => n.id),
    gridSize: 1,
    snapToGrid: true,
    showGrid: true,
    showLabels: true,
    labelDisplayMode: 'all',
    defaultNodeLabelSize: 12,
    defaultPathTitleSize: 12,
  };
}
