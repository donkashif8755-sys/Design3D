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

export interface DesignTemplateMeta {
  id: string;
  name: string;
  shortDesc: string;
  accentColor: string;
  tag: string;
  build: (customName?: string) => WorkspaceScene;
}

function makeBidirectionalConn(
  idx: number,
  src: SceneNode,
  sourcePortId: string,
  dst: SceneNode,
  targetPortId: string,
  reqName: string,
  resName: string,
  color: string,
  delay: number,
  opts: {
    pathGeometry?: WorkspaceConnection['pathGeometry'];
    pathHeight?: number;
    animateResponseAfterRequest?: boolean;
    speed?: number;
  } = {}
): WorkspaceConnection {
  const conn = makeConn(idx, src, sourcePortId, dst, targetPortId, reqName, color, {
    pathGeometry: opts.pathGeometry ?? 'curved',
    pathHeight: opts.pathHeight ?? 0.55,
    delay,
    speed: opts.speed ?? 2.2,
    parallelOffset: -0.12,
  });
  conn.request.name = reqName;
  conn.bidirectional = true;
  conn.animateResponseAfterRequest = opts.animateResponseAfterRequest ?? true;
  conn.response = {
    ...conn.response,
    enabled: true,
    name: resName,
    payloadLabel: resName,
    delay: delay + 1.0,
    speed: opts.speed ?? 2.2,
    duration: 2.0,
    parallelOffset: 0.12,
  };
  return conn;
}

/**
 * 2. Microservices API Gateway + Cache & Data Layer
 */
export function buildMicroservicesGatewayScene(name = 'Microservices API Gateway'): WorkspaceScene {
  const client = makeNode(101, 'user_group', 'Clients', [-7.0, 0, 0], '#38bdf8');
  const cdn = makeNode(102, 'cdn', 'Edge CDN', [-4.0, 0, -1.8], '#f59e0b');
  const gateway = makeNode(103, 'api_gateway', 'API Gateway', [-1.2, 0, 0], '#a855f7');
  const authSvc = makeNode(104, 'auth_service', 'Auth Service', [2.0, 0, -2.6], '#22c55e');
  const orderSvc = makeNode(105, 'microservice', 'Order Service', [2.2, 0, 0.2], '#8b5cf6');
  const invSvc = makeNode(106, 'microservice', 'Inventory API', [2.0, 0, 2.8], '#3b82f6');
  const redis = makeNode(107, 'redis', 'Redis Cache', [5.8, 0, -1.8], '#ef4444');
  const db = makeNode(108, 'postgresql', 'Primary DB', [5.8, 0, 1.8], '#34d399');

  const c1 = makeBidirectionalConn(1, client, 'east', gateway, 'west', 'HTTPS Request', 'JSON 200', '#38bdf8', 0, { animateResponseAfterRequest: true });
  const c2 = makeConn(2, client, 'north', cdn, 'west', 'Static Assets', '#f59e0b', { delay: 0.2, pathHeight: 0.5 });
  c2.request.name = 'Static Assets';
  const c3 = makeBidirectionalConn(3, gateway, 'north', authSvc, 'west', 'Verify JWT', 'Claims OK', '#22c55e', 0.6, { animateResponseAfterRequest: true });
  const c4 = makeBidirectionalConn(4, gateway, 'east', orderSvc, 'west', 'Create Order', 'Order ID', '#a855f7', 1.1, { animateResponseAfterRequest: true });
  const c5 = makeConn(5, gateway, 'south', invSvc, 'west', 'Reserve Stock', '#3b82f6', { delay: 1.5, pathHeight: 0.45 });
  c5.request.name = 'Reserve Stock';
  const c6 = makeConn(6, authSvc, 'east', redis, 'west', 'Session Lookup', '#ef4444', { delay: 1.0, pathHeight: 0.4 });
  c6.request.name = 'Session Lookup';
  const c7 = makeBidirectionalConn(7, orderSvc, 'east', db, 'west', 'INSERT Order', 'Committed', '#34d399', 1.9, { animateResponseAfterRequest: true });
  const c8 = makeConn(8, invSvc, 'east', db, 'south', 'Update Stock', '#60a5fa', { delay: 2.2, pathHeight: 0.45 });
  c8.request.name = 'Update Stock';

  const nodes = [client, cdn, gateway, authSvc, orderSvc, invSvc, redis, db];
  return {
    id: tid('scene', 'micro'),
    name,
    nodes,
    connections: [c1, c2, c3, c4, c5, c6, c7, c8],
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

/**
 * 3. Event-Driven Streaming / Kafka Pipeline
 */
export function buildEventStreamingScene(name = 'Event-Driven Pipeline'): WorkspaceScene {
  const mobile = makeNode(201, 'mobile', 'Producers', [-6.8, 0, 0], '#f59e0b');
  const ingest = makeNode(202, 'api_gateway', 'Ingest API', [-3.6, 0, 0], '#a855f7');
  const broker = makeNode(203, 'queue', 'Kafka Broker', [-0.2, 0, 0], '#38bdf8');
  const billing = makeNode(204, 'worker', 'Billing Consumer', [3.4, 0, -2.4], '#22c55e');
  const notify = makeNode(205, 'worker', 'Alert Worker', [3.4, 0, 0], '#f472b6');
  const audit = makeNode(206, 'microservice', 'Audit Service', [3.4, 0, 2.4], '#eab308');
  const warehouse = makeNode(207, 'object_storage', 'Data Lake', [7.0, 0, 0], '#34d399');

  const specs: Array<[number, SceneNode, string, SceneNode, string, string, string, number]> = [
    [1, mobile, 'east', ingest, 'west', 'Publish Event', '#f59e0b', 0],
    [2, ingest, 'east', broker, 'west', 'Produce Topic', '#a855f7', 0.5],
    [3, broker, 'north', billing, 'west', 'orders.paid', '#22c55e', 1.1],
    [4, broker, 'east', notify, 'west', 'user.alerts', '#f472b6', 1.3],
    [5, broker, 'south', audit, 'west', 'audit.events', '#eab308', 1.5],
    [6, billing, 'east', warehouse, 'north', 'Ledger Snapshot', '#34d399', 2.0],
    [7, audit, 'east', warehouse, 'south', 'Parquet Sink', '#38bdf8', 2.2],
  ];

  const connections = specs.map(([idx, s, sp, d, dp, label, color, delay]) => {
    const conn = makeConn(idx, s, sp, d, dp, label, color, { delay, pathHeight: 0.45 });
    conn.request.name = label;
    conn.request.animationPreset = 'data_stream';
    conn.request.packetCount = 2;
    return conn;
  });

  const nodes = [mobile, ingest, broker, billing, notify, audit, warehouse];
  return {
    id: tid('scene', 'kafka'),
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

/**
 * 4. AI / RAG Agent Inference Pipeline
 */
export function buildAiRagPipelineScene(name = 'AI RAG Agent Pipeline'): WorkspaceScene {
  const user = makeNode(301, 'user_group', 'User Prompt', [-7.0, 0, 0], '#38bdf8');
  const app = makeNode(302, 'frontend', 'Chat UI', [-4.0, 0, 0], '#a855f7');
  const orchestrator = makeNode(303, 'ai_agent', 'Agent Orchestrator', [-0.6, 0, 0], '#c084fc');
  const embed = makeNode(304, 'worker', 'Embedder', [2.6, 0, -2.5], '#f59e0b');
  const vectorDb = makeNode(305, 'postgresql', 'Vector DB', [6.0, 0, -2.5], '#34d399');
  const llm = makeNode(306, 'mcp_server', 'LLM Inference Cluster', [4.4, 0, 2.0], '#ec4899');

  const c1 = makeBidirectionalConn(1, user, 'east', app, 'west', 'Ask Question', 'Streamed Answer', '#38bdf8', 0, { animateResponseAfterRequest: true });
  const c2 = makeBidirectionalConn(2, app, 'east', orchestrator, 'west', 'POST /chat', 'SSE Tokens', '#a855f7', 0.4, { animateResponseAfterRequest: true });
  const c3 = makeConn(3, orchestrator, 'north', embed, 'west', 'Encode Query', '#f59e0b', { delay: 0.9, pathHeight: 0.5 });
  c3.request.name = 'Encode Query';
  const c4 = makeBidirectionalConn(4, embed, 'east', vectorDb, 'west', 'Top-K Search', 'Context Docs', '#34d399', 1.4, { animateResponseAfterRequest: true });
  const c5 = makeBidirectionalConn(5, orchestrator, 'south', llm, 'west', 'Prompt + Context', 'Completion', '#ec4899', 2.0, { animateResponseAfterRequest: true });

  const nodes = [user, app, orchestrator, embed, vectorDb, llm];
  return {
    id: tid('scene', 'rag'),
    name,
    nodes,
    connections: [c1, c2, c3, c4, c5],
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

/**
 * 5. E-Commerce Checkout & Payment Processing
 */
export function buildEcommerceCheckoutScene(name = 'E-Commerce Checkout'): WorkspaceScene {
  const shopper = makeNode(401, 'user_group', 'Shopper', [-6.8, 0, 0], '#22c55e');
  const storefront = makeNode(402, 'frontend', 'Storefront', [-3.6, 0, 0], '#38bdf8');
  const checkout = makeNode(403, 'microservice', 'Checkout API', [-0.2, 0, 0], '#a855f7');
  const fraud = makeNode(404, 'firewall', 'Fraud Check', [2.8, 0, -2.5], '#ef4444');
  const stripe = makeNode(405, 'api_gateway', 'Payment Gateway', [3.2, 0, 0.2], '#f59e0b');
  const ordersDb = makeNode(406, 'postgresql', 'Orders DB', [6.4, 0, 1.8], '#34d399');
  const mailer = makeNode(407, 'worker', 'Receipt Mailer', [3.0, 0, 2.8], '#ec4899');

  const c1 = makeBidirectionalConn(1, shopper, 'east', storefront, 'west', 'Click Pay', 'Order Confirmed', '#22c55e', 0, { animateResponseAfterRequest: true });
  const c2 = makeBidirectionalConn(2, storefront, 'east', checkout, 'west', 'Submit Cart', 'Receipt', '#38bdf8', 0.4, { animateResponseAfterRequest: true });
  const c3 = makeBidirectionalConn(3, checkout, 'north', fraud, 'west', 'Risk Score', 'Low Risk', '#ef4444', 0.9, { animateResponseAfterRequest: true });
  const c4 = makeBidirectionalConn(4, checkout, 'east', stripe, 'west', 'Charge Card', 'Captured', '#f59e0b', 1.4, { animateResponseAfterRequest: true });
  const c5 = makeConn(5, checkout, 'south', ordersDb, 'west', 'Save Order', '#34d399', { delay: 1.9, pathHeight: 0.45 });
  c5.request.name = 'Save Order';
  const c6 = makeConn(6, checkout, 'south', mailer, 'west', 'Send Email', '#ec4899', { delay: 2.3, pathHeight: 0.45 });
  c6.request.name = 'Send Email';

  const nodes = [shopper, storefront, checkout, fraud, stripe, ordersDb, mailer];
  return {
    id: tid('scene', 'ecom'),
    name,
    nodes,
    connections: [c1, c2, c3, c4, c5, c6],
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

/**
 * 6. Real-Time Chat / WebSocket Cluster
 */
export function buildRealtimeChatScene(name = 'Real-Time Chat & WS'): WorkspaceScene {
  const userA = makeNode(501, 'laptop', 'User A', [-6.4, 0, -2.0], '#38bdf8');
  const userB = makeNode(502, 'mobile', 'User B', [-6.4, 0, 2.0], '#f472b6');
  const lb = makeNode(503, 'load_balancer', 'WS Load Balancer', [-3.0, 0, 0], '#a855f7');
  const ws1 = makeNode(504, 'websocket', 'Socket Node 1', [0.8, 0, -1.8], '#22c55e');
  const ws2 = makeNode(505, 'websocket', 'Socket Node 2', [0.8, 0, 1.8], '#eab308');
  const pubsub = makeNode(506, 'redis', 'Redis Pub/Sub', [4.5, 0, 0], '#ef4444');

  const c1 = makeBidirectionalConn(1, userA, 'east', lb, 'west', 'Send Message', 'Ack', '#38bdf8', 0, { animateResponseAfterRequest: true });
  const c2 = makeConn(2, lb, 'east', ws1, 'west', 'Route WS 1', '#a855f7', { delay: 0.4, pathHeight: 0.35 });
  c2.request.name = 'Route WS 1';
  const c3 = makeConn(3, ws1, 'east', pubsub, 'west', 'PUBLISH room:1', '#ef4444', { delay: 0.9, pathHeight: 0.4 });
  c3.request.name = 'PUBLISH room:1';
  const c4 = makeConn(4, pubsub, 'south', ws2, 'east', 'Fan-Out Push', '#eab308', { delay: 1.4, pathHeight: 0.5 });
  c4.request.name = 'Fan-Out Push';
  const c5 = makeConn(5, ws2, 'west', lb, 'east', 'Forward Frame', '#22c55e', { delay: 1.9, pathHeight: 0.35 });
  c5.request.name = 'Forward Frame';
  const c6 = makeConn(6, lb, 'south', userB, 'east', 'Deliver Msg', '#f472b6', { delay: 2.3, pathHeight: 0.35 });
  c6.request.name = 'Deliver Msg';

  const nodes = [userA, userB, lb, ws1, ws2, pubsub];
  return {
    id: tid('scene', 'ws'),
    name,
    nodes,
    connections: [c1, c2, c3, c4, c5, c6],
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

export const DESIGN_SYSTEM_TEMPLATES: DesignTemplateMeta[] = [
  {
    id: 'auth_flow',
    name: 'Auth & Onboarding Flow',
    shortDesc: 'Login, Registration, Email Verify & Dashboard routing',
    accentColor: '#22c55e',
    tag: 'Security',
    build: buildAuthFlowTemplateScene,
  },
  {
    id: 'microservices_gateway',
    name: 'Microservices API Gateway',
    shortDesc: 'CDN, Gateway, Auth/Order/Inventory services + Redis & DB',
    accentColor: '#a855f7',
    tag: 'Backend',
    build: buildMicroservicesGatewayScene,
  },
  {
    id: 'event_streaming',
    name: 'Event-Driven Kafka Pipeline',
    shortDesc: 'Ingest API, Kafka Broker, parallel workers & Data Lake',
    accentColor: '#38bdf8',
    tag: 'Streaming',
    build: buildEventStreamingScene,
  },
  {
    id: 'ai_rag_pipeline',
    name: 'AI RAG Agent Pipeline',
    shortDesc: 'Orchestrator, Embedder, Vector DB search & LLM streaming',
    accentColor: '#ec4899',
    tag: 'AI / LLM',
    build: buildAiRagPipelineScene,
  },
  {
    id: 'ecommerce_checkout',
    name: 'E-Commerce Checkout',
    shortDesc: 'Storefront, Fraud Firewall, Payment Gateway & Orders DB',
    accentColor: '#f59e0b',
    tag: 'Commerce',
    build: buildEcommerceCheckoutScene,
  },
  {
    id: 'realtime_chat',
    name: 'Real-Time Chat & WebSocket',
    shortDesc: 'WS Load Balancer, socket cluster & Redis Pub/Sub push',
    accentColor: '#ef4444',
    tag: 'Realtime',
    build: buildRealtimeChatScene,
  },
];
