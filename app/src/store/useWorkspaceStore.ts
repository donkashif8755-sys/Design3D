import { create } from 'zustand';
import {
  CameraMode,
  CameraPreset,
  ComponentConfig,
  ComponentTemplate,
  ComponentType,
  ConnectionPreset,
  FlowConfig,
  SceneGroup,
  SceneNode,
  TransformMode,
  Vec3,
  WorkspaceConnection,
  WorkspaceProject,
  WorkspaceScene,
} from '../types/workspace';
import { COMPONENT_SCHEMAS } from '../schema/componentRegistry';
import { buildAuthFlowTemplateScene } from '../schema/templates';

const STORAGE_KEY = 'nexus_3d_workspace_projects_v1';
const THEME_KEY = 'nexus_3d_theme_v1';

const uid = (prefix: string) =>
  `${prefix}_${Math.random().toString(36).slice(2, 8)}_${Date.now().toString(36).slice(-4)}`;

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

function loadInitialProjects(): { projects: WorkspaceProject[]; activeProjectId: string } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.projects) && parsed.projects.length > 0) {
        const projects: WorkspaceProject[] = parsed.projects.map((p: WorkspaceProject) => {
          const hasAuthTpl = p.scenes.some((s) => s.name === 'Auth Flow Template');
          if (hasAuthTpl) return p;
          const active = p.scenes.find((s) => s.id === p.activeSceneId) ?? p.scenes[0];
          const tplScene = buildAuthFlowTemplateScene('Auth Flow Template');
          if (active && active.nodes.length === 0 && active.connections.length === 0) {
            return {
              ...p,
              scenes: [tplScene, ...p.scenes],
              activeSceneId: tplScene.id,
            };
          }
          return {
            ...p,
            scenes: [...p.scenes, tplScene],
          };
        });
        return {
          projects,
          activeProjectId: parsed.activeProjectId || projects[0].id,
        };
      }
    }
  } catch {
    // Fallback to clean workspace with Auth Flow template
  }
  const initial = createDefaultProject();
  return { projects: [initial], activeProjectId: initial.id };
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

export interface WorkspaceStoreState {
  theme: 'dark' | 'paper';
  projects: WorkspaceProject[];
  activeProjectId: string;
  selectedNodeIds: string[];
  selectedGroupIds: string[];
  selectedConnectionId: string | null;
  hoveredNodeId: string | null;
  hoveredGroupId: string | null;
  lastSelectedLayerId: string | null;
  renamingTarget: { kind: 'node' | 'group'; id: string } | null;
  transformMode: TransformMode;
  previousTransformMode: TransformMode | null;
  isSpaceHandActive: boolean;
  cameraMode: CameraMode;
  cameraPreset: CameraPreset;
  cameraTrigger: number;
  cameraCommand: CameraCommand | null;

  // Interactive connection drawing
  connectingFrom: { nodeId: string; portId: string } | null;

  // Global animation engine
  playbackState: 'playing' | 'paused' | 'stopped';
  currentTime: number;
  timelineDuration: number;
  speedMultiplier: number;
  loopPlayback: boolean;

  // Undo/Redo history for active scene
  past: HistorySnapshot[];
  future: HistorySnapshot[];
  lastSavedAt: number;

  // Clipboard
  clipboard: { nodes: SceneNode[]; groups: SceneGroup[] } | null;

  // UI Helpers
  searchOpen: boolean;
  leftSidebarTab: 'components' | 'layers';
  layerSearchNonce: number;
  contextMenu: ContextMenuState | null;
  setSearchOpen: (open: boolean) => void;
  setLeftSidebarTab: (tab: 'components' | 'layers') => void;
  focusLayerSearch: () => void;
  setContextMenu: (menu: ContextMenuState | null) => void;
  setRenamingTarget: (target: { kind: 'node' | 'group'; id: string } | null) => void;
  setHoveredNode: (nodeId: string | null) => void;
  setHoveredGroup: (groupId: string | null) => void;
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

  // Scene Settings
  updateSceneSettings: (
    patch: Partial<Pick<WorkspaceScene, 'gridSize' | 'snapToGrid' | 'showGrid' | 'showLabels'>>
  ) => void;

  // Node CRUD & Transforms
  addNode: (type: ComponentType, position?: Vec3, customTemplate?: ComponentTemplate) => SceneNode;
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
    options?: boolean | { additive?: boolean; deep?: boolean }
  ) => void;
  selectGroup: (groupId: string, additive?: boolean) => void;
  setSelectedNodes: (nodeIds: string[], groupIds?: string[], lastLayerId?: string | null) => void;
  selectAll: () => void;
  selectConnection: (connectionId: string | null) => void;
  clearSelection: () => void;
  groupSelection: () => void;
  ungroupSelection: () => void;

  // Modes & Camera
  setTransformMode: (mode: TransformMode) => void;
  activateSpaceHand: () => void;
  releaseSpaceHand: () => void;
  setCameraMode: (mode: CameraMode) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  triggerCameraCommand: (type: CameraCommand['type']) => void;

  // Connections
  startConnecting: (nodeId: string, portId: string) => void;
  cancelConnecting: () => void;
  completeConnection: (targetNodeId: string, targetPortId: string) => WorkspaceConnection | null;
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

  // History
  pushHistorySnapshot: () => void;
  undo: () => void;
  redo: () => void;
}

const persistProjects = (projects: WorkspaceProject[], activeProjectId: string) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ projects, activeProjectId }));
  } catch {
    // Ignore storage quota errors
  }
};

const initialData = loadInitialProjects();
const initialTheme = loadInitialTheme();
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
    persistProjects(nextProjects, state.activeProjectId);

    set({
      projects: nextProjects,
      past,
      future: recordHistory ? [] : state.future,
      lastSavedAt: Date.now(),
    });
  };

  return {
    theme: initialTheme,
    projects: initialData.projects,
    activeProjectId: initialData.activeProjectId,
    selectedNodeIds: [],
    selectedGroupIds: [],
    selectedConnectionId: null,
    hoveredNodeId: null,
    hoveredGroupId: null,
    lastSelectedLayerId: null,
    renamingTarget: null,
    transformMode: 'select',
    previousTransformMode: null,
    isSpaceHandActive: false,
    cameraMode: 'perspective',
    cameraPreset: 'isometric',
    cameraTrigger: 0,
    cameraCommand: null,
    connectingFrom: null,
    playbackState: 'playing',
    currentTime: 0,
    timelineDuration: 6,
    speedMultiplier: 1,
    loopPlayback: true,
    past: [],
    future: [],
    lastSavedAt: Date.now(),
    clipboard: null,
    searchOpen: false,
    leftSidebarTab: 'components',
    layerSearchNonce: 0,
    contextMenu: null,

    setSearchOpen: (open) => set({ searchOpen: open }),
    setLeftSidebarTab: (tab) => set({ leftSidebarTab: tab }),
    focusLayerSearch: () =>
      set((s) => ({ leftSidebarTab: 'layers', layerSearchNonce: s.layerSearchNonce + 1 })),
    setContextMenu: (menu) => set({ contextMenu: menu }),
    setRenamingTarget: (target) => set({ renamingTarget: target }),
    setHoveredNode: (nodeId) => set({ hoveredNodeId: nodeId }),
    setHoveredGroup: (groupId) => set({ hoveredGroupId: groupId }),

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
      persistProjects(nextProjects, proj.id);
      set({
        projects: nextProjects,
        activeProjectId: proj.id,
        selectedNodeIds: [],
        selectedConnectionId: null,
        past: [],
        future: [],
        lastSavedAt: Date.now(),
      });
    },

    renameProject: (name) => {
      const state = get();
      const nextProjects = state.projects.map((p) =>
        p.id === state.activeProjectId ? { ...p, name, updatedAt: Date.now() } : p
      );
      persistProjects(nextProjects, state.activeProjectId);
      set({ projects: nextProjects, lastSavedAt: Date.now() });
    },

    switchProject: (projectId) => {
      const exists = get().projects.some((p) => p.id === projectId);
      if (!exists) return;
      persistProjects(get().projects, projectId);
      set({
        activeProjectId: projectId,
        selectedNodeIds: [],
        selectedConnectionId: null,
        past: [],
        future: [],
      });
    },

    deleteProject: (projectId) => {
      const state = get();
      if (state.projects.length <= 1) return;
      const nextProjects = state.projects.filter((p) => p.id !== projectId);
      const nextActive =
        state.activeProjectId === projectId ? nextProjects[0].id : state.activeProjectId;
      persistProjects(nextProjects, nextActive);
      set({
        projects: nextProjects,
        activeProjectId: nextActive,
        selectedNodeIds: [],
        selectedConnectionId: null,
        past: [],
        future: [],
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
      persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        selectedNodeIds: [],
        selectedConnectionId: null,
        past: [],
        future: [],
        lastSavedAt: Date.now(),
      });
    },

    duplicateScene: (sceneId) => {
      const state = get();
      const proj = state.getActiveProject();
      const target = proj.scenes.find((s) => s.id === (sceneId ?? proj.activeSceneId));
      if (!target) return;
      const cloned: WorkspaceScene = {
        ...structuredClone(target),
        id: uid('scene'),
        name: `${target.name} Copy`,
      };
      const nextProjects = state.projects.map((p) =>
        p.id === proj.id
          ? { ...p, scenes: [...p.scenes, cloned], activeSceneId: cloned.id, updatedAt: Date.now() }
          : p
      );
      persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        selectedNodeIds: [],
        selectedConnectionId: null,
        past: [],
        future: [],
        lastSavedAt: Date.now(),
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
      persistProjects(nextProjects, state.activeProjectId);
      set({ projects: nextProjects, lastSavedAt: Date.now() });
    },

    switchScene: (sceneId) => {
      const state = get();
      const proj = state.getActiveProject();
      if (!proj.scenes.some((s) => s.id === sceneId)) return;
      const nextProjects = state.projects.map((p) =>
        p.id === proj.id ? { ...p, activeSceneId: sceneId } : p
      );
      persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        selectedNodeIds: [],
        selectedConnectionId: null,
        past: [],
        future: [],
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
      persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        selectedNodeIds: [],
        selectedConnectionId: null,
        past: [],
        future: [],
      });
    },

    exportProjectJSON: () => {
      const proj = get().getActiveProject();
      return JSON.stringify({ nexusWorkspaceVersion: 1, project: proj }, null, 2);
    },

    importProjectJSON: (json) => {
      try {
        const parsed = JSON.parse(json);
        const imported: WorkspaceProject = parsed.project ?? parsed;
        if (!imported || !Array.isArray(imported.scenes) || imported.scenes.length === 0) {
          return { ok: false, error: 'Invalid NEXUS workspace JSON file.' };
        }
        const safeProject: WorkspaceProject = {
          ...imported,
          id: uid('proj'),
          updatedAt: Date.now(),
        };
        const nextProjects = [...get().projects, safeProject];
        persistProjects(nextProjects, safeProject.id);
        set({
          projects: nextProjects,
          activeProjectId: safeProject.id,
          selectedNodeIds: [],
          selectedConnectionId: null,
          past: [],
          future: [],
          lastSavedAt: Date.now(),
        });
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : 'Parse error' };
      }
    },

    clearActiveScene: () => {
      mutateActiveScene((s) => ({ ...s, nodes: [], connections: [], groups: [], layerOrder: [] }), true);
      set({ selectedNodeIds: [], selectedGroupIds: [], selectedConnectionId: null, connectingFrom: null });
    },

    loadAuthFlowTemplate: (inNewScene = false) => {
      const tpl = buildAuthFlowTemplateScene('Auth Flow Template');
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
        persistProjects(nextProjects, state.activeProjectId);
        set((s) => ({
          projects: nextProjects,
          selectedNodeIds: [],
          selectedGroupIds: [],
          selectedConnectionId: null,
          past: [],
          future: [],
          lastSavedAt: Date.now(),
          cameraCommand: { type: 'fit', nonce: (s.cameraCommand?.nonce ?? 0) + 1 },
        }));
        return;
      }
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: tpl.nodes,
          connections: tpl.connections,
          groups: tpl.groups,
          layerOrder: tpl.layerOrder,
        }),
        true
      );
      set((s) => ({
        selectedNodeIds: [],
        selectedGroupIds: [],
        selectedConnectionId: null,
        cameraCommand: { type: 'fit', nonce: (s.cameraCommand?.nonce ?? 0) + 1 },
      }));
    },

    updateSceneSettings: (patch) => {
      mutateActiveScene((s) => ({ ...s, ...patch }), false);
    },

    addNode: (type, position, customTemplate) => {
      const scene = get().getActiveScene();
      const schema = COMPONENT_SCHEMAS[type];
      const countOfType = scene.nodes.filter((n) => n.type === type).length;

      // Auto-stagger if spawning at origin without drop coords
      const defaultPos: Vec3 = position ?? [
        ((scene.nodes.length % 4) - 1.5) * 2.5,
        0,
        (Math.floor(scene.nodes.length / 4) - 0.5) * 2.5,
      ];
      const snappedPos: Vec3 = scene.snapToGrid
        ? [
            Math.round(defaultPos[0] / scene.gridSize) * scene.gridSize,
            Math.max(0, Math.round(defaultPos[1] / scene.gridSize) * scene.gridSize),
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

    updateNode: (nodeId, patch, recordHistory = false) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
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
            return p ? { ...n, ...p } : n;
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
            if (n.id !== nodeId) return n;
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
      const trimmed = name.trim();
      if (!trimmed) return;
      mutateActiveScene(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) => {
            if (n.id !== nodeId) return n;
            const cfg = { ...n.config } as ComponentConfig;
            if ('serverName' in cfg) cfg.serverName = trimmed;
            else if ('userName' in cfg) cfg.userName = trimmed;
            else if ('dbName' in cfg) cfg.dbName = trimmed;
            else if ('gatewayName' in cfg) cfg.gatewayName = trimmed;
            else if ('deviceName' in cfg) cfg.deviceName = trimmed;
            else if ('serviceName' in cfg) cfg.serviceName = trimmed;
            else if ('objectName' in cfg) cfg.objectName = trimmed;
            return { ...n, name: trimmed, config: cfg };
          }),
        }),
        true
      );
    },

    renameGroup: (groupId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      mutateActiveScene(
        (s) => ({
          ...s,
          groups: s.groups.map((g) => (g.id === groupId ? { ...g, name: trimmed } : g)),
        }),
        true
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
      const toDelete = new Set(selectedNodeIds);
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
            (id) => !toDelete.has(id) && (remainingGroupIds.has(id) || s.nodes.some((n) => n.id === id && !toDelete.has(n.id)))
          ),
        };
      }, true);
      set({ selectedNodeIds: [], selectedGroupIds: [], selectedConnectionId: null });
    },

    selectNode: (nodeId, options = false) => {
      const additive = typeof options === 'boolean' ? options : Boolean(options.additive);
      const deep = typeof options === 'boolean' ? false : Boolean(options.deep);
      const scene = get().getActiveScene();
      const targetNode = scene.nodes.find((n) => n.id === nodeId);
      if (!targetNode) return;

      const group =
        !deep && targetNode.groupId
          ? scene.groups.find((g) => g.id === targetNode.groupId)
          : undefined;
      const idsToSelect = group ? group.nodeIds : [nodeId];

      set((state) => {
        // Ctrl+click on an ungrouped node when other nodes exist: support multi-select toggle if additive OR if deep & ungrouped
        const effectiveAdditive = additive || (deep && !targetNode.groupId && state.selectedNodeIds.length > 0);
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
        isSpaceHandActive: false,
        previousTransformMode: null,
      }),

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

    setCameraMode: (mode) => set((s) => ({ cameraMode: mode, cameraTrigger: s.cameraTrigger + 1 })),

    setCameraPreset: (preset) =>
      set((s) => ({ cameraPreset: preset, cameraTrigger: s.cameraTrigger + 1 })),

    triggerCameraCommand: (type) =>
      set((s) => ({
        cameraCommand: { type, nonce: (s.cameraCommand?.nonce ?? 0) + 1 },
      })),

    startConnecting: (nodeId, portId) => {
      set({
        connectingFrom: { nodeId, portId },
        transformMode: 'connect',
      });
    },

    cancelConnecting: () => set({ connectingFrom: null }),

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
      if (!src || !dst) return null;

      // Offset parallel lanes automatically if a connection already exists between same nodes
      const existingBetween = scene.connections.filter(
        (c) =>
          (c.sourceId === src.id && c.targetId === dst.id) ||
          (c.sourceId === dst.id && c.targetId === src.id)
      ).length;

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
        directionIndicator: 'bidirectional',
        parallelOffset: existingBetween * 0.35,
        request: createDefaultFlow('request'),
        response: createDefaultFlow('response'),
        extraAnimations: [],
      };

      mutateActiveScene((s) => ({ ...s, connections: [...s.connections, conn] }), true);
      set({
        connectingFrom: null,
        selectedConnectionId: conn.id,
        selectedNodeIds: [],
        transformMode: 'select',
      });
      return conn;
    },

    updateConnection: (connectionId, patch, recordHistory = true) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          connections: s.connections.map((c) => (c.id === connectionId ? { ...c, ...patch } : c)),
        }),
        recordHistory
      );
    },

    updateConnectionFlow: (connectionId, role, flowId, patch, recordHistory = true) => {
      mutateActiveScene(
        (s) => ({
          ...s,
          connections: s.connections.map((c) => {
            if (c.id !== connectionId) return c;
            if (role === 'request') return { ...c, request: { ...c.request, ...patch } };
            if (role === 'response') return { ...c, response: { ...c.response, ...patch } };
            return {
              ...c,
              extraAnimations: c.extraAnimations.map((f) =>
                f.id === flowId ? { ...f, ...patch } : f
              ),
            };
          }),
        }),
        recordHistory
      );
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
              directionIndicator: preset.bidirectional ? 'bidirectional' : 'forward',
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
      persistProjects(nextProjects, state.activeProjectId);
      set({ projects: nextProjects, lastSavedAt: Date.now() });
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
      persistProjects(nextProjects, state.activeProjectId);
      set({ projects: nextProjects, lastSavedAt: Date.now() });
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
      persistProjects(nextProjects, state.activeProjectId);
      set({ projects: nextProjects, lastSavedAt: Date.now() });
    },

    play: () => set({ playbackState: 'playing' }),
    pause: () => set({ playbackState: 'paused' }),
    stop: () => set({ playbackState: 'stopped', currentTime: 0 }),
    resetTimeline: () => set({ currentTime: 0 }),
    setCurrentTime: (t) =>
      set((s) => ({ currentTime: Math.max(0, Math.min(s.timelineDuration, t)) })),
    advanceTime: (delta) =>
      set((s) => {
        if (s.playbackState !== 'playing') return s;
        let next = s.currentTime + delta * s.speedMultiplier;
        if (next >= s.timelineDuration) {
          if (s.loopPlayback) {
            next = next % s.timelineDuration;
          } else {
            return { currentTime: s.timelineDuration, playbackState: 'paused' };
          }
        }
        return { currentTime: next };
      }),
    setSpeedMultiplier: (speed) => set({ speedMultiplier: speed }),
    setTimelineDuration: (duration) => set({ timelineDuration: Math.max(1, duration) }),
    setLoopPlayback: (loop) => set({ loopPlayback: loop }),

    pushHistorySnapshot: () => {
      const state = get();
      const scene = state.getActiveScene();
      const snap: HistorySnapshot = {
        nodes: structuredClone(scene.nodes),
        connections: structuredClone(scene.connections),
        groups: structuredClone(scene.groups),
        layerOrder: scene.layerOrder ? [...scene.layerOrder] : undefined,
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
      };
      const proj = state.getActiveProject();
      const updatedScene: WorkspaceScene = {
        ...currentScene,
        nodes: previous.nodes,
        connections: previous.connections,
        groups: previous.groups,
        layerOrder: previous.layerOrder,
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
      persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        past: state.past.slice(0, -1),
        future: [currentSnap, ...state.future],
        selectedNodeIds: [],
        selectedGroupIds: [],
        selectedConnectionId: null,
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
      };
      const proj = state.getActiveProject();
      const updatedScene: WorkspaceScene = {
        ...currentScene,
        nodes: nextSnap.nodes,
        connections: nextSnap.connections,
        groups: nextSnap.groups,
        layerOrder: nextSnap.layerOrder,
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
      persistProjects(nextProjects, state.activeProjectId);
      set({
        projects: nextProjects,
        past: [...state.past, currentSnap],
        future: state.future.slice(1),
        selectedNodeIds: [],
        selectedGroupIds: [],
        selectedConnectionId: null,
      });
    },
  };
});
