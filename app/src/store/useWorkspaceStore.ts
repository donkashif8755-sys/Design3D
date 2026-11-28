import { create } from 'zustand';
import {
  CameraMode,
  CameraPreset,
  ComponentConfig,
  ComponentTemplate,
  ComponentType,
  ConnectionPreset,
  DEFAULT_TEXT_STYLE,
  FlowConfig,
  LabelDisplayMode,
  PathGeometryType,
  Scene3DSnapshot,
  SceneDimension,
  SceneGroup,
  SceneNode,
  TextStyle,
  TimelineFlowPattern,
  TransformMode,
  Vec3,
  WorkspaceConnection,
  WorkspaceProject,
  WorkspaceScene,
} from '../types/workspace';
import { COMPONENT_SCHEMAS } from '../schema/componentRegistry';
import { DESIGN_SYSTEM_TEMPLATES, buildAuthFlowTemplateScene } from '../schema/templates';
import { computeAutoArrangedScene, getActiveViewport } from '../engine/labelLayout';
import { getEffectiveFlowDuration, getOrderedSceneTrackRefs } from '../engine/pathGeometry';
import type * as THREE from 'three';

export const STORAGE_KEY = 'nexus_3d_workspace_projects_v1';
export const CORRUPTED_BACKUP_KEY = 'nexus_3d_workspace_projects_v1_corrupted_backup';
const THEME_KEY = 'nexus_3d_theme_v1';

let nextUidSeq = 1;
const uid = (prefix: string) =>
  `${prefix}_${Math.random().toString(36).slice(2, 7)}_${Date.now().toString(36).slice(-4)}_${(nextUidSeq++).toString(36)}`;
export const createId = uid;

let nextCameraNonce = 1;

export const createDefaultFlow = (role: 'request' | 'response' | 'extra'): FlowConfig => {
  if (role === 'request') {
    return {
      id: uid('flow'),
      role: 'request',
      enabled: true,
      name: 'User Request',
      flowType: 'API Request',
      httpMethod: 'POST',
      flowColor: '#8b5cf6',
      packetColor: '#a855f7',
      pathColor: '#60a5fa',
      speed: 2.2,
      packetSize: 0.14,
      glowIntensity: 1.1,
      trailLength: 0.35,
      packetCount: 1,
      payloadLabel: 'Payload',
      metadata: [{ id: uid('m'), key: 'content-type', value: 'application/json' }],
      animationPreset: 'moving_packet',
      duration: 2.4,
      direction: 'forward',
      loop: true,
      playMode: 'inherit',
      delay: 0,
      easing: 'easeInOut',
      opacity: 0.95,
      startEndBehavior: 'fade',
      pathHeightOffset: 0,
      parallelOffset: -0.14,
    };
  }
  if (role === 'response') {
    return {
      id: uid('flow'),
      role: 'response',
      enabled: true,
      name: 'Server Response',
      flowType: 'API Response',
      statusLabel: '200 OK',
      flowColor: '#22c55e',
      packetColor: '#4ade80',
      pathColor: '#34d399',
      speed: 2.0,
      packetSize: 0.13,
      glowIntensity: 1.0,
      trailLength: 0.3,
      packetCount: 1,
      payloadLabel: 'Response Data',
      metadata: [{ id: uid('m'), key: 'cache', value: 'MISS' }],
      animationPreset: 'glowing_particle',
      duration: 2.4,
      direction: 'reverse',
      loop: true,
      delay: 1.0,
      easing: 'easeInOut',
      opacity: 0.9,
      startEndBehavior: 'fade',
      pathHeightOffset: 0.18,
      parallelOffset: 0.14,
    };
  }
  return {
    id: uid('flow'),
    role: 'extra',
    enabled: true,
    name: 'Telemetry Stream',
    flowType: 'Event Stream',
    flowColor: '#f59e0b',
    packetColor: '#fbbf24',
    pathColor: '#fbbf24',
    speed: 2.8,
    packetSize: 0.1,
    glowIntensity: 0.9,
    trailLength: 0.4,
    packetCount: 3,
    payloadLabel: 'Metrics',
    metadata: [],
    animationPreset: 'data_stream',
    duration: 2.0,
    direction: 'forward',
    loop: true,
    delay: 0.3,
    easing: 'linear',
    opacity: 0.85,
    startEndBehavior: 'instant',
    pathHeightOffset: 0.32,
    parallelOffset: 0.28,
  };
};

export const createEmptyScene = (name = 'Scene 01'): WorkspaceScene => ({
  id: uid('scene'),
  name,
  nodes: [],
  connections: [],
  groups: [],
  layerOrder: [],
  gridSize: 1,
  snapToGrid: true,
  showGrid: true,
  showLabels: true,
  labelDisplayMode: 'all',
  defaultNodeLabelSize: 12,
  defaultPathTitleSize: 12,
  globalPlayOnce: false,
  globalAnimationMode: 'individual',
});

const createDefaultProject = (name = 'Untitled Architecture'): WorkspaceProject => {
  const authTemplateScene = buildAuthFlowTemplateScene('Auth Flow Template');
  const blankScene = createEmptyScene('Blank Canvas');
  return {
    id: uid('proj'),
    name,
    activeSceneId: authTemplateScene.id,
    scenes: [authTemplateScene, blankScene],
    componentTemplates: [],
    connectionPresets: [
      {
        id: 'preset_auth_jwt',
        name: 'Auth POST → 200 JWT',
        connectionType: 'http',
        pathGeometry: 'curved',
        pathHeight: 0.9,
        thickness: 0.032,
        bidirectional: true,
        request: {
          ...createDefaultFlow('request'),
          name: 'User Authentication',
          httpMethod: 'POST',
          packetColor: '#a855f7',
          pathColor: '#60a5fa',
          payloadLabel: 'Login Credentials',
          speed: 2.5,
          packetCount: 1,
        },
        response: {
          ...createDefaultFlow('response'),
          name: 'Authentication Success',
          statusLabel: '200 OK',
          flowColor: '#22c55e',
          packetColor: '#4ade80',
          pathColor: '#34d399',
          payloadLabel: 'JWT Token',
          speed: 2.0,
        },
      },
      {
        id: 'preset_realtime_ws',
        name: 'WebSocket Duplex Stream',
        connectionType: 'websocket',
        pathGeometry: 'bezier',
        pathHeight: 1.1,
        thickness: 0.03,
        bidirectional: true,
        request: {
          ...createDefaultFlow('request'),
          name: 'Client Event',
          httpMethod: 'WS',
          animationPreset: 'data_stream',
          packetCount: 3,
          packetColor: '#38bdf8',
          pathColor: '#0ea5e9',
          payloadLabel: 'Subscribe',
        },
        response: {
          ...createDefaultFlow('response'),
          name: 'Live Push',
          statusLabel: '101 WS',
          animationPreset: 'multi_packets',
          packetCount: 3,
          packetColor: '#c084fc',
          pathColor: '#a855f7',
          payloadLabel: 'Delta Frame',
          delay: 0.2,
        },
      },
    ],
    updatedAt: Date.now(),
  };
};

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const safeVec3 = (v: unknown, fallback: Vec3): Vec3 => {
  if (
    Array.isArray(v) &&
    v.length === 3 &&
    typeof v[0] === 'number' &&
    Number.isFinite(v[0]) &&
    typeof v[1] === 'number' &&
    Number.isFinite(v[1]) &&
    typeof v[2] === 'number' &&
    Number.isFinite(v[2])
  ) {
    return [v[0], v[1], v[2]];
  }
  return [...fallback];
};

const safeStr = (v: unknown, fallback: string): string =>
  typeof v === 'string' && v.trim().length > 0 ? v : fallback;

const safeNum = (v: unknown, fallback: number, min?: number, max?: number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  let out = v;
  if (min !== undefined) out = Math.max(min, out);
  if (max !== undefined) out = Math.min(max, out);
  return out;
};

const normalizeFlow = (
  raw: unknown,
  role: 'request' | 'response' | 'extra',
  fallbackId?: string
): FlowConfig => {
  const def = createDefaultFlow(role);
  if (!isPlainObject(raw)) {
    return fallbackId ? { ...def, id: fallbackId } : def;
  }
  const meta = Array.isArray(raw.metadata)
    ? raw.metadata
        .filter((m): m is Record<string, unknown> => isPlainObject(m))
        .map((m) => ({
          id: safeStr(m.id, uid('m')),
          key: typeof m.key === 'string' ? m.key : '',
          value: typeof m.value === 'string' ? m.value : '',
        }))
    : def.metadata;

  return {
    ...def,
    id: safeStr(raw.id, fallbackId ?? def.id),
    role,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : def.enabled,
    name: typeof raw.name === 'string' ? raw.name : def.name,
    flowType: typeof raw.flowType === 'string' ? raw.flowType : def.flowType,
    httpMethod:
      typeof raw.httpMethod === 'string'
        ? (raw.httpMethod as FlowConfig['httpMethod'])
        : def.httpMethod,
    statusLabel: typeof raw.statusLabel === 'string' ? raw.statusLabel : def.statusLabel,
    flowColor: safeStr(raw.flowColor, def.flowColor),
    packetColor: safeStr(raw.packetColor, def.packetColor),
    pathColor: safeStr(raw.pathColor, def.pathColor),
    speed: safeNum(raw.speed, def.speed, 0.1, 20),
    packetSize: safeNum(raw.packetSize, def.packetSize, 0.02, 1),
    glowIntensity: safeNum(raw.glowIntensity, def.glowIntensity, 0, 10),
    trailLength: safeNum(raw.trailLength, def.trailLength, 0, 2),
    packetCount: Math.round(safeNum(raw.packetCount, def.packetCount, 1, 20)),
    payloadLabel: typeof raw.payloadLabel === 'string' ? raw.payloadLabel : def.payloadLabel,
    metadata: meta,
    animationPreset:
      typeof raw.animationPreset === 'string'
        ? (raw.animationPreset as FlowConfig['animationPreset'])
        : def.animationPreset,
    duration: safeNum(raw.duration, def.duration, 0.2, 120),
    direction: raw.direction === 'reverse' ? 'reverse' : 'forward',
    loop: typeof raw.loop === 'boolean' ? raw.loop : def.loop,
    playMode:
      raw.playMode === 'once' || raw.playMode === 'repeat' || raw.playMode === 'inherit'
        ? raw.playMode
        : typeof raw.loop === 'boolean' && !raw.loop
        ? 'once'
        : 'inherit',
    delay: safeNum(raw.delay, def.delay, 0, 120),
    easing:
      typeof raw.easing === 'string' ? (raw.easing as FlowConfig['easing']) : def.easing,
    opacity: safeNum(raw.opacity, def.opacity, 0.05, 1),
    startEndBehavior:
      raw.startEndBehavior === 'instant' || raw.startEndBehavior === 'bounce_end'
        ? raw.startEndBehavior
        : 'fade',
    pathHeightOffset: safeNum(raw.pathHeightOffset, def.pathHeightOffset, -10, 10),
    parallelOffset: safeNum(raw.parallelOffset, def.parallelOffset, -10, 10),
  };
};

const normalizeNode = (raw: unknown): SceneNode | null => {
  if (!isPlainObject(raw)) return null;
  const typeKey: ComponentType =
    typeof raw.type === 'string' && raw.type in COMPONENT_SCHEMAS
      ? (raw.type as ComponentType)
      : 'empty_object';
  const schema = COMPONENT_SCHEMAS[typeKey];
  const defaultCfg = schema.createDefaultConfig();
  let config: ComponentConfig = defaultCfg;
  if (isPlainObject(raw.config) && raw.config.kind === defaultCfg.kind) {
    config = { ...defaultCfg, ...(raw.config as Partial<ComponentConfig>) } as ComponentConfig;
    if (config.kind === 'server' && !Array.isArray(config.layers)) {
      config.layers = (defaultCfg as typeof config).layers;
    }
    if (config.kind === 'database' && !Array.isArray(config.storageLayers)) {
      config.storageLayers = (defaultCfg as typeof config).storageLayers;
    }
    if (config.kind === 'api_gateway' && !Array.isArray(config.routes)) {
      config.routes = (defaultCfg as typeof config).routes;
    }
    if (config.kind === 'custom' && !Array.isArray(config.customProperties)) {
      config.customProperties = (defaultCfg as typeof config).customProperties;
    }
  }

  const ports =
    Array.isArray(raw.ports) && raw.ports.length > 0
      ? raw.ports
          .filter((p): p is Record<string, unknown> => isPlainObject(p))
          .map((p, idx) => ({
            id: safeStr(p.id, `p${idx + 1}`),
            label: safeStr(p.label, `Port ${idx + 1}`),
            localOffset: safeVec3(p.localOffset, [0, 0.4, 0]),
            direction:
              typeof p.direction === 'string'
                ? (p.direction as SceneNode['ports'][number]['direction'])
                : 'custom',
          }))
      : structuredClone(schema.defaultPorts);

  const scaleRaw = safeVec3(raw.scale, [1, 1, 1]);
  const scale: Vec3 = [
    Math.max(0.05, scaleRaw[0]),
    Math.max(0.05, scaleRaw[1]),
    Math.max(0.05, scaleRaw[2]),
  ];

  return {
    id: safeStr(raw.id, uid('node')),
    type: typeKey,
    category: schema.category,
    name: safeStr(raw.name, schema.label),
    position: safeVec3(raw.position, [0, 0, 0]),
    rotation: safeVec3(raw.rotation, [0, 0, 0]),
    scale,
    ports: ports.length > 0 ? ports : structuredClone(schema.defaultPorts),
    config,
    groupId: typeof raw.groupId === 'string' ? raw.groupId : null,
    locked: Boolean(raw.locked),
    visible: raw.visible === false ? false : true,
    opacity: safeNum(raw.opacity, 1, 0.1, 1),
    ...(typeof raw.materialOverride === 'string'
      ? { materialOverride: raw.materialOverride as SceneNode['materialOverride'] }
      : {}),
    ...(typeof raw.renderOrder === 'number' && Number.isFinite(raw.renderOrder)
      ? { renderOrder: raw.renderOrder }
      : {}),
    ...(isPlainObject(raw.textStyle)
      ? { textStyle: { ...DEFAULT_TEXT_STYLE, ...(raw.textStyle as Partial<TextStyle>) } }
      : {}),
    ...(Array.isArray(raw.labelOffset) ? { labelOffset: safeVec3(raw.labelOffset, [0, 0, 0]) } : {}),
    ...(typeof raw.labelManuallyPositioned === 'boolean'
      ? { labelManuallyPositioned: raw.labelManuallyPositioned }
      : {}),
    ...(raw.animationLoop === 'once' ||
    raw.animationLoop === 'repeat' ||
    raw.animationLoop === 'inherit'
      ? { animationLoop: raw.animationLoop }
      : {}),
  };
};

const normalizeConnection = (
  raw: unknown,
  validNodeIds: Set<string>
): WorkspaceConnection | null => {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.sourceId !== 'string' || typeof raw.targetId !== 'string') return null;
  if (!validNodeIds.has(raw.sourceId) || !validNodeIds.has(raw.targetId)) return null;

  const controlPoints: Vec3[] = Array.isArray(raw.controlPoints)
    ? raw.controlPoints.map((cp) => safeVec3(cp, [0, 0, 0]))
    : [];

  let titleSettings: WorkspaceConnection['titleSettings'];
  if (isPlainObject(raw.titleSettings)) {
    const ts = raw.titleSettings;
    titleSettings = {
      visible: typeof ts.visible === 'boolean' ? ts.visible : true,
      text: typeof ts.text === 'string' ? ts.text : '',
      position: safeNum(ts.position, 0.5, 0.08, 0.92),
      ...(isPlainObject(ts.style)
        ? { style: { ...DEFAULT_TEXT_STYLE, ...(ts.style as Partial<TextStyle>) } }
        : {}),
      ...(Array.isArray(ts.offset) ? { offset: safeVec3(ts.offset, [0, 0, 0]) } : {}),
      ...(typeof ts.manuallyPositioned === 'boolean'
        ? { manuallyPositioned: ts.manuallyPositioned }
        : {}),
      ...(typeof ts.size === 'number' && Number.isFinite(ts.size) ? { size: ts.size } : {}),
      ...(typeof ts.color === 'string' ? { color: ts.color } : {}),
      ...(typeof ts.bgOpacity === 'number' && Number.isFinite(ts.bgOpacity)
        ? { bgOpacity: ts.bgOpacity }
        : {}),
    };
  }

  return {
    id: safeStr(raw.id, uid('conn')),
    label: typeof raw.label === 'string' ? raw.label : 'Connection',
    sourceId: raw.sourceId,
    sourcePortId: safeStr(raw.sourcePortId, 'east'),
    targetId: raw.targetId,
    targetPortId: safeStr(raw.targetPortId, 'west'),
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    connectionType:
      typeof raw.connectionType === 'string'
        ? (raw.connectionType as WorkspaceConnection['connectionType'])
        : 'http',
    pathGeometry:
      raw.pathGeometry === 'straight' ||
      raw.pathGeometry === 'curved' ||
      raw.pathGeometry === 'bezier' ||
      raw.pathGeometry === 'multi_bend'
        ? raw.pathGeometry
        : 'curved',
    controlPoints,
    pathHeight: safeNum(raw.pathHeight, 0.9, -5, 10),
    thickness: safeNum(raw.thickness, 0.032, 0.005, 0.5),
    bidirectional: typeof raw.bidirectional === 'boolean' ? raw.bidirectional : true,
    animateResponseAfterRequest:
      typeof raw.animateResponseAfterRequest === 'boolean'
        ? raw.animateResponseAfterRequest
        : false,
    parallelOffset: safeNum(raw.parallelOffset, 0, -10, 10),
    ...(titleSettings ? { titleSettings } : {}),
    request: normalizeFlow(raw.request, 'request'),
    response: normalizeFlow(raw.response, 'response'),
    extraAnimations: Array.isArray(raw.extraAnimations)
      ? raw.extraAnimations.map((ex) => normalizeFlow(ex, 'extra'))
      : [],
  };
};

const normalizeScene = (raw: unknown): WorkspaceScene | null => {
  if (!isPlainObject(raw)) return null;
  const rawNodes = Array.isArray(raw.nodes) ? raw.nodes : [];
  const nodes = rawNodes.map(normalizeNode).filter((n): n is SceneNode => n !== null);
  const validNodeIds = new Set(nodes.map((n) => n.id));

  const rawConns = Array.isArray(raw.connections) ? raw.connections : [];
  const connections = rawConns
    .map((c) => normalizeConnection(c, validNodeIds))
    .filter((c): c is WorkspaceConnection => c !== null);

  const rawGroups = Array.isArray(raw.groups) ? raw.groups : [];
  const groups: SceneGroup[] = rawGroups
    .filter((g): g is Record<string, unknown> => isPlainObject(g))
    .map((g) => ({
      id: safeStr(g.id, uid('grp')),
      name: safeStr(g.name, 'Group'),
      color: safeStr(g.color, '#8b5cf6'),
      nodeIds: Array.isArray(g.nodeIds)
        ? g.nodeIds.filter((id): id is string => typeof id === 'string' && validNodeIds.has(id))
        : [],
      ...(typeof g.parentGroupId === 'string' ? { parentGroupId: g.parentGroupId } : {}),
      collapsed: Boolean(g.collapsed),
      visible: g.visible === false ? false : true,
      locked: Boolean(g.locked),
      ...(isPlainObject(g.textStyle)
        ? { textStyle: { ...DEFAULT_TEXT_STYLE, ...(g.textStyle as Partial<TextStyle>) } }
        : {}),
    }))
    .filter((g) => g.nodeIds.length > 0);

  const validGroupIds = new Set(groups.map((g) => g.id));
  const sanitizedNodes = nodes.map((n) =>
    n.groupId && !validGroupIds.has(n.groupId) ? { ...n, groupId: null } : n
  );

  const layerOrder = Array.isArray(raw.layerOrder)
    ? raw.layerOrder.filter(
        (id): id is string =>
          typeof id === 'string' && (validNodeIds.has(id) || validGroupIds.has(id))
      )
    : undefined;

  let saved3DLayout: Scene3DSnapshot | undefined;
  if (isPlainObject(raw.saved3DLayout)) {
    const snapNodes: Scene3DSnapshot['nodes'] = {};
    if (isPlainObject(raw.saved3DLayout.nodes)) {
      for (const [id, entry] of Object.entries(raw.saved3DLayout.nodes)) {
        if (!validNodeIds.has(id) || !isPlainObject(entry)) continue;
        snapNodes[id] = {
          position: safeVec3(entry.position, [0, 0, 0]),
          rotation: safeVec3(entry.rotation, [0, 0, 0]),
          scale: safeVec3(entry.scale, [1, 1, 1]),
        };
      }
    }
    const validConnIds = new Set(connections.map((c) => c.id));
    const snapConns: Scene3DSnapshot['connections'] = {};
    if (isPlainObject(raw.saved3DLayout.connections)) {
      for (const [id, entry] of Object.entries(raw.saved3DLayout.connections)) {
        if (!validConnIds.has(id) || !isPlainObject(entry)) continue;
        snapConns[id] = {
          pathGeometry: typeof entry.pathGeometry === 'string' ? (entry.pathGeometry as PathGeometryType) : 'curved',
          pathHeight: safeNum(entry.pathHeight, 0.5, 0, 6),
          controlPoints: Array.isArray(entry.controlPoints)
            ? entry.controlPoints.map((cp) => safeVec3(cp, [0, 0, 0]))
            : [],
        };
      }
    }
    saved3DLayout = { nodes: snapNodes, connections: snapConns };
  }

  const globalMode: 'individual' | 'once' =
    raw.globalAnimationMode === 'once' || raw.globalPlayOnce === true ? 'once' : 'individual';

  return {
    id: safeStr(raw.id, uid('scene')),
    name: safeStr(raw.name, 'Scene'),
    dimension: raw.dimension === '2d' ? '2d' : '3d',
    ...(saved3DLayout ? { saved3DLayout } : {}),
    nodes: sanitizedNodes,
    connections,
    groups,
    ...(layerOrder ? { layerOrder } : {}),
    gridSize: safeNum(raw.gridSize, 1, 0.25, 10),
    snapToGrid: typeof raw.snapToGrid === 'boolean' ? raw.snapToGrid : true,
    showGrid: typeof raw.showGrid === 'boolean' ? raw.showGrid : true,
    showLabels: typeof raw.showLabels === 'boolean' ? raw.showLabels : true,
    labelDisplayMode:
      raw.labelDisplayMode === 'all' ||
      raw.labelDisplayMode === 'nodes' ||
      raw.labelDisplayMode === 'selected' ||
      raw.labelDisplayMode === 'none'
        ? raw.labelDisplayMode
        : undefined,
    defaultNodeLabelSize: safeNum(raw.defaultNodeLabelSize, 12, 10, 32),
    defaultPathTitleSize: safeNum(raw.defaultPathTitleSize, 12, 10, 32),
    stopMarkers: Array.isArray(raw.stopMarkers)
      ? (raw.stopMarkers as unknown[]).filter((v): v is number => typeof v === 'number' && v > 0)
      : [],
    ...(Array.isArray(raw.timelineTrackOrder)
      ? {
          timelineTrackOrder: (raw.timelineTrackOrder as unknown[]).filter(
            (k): k is string => typeof k === 'string'
          ),
        }
      : {}),
    globalPlayOnce: globalMode === 'once',
    globalAnimationMode: globalMode,
  };
};

const normalizeProject = (raw: unknown, assignFreshId = false): WorkspaceProject | null => {
  if (!isPlainObject(raw) || !Array.isArray(raw.scenes) || raw.scenes.length === 0) {
    return null;
  }
  const scenes = raw.scenes.map(normalizeScene).filter((s): s is WorkspaceScene => s !== null);
  if (scenes.length === 0) return null;

  const rawTemplates = Array.isArray(raw.componentTemplates) ? raw.componentTemplates : [];
  const componentTemplates: ComponentTemplate[] = rawTemplates
    .filter((t): t is Record<string, unknown> => isPlainObject(t))
    .map((t) => {
      const typeKey: ComponentType =
        typeof t.type === 'string' && t.type in COMPONENT_SCHEMAS
          ? (t.type as ComponentType)
          : 'empty_object';
      const schema = COMPONENT_SCHEMAS[typeKey];
      const defaultCfg = schema.createDefaultConfig();
      const cfg =
        isPlainObject(t.config) && t.config.kind === defaultCfg.kind
          ? ({ ...defaultCfg, ...(t.config as Partial<ComponentConfig>) } as ComponentConfig)
          : defaultCfg;
      return {
        id: safeStr(t.id, uid('tpl')),
        name: safeStr(t.name, schema.label),
        type: typeKey,
        category: schema.category,
        config: cfg,
        ports:
          Array.isArray(t.ports) && t.ports.length > 0
            ? (t.ports as ComponentTemplate['ports'])
            : structuredClone(schema.defaultPorts),
        scale: safeVec3(t.scale, [1, 1, 1]),
        createdAt: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString(),
      };
    });

  const rawPresets = Array.isArray(raw.connectionPresets) ? raw.connectionPresets : [];
  const connectionPresets: ConnectionPreset[] = rawPresets
    .filter((cp): cp is Record<string, unknown> => isPlainObject(cp))
    .map((cp) => {
      const { id: _rq, ...reqRest } = normalizeFlow(cp.request, 'request');
      const { id: _rs, ...resRest } = normalizeFlow(cp.response, 'response');
      return {
        id: safeStr(cp.id, uid('cpreset')),
        name: safeStr(cp.name, 'Preset'),
        connectionType:
          typeof cp.connectionType === 'string'
            ? (cp.connectionType as ConnectionPreset['connectionType'])
            : 'http',
        pathGeometry:
          cp.pathGeometry === 'straight' ||
          cp.pathGeometry === 'curved' ||
          cp.pathGeometry === 'bezier' ||
          cp.pathGeometry === 'multi_bend'
            ? cp.pathGeometry
            : 'curved',
        pathHeight: safeNum(cp.pathHeight, 0.9, -5, 10),
        thickness: safeNum(cp.thickness, 0.032, 0.005, 0.5),
        bidirectional: typeof cp.bidirectional === 'boolean' ? cp.bidirectional : true,
        request: reqRest,
        response: resRest,
      };
    });

  const activeSceneId =
    typeof raw.activeSceneId === 'string' && scenes.some((s) => s.id === raw.activeSceneId)
      ? raw.activeSceneId
      : scenes[0].id;

  return {
    id: assignFreshId ? uid('proj') : safeStr(raw.id, uid('proj')),
    name: safeStr(raw.name, 'Untitled Architecture'),
    activeSceneId,
    scenes,
    componentTemplates,
    connectionPresets,
    updatedAt: safeNum(raw.updatedAt, Date.now()),
  };
};

const backupCorruptedStorage = (raw: string) => {
  try {
    if (typeof localStorage !== 'undefined' && raw) {
      localStorage.setItem(CORRUPTED_BACKUP_KEY, raw);
    }
  } catch {
    // Ignore backup quota failure
  }
};

export function recoverProjectsFromRaw(raw: string | null): {
  projects: WorkspaceProject[];
  activeProjectId: string;
  corruptedBackupRaw: string | null;
  recoveryNotice: string | null;
} {
  if (!raw) {
    const initial = createDefaultProject();
    return {
      projects: [initial],
      activeProjectId: initial.id,
      corruptedBackupRaw: null,
      recoveryNotice: null,
    };
  }

  try {
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed) || !Array.isArray(parsed.projects) || parsed.projects.length === 0) {
      backupCorruptedStorage(raw);
      const initial = createDefaultProject();
      return {
        projects: [initial],
        activeProjectId: initial.id,
        corruptedBackupRaw: raw,
        recoveryNotice:
          'Saved workspace data in browser storage was invalid and backed up safely. No data was erased.',
      };
    }

    let hadUnrecoverableEntry = false;
    const recovered: WorkspaceProject[] = [];
    for (const rawProj of parsed.projects) {
      const normalized = normalizeProject(rawProj, false);
      if (!normalized) {
        hadUnrecoverableEntry = true;
        continue;
      }
      const hasAuthTpl = normalized.scenes.some((s) => s.name === 'Auth Flow Template');
      if (hasAuthTpl) {
        recovered.push(normalized);
      } else {
        const active =
          normalized.scenes.find((s) => s.id === normalized.activeSceneId) ?? normalized.scenes[0];
        const tplScene = buildAuthFlowTemplateScene('Auth Flow Template');
        if (active && active.nodes.length === 0 && active.connections.length === 0) {
          recovered.push({
            ...normalized,
            scenes: [tplScene, ...normalized.scenes],
            activeSceneId: tplScene.id,
          });
        } else {
          recovered.push({
            ...normalized,
            scenes: [...normalized.scenes, tplScene],
          });
        }
      }
    }

    if (recovered.length === 0) {
      backupCorruptedStorage(raw);
      const initial = createDefaultProject();
      return {
        projects: [initial],
        activeProjectId: initial.id,
        corruptedBackupRaw: raw,
        recoveryNotice:
          'Saved workspace data could not be recovered cleanly; raw backup has been preserved.',
      };
    }

    if (hadUnrecoverableEntry) {
      backupCorruptedStorage(raw);
    }

    const activeProjectId =
      typeof parsed.activeProjectId === 'string' &&
      recovered.some((p) => p.id === parsed.activeProjectId)
        ? parsed.activeProjectId
        : recovered[0].id;

    return {
      projects: recovered,
      activeProjectId,
      corruptedBackupRaw: hadUnrecoverableEntry ? raw : null,
      recoveryNotice: hadUnrecoverableEntry
        ? 'Some corrupted workspace entries were skipped while recovering your projects. Raw backup is preserved.'
        : null,
    };
  } catch {
    backupCorruptedStorage(raw);
    const initial = createDefaultProject();
    return {
      projects: [initial],
      activeProjectId: initial.id,
      corruptedBackupRaw: raw,
      recoveryNotice:
        'Saved workspace JSON in browser storage was corrupted and safely backed up. You can export the raw backup from the recovery banner.',
    };
  }
}

function loadInitialProjects(): {
  projects: WorkspaceProject[];
  activeProjectId: string;
  corruptedBackupRaw: string | null;
  recoveryNotice: string | null;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return recoverProjectsFromRaw(raw);
  } catch {
    const initial = createDefaultProject();
    return {
      projects: [initial],
      activeProjectId: initial.id,
      corruptedBackupRaw: null,
      recoveryNotice: null,
    };
  }
}

function loadInitialTheme(): 'dark' | 'paper' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'paper' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

interface HistorySnapshot {
  nodes: SceneNode[];
  connections: WorkspaceConnection[];
  groups: SceneGroup[];
  layerOrder?: string[];
  timelineTrackOrder?: string[];
  showLabels?: boolean;
  labelDisplayMode?: LabelDisplayMode;
  defaultNodeLabelSize?: number;
  defaultPathTitleSize?: number;
}

export interface ContextMenuState {
  x: number;
  y: number;
  targetKind: 'node' | 'group' | 'canvas';
  targetId?: string;
}

export interface CameraCommand {
  type: 'fit' | 'focus' | 'zoomIn' | 'zoomOut' | 'reset';
  nonce: number;
}

export interface RenamingTarget {
  kind: 'node' | 'path' | 'group' | 'project' | 'scene' | 'track';
  id: string;
  source?: 'viewport' | 'layers' | 'toolbar' | 'timeline';
  flowRole?: 'request' | 'response' | 'extra';
  flowId?: string;
}

export interface WorkspaceStoreState {
  theme: 'dark' | 'paper';
  projects: WorkspaceProject[];
  activeProjectId: string;
  selectedNodeIds: string[];
  selectedGroupIds: string[];
  selectedConnectionId: string | null;
  hoveredNodeId: string | null;
  hoveredGroupId: string | null;
  hoveredConnectionId: string | null;
  lastSelectedLayerId: string | null;
  renamingTarget: RenamingTarget | null;
  isEditingText: boolean;
  transformMode: TransformMode;
  previousTransformMode: TransformMode | null;
  isSpaceHandActive: boolean;
  cameraMode: CameraMode;
  cameraPreset: CameraPreset;
  cameraTrigger: number;
  cameraCommand: CameraCommand | null;

  // Interactive connection drawing & endpoint reconnecting
  connectingFrom: { nodeId: string; portId: string } | null;
  reconnectingEndpoint: {
    connectionId: string;
    endpoint: 'source' | 'target';
    fixedNodeId: string;
    fixedPortId: string;
  } | null;
  hoveredSnapTarget: { nodeId: string; portId: string } | null;

  // Global animation engine
  playbackState: 'playing' | 'paused' | 'stopped';
  currentTime: number;
  totalElapsedTime: number;
  timelineDuration: number;
  speedMultiplier: number;
  loopPlayback: boolean;
  isPresenting: boolean;
  presentAutoOrbit: boolean;

  // Undo/Redo history for active scene
  past: HistorySnapshot[];
  future: HistorySnapshot[];
  lastSavedAt: number;

  // Clipboard
  clipboard: { nodes: SceneNode[]; groups: SceneGroup[] } | null;

  // Recovery & Persistence Diagnostics
  corruptedBackupRaw: string | null;
  recoveryNotice: string | null;
  storageWarning: string | null;
  dismissRecoveryNotice: () => void;
  clearStorageWarning: () => void;

  // UI Helpers
  searchOpen: boolean;
  leftSidebarTab: 'components' | 'layers';
  layerSearchNonce: number;
  contextMenu: ContextMenuState | null;
  setSearchOpen: (open: boolean) => void;
  setLeftSidebarTab: (tab: 'components' | 'layers') => void;
  focusLayerSearch: () => void;
  setContextMenu: (menu: ContextMenuState | null) => void;
  setRenamingTarget: (target: RenamingTarget | null) => void;
  setIsEditingText: (editing: boolean) => void;
  setHoveredNode: (nodeId: string | null) => void;
  setHoveredGroup: (groupId: string | null) => void;
  setHoveredConnection: (connectionId: string | null) => void;
  setTheme: (theme: 'dark' | 'paper') => void;
  toggleTheme: () => void;

  // Derived getters
  getActiveProject: () => WorkspaceProject;
  getActiveScene: () => WorkspaceScene;

  // Project & Scene Management
  createProject: (name?: string) => void;
  renameProject: (name: string) => void;
  switchProject: (projectId: string) => void;
  deleteProject: (projectId: string) => void;
  createScene: (name?: string) => void;
  duplicateScene: (sceneId?: string) => void;
  renameScene: (sceneId: string, name: string) => void;
  switchScene: (sceneId: string) => void;
  deleteScene: (sceneId: string) => void;
  exportProjectJSON: () => string;
  importProjectJSON: (json: string) => { ok: boolean; error?: string };
  clearActiveScene: () => void;
  loadAuthFlowTemplate: (inNewScene?: boolean) => void;
  loadDesignTemplate: (templateId: string, inNewScene?: boolean) => void;
  reorderTimelineTracks: (
    fromKey: string,
    toKey: string,
    placement?: 'before' | 'after'
  ) => void;
  applyTimelinePattern: (pattern: TimelineFlowPattern) => void;

  // Scene Settings
  updateSceneSettings: (
    patch: Partial<
      Pick<
        WorkspaceScene,
        | 'gridSize'
        | 'snapToGrid'
        | 'showGrid'
        | 'showLabels'
        | 'labelDisplayMode'
        | 'defaultNodeLabelSize'
        | 'defaultPathTitleSize'
      >
    >,
    recordHistory?: boolean
  ) => void;
  applyTextSizeToAllNodes: (size: number) => void;
  applyTitleSizeToAllPaths: (size: number) => void;
  updateNodeLabelPlacement: (
    nodeId: string,
    offset: Vec3 | undefined,
    manuallyPositioned: boolean,
    recordHistory?: boolean
  ) => void;
  resetNodeLabelPosition: (nodeId: string) => void;
  resetPathLabelPosition: (connectionId: string) => void;
  autoArrangeLabels: (camera?: THREE.Camera, viewportW?: number, viewportH?: number) => void;

  // Node CRUD & Transforms
  addNode: (
    type: ComponentType,
    position?: Vec3,
    customTemplate?: ComponentTemplate,
    options?: { exactPosition?: boolean }
  ) => SceneNode;
  placeTextNode: (
    position: Vec3,
    options?: { initialText?: string; bypassSnap?: boolean; startEditing?: boolean }
  ) => SceneNode;
  place2DTextNode: (
    position: Vec3,
    options?: { initialText?: string; bypassSnap?: boolean; startEditing?: boolean }
  ) => SceneNode;
  updateNode: (nodeId: string, patch: Partial<SceneNode>, recordHistory?: boolean) => void;
  updateNodesBatch: (
    updates: Array<{ id: string; patch: Partial<SceneNode> }>,
    recordHistory?: boolean
  ) => void;
  updateNodeConfig: (
    nodeId: string,
    patch: Partial<ComponentConfig>,
    recordHistory?: boolean
  ) => void;
  renameNode: (nodeId: string, name: string) => void;
  renameGroup: (groupId: string, name: string) => void;
  renamePathTitle: (connectionId: string, text: string) => void;
  updateNodeTextStyle: (nodeId: string, patch: Partial<TextStyle>, recordHistory?: boolean) => void;
  updateGroupTextStyle: (groupId: string, patch: Partial<TextStyle>, recordHistory?: boolean) => void;
  toggleNodeLock: (nodeId: string) => void;
  setNodesLocked: (nodeIds: string[], locked: boolean) => void;
  toggleNodeVisibility: (nodeId: string) => void;
  setNodesVisible: (nodeIds: string[], visible: boolean) => void;
  toggleGroupCollapsed: (groupId: string) => void;
  toggleGroupLocked: (groupId: string) => void;
  toggleGroupVisible: (groupId: string) => void;
  moveLayerItem: (
    draggedId: string,
    draggedKind: 'node' | 'group',
    targetId: string,
    targetKind: 'node' | 'group',
    position: 'before' | 'after' | 'inside'
  ) => void;
  bringForward: (nodeIds?: string[]) => void;
  sendBackward: (nodeIds?: string[]) => void;
  copySelection: () => void;
  pasteClipboard: () => void;
  duplicateSelection: () => void;
  deleteSelection: () => void;
  selectNode: (
    nodeId: string,
    options?: boolean | { additive?: boolean; deep?: boolean; toggleUngrouped?: boolean }
  ) => void;
  selectGroup: (groupId: string, additive?: boolean) => void;
  setSelectedNodes: (nodeIds: string[], groupIds?: string[], lastLayerId?: string | null) => void;
  selectAll: () => void;
  selectConnection: (connectionId: string | null) => void;
  clearSelection: () => void;
  groupSelection: () => void;
  ungroupSelection: () => void;

  // Modes, Camera & 2D/3D Conversion
  setTransformMode: (mode: TransformMode) => void;
  convertSceneTo2D: () => void;
  convertSceneTo3D: () => void;
  toggleSceneDimension: () => void;
  activateSpaceHand: () => void;
  releaseSpaceHand: () => void;
  setCameraMode: (mode: CameraMode) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  triggerCameraCommand: (type: CameraCommand['type']) => void;
  clearCameraCommand: () => void;

  // Connections
  startConnecting: (nodeId: string, portId: string) => void;
  cancelConnecting: () => void;
  completeConnection: (targetNodeId: string, targetPortId: string) => WorkspaceConnection | null;
  startReconnectingEndpoint: (connectionId: string, endpoint: 'source' | 'target') => void;
  cancelReconnectingEndpoint: () => void;
  completeReconnectingEndpoint: (targetNodeId: string, targetPortId: string) => boolean;
  setHoveredSnapTarget: (target: { nodeId: string; portId: string } | null) => void;
  updateConnection: (
    connectionId: string,
    patch: Partial<WorkspaceConnection>,
    recordHistory?: boolean
  ) => void;
  updateConnectionFlow: (
    connectionId: string,
    role: 'request' | 'response' | 'extra',
    flowId: string,
    patch: Partial<FlowConfig>,
    recordHistory?: boolean
  ) => void;
  addExtraAnimation: (connectionId: string) => void;
  removeExtraAnimation: (connectionId: string, flowId: string) => void;
  deleteConnection: (connectionId: string) => void;
  applyConnectionPreset: (connectionId: string, presetId: string) => void;

  // Templates & Presets
  saveNodeAsTemplate: (nodeId: string, templateName?: string) => void;
  deleteTemplate: (templateId: string) => void;
  saveConnectionAsPreset: (connectionId: string, presetName?: string) => void;

  // Animation Controls
  play: () => void;
  pause: () => void;
  stop: () => void;
  resetTimeline: () => void;
  setCurrentTime: (t: number) => void;
  advanceTime: (delta: number) => void;
  setSpeedMultiplier: (speed: number) => void;
  setTimelineDuration: (duration: number) => void;
  setLoopPlayback: (loop: boolean) => void;
  addStopMarker: (time: number) => void;
  removeStopMarker: (time: number) => void;
  setGlobalPlayOnce: (once: boolean) => void;
  enterPresentMode: () => void;
  exitPresentMode: () => void;
  setPresentAutoOrbit: (enabled: boolean) => void;

  // History
  pushHistorySnapshot: () => void;
  undo: () => void;
  redo: () => void;
}

const persistProjects = (
  projects: WorkspaceProject[],
  activeProjectId: string
): { ok: boolean; error?: string } => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ projects, activeProjectId }));
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Browser storage save failed (quota exceeded).',
    };
  }
};

const TRANSIENT_RESET = {
  selectedNodeIds: [] as string[],
  selectedGroupIds: [] as string[],
  selectedConnectionId: null as string | null,
  hoveredNodeId: null as string | null,
  hoveredGroupId: null as string | null,
  hoveredConnectionId: null as string | null,
  lastSelectedLayerId: null as string | null,
  connectingFrom: null as { nodeId: string; portId: string } | null,
  reconnectingEndpoint: null as {
    connectionId: string;
    endpoint: 'source' | 'target';
    fixedNodeId: string;
    fixedPortId: string;
  } | null,
  hoveredSnapTarget: null as { nodeId: string; portId: string } | null,
  renamingTarget: null as RenamingTarget | null,
  isEditingText: false,
};

const cloneSceneWithFreshIds = (target: WorkspaceScene): WorkspaceScene => {
  const cloned = structuredClone(target);
  const nodeIdMap = new Map<string, string>();
  const groupIdMap = new Map<string, string>();

  cloned.nodes.forEach((n) => nodeIdMap.set(n.id, uid('node')));
  cloned.groups.forEach((g) => groupIdMap.set(g.id, uid('grp')));

  return {
    ...cloned,
    id: uid('scene'),
    name: `${target.name} Copy`,
    nodes: cloned.nodes.map((n) => ({
      ...n,
      id: nodeIdMap.get(n.id)!,
      groupId: n.groupId ? groupIdMap.get(n.groupId) ?? null : null,
    })),
    groups: cloned.groups.map((g) => ({
      ...g,
      id: groupIdMap.get(g.id)!,
      nodeIds: g.nodeIds.map((nid) => nodeIdMap.get(nid)!).filter(Boolean),
    })),
    connections: cloned.connections.map((c) => ({
      ...c,
      id: uid('conn'),
      sourceId: nodeIdMap.get(c.sourceId) ?? c.sourceId,
      targetId: nodeIdMap.get(c.targetId) ?? c.targetId,
      request: { ...c.request, id: uid('flow') },
      response: { ...c.response, id: uid('res') },
      extraAnimations: c.extraAnimations.map((ex) => ({ ...ex, id: uid('flow') })),
    })),
    layerOrder: cloned.layerOrder?.map((id) => groupIdMap.get(id) ?? nodeIdMap.get(id) ?? id),
    timelineTrackOrder: undefined,
  };
};

const initialData = loadInitialProjects();
const initialTheme = loadInitialTheme();
const initialProj =
  initialData.projects.find((p) => p.id === initialData.activeProjectId) ?? initialData.projects[0];
const initialScene =
  initialProj?.scenes.find((s) => s.id === initialProj.activeSceneId) ?? initialProj?.scenes[0];
const initialLoopPlayback =
  initialScene?.globalAnimationMode !== 'once' && !initialScene?.globalPlayOnce;
if (typeof document !== 'undefined') {
  document.documentElement.setAttribute('data-theme', initialTheme);
}

export const useWorkspaceStore = create<WorkspaceStoreState>((set, get) => {
  const mutateActiveScene = (
    updater: (scene: WorkspaceScene) => WorkspaceScene,
    recordHistory = true
  ) => {
    const state = get();
    const proj = state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
    const currentScene = proj.scenes.find((s) => s.id === proj.activeSceneId) ?? proj.scenes[0];

    const past = recordHistory
      ? [
          ...state.past.slice(-39),
          {
            nodes: structuredClone(currentScene.nodes),
            connections: structuredClone(currentScene.connections),
            groups: structuredClone(currentScene.groups),
            layerOrder: currentScene.layerOrder ? [...currentScene.layerOrder] : undefined,
            timelineTrackOrder: currentScene.timelineTrackOrder
              ? [...currentScene.timelineTrackOrder]
              : undefined,
            showLabels: currentScene.showLabels,
            labelDisplayMode: currentScene.labelDisplayMode,
            defaultNodeLabelSize: currentScene.defaultNodeLabelSize,
            defaultPathTitleSize: currentScene.defaultPathTitleSize,
          },
        ]
      : state.past;

    const updatedScene = updater(currentScene);
    const updatedProject: WorkspaceProject = {
      ...proj,
      updatedAt: Date.now(),
      scenes: proj.scenes.map((s) => (s.id === currentScene.id ? updatedScene : s)),
    };
    const nextProjects = state.projects.map((p) => (p.id === proj.id ? updatedProject : p));
    const saveRes = persistProjects(nextProjects, state.activeProjectId);

    set({
      projects: nextProjects,
      past,
      future: recordHistory ? [] : state.future,
      lastSavedAt: Date.now(),
      storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
    });
  };

  return {
    theme: initialTheme,
    projects: initialData.projects,
    activeProjectId: initialData.activeProjectId,
    corruptedBackupRaw: initialData.corruptedBackupRaw,
    recoveryNotice: initialData.recoveryNotice,
    storageWarning: null,
    selectedNodeIds: [],
    selectedGroupIds: [],
    selectedConnectionId: null,
    hoveredNodeId: null,
    hoveredGroupId: null,
    hoveredConnectionId: null,
    lastSelectedLayerId: null,
    renamingTarget: null,
    isEditingText: false,
    transformMode: 'select',
    previousTransformMode: null,
    isSpaceHandActive: false,
    cameraMode: 'perspective',
    cameraPreset: 'isometric',
    cameraTrigger: 0,
    cameraCommand: null,
    connectingFrom: null,
    reconnectingEndpoint: null,
    hoveredSnapTarget: null,
    playbackState: 'playing',
    currentTime: 0,
    totalElapsedTime: 0,
    timelineDuration: 6,
    speedMultiplier: 1,
    loopPlayback: initialLoopPlayback,
    isPresenting: false,
    presentAutoOrbit: false,
    past: [],
    future: [],
    lastSavedAt: Date.now(),
    clipboard: null,
    searchOpen: false,
    leftSidebarTab: 'components',
    layerSearchNonce: 0,
    contextMenu: null,

    dismissRecoveryNotice: () => set({ recoveryNotice: null }),
    clearStorageWarning: () => set({ storageWarning: null }),
    setSearchOpen: (open) => set({ searchOpen: open }),
    setLeftSidebarTab: (tab) => set({ leftSidebarTab: tab }),
    focusLayerSearch: () =>
      set((s) => ({ leftSidebarTab: 'layers', layerSearchNonce: s.layerSearchNonce + 1 })),
    setContextMenu: (menu) => set({ contextMenu: menu }),
    setRenamingTarget: (target) => set({ renamingTarget: target }),
    setIsEditingText: (editing) => set({ isEditingText: editing }),
    setHoveredNode: (nodeId) => set({ hoveredNodeId: nodeId }),
    setHoveredGroup: (groupId) => set({ hoveredGroupId: groupId }),
    setHoveredConnection: (connectionId) => set({ hoveredConnectionId: connectionId }),
    enterPresentMode: () => {
      const st = get();
      const shouldRestart =
        st.playbackState === 'stopped' ||
        (!st.loopPlayback && st.currentTime >= st.timelineDuration - 1e-4);
      set({
        isPresenting: true,
        connectingFrom: null,
        renamingTarget: null,
        contextMenu: null,
        hoveredNodeId: null,
        hoveredGroupId: null,
        hoveredConnectionId: null,
        isEditingText: false,
        playbackState: 'playing',
        ...(shouldRestart ? { currentTime: 0, totalElapsedTime: 0 } : {}),
      });
    },
    exitPresentMode: () => set({ isPresenting: false }),
    setPresentAutoOrbit: (enabled) => set({ presentAutoOrbit: enabled }),

    setTheme: (theme) => {
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-theme', theme);
      }
      try {
        localStorage.setItem(THEME_KEY, theme);
      } catch {
        // ignore
      }
      set({ theme });
    },

    toggleTheme: () => {
      const next = get().theme === 'dark' ? 'paper' : 'dark';
      get().setTheme(next);
    },

    getActiveProject: () => {
      const state = get();
      return state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
    },

    getActiveScene: () => {
      const proj = get().getActiveProject();
      return proj.scenes.find((s) => s.id === proj.activeSceneId) ?? proj.scenes[0];
    },

    createProject: (name) => {
      const proj = createDefaultProject(name?.trim() || `Project ${get().projects.length + 1}`);
      const nextProjects = [...get().projects, proj];
      const saveRes = persistProjects(nextProjects, proj.id);
      set({
        projects: nextProjects,
        activeProjectId: proj.id,
        ...TRANSIENT_RESET,
        past: [],
        future: [],
        lastSavedAt: Date.now(),
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    renameProject: (name) => {
      const state = get();
      const nextProjects = state.projects.map((p) =>
        p.id === state.activeProjectId ? { ...p, name, updatedAt: Date.now() } : p
      );
      const saveRes = persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        lastSavedAt: Date.now(),
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    switchProject: (projectId) => {
      const exists = get().projects.some((p) => p.id === projectId);
      if (!exists) return;
      const saveRes = persistProjects(get().projects, projectId);
      set({
        activeProjectId: projectId,
        ...TRANSIENT_RESET,
        past: [],
        future: [],
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    deleteProject: (projectId) => {
      const state = get();
      if (state.projects.length <= 1) return;
      const nextProjects = state.projects.filter((p) => p.id !== projectId);
      const nextActive =
        state.activeProjectId === projectId ? nextProjects[0].id : state.activeProjectId;
      const saveRes = persistProjects(nextProjects, nextActive);
      set({
        projects: nextProjects,
        activeProjectId: nextActive,
        ...TRANSIENT_RESET,
        past: [],
        future: [],
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    createScene: (name) => {
      const state = get();
      const proj = state.getActiveProject();
      const scene = createEmptyScene(name?.trim() || `Scene ${proj.scenes.length + 1}`);
      const nextProjects = state.projects.map((p) =>
        p.id === proj.id
          ? { ...p, scenes: [...p.scenes, scene], activeSceneId: scene.id, updatedAt: Date.now() }
          : p
      );
      const saveRes = persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        ...TRANSIENT_RESET,
        past: [],
        future: [],
        lastSavedAt: Date.now(),
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    duplicateScene: (sceneId) => {
      const state = get();
      const proj = state.getActiveProject();
      const target = proj.scenes.find((s) => s.id === (sceneId ?? proj.activeSceneId));
      if (!target) return;
      const cloned = cloneSceneWithFreshIds(target);
      const nextProjects = state.projects.map((p) =>
        p.id === proj.id
          ? { ...p, scenes: [...p.scenes, cloned], activeSceneId: cloned.id, updatedAt: Date.now() }
          : p
      );
      const saveRes = persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        ...TRANSIENT_RESET,
        past: [],
        future: [],
        lastSavedAt: Date.now(),
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    renameScene: (sceneId, name) => {
      const state = get();
      const proj = state.getActiveProject();
      const nextProjects = state.projects.map((p) =>
        p.id === proj.id
          ? {
              ...p,
              updatedAt: Date.now(),
              scenes: p.scenes.map((s) => (s.id === sceneId ? { ...s, name } : s)),
            }
          : p
      );
      const saveRes = persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        lastSavedAt: Date.now(),
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    switchScene: (sceneId) => {
      const state = get();
      const proj = state.getActiveProject();
      const nextSc = proj.scenes.find((s) => s.id === sceneId);
      if (!nextSc) return;
      const nextProjects = state.projects.map((p) =>
        p.id === proj.id ? { ...p, activeSceneId: sceneId } : p
      );
      const saveRes = persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        ...TRANSIENT_RESET,
        loopPlayback: nextSc.globalAnimationMode !== 'once' && !nextSc.globalPlayOnce,
        past: [],
        future: [],
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    deleteScene: (sceneId) => {
      const state = get();
      const proj = state.getActiveProject();
      if (proj.scenes.length <= 1) return;
      const remaining = proj.scenes.filter((s) => s.id !== sceneId);
      const nextActive = proj.activeSceneId === sceneId ? remaining[0].id : proj.activeSceneId;
      const nextProjects = state.projects.map((p) =>
        p.id === proj.id ? { ...p, scenes: remaining, activeSceneId: nextActive } : p
      );
      const saveRes = persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        ...TRANSIENT_RESET,
        past: [],
        future: [],
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    exportProjectJSON: () => {
      const proj = get().getActiveProject();
      return JSON.stringify({ nexusWorkspaceVersion: 1, project: proj }, null, 2);
    },

    importProjectJSON: (json) => {
      if (typeof json !== 'string' || json.trim().length === 0) {
        return { ok: false, error: 'The selected file is empty.' };
      }
      try {
        const parsed = JSON.parse(json);
        if (!isPlainObject(parsed)) {
          return { ok: false, error: 'Invalid NEXUS workspace file: root JSON must be an object.' };
        }
        const rawProject: unknown = 'project' in parsed ? parsed.project : parsed;
        if (!isPlainObject(rawProject)) {
          return { ok: false, error: 'Invalid NEXUS workspace file: missing project object.' };
        }
        if (!Array.isArray(rawProject.scenes) || rawProject.scenes.length === 0) {
          return {
            ok: false,
            error: 'Invalid NEXUS workspace file: project must include a non-empty "scenes" array.',
          };
        }
        for (let i = 0; i < rawProject.scenes.length; i++) {
          const sc = rawProject.scenes[i];
          if (!isPlainObject(sc)) {
            return { ok: false, error: `Invalid scene at index ${i}: expected an object.` };
          }
          if (sc.nodes !== undefined && !Array.isArray(sc.nodes)) {
            return { ok: false, error: `Invalid scene "${safeStr(sc.name, String(i))}": "nodes" must be an array.` };
          }
          if (sc.connections !== undefined && !Array.isArray(sc.connections)) {
            return { ok: false, error: `Invalid scene "${safeStr(sc.name, String(i))}": "connections" must be an array.` };
          }
          if (sc.groups !== undefined && !Array.isArray(sc.groups)) {
            return { ok: false, error: `Invalid scene "${safeStr(sc.name, String(i))}": "groups" must be an array.` };
          }
        }
        if (
          rawProject.componentTemplates !== undefined &&
          !Array.isArray(rawProject.componentTemplates)
        ) {
          return {
            ok: false,
            error: 'Invalid NEXUS workspace file: "componentTemplates" must be an array.',
          };
        }
        if (
          rawProject.connectionPresets !== undefined &&
          !Array.isArray(rawProject.connectionPresets)
        ) {
          return {
            ok: false,
            error: 'Invalid NEXUS workspace file: "connectionPresets" must be an array.',
          };
        }

        const safeProject = normalizeProject(rawProject, true);
        if (!safeProject) {
          return { ok: false, error: 'Invalid NEXUS workspace file: unable to normalize project.' };
        }

        const nextProjects = [...get().projects, safeProject];
        const saveRes = persistProjects(nextProjects, safeProject.id);
        set({
          projects: nextProjects,
          activeProjectId: safeProject.id,
          ...TRANSIENT_RESET,
          past: [],
          future: [],
          lastSavedAt: Date.now(),
          storageWarning: saveRes.ok ? null : saveRes.error ?? 'Imported in memory, but browser storage save failed.',
        });
        return { ok: true };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? `Invalid JSON syntax: ${e.message}` : 'JSON parse error',
        };
      }
    },

    clearActiveScene: () => {
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: [],
          connections: [],
          groups: [],
          layerOrder: [],
          stopMarkers: [],
          globalAnimationMode: 'individual',
          globalPlayOnce: false,
        }),
        true
      );
      set({ ...TRANSIENT_RESET, loopPlayback: true, currentTime: 0, totalElapsedTime: 0 });
    },

    loadDesignTemplate: (templateId, inNewScene = true) => {
      const meta =
        DESIGN_SYSTEM_TEMPLATES.find((t) => t.id === templateId) ?? DESIGN_SYSTEM_TEMPLATES[0];
      const tpl = meta.build(meta.name);
      // Compute appropriate timeline duration to encompass all template tracks
      const maxEnd = tpl.connections.reduce((mx, c) => {
        const reqEnd = c.request.delay + getEffectiveFlowDuration(c.request);
        const resEnd =
          c.bidirectional && c.response.enabled
            ? Math.max(c.response.delay, c.animateResponseAfterRequest ? reqEnd : 0) +
              getEffectiveFlowDuration(c.response)
            : 0;
        return Math.max(mx, reqEnd, resEnd);
      }, 6);
      const nextDuration = Math.max(6, Math.min(120, Math.ceil(maxEnd)));

      if (inNewScene) {
        const state = get();
        const proj = state.getActiveProject();
        const nextProjects = state.projects.map((p) =>
          p.id === proj.id
            ? {
                ...p,
                scenes: [...p.scenes, tpl],
                activeSceneId: tpl.id,
                updatedAt: Date.now(),
              }
            : p
        );
        const saveRes = persistProjects(nextProjects, state.activeProjectId);
        set({
          projects: nextProjects,
          ...TRANSIENT_RESET,
          timelineDuration: nextDuration,
          currentTime: 0,
          totalElapsedTime: 0,
          loopPlayback: true,
          past: [],
          future: [],
          lastSavedAt: Date.now(),
          storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
          cameraCommand: { type: 'fit', nonce: nextCameraNonce++ },
        });
        return;
      }

      mutateActiveScene(
        (s) => ({
          ...s,
          name: tpl.name,
          dimension: '3d',
          saved3DLayout: undefined,
          nodes: tpl.nodes,
          connections: tpl.connections,
          groups: tpl.groups,
          layerOrder: tpl.layerOrder,
          timelineTrackOrder: tpl.nodes.length ? undefined : s.timelineTrackOrder,
          stopMarkers: [],
        }),
        true
      );
      set({
        ...TRANSIENT_RESET,
        timelineDuration: nextDuration,
        currentTime: 0,
        totalElapsedTime: 0,
        loopPlayback: true,
        cameraCommand: { type: 'fit', nonce: nextCameraNonce++ },
      });
    },

    loadAuthFlowTemplate: (inNewScene = false) => {
      get().loadDesignTemplate('auth_flow', inNewScene);
    },

    reorderTimelineTracks: (fromKey, toKey, placement = 'before') => {
      if (!fromKey || !toKey || fromKey === toKey) return;
      mutateActiveScene((s) => {
        const refs = getOrderedSceneTrackRefs(s);
        const keys = refs.map((r) => r.key);
        const fromIdx = keys.indexOf(fromKey);
        const toIdx = keys.indexOf(toKey);
        if (fromIdx === -1 || toIdx === -1) return s;
        const [moved] = keys.splice(fromIdx, 1);
        const nextTargetIdx = keys.indexOf(toKey);
        const insertAt = placement === 'after' ? nextTargetIdx + 1 : nextTargetIdx;
        keys.splice(insertAt, 0, moved);
        return { ...s, timelineTrackOrder: keys };
      }, true);
    },

    applyTimelinePattern: (pattern) => {
      let maxRequiredDuration = get().timelineDuration;
      mutateActiveScene((s) => {
        const refs = getOrderedSceneTrackRefs(s);
        if (refs.length === 0) return s;

        const delayByTrackKey = new Map<string, number>();
        const connAnimAfterPatch = new Map<string, boolean>();
        const n = refs.length;
        let waterfallCursor = 0;

        refs.forEach((ref, i) => {
          const effDur = getEffectiveFlowDuration(ref.flow);
          let nextDelay = 0;
          if (pattern === 'staircase') {
            nextDelay = Number((i * 0.45).toFixed(1));
            connAnimAfterPatch.set(ref.connId, false);
          } else if (pattern === 'waterfall') {
            nextDelay = Number(waterfallCursor.toFixed(1));
            waterfallCursor += effDur;
            connAnimAfterPatch.set(ref.connId, false);
          } else if (pattern === 'parallel') {
            nextDelay = 0;
            connAnimAfterPatch.set(ref.connId, false);
          } else if (pattern === 'roundtrip') {
            if (ref.role === 'request') {
              nextDelay = Number((i * 0.35).toFixed(1));
            } else if (ref.role === 'response') {
              const reqEff = getEffectiveFlowDuration(ref.conn.request);
              nextDelay = Number((i * 0.35 + reqEff).toFixed(1));
              connAnimAfterPatch.set(ref.connId, true);
            } else {
              nextDelay = Number((i * 0.35).toFixed(1));
            }
          } else if (pattern === 'pyramid') {
            const mid = (n - 1) / 2;
            const distFromPeak = Math.abs(i - mid);
            nextDelay = Number(((mid - distFromPeak) * 0.45).toFixed(1));
            connAnimAfterPatch.set(ref.connId, false);
          }
          delayByTrackKey.set(ref.key, Math.min(120, Math.max(0, nextDelay)));
          const endAt = nextDelay + effDur;
          if (endAt > maxRequiredDuration) {
            maxRequiredDuration = Math.min(120, Math.ceil(endAt));
          }
        });

        const nextConns = s.connections.map((c) => {
          const reqKey = `${c.id}:request:${c.request.id}`;
          const resKey = `${c.id}:response:${c.response.id}`;
          const nextReq = delayByTrackKey.has(reqKey)
            ? { ...c.request, delay: delayByTrackKey.get(reqKey)! }
            : c.request;
          const nextRes = delayByTrackKey.has(resKey)
            ? { ...c.response, delay: delayByTrackKey.get(resKey)! }
            : c.response;
          const nextExtras = c.extraAnimations.map((ex) => {
            const exKey = `${c.id}:extra:${ex.id}`;
            return delayByTrackKey.has(exKey)
              ? { ...ex, delay: delayByTrackKey.get(exKey)! }
              : ex;
          });
          const seqFlag = connAnimAfterPatch.has(c.id)
            ? connAnimAfterPatch.get(c.id)!
            : c.animateResponseAfterRequest;
          return {
            ...c,
            animateResponseAfterRequest: seqFlag,
            request: nextReq,
            response: nextRes,
            extraAnimations: nextExtras,
          };
        });

        return {
          ...s,
          connections: nextConns,
        };
      }, true);

      if (maxRequiredDuration > get().timelineDuration) {
        set({ timelineDuration: maxRequiredDuration });
      }
    },

    updateSceneSettings: (patch, recordHistory = false) => {
      mutateActiveScene((s) => {
        const next = { ...s, ...patch };
        if (patch.labelDisplayMode !== undefined) {
          next.showLabels = patch.labelDisplayMode !== 'none';
        } else if (patch.showLabels !== undefined && patch.labelDisplayMode === undefined) {
          next.labelDisplayMode = patch.showLabels
            ? s.labelDisplayMode && s.labelDisplayMode !== 'none'
              ? s.labelDisplayMode
              : 'all'
            : 'none';
        }
        return next;
      }, recordHistory);
    },

    applyTextSizeToAllNodes: (size) => {
      const clamped = Math.max(10, Math.min(32, Math.round(size)));
      mutateActiveScene(
        (s) => ({
          ...s,
          defaultNodeLabelSize: clamped,
          nodes: s.nodes.map((n) => ({
            ...n,
            textStyle: {
              ...DEFAULT_TEXT_STYLE,
              ...(n.textStyle ?? {}),
              size: clamped,
            },
          })),
        }),
        true
      );
    },

    applyTitleSizeToAllPaths: (size) => {
      const clamped = Math.max(10, Math.min(32, Math.round(size)));
      mutateActiveScene(
        (s) => ({
          ...s,
          defaultPathTitleSize: clamped,
          connections: s.connections.map((c) => {
            const baseStyle: TextStyle = {
              ...DEFAULT_TEXT_STYLE,
              ...(c.titleSettings?.style ?? {}),
              visible: c.titleSettings?.style?.visible ?? c.titleSettings?.visible ?? DEFAULT_TEXT_STYLE.visible,
              color: c.titleSettings?.style?.color ?? c.titleSettings?.color ?? DEFAULT_TEXT_STYLE.color,
              bgOpacity:
                c.titleSettings?.style?.bgOpacity ??
                c.titleSettings?.bgOpacity ??
                DEFAULT_TEXT_STYLE.bgOpacity,
              size: clamped,
            };
            return {
              ...c,
              titleSettings: {
                visible: c.titleSettings?.visible ?? true,
                text: c.titleSettings?.text,
                position: c.titleSettings?.position ?? 0.5,
                offset: c.titleSettings?.offset,
                manuallyPositioned: c.titleSettings?.manuallyPositioned,
                style: baseStyle,
                size: clamped,
                color: baseStyle.color,
                bgOpacity: baseStyle.bgOpacity,
              },
            };
          }),
        }),
        true
      );
    },

    updateNodeLabelPlacement: (nodeId, offset, manuallyPositioned, recordHistory = false) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) =>
            n.id === nodeId && !n.locked
              ? { ...n, labelOffset: offset, labelManuallyPositioned: manuallyPositioned }
              : n
          ),
        }),
        recordHistory
      );
    },

    resetNodeLabelPosition: (nodeId) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) =>
            n.id === nodeId && !n.locked
              ? { ...n, labelOffset: undefined, labelManuallyPositioned: false }
              : n
          ),
        }),
        true
      );
    },

    resetPathLabelPosition: (connectionId) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          connections: s.connections.map((c) =>
            c.id === connectionId && c.titleSettings
              ? {
                  ...c,
                  titleSettings: {
                    ...c.titleSettings,
                    offset: undefined,
                    manuallyPositioned: false,
                  },
                }
              : c
          ),
        }),
        true
      );
    },

    autoArrangeLabels: (camera, viewportW, viewportH) => {
      mutateActiveScene((s) => {
        const vp = !camera ? getActiveViewport() : null;
        const arranged = computeAutoArrangedScene(
          s,
          camera ?? vp?.camera,
          viewportW ?? vp?.width,
          viewportH ?? vp?.height
        );
        return {
          ...s,
          nodes: s.nodes.map((n) => {
            if (n.labelManuallyPositioned) return n;
            const nextOff = arranged.nodeOffsets[n.id];
            if (!nextOff) return n;
            return {
              ...n,
              labelOffset: nextOff,
              labelManuallyPositioned: false,
            };
          }),
          connections: s.connections.map((c) => {
            if (c.titleSettings?.manuallyPositioned) return c;
            const nextOff = arranged.pathOffsets[c.id];
            if (!nextOff) return c;
            const defSize = s.defaultPathTitleSize ?? DEFAULT_TEXT_STYLE.size;
            const baseStyle: TextStyle = {
              ...DEFAULT_TEXT_STYLE,
              ...(c.titleSettings?.style ?? {}),
              size: c.titleSettings?.style?.size ?? c.titleSettings?.size ?? defSize,
              color: c.titleSettings?.style?.color ?? c.titleSettings?.color ?? DEFAULT_TEXT_STYLE.color,
              bgOpacity:
                c.titleSettings?.style?.bgOpacity ??
                c.titleSettings?.bgOpacity ??
                DEFAULT_TEXT_STYLE.bgOpacity,
            };
            return {
              ...c,
              titleSettings: {
                visible: c.titleSettings?.visible ?? true,
                text: c.titleSettings?.text,
                position: c.titleSettings?.position ?? 0.5,
                offset: nextOff,
                manuallyPositioned: false,
                style: baseStyle,
                size: baseStyle.size,
                color: baseStyle.color,
                bgOpacity: baseStyle.bgOpacity,
              },
            };
          }),
        };
      }, true);
    },

    addNode: (type, position, customTemplate, options) => {
      const scene = get().getActiveScene();
      const schema = COMPONENT_SCHEMAS[type];
      const countOfType = scene.nodes.filter((n) => n.type === type).length;

      // Auto-stagger if spawning at origin without drop coords
      const defaultPos: Vec3 = position ?? [
        ((scene.nodes.length % 4) - 1.5) * 2.5,
        0,
        (Math.floor(scene.nodes.length / 4) - 0.5) * 2.5,
      ];
      const snappedPos: Vec3 = options?.exactPosition
        ? [
            Number(defaultPos[0].toFixed(2)),
            Math.max(0, Number(defaultPos[1].toFixed(2))),
            Number(defaultPos[2].toFixed(2)),
          ]
        : scene.snapToGrid
        ? [
            Math.round(defaultPos[0] / scene.gridSize) * scene.gridSize,
            Math.max(0, Number(defaultPos[1].toFixed(2))),
            Math.round(defaultPos[2] / scene.gridSize) * scene.gridSize,
          ]
        : defaultPos;

      const config = customTemplate
        ? structuredClone(customTemplate.config)
        : schema.createDefaultConfig();

      const baseLabel = customTemplate ? customTemplate.name : schema.label;
      const nodeName = countOfType === 0 ? baseLabel : `${baseLabel} ${countOfType + 1}`;

      // Sync config's primary display name with nodeName
      if ('serverName' in config) config.serverName = nodeName;
      else if ('userName' in config) config.userName = nodeName;
      else if ('dbName' in config) config.dbName = nodeName;
      else if ('gatewayName' in config) config.gatewayName = nodeName;
      else if ('deviceName' in config) config.deviceName = nodeName;
      else if ('serviceName' in config) config.serviceName = nodeName;
      else if ('objectName' in config) config.objectName = nodeName;

      const newNode: SceneNode = {
        id: uid('node'),
        type,
        category: schema.category,
        name: nodeName,
        position: snappedPos,
        rotation: [0, 0, 0],
        scale: customTemplate ? [...customTemplate.scale] : [1, 1, 1],
        ports: structuredClone(customTemplate ? customTemplate.ports : schema.defaultPorts),
        config,
        groupId: null,
        visible: true,
        locked: false,
        opacity: 1,
        ...(scene.defaultNodeLabelSize && scene.defaultNodeLabelSize !== DEFAULT_TEXT_STYLE.size
          ? { textStyle: { ...DEFAULT_TEXT_STYLE, size: scene.defaultNodeLabelSize } }
          : {}),
      };

      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: [...s.nodes, newNode],
          layerOrder: [...(s.layerOrder ?? []), newNode.id],
        }),
        true
      );
      set({
        selectedNodeIds: [newNode.id],
        selectedGroupIds: [],
        selectedConnectionId: null,
        lastSelectedLayerId: newNode.id,
      });
      return newNode;
    },

    placeTextNode: (position, options) => {
      const placeTypedText = (
        textType: 'text_object' | 'text_2d',
        pos: Vec3,
        opts?: { initialText?: string; bypassSnap?: boolean; startEditing?: boolean }
      ): SceneNode => {
        const scene = get().getActiveScene();
        const snap = scene.snapToGrid && !opts?.bypassSnap;
        const step = Math.max(0.1, scene.gridSize * 0.5);
        const px = snap ? Math.round(pos[0] / step) * step : pos[0];
        const py = scene.dimension === '2d' ? 0 : Math.max(0, pos[1]);
        const pz = snap ? Math.round(pos[2] / step) * step : pos[2];
        const created = get().addNode(textType, [px, py, pz], undefined, {
          exactPosition: true,
        });
        if (opts?.initialText && opts.initialText.trim()) {
          const cleanText = opts.initialText.replace(/\r\n/g, '\n').trim();
          mutateActiveScene(
            (s) => ({
              ...s,
              nodes: s.nodes.map((n) => {
                if (n.id !== created.id || n.config.kind !== 'custom') return n;
                return {
                  ...n,
                  name: cleanText,
                  config: { ...n.config, objectName: cleanText, textContent: cleanText },
                };
              }),
            }),
            false
          );
        }
        set({
          transformMode: scene.dimension === '2d' ? 'select' : 'universal',
          renamingTarget:
            opts?.startEditing === false
              ? null
              : { kind: 'node', id: created.id, source: 'viewport' },
        });
        return get().getActiveScene().nodes.find((n) => n.id === created.id) ?? created;
      };
      return placeTypedText('text_object', position, options);
    },

    place2DTextNode: (position, options) => {
      const scene = get().getActiveScene();
      const snap = scene.snapToGrid && !options?.bypassSnap;
      const step = Math.max(0.1, scene.gridSize * 0.5);
      const px = snap ? Math.round(position[0] / step) * step : position[0];
      const py = scene.dimension === '2d' ? 0 : Math.max(0, position[1]);
      const pz = snap ? Math.round(position[2] / step) * step : position[2];
      const created = get().addNode('text_2d', [px, py, pz], undefined, {
        exactPosition: true,
      });
      if (options?.initialText && options.initialText.trim()) {
        const cleanText = options.initialText.replace(/\r\n/g, '\n').trim();
        mutateActiveScene(
          (s) => ({
            ...s,
            nodes: s.nodes.map((n) => {
              if (n.id !== created.id || n.config.kind !== 'custom') return n;
              return {
                ...n,
                name: cleanText,
                config: { ...n.config, objectName: cleanText, textContent: cleanText },
              };
            }),
          }),
          false
        );
      }
      set({
        transformMode: scene.dimension === '2d' ? 'select' : 'universal',
        renamingTarget:
          options?.startEditing === false
            ? null
            : { kind: 'node', id: created.id, source: 'viewport' },
      });
      return get().getActiveScene().nodes.find((n) => n.id === created.id) ?? created;
    },

    updateNode: (nodeId, patch, recordHistory = false) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) => {
            if (n.id !== nodeId) return n;
            if (n.locked) {
              const safePatch: Partial<SceneNode> = {};
              if ('locked' in patch) safePatch.locked = patch.locked;
              if ('visible' in patch) safePatch.visible = patch.visible;
              if (Object.keys(safePatch).length === 0) return n;
              return { ...n, ...safePatch };
            }
            return { ...n, ...patch };
          }),
        }),
        recordHistory
      );
    },

    updateNodesBatch: (updates, recordHistory = true) => {
      if (updates.length === 0) return;
      const map = new Map(updates.map((u) => [u.id, u.patch]));
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) => {
            const p = map.get(n.id);
            return p && !n.locked ? { ...n, ...p } : n;
          }),
        }),
        recordHistory
      );
    },

    updateNodeConfig: (nodeId, patch, recordHistory = true) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) => {
            if (n.id !== nodeId || n.locked) return n;
            const nextConfig = { ...n.config, ...patch } as ComponentConfig;
            let nextName = n.name;
            if ('serverName' in patch && patch.serverName !== undefined) nextName = patch.serverName;
            if ('userName' in patch && patch.userName !== undefined) nextName = patch.userName;
            if ('dbName' in patch && patch.dbName !== undefined) nextName = patch.dbName;
            if ('gatewayName' in patch && patch.gatewayName !== undefined)
              nextName = patch.gatewayName;
            if ('deviceName' in patch && patch.deviceName !== undefined) nextName = patch.deviceName;
            if ('serviceName' in patch && patch.serviceName !== undefined)
              nextName = patch.serviceName;
            if ('objectName' in patch && patch.objectName !== undefined) nextName = patch.objectName;
            return { ...n, name: nextName, config: nextConfig };
          }),
        }),
        recordHistory
      );
    },

    renameNode: (nodeId, name) => {
      const trimmed = name.replace(/\r\n/g, '\n').trim();
      if (!trimmed) return;
      const existing = get().getActiveScene().nodes.find((n) => n.id === nodeId);
      if (!existing || existing.locked) return;
      mutateActiveScene((s) => {
        const nextNodes = s.nodes.map((n) => {
          if (n.id !== nodeId) return n;
          const cfg = { ...n.config } as ComponentConfig;
          if ('serverName' in cfg) cfg.serverName = trimmed;
          else if ('userName' in cfg) {
            cfg.userName = trimmed;
            cfg.label = trimmed;
          } else if ('dbName' in cfg) cfg.dbName = trimmed;
          else if ('gatewayName' in cfg) cfg.gatewayName = trimmed;
          else if ('deviceName' in cfg) cfg.deviceName = trimmed;
          else if ('serviceName' in cfg) cfg.serviceName = trimmed;
          else if ('objectName' in cfg) {
            cfg.objectName = trimmed;
            if (cfg.geometryType === 'text' || cfg.geometryType === 'text_2d') {
              cfg.textContent = trimmed;
            }
          }
          return { ...n, name: trimmed, config: cfg };
        });
        const nodeMap = new Map(nextNodes.map((n) => [n.id, n]));
        const nextConnections = s.connections.map((c) => {
          if (c.sourceId !== nodeId && c.targetId !== nodeId) return c;
          const srcName = nodeMap.get(c.sourceId)?.name ?? '?';
          const dstName = nodeMap.get(c.targetId)?.name ?? '?';
          return { ...c, label: `${srcName} → ${dstName}` };
        });
        return { ...s, nodes: nextNodes, connections: nextConnections };
      }, true);
    },

    renameGroup: (groupId, name) => {
      const trimmed = name.replace(/\r\n/g, '\n').trim();
      if (!trimmed) return;
      mutateActiveScene(
        (s) => ({
          ...s,
          groups: s.groups.map((g) => (g.id === groupId ? { ...g, name: trimmed } : g)),
        }),
        true
      );
    },

    renamePathTitle: (connectionId, text) => {
      const trimmed = text.replace(/\r\n/g, '\n').trim();
      if (!trimmed) return;
      mutateActiveScene(
        (s) => ({
          ...s,
          connections: s.connections.map((c) => {
            if (c.id !== connectionId) return c;
            const prevStyle = c.titleSettings?.style ?? {
              ...DEFAULT_TEXT_STYLE,
              size: c.titleSettings?.size ?? s.defaultPathTitleSize ?? DEFAULT_TEXT_STYLE.size,
              color: c.titleSettings?.color ?? DEFAULT_TEXT_STYLE.color,
              bgOpacity: c.titleSettings?.bgOpacity ?? DEFAULT_TEXT_STYLE.bgOpacity,
            };
            const srcNode = s.nodes.find((n) => n.id === c.sourceId);
            const dstNode = s.nodes.find((n) => n.id === c.targetId);
            const nextLabel =
              srcNode && dstNode ? `${srcNode.name} → ${dstNode.name} (${trimmed})` : trimmed;
            return {
              ...c,
              label: nextLabel,
              titleSettings: {
                visible: true,
                text: trimmed,
                position: c.titleSettings?.position ?? 0.5,
                offset: c.titleSettings?.offset,
                manuallyPositioned: c.titleSettings?.manuallyPositioned,
                style: prevStyle,
                size: prevStyle.size,
                color: prevStyle.color,
                bgOpacity: prevStyle.bgOpacity,
              },
              request: { ...c.request, name: trimmed, payloadLabel: trimmed },
            };
          }),
        }),
        true
      );
    },

    updateNodeTextStyle: (nodeId, patch, recordHistory = true) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) => {
            if (n.id !== nodeId || n.locked) return n;
            const nextStyle: TextStyle = {
              ...DEFAULT_TEXT_STYLE,
              ...(n.textStyle ?? {}),
              ...patch,
            };
            return { ...n, textStyle: nextStyle };
          }),
        }),
        recordHistory
      );
    },

    updateGroupTextStyle: (groupId, patch, recordHistory = true) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          groups: s.groups.map((g) => {
            if (g.id !== groupId) return g;
            const nextStyle: TextStyle = {
              ...DEFAULT_TEXT_STYLE,
              ...(g.textStyle ?? {}),
              ...patch,
            };
            return { ...g, textStyle: nextStyle };
          }),
        }),
        recordHistory
      );
    },

    toggleNodeLock: (nodeId) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, locked: !n.locked } : n)),
        }),
        true
      );
    },

    setNodesLocked: (nodeIds, locked) => {
      const idSet = new Set(nodeIds);
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) => (idSet.has(n.id) ? { ...n, locked } : n)),
        }),
        true
      );
    },

    toggleNodeVisibility: (nodeId) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) =>
            n.id === nodeId ? { ...n, visible: n.visible === false ? true : false } : n
          ),
        }),
        true
      );
    },

    setNodesVisible: (nodeIds, visible) => {
      const idSet = new Set(nodeIds);
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) => (idSet.has(n.id) ? { ...n, visible } : n)),
        }),
        true
      );
    },

    toggleGroupCollapsed: (groupId) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          groups: s.groups.map((g) =>
            g.id === groupId ? { ...g, collapsed: !g.collapsed } : g
          ),
        }),
        false
      );
    },

    toggleGroupLocked: (groupId) => {
      mutateActiveScene((s) => {
        const grp = s.groups.find((g) => g.id === groupId);
        if (!grp) return s;
        const nextLocked = !grp.locked;
        const childSet = new Set(grp.nodeIds);
        return {
          ...s,
          groups: s.groups.map((g) => (g.id === groupId ? { ...g, locked: nextLocked } : g)),
          nodes: s.nodes.map((n) => (childSet.has(n.id) ? { ...n, locked: nextLocked } : n)),
        };
      }, true);
    },

    toggleGroupVisible: (groupId) => {
      mutateActiveScene((s) => {
        const grp = s.groups.find((g) => g.id === groupId);
        if (!grp) return s;
        const nextVisible = grp.visible === false ? true : false;
        const childSet = new Set(grp.nodeIds);
        return {
          ...s,
          groups: s.groups.map((g) => (g.id === groupId ? { ...g, visible: nextVisible } : g)),
          nodes: s.nodes.map((n) => (childSet.has(n.id) ? { ...n, visible: nextVisible } : n)),
        };
      }, true);
    },

    moveLayerItem: (draggedId, draggedKind, targetId, targetKind, position) => {
      if (draggedId === targetId && draggedKind === targetKind) return;
      mutateActiveScene((s) => {
        if (draggedKind === 'group' && targetKind === 'node') {
          const targetNode = s.nodes.find((n) => n.id === targetId);
          if (targetNode?.groupId === draggedId) return s;
        }
        // Ensure a normalized root layerOrder list exists
        const existingOrder =
          s.layerOrder && s.layerOrder.length > 0
            ? [...s.layerOrder]
            : [
                ...s.groups.filter((g) => !g.parentGroupId).map((g) => g.id),
                ...s.nodes.filter((n) => !n.groupId).map((n) => n.id),
              ];

        let nextGroups = structuredClone(s.groups);
        let nextNodes = structuredClone(s.nodes);
        let nextOrder = existingOrder.filter((id) => id !== draggedId);

        if (draggedKind === 'node') {
          const draggedNode = nextNodes.find((n) => n.id === draggedId);
          if (!draggedNode) return s;
          // Detach from old group
          if (draggedNode.groupId) {
            nextGroups = nextGroups.map((g) =>
              g.id === draggedNode.groupId
                ? { ...g, nodeIds: g.nodeIds.filter((id) => id !== draggedId) }
                : g
            );
          }

          if (targetKind === 'group' && position === 'inside') {
            draggedNode.groupId = targetId;
            nextGroups = nextGroups.map((g) =>
              g.id === targetId && !g.nodeIds.includes(draggedId)
                ? { ...g, nodeIds: [...g.nodeIds, draggedId], collapsed: false }
                : g
            );
          } else if (targetKind === 'node') {
            const targetNode = nextNodes.find((n) => n.id === targetId);
            if (targetNode?.groupId) {
              // Move inside targetNode's group and reorder inside group.nodeIds
              draggedNode.groupId = targetNode.groupId;
              nextGroups = nextGroups.map((g) => {
                if (g.id !== targetNode.groupId) return g;
                const filtered = g.nodeIds.filter((id) => id !== draggedId);
                const tIdx = filtered.indexOf(targetId);
                const insertIdx = position === 'before' ? tIdx : tIdx + 1;
                filtered.splice(Math.max(0, insertIdx), 0, draggedId);
                return { ...g, nodeIds: filtered };
              });
            } else {
              draggedNode.groupId = null;
              const tIdx = nextOrder.indexOf(targetId);
              if (tIdx >= 0) {
                nextOrder.splice(position === 'before' ? tIdx : tIdx + 1, 0, draggedId);
              } else {
                nextOrder.push(draggedId);
              }
            }
          } else {
            // Dropped before/after a root group
            draggedNode.groupId = null;
            const tIdx = nextOrder.indexOf(targetId);
            if (tIdx >= 0) {
              nextOrder.splice(position === 'before' ? tIdx : tIdx + 1, 0, draggedId);
            } else {
              nextOrder.push(draggedId);
            }
          }
        } else {
          // Moving a group at root order
          const tRootId =
            targetKind === 'node'
              ? nextNodes.find((n) => n.id === targetId)?.groupId ?? targetId
              : targetId;
          const tIdx = nextOrder.indexOf(tRootId);
          if (tIdx >= 0) {
            nextOrder.splice(position === 'before' ? tIdx : tIdx + 1, 0, draggedId);
          } else {
            nextOrder.push(draggedId);
          }
        }

        // Prune empty groups
        const emptyGroupIds = new Set(nextGroups.filter((g) => g.nodeIds.length === 0).map((g) => g.id));
        nextGroups = nextGroups.filter((g) => g.nodeIds.length > 0);
        nextOrder = nextOrder.filter((id) => !emptyGroupIds.has(id));

        return {
          ...s,
          groups: nextGroups,
          nodes: nextNodes,
          layerOrder: nextOrder,
        };
      }, true);
    },

    bringForward: (nodeIds) => {
      const ids = nodeIds && nodeIds.length > 0 ? nodeIds : get().selectedNodeIds;
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      mutateActiveScene((s) => {
        const order =
          s.layerOrder && s.layerOrder.length > 0
            ? [...s.layerOrder]
            : [
                ...s.groups.filter((g) => !g.parentGroupId).map((g) => g.id),
                ...s.nodes.filter((n) => !n.groupId).map((n) => n.id),
              ];
        // Move matching root items toward index 0 (top of layer list)
        const targetRootIds = new Set(
          ids.map((id) => s.nodes.find((n) => n.id === id)?.groupId ?? id)
        );
        for (let i = 1; i < order.length; i++) {
          if (targetRootIds.has(order[i]) && !targetRootIds.has(order[i - 1])) {
            [order[i - 1], order[i]] = [order[i], order[i - 1]];
          }
        }
        return {
          ...s,
          layerOrder: order,
          nodes: s.nodes.map((n) =>
            idSet.has(n.id) ? { ...n, renderOrder: (n.renderOrder ?? 0) + 1 } : n
          ),
        };
      }, true);
    },

    sendBackward: (nodeIds) => {
      const ids = nodeIds && nodeIds.length > 0 ? nodeIds : get().selectedNodeIds;
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      mutateActiveScene((s) => {
        const order =
          s.layerOrder && s.layerOrder.length > 0
            ? [...s.layerOrder]
            : [
                ...s.groups.filter((g) => !g.parentGroupId).map((g) => g.id),
                ...s.nodes.filter((n) => !n.groupId).map((n) => n.id),
              ];
        const targetRootIds = new Set(
          ids.map((id) => s.nodes.find((n) => n.id === id)?.groupId ?? id)
        );
        for (let i = order.length - 2; i >= 0; i--) {
          if (targetRootIds.has(order[i]) && !targetRootIds.has(order[i + 1])) {
            [order[i], order[i + 1]] = [order[i + 1], order[i]];
          }
        }
        return {
          ...s,
          layerOrder: order,
          nodes: s.nodes.map((n) =>
            idSet.has(n.id) ? { ...n, renderOrder: Math.max(0, (n.renderOrder ?? 0) - 1) } : n
          ),
        };
      }, true);
    },

    copySelection: () => {
      const { selectedNodeIds } = get();
      if (selectedNodeIds.length === 0) return;
      const scene = get().getActiveScene();
      const idSet = new Set(selectedNodeIds);
      const copiedNodes = structuredClone(scene.nodes.filter((n) => idSet.has(n.id)));
      const copiedGroups = structuredClone(
        scene.groups.filter((g) => g.nodeIds.every((id) => idSet.has(id)))
      );
      set({ clipboard: { nodes: copiedNodes, groups: copiedGroups } });
    },

    pasteClipboard: () => {
      const { clipboard } = get();
      if (!clipboard || clipboard.nodes.length === 0) return;
      const idMap = new Map<string, string>();
      const groupIdMap = new Map<string, string>();

      clipboard.groups.forEach((g) => groupIdMap.set(g.id, uid('grp')));
      const clones: SceneNode[] = clipboard.nodes.map((orig) => {
        const newId = uid('node');
        idMap.set(orig.id, newId);
        const mappedGroupId = orig.groupId ? groupIdMap.get(orig.groupId) ?? null : null;
        return {
          ...structuredClone(orig),
          id: newId,
          name: `${orig.name} Copy`,
          position: [orig.position[0] + 1.5, orig.position[1], orig.position[2] + 1.5],
          groupId: mappedGroupId,
          locked: false,
        };
      });

      const clonedGroups: SceneGroup[] = clipboard.groups.map((g) => ({
        ...structuredClone(g),
        id: groupIdMap.get(g.id)!,
        name: `${g.name} Copy`,
        nodeIds: g.nodeIds.map((oldId) => idMap.get(oldId)!).filter(Boolean),
      }));

      const newRootIds = [
        ...clonedGroups.map((g) => g.id),
        ...clones.filter((c) => !c.groupId).map((c) => c.id),
      ];

      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: [...s.nodes, ...clones],
          groups: [...s.groups, ...clonedGroups],
          layerOrder: [...(s.layerOrder ?? []), ...newRootIds],
        }),
        true
      );
      set({
        selectedNodeIds: clones.map((c) => c.id),
        selectedGroupIds: clonedGroups.map((g) => g.id),
        selectedConnectionId: null,
      });
    },

    duplicateSelection: () => {
      const { selectedNodeIds } = get();
      if (selectedNodeIds.length === 0) return;
      const scene = get().getActiveScene();
      const clones: SceneNode[] = [];
      for (const id of selectedNodeIds) {
        const orig = scene.nodes.find((n) => n.id === id);
        if (!orig) continue;
        clones.push({
          ...structuredClone(orig),
          id: uid('node'),
          name: `${orig.name} Copy`,
          position: [orig.position[0] + 1.5, orig.position[1], orig.position[2] + 1.5],
          groupId: null,
        });
      }
      if (clones.length === 0) return;
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: [...s.nodes, ...clones],
          layerOrder: [...(s.layerOrder ?? []), ...clones.map((c) => c.id)],
        }),
        true
      );
      set({
        selectedNodeIds: clones.map((c) => c.id),
        selectedGroupIds: [],
        selectedConnectionId: null,
      });
    },

    deleteSelection: () => {
      const { selectedNodeIds, selectedConnectionId } = get();
      if (selectedConnectionId) {
        get().deleteConnection(selectedConnectionId);
        return;
      }
      if (selectedNodeIds.length === 0) return;
      const scene = get().getActiveScene();
      const nodeMap = new Map(scene.nodes.map((n) => [n.id, n]));
      const deletableIds = selectedNodeIds.filter((id) => {
        const node = nodeMap.get(id);
        return node && !node.locked;
      });
      if (deletableIds.length === 0) return;
      const toDelete = new Set(deletableIds);
      mutateActiveScene((s) => {
        const nextGroups = s.groups
          .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => !toDelete.has(id)) }))
          .filter((g) => g.nodeIds.length > 0);
        const remainingGroupIds = new Set(nextGroups.map((g) => g.id));
        return {
          ...s,
          nodes: s.nodes.filter((n) => !toDelete.has(n.id)),
          connections: s.connections.filter(
            (c) => !toDelete.has(c.sourceId) && !toDelete.has(c.targetId)
          ),
          groups: nextGroups,
          layerOrder: (s.layerOrder ?? []).filter(
            (id) =>
              !toDelete.has(id) &&
              (remainingGroupIds.has(id) || s.nodes.some((n) => n.id === id && !toDelete.has(n.id)))
          ),
        };
      }, true);
      const remainingSelected = selectedNodeIds.filter((id) => !toDelete.has(id));
      set({
        selectedNodeIds: remainingSelected,
        selectedGroupIds: remainingSelected.length === 0 ? [] : get().selectedGroupIds,
        selectedConnectionId: null,
      });
    },

    selectNode: (nodeId, options = false) => {
      const additive = typeof options === 'boolean' ? options : Boolean(options.additive);
      const deep = typeof options === 'boolean' ? false : Boolean(options.deep);
      const toggleUngrouped =
        typeof options === 'boolean' ? true : options.toggleUngrouped !== false;
      const scene = get().getActiveScene();
      const targetNode = scene.nodes.find((n) => n.id === nodeId);
      if (!targetNode) return;

      const group =
        !deep && targetNode.groupId
          ? scene.groups.find((g) => g.id === targetNode.groupId)
          : undefined;
      const idsToSelect = group ? group.nodeIds : [nodeId];

      set((state) => {
        // Preserve viewport Ctrl+click multi-select toggle for ungrouped nodes when toggleUngrouped is enabled,
        // while keeping normal LayersPanel clicks single-selection.
        const effectiveAdditive =
          additive || (deep && toggleUngrouped && !targetNode.groupId && state.selectedNodeIds.length > 0);
        if (!effectiveAdditive) {
          return {
            selectedNodeIds: idsToSelect,
            selectedGroupIds: group ? [group.id] : [],
            selectedConnectionId: null,
            lastSelectedLayerId: nodeId,
          };
        }
        const existing = new Set(state.selectedNodeIds);
        const allPresent = idsToSelect.every((id) => existing.has(id));
        if (allPresent) {
          idsToSelect.forEach((id) => existing.delete(id));
        } else {
          idsToSelect.forEach((id) => existing.add(id));
        }
        return {
          selectedNodeIds: Array.from(existing),
          selectedGroupIds: group
            ? allPresent
              ? state.selectedGroupIds.filter((gid) => gid !== group.id)
              : Array.from(new Set([...state.selectedGroupIds, group.id]))
            : state.selectedGroupIds,
          selectedConnectionId: null,
          lastSelectedLayerId: nodeId,
        };
      });
    },

    selectGroup: (groupId, additive = false) => {
      const scene = get().getActiveScene();
      const group = scene.groups.find((g) => g.id === groupId);
      if (!group) return;
      set((state) => {
        if (!additive) {
          return {
            selectedNodeIds: [...group.nodeIds],
            selectedGroupIds: [groupId],
            selectedConnectionId: null,
            lastSelectedLayerId: groupId,
          };
        }
        const existingNodes = new Set(state.selectedNodeIds);
        const isGroupSelected = state.selectedGroupIds.includes(groupId);
        if (isGroupSelected) {
          group.nodeIds.forEach((id) => existingNodes.delete(id));
          return {
            selectedNodeIds: Array.from(existingNodes),
            selectedGroupIds: state.selectedGroupIds.filter((id) => id !== groupId),
            selectedConnectionId: null,
            lastSelectedLayerId: groupId,
          };
        } else {
          group.nodeIds.forEach((id) => existingNodes.add(id));
          return {
            selectedNodeIds: Array.from(existingNodes),
            selectedGroupIds: [...state.selectedGroupIds, groupId],
            selectedConnectionId: null,
            lastSelectedLayerId: groupId,
          };
        }
      });
    },

    setSelectedNodes: (nodeIds, groupIds = [], lastLayerId = null) =>
      set({
        selectedNodeIds: nodeIds,
        selectedGroupIds: groupIds,
        selectedConnectionId: null,
        ...(lastLayerId !== null ? { lastSelectedLayerId: lastLayerId } : {}),
      }),

    selectAll: () => {
      const scene = get().getActiveScene();
      const selectableNodes = scene.nodes.filter((n) => n.visible !== false && !n.locked);
      const groupIds = scene.groups
        .filter((g) => g.nodeIds.every((id) => selectableNodes.some((n) => n.id === id)))
        .map((g) => g.id);
      set({
        selectedNodeIds: selectableNodes.map((n) => n.id),
        selectedGroupIds: groupIds,
        selectedConnectionId: null,
      });
    },

    selectConnection: (connectionId) => {
      set({
        selectedConnectionId: connectionId,
        selectedNodeIds: [],
        selectedGroupIds: [],
      });
    },

    clearSelection: () =>
      set({ selectedNodeIds: [], selectedGroupIds: [], selectedConnectionId: null }),

    groupSelection: () => {
      const { selectedNodeIds } = get();
      if (selectedNodeIds.length < 1) return;
      const groupId = uid('grp');
      const scene = get().getActiveScene();
      const newGroup: SceneGroup = {
        id: groupId,
        name: `Group ${scene.groups.length + 1}`,
        color: '#8b5cf6',
        nodeIds: [...selectedNodeIds],
        collapsed: false,
        visible: true,
        locked: false,
      };
      const idSet = new Set(selectedNodeIds);
      mutateActiveScene((s) => {
        const filteredGroups = s.groups
          .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => !idSet.has(id)) }))
          .filter((g) => g.nodeIds.length > 0);
        const existingOrder = (s.layerOrder ?? []).filter((id) => !idSet.has(id));
        return {
          ...s,
          groups: [...filteredGroups, newGroup],
          nodes: s.nodes.map((n) => (idSet.has(n.id) ? { ...n, groupId } : n)),
          layerOrder: [groupId, ...existingOrder],
        };
      }, true);
      set({ selectedGroupIds: [groupId] });
    },

    ungroupSelection: () => {
      const { selectedNodeIds, selectedGroupIds } = get();
      if (selectedNodeIds.length === 0 && selectedGroupIds.length === 0) return;
      const idSet = new Set(selectedNodeIds);
      const grpSet = new Set(selectedGroupIds);
      mutateActiveScene((s) => {
        const dissolvedGroups = s.groups.filter(
          (g) => grpSet.has(g.id) || g.nodeIds.some((id) => idSet.has(id))
        );
        const dissolvedIds = new Set(dissolvedGroups.map((g) => g.id));
        const releasedNodeIds = dissolvedGroups.flatMap((g) => g.nodeIds);
        const releasedSet = new Set(releasedNodeIds);
        return {
          ...s,
          groups: s.groups.filter((g) => !dissolvedIds.has(g.id)),
          nodes: s.nodes.map((n) =>
            releasedSet.has(n.id) || idSet.has(n.id) ? { ...n, groupId: null } : n
          ),
          layerOrder: [
            ...releasedNodeIds,
            ...(s.layerOrder ?? []).filter((id) => !dissolvedIds.has(id) && !releasedSet.has(id)),
          ],
        };
      }, true);
      set({ selectedGroupIds: [] });
    },

    setTransformMode: (mode) =>
      set({
        transformMode: mode,
        connectingFrom: null,
        reconnectingEndpoint: null,
        hoveredSnapTarget: null,
        isSpaceHandActive: false,
        previousTransformMode: null,
      }),

    convertSceneTo2D: () => {
      const cur = get().getActiveScene();
      if (cur.dimension === '2d') return;
      mutateActiveScene((s) => {
        const snapNodes: Scene3DSnapshot['nodes'] = {};
        const snapConns: Scene3DSnapshot['connections'] = {};
        const nextNodes = s.nodes.map((n) => {
          snapNodes[n.id] = {
            position: [...n.position] as Vec3,
            rotation: [...n.rotation] as Vec3,
            scale: [...n.scale] as Vec3,
          };
          return {
            ...n,
            position: [n.position[0], 0, n.position[2]] as Vec3,
            rotation: [0, n.rotation[1], 0] as Vec3,
            scale: [n.scale[0], 1, n.scale[2]] as Vec3,
          };
        });
        const nextConnections = s.connections.map((c) => {
          snapConns[c.id] = {
            pathGeometry: c.pathGeometry,
            pathHeight: c.pathHeight,
            controlPoints: structuredClone(c.controlPoints),
          };
          return {
            ...c,
            pathHeight: 0,
            controlPoints: c.controlPoints.map(([cx, , cz]) => [cx, 0, cz] as Vec3),
          };
        });
        return {
          ...s,
          dimension: '2d' as SceneDimension,
          saved3DLayout: { nodes: snapNodes, connections: snapConns },
          nodes: nextNodes,
          connections: nextConnections,
        };
      }, true);
      if (get().transformMode === 'text') {
        set({ transformMode: 'text_2d' });
      }
    },

    convertSceneTo3D: () => {
      const cur = get().getActiveScene();
      if (cur.dimension !== '2d') return;
      mutateActiveScene((s) => {
        const snap = s.saved3DLayout;
        const nextNodes = s.nodes.map((n) => {
          const prev = snap?.nodes[n.id];
          if (!prev) {
            return {
              ...n,
              position: [n.position[0], Math.max(0, n.position[1]), n.position[2]] as Vec3,
            };
          }
          return {
            ...n,
            position: [n.position[0], prev.position[1], n.position[2]] as Vec3,
            rotation: [prev.rotation[0], n.rotation[1], prev.rotation[2]] as Vec3,
            scale: [n.scale[0], prev.scale[1], n.scale[2]] as Vec3,
          };
        });
        const nextConnections = s.connections.map((c) => {
          const prev = snap?.connections[c.id];
          if (!prev) {
            return {
              ...c,
              pathHeight: c.pathHeight > 0.05 ? c.pathHeight : 0.55,
              pathGeometry: c.pathGeometry === 'straight' ? 'curved' : c.pathGeometry,
            };
          }
          return {
            ...c,
            pathGeometry: prev.pathGeometry,
            pathHeight: prev.pathHeight,
            controlPoints: c.controlPoints.map(([cx, , cz], idx) => [
              cx,
              prev.controlPoints[idx]?.[1] ?? 0,
              cz,
            ] as Vec3),
          };
        });
        return {
          ...s,
          dimension: '3d' as SceneDimension,
          saved3DLayout: undefined,
          nodes: nextNodes,
          connections: nextConnections,
        };
      }, true);
      if (get().transformMode === 'text_2d') {
        set({ transformMode: 'select' });
      }
    },

    toggleSceneDimension: () => {
      if (get().getActiveScene().dimension === '2d') {
        get().convertSceneTo3D();
      } else {
        get().convertSceneTo2D();
      }
    },

    activateSpaceHand: () =>
      set((s) => {
        if (s.isSpaceHandActive) return s;
        return {
          isSpaceHandActive: true,
          previousTransformMode: s.transformMode,
          transformMode: 'hand',
        };
      }),

    releaseSpaceHand: () =>
      set((s) => {
        if (!s.isSpaceHandActive) return s;
        return {
          isSpaceHandActive: false,
          transformMode: s.previousTransformMode ?? 'select',
          previousTransformMode: null,
        };
      }),

    setCameraMode: (mode) => set({ cameraMode: mode }),

    setCameraPreset: (preset) =>
      set((s) => ({ cameraPreset: preset, cameraTrigger: s.cameraTrigger + 1 })),

    triggerCameraCommand: (type) =>
      set({
        cameraCommand: { type, nonce: nextCameraNonce++ },
      }),

    clearCameraCommand: () => set({ cameraCommand: null }),

    startConnecting: (nodeId, portId) => {
      set({
        connectingFrom: { nodeId, portId },
        reconnectingEndpoint: null,
        hoveredSnapTarget: null,
        transformMode: 'connect',
      });
    },

    cancelConnecting: () => set({ connectingFrom: null, hoveredSnapTarget: null }),

    completeConnection: (targetNodeId, targetPortId) => {
      const { connectingFrom } = get();
      if (!connectingFrom) return null;
      if (connectingFrom.nodeId === targetNodeId) {
        set({ connectingFrom: null });
        return null;
      }
      const scene = get().getActiveScene();
      const src = scene.nodes.find((n) => n.id === connectingFrom.nodeId);
      const dst = scene.nodes.find((n) => n.id === targetNodeId);
      if (!src || !dst) {
        set({ connectingFrom: null });
        return null;
      }

      // Offset parallel lanes automatically only if a connection already exists between the same node pair
      const existingBetween = scene.connections.filter(
        (c) =>
          (c.sourceId === src.id && c.targetId === dst.id) ||
          (c.sourceId === dst.id && c.targetId === src.id)
      ).length;
      const absOffset = Math.ceil(existingBetween / 2) * 0.35;
      const autoParallelOffset =
        existingBetween === 0 ? 0 : existingBetween % 2 === 1 ? absOffset : -absOffset;

      const reqFlow = createDefaultFlow('request');
      const titleSize = scene.defaultPathTitleSize ?? DEFAULT_TEXT_STYLE.size;
      const defaultPathStyle: TextStyle = { ...DEFAULT_TEXT_STYLE, size: titleSize };
      const conn: WorkspaceConnection = {
        id: uid('conn'),
        label: `${src.name} → ${dst.name}`,
        sourceId: src.id,
        sourcePortId: connectingFrom.portId,
        targetId: dst.id,
        targetPortId,
        enabled: true,
        connectionType: 'http',
        pathGeometry: 'curved',
        controlPoints: [],
        pathHeight: 0.9,
        thickness: 0.032,
        bidirectional: true,
        animateResponseAfterRequest: false,
        parallelOffset: autoParallelOffset,
        titleSettings: {
          visible: true,
          text: reqFlow.payloadLabel,
          position: 0.5,
          style: defaultPathStyle,
          size: titleSize,
          color: defaultPathStyle.color,
          bgOpacity: defaultPathStyle.bgOpacity,
        },
        request: reqFlow,
        response: createDefaultFlow('response'),
        extraAnimations: [],
      };

      mutateActiveScene((s) => ({ ...s, connections: [...s.connections, conn] }), true);
      set({
        connectingFrom: null,
        hoveredSnapTarget: null,
        selectedConnectionId: conn.id,
        selectedNodeIds: [],
        transformMode: 'select',
      });
      return conn;
    },

    setHoveredSnapTarget: (target) => {
      const prev = get().hoveredSnapTarget;
      const prevNode = prev?.nodeId ?? null;
      const prevPort = prev?.portId ?? null;
      const nextNode = target?.nodeId ?? null;
      const nextPort = target?.portId ?? null;
      if (prevNode === nextNode && prevPort === nextPort) return;
      set({ hoveredSnapTarget: target });
    },

    startReconnectingEndpoint: (connectionId, endpoint) => {
      const scene = get().getActiveScene();
      const conn = scene?.connections.find((c) => c.id === connectionId);
      if (!scene || !conn) return;
      const fixedNodeId = endpoint === 'source' ? conn.targetId : conn.sourceId;
      const fixedPortId = endpoint === 'source' ? conn.targetPortId : conn.sourcePortId;
      if (!scene.nodes.some((n) => n.id === fixedNodeId)) return;
      set({
        reconnectingEndpoint: {
          connectionId,
          endpoint,
          fixedNodeId,
          fixedPortId,
        },
        hoveredSnapTarget: null,
        connectingFrom: null,
        selectedConnectionId: connectionId,
        selectedNodeIds: [],
        selectedGroupIds: [],
      });
    },

    cancelReconnectingEndpoint: () =>
      set({ reconnectingEndpoint: null, hoveredSnapTarget: null }),

    completeReconnectingEndpoint: (targetNodeId, targetPortId) => {
      const { reconnectingEndpoint } = get();
      if (!reconnectingEndpoint) return false;
      const scene = get().getActiveScene();
      const conn = scene?.connections.find((c) => c.id === reconnectingEndpoint.connectionId);
      if (!scene || !conn) {
        set({ reconnectingEndpoint: null, hoveredSnapTarget: null });
        return false;
      }
      if (targetNodeId === reconnectingEndpoint.fixedNodeId) {
        set({ reconnectingEndpoint: null, hoveredSnapTarget: null });
        return false;
      }
      const nextSourceId =
        reconnectingEndpoint.endpoint === 'source' ? targetNodeId : conn.sourceId;
      const nextSourcePortId =
        reconnectingEndpoint.endpoint === 'source' ? targetPortId : conn.sourcePortId;
      const nextTargetId =
        reconnectingEndpoint.endpoint === 'target' ? targetNodeId : conn.targetId;
      const nextTargetPortId =
        reconnectingEndpoint.endpoint === 'target' ? targetPortId : conn.targetPortId;

      if (
        nextSourceId === conn.sourceId &&
        nextSourcePortId === conn.sourcePortId &&
        nextTargetId === conn.targetId &&
        nextTargetPortId === conn.targetPortId
      ) {
        set({ reconnectingEndpoint: null, hoveredSnapTarget: null });
        return false;
      }

      const oldSrc = scene.nodes.find((n) => n.id === conn.sourceId);
      const oldDst = scene.nodes.find((n) => n.id === conn.targetId);
      const newSrc = scene.nodes.find((n) => n.id === nextSourceId);
      const newDst = scene.nodes.find((n) => n.id === nextTargetId);
      if (!newSrc || !newDst) {
        set({ reconnectingEndpoint: null, hoveredSnapTarget: null });
        return false;
      }
      const autoDefaultOld = oldSrc && oldDst ? `${oldSrc.name} → ${oldDst.name}` : null;
      const autoTitleOld =
        oldSrc &&
        oldDst &&
        autoDefaultOld &&
        conn.label?.startsWith(`${autoDefaultOld} (`) &&
        conn.label.endsWith(')')
          ? conn.label.slice(`${autoDefaultOld} (`.length, -1)
          : null;
      const nextLabel =
        !conn.label || conn.label === autoDefaultOld
          ? `${newSrc.name} → ${newDst.name}`
          : autoTitleOld !== null
          ? `${newSrc.name} → ${newDst.name} (${autoTitleOld})`
          : conn.label;

      mutateActiveScene(
        (s) => ({
          ...s,
          connections: s.connections.map((c) =>
            c.id === conn.id
              ? {
                  ...c,
                  sourceId: nextSourceId,
                  sourcePortId: nextSourcePortId,
                  targetId: nextTargetId,
                  targetPortId: nextTargetPortId,
                  label: nextLabel,
                }
              : c
          ),
        }),
        true
      );
      set({
        reconnectingEndpoint: null,
        hoveredSnapTarget: null,
        selectedConnectionId: conn.id,
      });
      return true;
    },

    updateConnection: (connectionId, patch, recordHistory = true) => {
      let maxRequiredDuration = get().timelineDuration;
      mutateActiveScene(
        (s) => ({
          ...s,
          connections: s.connections.map((c) => {
            if (c.id !== connectionId) return c;
            const nextConn = { ...c, ...patch };
            if (patch.animateResponseAfterRequest && nextConn.bidirectional && nextConn.response.enabled) {
              const reqEff = Math.max(
                0.4,
                nextConn.request.duration / Math.max(0.15, nextConn.request.speed * 0.5)
              );
              const resEff = Math.max(
                0.4,
                nextConn.response.duration / Math.max(0.15, nextConn.response.speed * 0.5)
              );
              const reqEnd = Math.max(0, nextConn.request.delay) + reqEff;
              const totalEnd = Math.max(nextConn.response.delay, reqEnd) + resEff;
              if (totalEnd > maxRequiredDuration) {
                maxRequiredDuration = Math.min(120, Math.ceil(totalEnd));
              }
            }
            return nextConn;
          }),
        }),
        recordHistory
      );
      if (maxRequiredDuration > get().timelineDuration) {
        set({ timelineDuration: maxRequiredDuration });
      }
    },

    updateConnectionFlow: (connectionId, role, flowId, patch, recordHistory = true) => {
      let maxRequiredDuration = get().timelineDuration;
      mutateActiveScene(
        (s) => ({
          ...s,
          connections: s.connections.map((c) => {
            if (c.id !== connectionId) return c;
            const calcEnd = (f: FlowConfig, overrideDelay?: number) => {
              const effDur = Math.max(0.4, f.duration / Math.max(0.15, f.speed * 0.5));
              return Math.max(0, overrideDelay ?? f.delay) + effDur;
            };
            const applyFlowPatch = (f: FlowConfig): FlowConfig => {
              const updated = { ...f, ...patch };
              const endAt = calcEnd(updated);
              if (
                ('duration' in patch || 'delay' in patch || 'speed' in patch) &&
                endAt > maxRequiredDuration
              ) {
                maxRequiredDuration = Math.min(120, Math.ceil(endAt));
              }
              return updated;
            };
            const nextConn =
              role === 'request'
                ? { ...c, request: applyFlowPatch(c.request) }
                : role === 'response'
                ? { ...c, response: applyFlowPatch(c.response) }
                : {
                    ...c,
                    extraAnimations: c.extraAnimations.map((f) =>
                      f.id === flowId ? applyFlowPatch(f) : f
                    ),
                  };
            if (
              nextConn.animateResponseAfterRequest &&
              nextConn.bidirectional &&
              nextConn.response.enabled &&
              ('duration' in patch || 'delay' in patch || 'speed' in patch)
            ) {
              const reqEnd = calcEnd(nextConn.request);
              const seqResEnd = calcEnd(nextConn.response, Math.max(nextConn.response.delay, reqEnd));
              if (seqResEnd > maxRequiredDuration) {
                maxRequiredDuration = Math.min(120, Math.ceil(seqResEnd));
              }
            }
            return nextConn;
          }),
        }),
        recordHistory
      );
      if (maxRequiredDuration > get().timelineDuration) {
        set({ timelineDuration: maxRequiredDuration });
      }
    },

    addExtraAnimation: (connectionId) => {
      const extra = createDefaultFlow('extra');
      mutateActiveScene(
        (s) => ({
          ...s,
          connections: s.connections.map((c) =>
            c.id === connectionId
              ? { ...c, extraAnimations: [...c.extraAnimations, extra] }
              : c
          ),
        }),
        true
      );
    },

    removeExtraAnimation: (connectionId, flowId) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          connections: s.connections.map((c) =>
            c.id === connectionId
              ? { ...c, extraAnimations: c.extraAnimations.filter((f) => f.id !== flowId) }
              : c
          ),
        }),
        true
      );
    },

    deleteConnection: (connectionId) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          connections: s.connections.filter((c) => c.id !== connectionId),
        }),
        true
      );
      set((s) => ({
        selectedConnectionId:
          s.selectedConnectionId === connectionId ? null : s.selectedConnectionId,
      }));
    },

    applyConnectionPreset: (connectionId, presetId) => {
      const proj = get().getActiveProject();
      const preset = proj.connectionPresets.find((p) => p.id === presetId);
      if (!preset) return;
      mutateActiveScene(
        (s) => ({
          ...s,
          connections: s.connections.map((c) => {
            if (c.id !== connectionId) return c;
            return {
              ...c,
              connectionType: preset.connectionType,
              pathGeometry: preset.pathGeometry,
              pathHeight: preset.pathHeight,
              thickness: preset.thickness,
              bidirectional: preset.bidirectional,
              request: { ...structuredClone(preset.request), id: c.request.id },
              response: { ...structuredClone(preset.response), id: c.response.id },
            };
          }),
        }),
        true
      );
    },

    saveNodeAsTemplate: (nodeId, templateName) => {
      const state = get();
      const proj = state.getActiveProject();
      const scene = state.getActiveScene();
      const node = scene.nodes.find((n) => n.id === nodeId);
      if (!node) return;
      const tpl: ComponentTemplate = {
        id: uid('tpl'),
        name: templateName?.trim() || `${node.name} Template`,
        type: node.type,
        category: node.category,
        config: structuredClone(node.config),
        ports: structuredClone(node.ports),
        scale: [...node.scale],
        createdAt: new Date().toISOString(),
      };
      const nextProjects = state.projects.map((p) =>
        p.id === proj.id
          ? { ...p, componentTemplates: [...p.componentTemplates, tpl], updatedAt: Date.now() }
          : p
      );
      const saveRes = persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        lastSavedAt: Date.now(),
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    deleteTemplate: (templateId) => {
      const state = get();
      const proj = state.getActiveProject();
      const nextProjects = state.projects.map((p) =>
        p.id === proj.id
          ? {
              ...p,
              componentTemplates: p.componentTemplates.filter((t) => t.id !== templateId),
              updatedAt: Date.now(),
            }
          : p
      );
      const saveRes = persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        lastSavedAt: Date.now(),
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    saveConnectionAsPreset: (connectionId, presetName) => {
      const state = get();
      const proj = state.getActiveProject();
      const scene = state.getActiveScene();
      const conn = scene.connections.find((c) => c.id === connectionId);
      if (!conn) return;
      const { id: _reqId, ...reqRest } = structuredClone(conn.request);
      const { id: _resId, ...resRest } = structuredClone(conn.response);
      const preset: ConnectionPreset = {
        id: uid('cpreset'),
        name: presetName?.trim() || `${conn.request.name} Preset`,
        connectionType: conn.connectionType,
        pathGeometry: conn.pathGeometry,
        pathHeight: conn.pathHeight,
        thickness: conn.thickness,
        bidirectional: conn.bidirectional,
        request: reqRest,
        response: resRest,
      };
      const nextProjects = state.projects.map((p) =>
        p.id === proj.id
          ? { ...p, connectionPresets: [...p.connectionPresets, preset], updatedAt: Date.now() }
          : p
      );
      const saveRes = persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        lastSavedAt: Date.now(),
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    play: () =>
      set((s) => {
        const shouldReset = !s.loopPlayback && s.currentTime >= s.timelineDuration - 1e-4;
        return {
          playbackState: 'playing',
          currentTime: shouldReset ? 0 : s.currentTime,
          ...(shouldReset ? { totalElapsedTime: 0 } : {}),
        };
      }),
    pause: () => set({ playbackState: 'paused' }),
    stop: () => set({ playbackState: 'stopped', currentTime: 0, totalElapsedTime: 0 }),
    resetTimeline: () => set({ currentTime: 0, totalElapsedTime: 0 }),
    setCurrentTime: (t) =>
      set((s) => {
        const clamped = Math.max(0, Math.min(s.timelineDuration, t));
        return { currentTime: clamped, totalElapsedTime: clamped };
      }),
    advanceTime: (delta) =>
      set((s) => {
        if (s.playbackState !== 'playing') return s;
        const dur = Math.max(1, s.timelineDuration);
        const clampedDelta = Math.min(Math.max(0, delta), 0.1);
        const dtScaled = clampedDelta * s.speedMultiplier;
        const nextTotal = s.totalElapsedTime + dtScaled;
        const rawNext = s.currentTime + dtScaled;

        // Temporary Stop Markers — pause cleanly at the first crossed marker
        const scene = s.getActiveScene();
        const markers: number[] = scene.stopMarkers ?? [];
        for (const markerT of markers) {
          if (markerT > s.currentTime && markerT <= rawNext) {
            return {
              currentTime: markerT,
              totalElapsedTime: s.totalElapsedTime + Math.max(0, markerT - s.currentTime),
              playbackState: 'paused',
            };
          }
        }

        if (rawNext >= dur) {
          if (s.loopPlayback) {
            const wrappedNext = rawNext % dur;
            for (const markerT of markers) {
              if (markerT > 0 && markerT <= wrappedNext) {
                return {
                  currentTime: markerT,
                  totalElapsedTime: nextTotal,
                  playbackState: 'paused',
                };
              }
            }
            return { currentTime: wrappedNext, totalElapsedTime: nextTotal };
          }
          return {
            currentTime: dur,
            totalElapsedTime: s.totalElapsedTime + Math.max(0, dur - s.currentTime),
            playbackState: 'paused',
          };
        }
        return { currentTime: rawNext, totalElapsedTime: nextTotal };
      }),
    setSpeedMultiplier: (speed) => set({ speedMultiplier: speed }),
    setTimelineDuration: (duration) =>
      set((s) => {
        const nextDur = Math.max(1, Math.min(300, Number.isFinite(duration) ? duration : 6));
        return {
          timelineDuration: nextDur,
          currentTime: Math.min(s.currentTime, nextDur),
        };
      }),
    setLoopPlayback: (loop) => {
      const mode: 'individual' | 'once' = loop ? 'individual' : 'once';
      set({ loopPlayback: loop });
      mutateActiveScene(
        (s) => ({ ...s, globalPlayOnce: !loop, globalAnimationMode: mode }),
        false
      );
    },

    addStopMarker: (time) => {
      const snapped = Math.max(0.1, Math.round(time * 10) / 10);
      mutateActiveScene(
        (s) => ({
          ...s,
          stopMarkers: [...(s.stopMarkers ?? []).filter((t) => Math.abs(t - snapped) > 0.05), snapped].sort(
            (a, b) => a - b
          ),
        }),
        true
      );
    },

    removeStopMarker: (time) =>
      mutateActiveScene(
        (s) => ({
          ...s,
          stopMarkers: (s.stopMarkers ?? []).filter((t) => Math.abs(t - time) > 0.05),
        }),
        true
      ),

    setGlobalPlayOnce: (once) => {
      const mode: 'individual' | 'once' = once ? 'once' : 'individual';
      set({ loopPlayback: !once });
      mutateActiveScene(
        (s) => ({ ...s, globalPlayOnce: once, globalAnimationMode: mode }),
        false
      );
    },

    pushHistorySnapshot: () => {
      const state = get();
      const scene = state.getActiveScene();
      const snap: HistorySnapshot = {
        nodes: structuredClone(scene.nodes),
        connections: structuredClone(scene.connections),
        groups: structuredClone(scene.groups),
        layerOrder: scene.layerOrder ? [...scene.layerOrder] : undefined,
        timelineTrackOrder: scene.timelineTrackOrder ? [...scene.timelineTrackOrder] : undefined,
        showLabels: scene.showLabels,
        labelDisplayMode: scene.labelDisplayMode,
        defaultNodeLabelSize: scene.defaultNodeLabelSize,
        defaultPathTitleSize: scene.defaultPathTitleSize,
      };
      set({ past: [...state.past.slice(-39), snap], future: [] });
    },

    undo: () => {
      const state = get();
      if (state.past.length === 0) return;
      const previous = state.past[state.past.length - 1];
      const currentScene = state.getActiveScene();
      const currentSnap: HistorySnapshot = {
        nodes: structuredClone(currentScene.nodes),
        connections: structuredClone(currentScene.connections),
        groups: structuredClone(currentScene.groups),
        layerOrder: currentScene.layerOrder ? [...currentScene.layerOrder] : undefined,
        timelineTrackOrder: currentScene.timelineTrackOrder
          ? [...currentScene.timelineTrackOrder]
          : undefined,
        showLabels: currentScene.showLabels,
        labelDisplayMode: currentScene.labelDisplayMode,
        defaultNodeLabelSize: currentScene.defaultNodeLabelSize,
        defaultPathTitleSize: currentScene.defaultPathTitleSize,
      };
      const proj = state.getActiveProject();
      const updatedScene: WorkspaceScene = {
        ...currentScene,
        nodes: previous.nodes,
        connections: previous.connections,
        groups: previous.groups,
        layerOrder: previous.layerOrder,
        timelineTrackOrder: previous.timelineTrackOrder,
        ...(previous.showLabels !== undefined ? { showLabels: previous.showLabels } : {}),
        ...(previous.labelDisplayMode !== undefined
          ? { labelDisplayMode: previous.labelDisplayMode }
          : {}),
        ...(previous.defaultNodeLabelSize !== undefined
          ? { defaultNodeLabelSize: previous.defaultNodeLabelSize }
          : {}),
        ...(previous.defaultPathTitleSize !== undefined
          ? { defaultPathTitleSize: previous.defaultPathTitleSize }
          : {}),
      };
      const nextProjects = state.projects.map((p) =>
        p.id === proj.id
          ? {
              ...p,
              updatedAt: Date.now(),
              scenes: p.scenes.map((s) => (s.id === currentScene.id ? updatedScene : s)),
            }
          : p
      );
      const saveRes = persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        past: state.past.slice(0, -1),
        future: [currentSnap, ...state.future],
        ...TRANSIENT_RESET,
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },

    redo: () => {
      const state = get();
      if (state.future.length === 0) return;
      const nextSnap = state.future[0];
      const currentScene = state.getActiveScene();
      const currentSnap: HistorySnapshot = {
        nodes: structuredClone(currentScene.nodes),
        connections: structuredClone(currentScene.connections),
        groups: structuredClone(currentScene.groups),
        layerOrder: currentScene.layerOrder ? [...currentScene.layerOrder] : undefined,
        timelineTrackOrder: currentScene.timelineTrackOrder
          ? [...currentScene.timelineTrackOrder]
          : undefined,
        showLabels: currentScene.showLabels,
        labelDisplayMode: currentScene.labelDisplayMode,
        defaultNodeLabelSize: currentScene.defaultNodeLabelSize,
        defaultPathTitleSize: currentScene.defaultPathTitleSize,
      };
      const proj = state.getActiveProject();
      const updatedScene: WorkspaceScene = {
        ...currentScene,
        nodes: nextSnap.nodes,
        connections: nextSnap.connections,
        groups: nextSnap.groups,
        layerOrder: nextSnap.layerOrder,
        timelineTrackOrder: nextSnap.timelineTrackOrder,
        ...(nextSnap.showLabels !== undefined ? { showLabels: nextSnap.showLabels } : {}),
        ...(nextSnap.labelDisplayMode !== undefined
          ? { labelDisplayMode: nextSnap.labelDisplayMode }
          : {}),
        ...(nextSnap.defaultNodeLabelSize !== undefined
          ? { defaultNodeLabelSize: nextSnap.defaultNodeLabelSize }
          : {}),
        ...(nextSnap.defaultPathTitleSize !== undefined
          ? { defaultPathTitleSize: nextSnap.defaultPathTitleSize }
          : {}),
      };
      const nextProjects = state.projects.map((p) =>
        p.id === proj.id
          ? {
              ...p,
              updatedAt: Date.now(),
              scenes: p.scenes.map((s) => (s.id === currentScene.id ? updatedScene : s)),
            }
          : p
      );
      const saveRes = persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        past: [...state.past, currentSnap],
        future: state.future.slice(1),
        ...TRANSIENT_RESET,
        storageWarning: saveRes.ok ? null : saveRes.error ?? 'Failed to save to browser storage.',
      });
    },
  };
});
