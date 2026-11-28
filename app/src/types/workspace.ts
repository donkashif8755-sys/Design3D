export type ComponentCategory =
  | 'network'
  | 'computing'
  | 'software'
  | 'database'
  | 'custom';

export type ComponentType =
  // A. Network
  | 'router'
  | 'switch'
  | 'firewall'
  | 'load_balancer'
  | 'api_gateway'
  | 'dns'
  | 'cdn'
  | 'proxy'
  | 'network_hub'
  // B. Computing (includes User Group as actor/client endpoint)
  | 'user_group'
  | 'server'
  | 'server_rack'
  | 'desktop'
  | 'laptop'
  | 'mobile'
  | 'virtual_machine'
  | 'container'
  | 'cloud_server'
  | 'microservice'
  // C. Software
  | 'frontend'
  | 'backend'
  | 'rest_api'
  | 'websocket'
  | 'mcp_server'
  | 'ai_agent'
  | 'auth_service'
  | 'worker'
  | 'queue'
  // D. Database
  | 'postgresql'
  | 'mongodb'
  | 'redis'
  | 'sql_db'
  | 'nosql_db'
  | 'storage'
  | 'cache'
  | 'object_storage'
  // E. Custom
  | 'empty_object'
  | 'custom_shape'
  | 'text_object'
  | 'text_2d'
  | 'custom_template';

export type Vec3 = [number, number, number];

export interface PortDefinition {
  id: string;
  label: string;
  localOffset: Vec3;
  direction: 'north' | 'south' | 'east' | 'west' | 'top' | 'bottom' | 'custom';
}

// --- Specialized Component Configs ---

export interface ServerLayer {
  id: string;
  label: string;
  color: string;
  height: number;
  active: boolean;
  loadPct: number;
}

export interface ServerConfig {
  kind: 'server';
  serverName: string;
  layers: ServerLayer[];
  rackUnits: number;
  cpuCores?: number;
  memoryGb?: number;
  storageGb?: number;
  serverCount?: number;
  width: number;
  height: number;
  depth: number;
  bodyColor: string;
  frontPanelDesign: 'blades' | 'mesh' | 'minimal' | 'telemetry';
  ledIndicators: boolean;
  ledColor: string;
  fanCount: number;
  fanAnimations: boolean;
  powerStatus: 'online' | 'standby' | 'maintenance' | 'offline';
  glowIntensity: number;
  borderStyle: 'crisp' | 'bevel' | 'wireframe';
  materialType: 'matte' | 'metallic' | 'glass' | 'anodized';
}

export interface UserGroupConfig {
  kind: 'user_group';
  userName: string;
  userCount: number; // 1 to 100
  representation: '3d_figures' | 'isometric_avatars' | 'cluster_nodes' | 'icon_plinth';
  groupSize: 'compact' | 'medium' | 'spread';
  bodyColor: string;
  label: string;
  animationStyle: 'idle_bob' | 'pulse' | 'orbit' | 'static';
  activityStatus: 'active' | 'idle' | 'burst' | 'offline';
}

export interface DatabaseLayer {
  id: string;
  label: string;
  color: string;
  active: boolean;
}

export interface DatabaseConfig {
  kind: 'database';
  dbName: string;
  dbType: string;
  storageCapacityGb: number;
  storageUsedPct: number;
  replicas?: number;
  tablesCount?: number;
  storageLayers: DatabaseLayer[];
  cylinderRadius: number;
  cylinderHeight: number;
  bodyColor: string;
  layerColor: string;
  activeStatus: 'online' | 'syncing' | 'readonly' | 'offline';
  rwIndicator: 'idle' | 'read' | 'write' | 'read_write';
  queryAnimation: boolean;
  dataVisualization: 'ring_fill' | 'stacked_platters' | 'pulse_core';
}

export interface GatewayRoute {
  id: string;
  path: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'WS';
  targetLabel: string;
}

export interface ApiGatewayConfig {
  kind: 'api_gateway';
  gatewayName: string;
  entryPoints: number;
  outgoingConnections: number;
  gatewayColor: string;
  requestCounter: number;
  processingAnimation: boolean;
  routingMode: 'round_robin' | 'weighted' | 'path_based' | 'least_conn';
  routes: GatewayRoute[];
  statusIndicator: 'healthy' | 'degraded' | 'throttled';
}

export interface NetworkDeviceConfig {
  kind: 'network';
  deviceName: string;
  portCount: number;
  throughputGbps: number;
  ruleCount: number;
  protocol?: string;
  routingConfig?: string;
  packetInspection: boolean;
  bodyColor: string;
  accentColor: string;
  antennaCount: number;
  shieldActive: boolean;
  activeStatus: 'online' | 'filtering' | 'degraded' | 'offline';
  pulseAnimation: boolean;
}

export interface ComputingDeviceConfig {
  kind: 'computing';
  deviceName: string;
  cpuCores: number;
  memoryGb: number;
  osLabel: string;
  provider?: string;
  region?: string;
  services?: string;
  bodyColor: string;
  screenColor: string;
  accentColor: string;
  instancesCount: number;
  lidAngle: number;
  activeStatus: 'online' | 'busy' | 'idle' | 'offline';
  idleAnimation: boolean;
}

export interface SoftwareServiceConfig {
  kind: 'software';
  serviceName: string;
  runtime: string;
  version: string;
  endpointsCount: number;
  concurrency: number;
  queueDepth: number;
  modelName: string;
  bodyColor: string;
  accentColor: string;
  activeStatus: 'running' | 'processing' | 'paused' | 'error';
  processingAnimation: boolean;
}

export interface CustomPropertyEntry {
  id: string;
  key: string;
  value: string;
}

export interface CustomObjectConfig {
  kind: 'custom';
  objectName: string;
  geometryType:
    | 'box'
    | 'cylinder'
    | 'sphere'
    | 'cone'
    | 'torus'
    | 'octahedron'
    | 'text'
    | 'text_2d'
    | 'empty';
  textContent: string;
  width: number;
  height: number;
  depth: number;
  materialType: 'matte' | 'metallic' | 'glass' | 'wireframe';
  bodyColor: string;
  accentColor: string;
  opacity: number;
  label: string;
  customProperties: CustomPropertyEntry[];
  animationBehavior: 'none' | 'spin' | 'float' | 'pulse' | 'orbit';
  connectionPointCount: number;
}

export type ComponentConfig =
  | ServerConfig
  | UserGroupConfig
  | DatabaseConfig
  | ApiGatewayConfig
  | NetworkDeviceConfig
  | ComputingDeviceConfig
  | SoftwareServiceConfig
  | CustomObjectConfig;

export type MaterialOverrideType = 'matte' | 'metallic' | 'glass' | 'anodized' | 'wireframe';

export interface TextStyle {
  visible?: boolean; // default true
  color: string;
  colorOpacity?: number; // 0 - 1, default 1 (100%)
  size: number; // default 12 px, range 10 - 32
  bold: boolean;
  italic: boolean;
  align?: 'left' | 'center' | 'right';
  vAlign?: 'top' | 'middle' | 'bottom';
  bgColor: string;
  bgOpacity: number; // 0 - 1
  boxWidth?: number | null; // null/undefined = auto width, number = px (60 - 360)
  padding?: number; // px, range 1 - 16, default 3
  showBorder?: boolean; // default true
}

export const DEFAULT_TEXT_STYLE: TextStyle = {
  visible: true,
  color: '#f4efe6',
  colorOpacity: 1,
  size: 12,
  bold: true,
  italic: false,
  align: 'center',
  vAlign: 'middle',
  bgColor: '#22201d',
  bgOpacity: 0.9,
  boxWidth: null,
  padding: 3,
  showBorder: true,
};

export interface SceneNode {
  id: string;
  type: ComponentType;
  category: ComponentCategory;
  name: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  ports: PortDefinition[];
  config: ComponentConfig;
  groupId: string | null;
  locked?: boolean;
  visible?: boolean;
  opacity?: number;
  materialOverride?: MaterialOverrideType;
  renderOrder?: number;
  textStyle?: TextStyle;
  labelOffset?: Vec3;
  labelManuallyPositioned?: boolean;
  animationLoop?: 'inherit' | 'once' | 'repeat';
}

// --- Connection & Flow Engine Types ---

export type PathGeometryType = 'straight' | 'curved' | 'bezier' | 'multi_bend';

export type AnimationPreset =
  | 'moving_packet'
  | 'glowing_particle'
  | 'energy_beam'
  | 'data_stream'
  | 'multi_packets'
  | 'pulsating'
  | 'flowing_dashed'
  | 'wave'
  | 'custom';

export type EasingType = 'linear' | 'easeInOut' | 'easeIn' | 'easeOut' | 'bounce' | 'pulse';

export interface FlowConfig {
  id: string;
  role: 'request' | 'response' | 'extra';
  enabled: boolean;
  name: string;
  flowType: string;
  httpMethod?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'WS' | 'GRPC' | 'EVENT';
  statusLabel?: string;
  flowColor: string;
  packetColor: string;
  pathColor: string;
  speed: number;
  packetSize: number;
  glowIntensity: number;
  trailLength: number;
  packetCount: number;
  payloadLabel: string;
  metadata: CustomPropertyEntry[];
  animationPreset: AnimationPreset;
  duration: number;
  direction: 'forward' | 'reverse';
  loop: boolean;
  playMode?: 'inherit' | 'once' | 'repeat';
  delay: number;
  easing: EasingType;
  opacity: number;
  startEndBehavior: 'fade' | 'instant' | 'bounce_end';
  pathHeightOffset: number;
  parallelOffset: number;
}

export interface PathTitleSettings {
  visible: boolean;
  text?: string;
  position: number; // 0.08 - 0.92 along path
  style?: TextStyle;
  offset?: Vec3;
  manuallyPositioned?: boolean;
  // Backward-compatible direct fields synced with style
  size?: number;
  color?: string;
  bgOpacity?: number;
}

export interface WorkspaceConnection {
  id: string;
  label: string;
  sourceId: string;
  sourcePortId: string;
  targetId: string;
  targetPortId: string;
  enabled: boolean;
  connectionType: 'http' | 'websocket' | 'grpc' | 'tcp' | 'database' | 'event' | 'custom';
  pathGeometry: PathGeometryType;
  controlPoints: Vec3[];
  pathHeight: number;
  thickness: number;
  bidirectional: boolean;
  animateResponseAfterRequest: boolean;
  parallelOffset: number;
  titleSettings?: PathTitleSettings;
  request: FlowConfig;
  response: FlowConfig;
  extraAnimations: FlowConfig[];
}

export interface SceneGroup {
  id: string;
  name: string;
  color: string;
  nodeIds: string[];
  parentGroupId?: string | null;
  collapsed?: boolean;
  visible?: boolean;
  locked?: boolean;
  textStyle?: TextStyle;
}

export interface ComponentTemplate {
  id: string;
  name: string;
  type: ComponentType;
  category: ComponentCategory;
  config: ComponentConfig;
  ports: PortDefinition[];
  scale: Vec3;
  createdAt: string;
}

export interface ConnectionPreset {
  id: string;
  name: string;
  connectionType: WorkspaceConnection['connectionType'];
  pathGeometry: PathGeometryType;
  pathHeight: number;
  thickness: number;
  bidirectional: boolean;
  request: Omit<FlowConfig, 'id'>;
  response: Omit<FlowConfig, 'id'>;
}

export type CameraMode = 'perspective' | 'orthographic';
export type CameraPreset = 'isometric' | 'top' | 'front' | 'side' | 'free';
export type TransformMode =
  | 'select'
  | 'hand'
  | 'translate'
  | 'rotate'
  | 'scale'
  | 'universal'
  | 'connect'
  | 'text'
  | 'text_2d';

export type LabelDisplayMode = 'all' | 'nodes' | 'selected' | 'none';
export type SceneDimension = '3d' | '2d';
export type TimelineFlowPattern =
  | 'staircase'
  | 'waterfall'
  | 'parallel'
  | 'roundtrip'
  | 'pyramid';

export interface Scene3DSnapshot {
  nodes: Record<string, { position: Vec3; rotation: Vec3; scale: Vec3 }>;
  connections: Record<
    string,
    { pathGeometry: PathGeometryType; pathHeight: number; controlPoints: Vec3[] }
  >;
}

export interface WorkspaceScene {
  id: string;
  name: string;
  dimension?: SceneDimension;
  saved3DLayout?: Scene3DSnapshot;
  nodes: SceneNode[];
  connections: WorkspaceConnection[];
  groups: SceneGroup[];
  layerOrder?: string[];
  gridSize: number;
  snapToGrid: boolean;
  showGrid: boolean;
  showLabels: boolean;
  labelDisplayMode?: LabelDisplayMode;
  defaultNodeLabelSize?: number;
  defaultPathTitleSize?: number;
  stopMarkers?: number[];
  timelineTrackOrder?: string[];
  globalPlayOnce?: boolean;
  globalAnimationMode?: 'individual' | 'once';
}

export interface WorkspaceProject {
  id: string;
  name: string;
  activeSceneId: string;
  scenes: WorkspaceScene[];
  componentTemplates: ComponentTemplate[];
  connectionPresets: ConnectionPreset[];
  updatedAt: number;
}
