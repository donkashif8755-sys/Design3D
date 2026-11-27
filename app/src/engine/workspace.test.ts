import { describe, expect, it, beforeEach } from 'vitest';
import * as THREE from 'three';

const memStorage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => memStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memStorage.set(k, v);
    },
    removeItem: (k: string) => {
      memStorage.delete(k);
    },
    clear: () => {
      memStorage.clear();
    },
  },
  configurable: true,
});

import { useWorkspaceStore } from '../store/useWorkspaceStore';
import { applyEasing, buildConnectionPath, findClosestPortId, getPortWorldPosition } from './pathGeometry';
import { COMPONENT_SCHEMAS } from '../schema/componentRegistry';

describe('NEXUS 3D Workspace Engine & Store', () => {
  beforeEach(() => {
    localStorage.clear();
    useWorkspaceStore.getState().clearActiveScene();
  });

  it('starts with a clean empty 3D scene and registers all component schemas', () => {
    const scene = useWorkspaceStore.getState().getActiveScene();
    expect(scene.nodes.length).toBe(0);
    expect(scene.connections.length).toBe(0);
    expect(Object.keys(COMPONENT_SCHEMAS).length).toBeGreaterThanOrEqual(40);
  });

  it('supports adding user group (1..100), multi-layer server, database, and custom geometry', () => {
    const store = useWorkspaceStore.getState();
    const users = store.addNode('user_group', [-4, 0, 0]);
    const server = store.addNode('server', [0, 0, 0]);
    const db = store.addNode('postgresql', [4, 0, 0]);

    store.updateNodeConfig(users.id, { userCount: 75, userName: 'Mobile Cohort' });
    if (server.config.kind === 'server') {
      store.updateNodeConfig(server.id, {
        layers: [
          ...server.config.layers,
          {
            id: 'extra_blade',
            label: 'GPU Worker Layer',
            color: '#8b5cf6',
            height: 0.35,
            active: true,
            loadPct: 80,
          },
        ],
      });
    }

    const updatedScene = useWorkspaceStore.getState().getActiveScene();
    expect(updatedScene.nodes).toHaveLength(3);

    const updatedUsers = updatedScene.nodes.find((n) => n.id === users.id)!;
    expect(updatedUsers.config.kind).toBe('user_group');
    if (updatedUsers.config.kind === 'user_group') {
      expect(updatedUsers.config.userCount).toBe(75);
    }

    const updatedServer = updatedScene.nodes.find((n) => n.id === server.id)!;
    if (updatedServer.config.kind === 'server') {
      expect(updatedServer.config.layers).toHaveLength(4);
    }

    expect(db.type).toBe('postgresql');
  });

  it('connects components and configures independent request, response, and extra animations', () => {
    const store = useWorkspaceStore.getState();
    const client = store.addNode('user_group', [-3, 0, 0]);
    const api = store.addNode('api_gateway', [3, 0, 0]);

    store.startConnecting(client.id, 'east');
    const conn = store.completeConnection(api.id, 'west');
    expect(conn).not.toBeNull();

    store.updateConnectionFlow(conn!.id, 'request', conn!.request.id, {
      name: 'User Authentication',
      httpMethod: 'POST',
      packetColor: '#a855f7',
      pathColor: '#3b82f6',
      payloadLabel: 'Login Credentials',
      speed: 2.5,
      packetCount: 1,
    });

    store.updateConnectionFlow(conn!.id, 'response', conn!.response.id, {
      name: 'Authentication Success',
      statusLabel: '200 OK',
      flowColor: '#22c55e',
      packetColor: '#4ade80',
      payloadLabel: 'JWT Token',
      speed: 2.0,
    });

    store.addExtraAnimation(conn!.id);

    const savedConn = useWorkspaceStore.getState().getActiveScene().connections[0];
    expect(savedConn.request.httpMethod).toBe('POST');
    expect(savedConn.request.payloadLabel).toBe('Login Credentials');
    expect(savedConn.response.statusLabel).toBe('200 OK');
    expect(savedConn.response.payloadLabel).toBe('JWT Token');
    expect(savedConn.extraAnimations).toHaveLength(1);
  });

  it('supports undo/redo, grouping, and JSON export/import round-trip', () => {
    const store = useWorkspaceStore.getState();
    const n1 = store.addNode('server', [0, 0, 0]);
    const n2 = store.addNode('redis', [3, 0, 0]);
    expect(useWorkspaceStore.getState().getActiveScene().nodes).toHaveLength(2);

    store.undo();
    expect(useWorkspaceStore.getState().getActiveScene().nodes).toHaveLength(1);

    store.redo();
    expect(useWorkspaceStore.getState().getActiveScene().nodes).toHaveLength(2);

    store.selectNode(n1.id, false);
    store.selectNode(n2.id, true);
    store.groupSelection();
    expect(useWorkspaceStore.getState().getActiveScene().groups).toHaveLength(1);

    const exported = store.exportProjectJSON();
    store.clearActiveScene();
    expect(useWorkspaceStore.getState().getActiveScene().nodes).toHaveLength(0);

    const result = store.importProjectJSON(exported);
    expect(result.ok).toBe(true);
    expect(useWorkspaceStore.getState().getActiveScene().nodes).toHaveLength(2);
    expect(useWorkspaceStore.getState().getActiveScene().groups).toHaveLength(1);
  });

  it('computes 3D path geometry curves and easing accurately', () => {
    const start = new THREE.Vector3(-4, 0.4, 0);
    const end = new THREE.Vector3(4, 0.4, 0);
    for (const geom of ['straight', 'curved', 'bezier', 'multi_bend'] as const) {
      const res = buildConnectionPath(start, end, geom, 1.2, 0.2, [[0, 0.3, 0]]);
      expect(res.points.length).toBeGreaterThan(10);
      const mid = res.curve.getPointAt(0.5);
      expect(Number.isFinite(mid.x)).toBe(true);
      expect(Number.isFinite(mid.y)).toBe(true);
      expect(Number.isFinite(mid.z)).toBe(true);
    }

    expect(applyEasing(0, 'easeInOut')).toBe(0);
    expect(applyEasing(1, 'easeInOut')).toBe(1);

    const node = useWorkspaceStore.getState().addNode('server', [2, 0, -1]);
    const portPos = getPortWorldPosition(node, 'top');
    expect(portPos.x).toBeCloseTo(2);

    // Closest port picks the point actually clicked rather than defaulting behind ('north')
    expect(findClosestPortId(node, new THREE.Vector3(2, 0.4, 0.2))).toBe('south');
    expect(findClosestPortId(node, new THREE.Vector3(1.0, 0.4, -1))).toBe('west');
    expect(findClosestPortId(node, new THREE.Vector3(3.0, 0.4, -1))).toBe('east');
    expect(findClosestPortId(node, new THREE.Vector3(2, 1.4, -1))).toBe('top');
  });

  it('supports Figma-style deep selection, copy/paste, lock/hide, layer order, and temporary Space Hand restore', () => {
    const store = useWorkspaceStore.getState();
    const a = store.addNode('server', [-2, 0, 0]);
    const b = store.addNode('postgresql', [2, 0, 0]);

    // Group and test normal click (group select) vs Ctrl+click (deep select)
    store.selectNode(a.id, false);
    store.selectNode(b.id, true);
    store.groupSelection();
    expect(useWorkspaceStore.getState().getActiveScene().groups).toHaveLength(1);

    // Normal click selects entire group
    store.clearSelection();
    store.selectNode(a.id, false);
    expect(useWorkspaceStore.getState().selectedNodeIds).toHaveLength(2);

    // Deep-select (Ctrl+click) selects only the nested node
    store.selectNode(a.id, { deep: true });
    expect(useWorkspaceStore.getState().selectedNodeIds).toEqual([a.id]);
    expect(useWorkspaceStore.getState().selectedGroupIds).toEqual([]);

    // Copy & Paste preserves nodes and records undo history
    store.selectNode(a.id, false); // re-select group
    store.copySelection();
    store.pasteClipboard();
    expect(useWorkspaceStore.getState().getActiveScene().nodes).toHaveLength(4);

    // Lock, Visibility, Rename
    store.renameNode(a.id, 'Primary Cluster');
    store.toggleNodeLock(a.id);
    store.toggleNodeVisibility(a.id);
    const updatedA = useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === a.id)!;
    expect(updatedA.name).toBe('Primary Cluster');
    expect(updatedA.locked).toBe(true);
    expect(updatedA.visible).toBe(false);

    // Space hold temporary Hand tool restores previous tool on release
    store.setTransformMode('translate');
    store.activateSpaceHand();
    expect(useWorkspaceStore.getState().transformMode).toBe('hand');
    expect(useWorkspaceStore.getState().isSpaceHandActive).toBe(true);
    store.releaseSpaceHand();
    expect(useWorkspaceStore.getState().transformMode).toBe('translate');
    expect(useWorkspaceStore.getState().isSpaceHandActive).toBe(false);

    // Batch update (multi-selection transform)
    store.updateNodesBatch([
      { id: a.id, patch: { position: [-4, 0, 1] } },
      { id: b.id, patch: { position: [4, 0, 1] } },
    ]);
    const sceneAfterBatch = useWorkspaceStore.getState().getActiveScene();
    expect(sceneAfterBatch.nodes.find((n) => n.id === a.id)!.position).toEqual([-4, 0, 1]);
    expect(sceneAfterBatch.nodes.find((n) => n.id === b.id)!.position).toEqual([4, 0, 1]);

    // Select All ignores locked/hidden nodes
    store.selectAll();
    const sel = useWorkspaceStore.getState().selectedNodeIds;
    expect(sel).not.toContain(a.id);
  });

  it('loads the Auth & Onboarding Flow template with 7 nodes and 11 animated paths', () => {
    const store = useWorkspaceStore.getState();
    store.loadAuthFlowTemplate(false);
    const scene = useWorkspaceStore.getState().getActiveScene();
    expect(scene.nodes.map((n) => n.name)).toEqual([
      'User',
      'Login',
      'Registration',
      'form',
      'Verify Email',
      'Device Setup',
      'Dashboard',
    ]);
    expect(scene.connections).toHaveLength(11);
    const tokenFlows = scene.connections.filter((c) => c.request.payloadLabel === 'Token');
    const routeFlows = scene.connections.filter((c) => c.request.payloadLabel === 'Route');
    expect(tokenFlows).toHaveLength(2);
    expect(routeFlows).toHaveLength(4);
  });
});
