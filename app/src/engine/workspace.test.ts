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

import {
  CORRUPTED_BACKUP_KEY,
  recoverProjectsFromRaw,
  useWorkspaceStore,
} from '../store/useWorkspaceStore';
import { buildAuthFlowTemplateScene, DESIGN_SYSTEM_TEMPLATES } from '../schema/templates';
import {
  applyEasing,
  buildConnectionPath,
  computeCornerResizeUpdates,
  evaluateFlowPacketFrame,
  findClosestPortId,
  findNearestCandidatePort,
  getEffectiveFlowDelay,
  getEffectiveFlowDuration,
  getOrderedSceneTrackRefs,
  getPortWorldPosition,
  resolveNodeAnimClock,
} from './pathGeometry';
import { COMPONENT_SCHEMAS } from '../schema/componentRegistry';
import { DEFAULT_TEXT_STYLE } from '../types/workspace';
import { getNodeLocalBounds, getNodeWorldBox } from '../components/scene/SelectionBounds3D';
import {
  computeZoomLabelScale,
  createDefaultAuthCamera,
  estimateLabelSizePx,
  getConnectionLabelPositions,
  getNodeLabelPositions,
  getNodeScreenFootprint,
  projectPointToScreen,
  resolveFixedAnchorLabelVisibility,
  resolveLabelStyle,
  resolveScreenLabelCollisions,
} from './labelLayout';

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

    // Batch update (multi-selection transform): locked node stays fixed until explicitly unlocked
    store.updateNodesBatch([
      { id: a.id, patch: { position: [-4, 0, 1] } },
      { id: b.id, patch: { position: [4, 0, 1] } },
    ]);
    let sceneAfterBatch = useWorkspaceStore.getState().getActiveScene();
    expect(sceneAfterBatch.nodes.find((n) => n.id === a.id)!.position).toEqual([-2, 0, 0]);
    expect(sceneAfterBatch.nodes.find((n) => n.id === b.id)!.position).toEqual([4, 0, 1]);

    store.toggleNodeLock(a.id);
    store.updateNodesBatch([{ id: a.id, patch: { position: [-4, 0, 1] } }]);
    sceneAfterBatch = useWorkspaceStore.getState().getActiveScene();
    expect(sceneAfterBatch.nodes.find((n) => n.id === a.id)!.position).toEqual([-4, 0, 1]);
    store.toggleNodeLock(a.id);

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

  it('Phase 1: consumes fit-to-scene command once, selects/hovers paths, and configures/applies path title size with undo', () => {
    const store = useWorkspaceStore.getState();
    store.loadAuthFlowTemplate(false);

    // Fit command triggers once and clears cleanly without re-firing on selection change
    store.triggerCameraCommand('fit');
    const cmd = useWorkspaceStore.getState().cameraCommand;
    expect(cmd?.type).toBe('fit');
    store.clearCameraCommand();
    expect(useWorkspaceStore.getState().cameraCommand).toBeNull();

    // Selecting a node/path does NOT recreate cameraCommand
    const firstConn = useWorkspaceStore.getState().getActiveScene().connections[0];
    store.selectConnection(firstConn.id);
    expect(useWorkspaceStore.getState().selectedConnectionId).toBe(firstConn.id);
    expect(useWorkspaceStore.getState().cameraCommand).toBeNull();

    // Hover state & clearSelection
    store.setHoveredConnection(firstConn.id);
    expect(useWorkspaceStore.getState().hoveredConnectionId).toBe(firstConn.id);
    store.clearSelection();
    expect(useWorkspaceStore.getState().selectedConnectionId).toBeNull();

    // Per-path title customization & Apply to all paths (with undo & export/import)
    store.updateConnection(firstConn.id, {
      titleSettings: {
        visible: true,
        text: 'Auth Token',
        size: 18,
        color: '#22c55e',
        bgOpacity: 0.75,
        position: 0.35,
      },
    });
    expect(useWorkspaceStore.getState().getActiveScene().connections[0].titleSettings?.size).toBe(18);

    store.applyTitleSizeToAllPaths(22);
    const updatedScene = useWorkspaceStore.getState().getActiveScene();
    expect(updatedScene.defaultPathTitleSize).toBe(22);
    expect(updatedScene.connections.every((c) => c.titleSettings?.size === 22)).toBe(true);

    // Undo restores previous sizes
    store.undo();
    const afterUndo = useWorkspaceStore.getState().getActiveScene();
    expect(afterUndo.connections[0].titleSettings?.size).toBe(18);
  });

  it('supports inline rename everywhere with single undo step, TextStyle defaults, and isEditingText guard', () => {
    const store = useWorkspaceStore.getState();
    const n1 = store.addNode('server', [0, 0, 0]);
    const n2 = store.addNode('text_object', [4, 0, 0]);
    store.startConnecting(n1.id, 'east');
    const conn = store.completeConnection(n2.id, 'west');
    expect(conn).not.toBeNull();

    store.setIsEditingText(true);
    expect(useWorkspaceStore.getState().isEditingText).toBe(true);
    store.setIsEditingText(false);

    // Rename node syncs text_object content and connection labels in 1 undo step
    const pastBefore = useWorkspaceStore.getState().past.length;
    store.renameNode(n2.id, 'Greeting Title');
    let scene = useWorkspaceStore.getState().getActiveScene();
    const updatedN2 = scene.nodes.find((n) => n.id === n2.id)!;
    expect(updatedN2.name).toBe('Greeting Title');
    if (updatedN2.config.kind === 'custom') {
      expect(updatedN2.config.textContent).toBe('Greeting Title');
    }
    expect(scene.connections[0].label).toContain('Greeting Title');
    expect(useWorkspaceStore.getState().past.length).toBe(pastBefore + 1);

    // Empty name is ignored
    store.renameNode(n2.id, '   ');
    expect(useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === n2.id)?.name).toBe('Greeting Title');

    // Rename path title in 1 undo step
    store.renamePathTitle(conn!.id, 'REST Call');
    scene = useWorkspaceStore.getState().getActiveScene();
    expect(scene.connections[0].titleSettings?.text).toBe('REST Call');

    // Undo restores previous path title & node name cleanly
    store.undo();
    expect(useWorkspaceStore.getState().getActiveScene().connections[0].titleSettings?.text).toBe('Payload');
    store.undo();
    expect(useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === n2.id)?.name).not.toBe('Greeting Title');
  });

  it('supports node & path TextStyle boxWidth, padding, border, visibility, separate defaults, reset position, and undo', () => {
    const store = useWorkspaceStore.getState();
    store.loadAuthFlowTemplate(false);
    let scene = useWorkspaceStore.getState().getActiveScene();
    expect(scene.defaultNodeLabelSize).toBe(12);
    expect(scene.defaultPathTitleSize).toBe(12);
    expect(DEFAULT_TEXT_STYLE.size).toBe(12);
    expect(DEFAULT_TEXT_STYLE.padding).toBe(3);

    const firstNode = scene.nodes[0];
    store.updateNodeTextStyle(firstNode.id, {
      size: 22,
      boxWidth: 110,
      padding: 6,
      showBorder: false,
      visible: true,
      italic: true,
      color: '#ffffff',
      colorOpacity: 0.75,
      align: 'left',
      vAlign: 'top',
      bgOpacity: 0.6,
    });
    scene = useWorkspaceStore.getState().getActiveScene();
    expect(scene.nodes[0].textStyle?.size).toBe(22);
    expect(scene.nodes[0].textStyle?.boxWidth).toBe(110);
    expect(scene.nodes[0].textStyle?.padding).toBe(6);
    expect(scene.nodes[0].textStyle?.showBorder).toBe(false);
    expect(scene.nodes[0].textStyle?.color).toBe('#ffffff');
    expect(scene.nodes[0].textStyle?.colorOpacity).toBe(0.75);
    expect(scene.nodes[0].textStyle?.align).toBe('left');
    expect(scene.nodes[0].textStyle?.vAlign).toBe('top');

    // Apply separate default sizes to all nodes vs all paths
    store.applyTextSizeToAllNodes(14);
    scene = useWorkspaceStore.getState().getActiveScene();
    expect(scene.defaultNodeLabelSize).toBe(14);
    expect(scene.nodes.every((n) => n.textStyle?.size === 14)).toBe(true);
    expect(scene.defaultPathTitleSize).toBe(12);

    // Undo restores previous defaultNodeLabelSize and node text sizes
    store.undo();
    scene = useWorkspaceStore.getState().getActiveScene();
    expect(scene.defaultNodeLabelSize).toBe(12);
    expect(scene.nodes[0].textStyle?.size).toBe(22);

    // Label display mode persisted in undo/redo
    store.updateSceneSettings({ labelDisplayMode: 'nodes' }, true);
    expect(useWorkspaceStore.getState().getActiveScene().labelDisplayMode).toBe('nodes');
    store.undo();
    expect(useWorkspaceStore.getState().getActiveScene().labelDisplayMode).toBe('all');

    // Manual label position preserved by Auto Arrange and cleared by Reset position
    store.updateNodeLabelPlacement(firstNode.id, [1.5, 0.8, -0.5], true, true);
    store.autoArrangeLabels(createDefaultAuthCamera(), 1280, 720);
    scene = useWorkspaceStore.getState().getActiveScene();
    expect(scene.nodes[0].labelOffset).toEqual([1.5, 0.8, -0.5]);
    expect(scene.nodes[0].labelManuallyPositioned).toBe(true);

    store.resetNodeLabelPosition(firstNode.id);
    scene = useWorkspaceStore.getState().getActiveScene();
    expect(scene.nodes[0].labelOffset).toBeUndefined();
    expect(scene.nodes[0].labelManuallyPositioned).toBe(false);
  });

  it('places Auth Flow labels above nodes, scales with zoom safely, and avoids overlaps in default view', () => {
    const store = useWorkspaceStore.getState();
    store.loadAuthFlowTemplate(false);
    const scene = useWorkspaceStore.getState().getActiveScene();

    expect(computeZoomLabelScale(40, false)).toBeGreaterThanOrEqual(0.72);
    expect(computeZoomLabelScale(3, false)).toBeLessThanOrEqual(1.25);

    const vw = 1280;
    const vh = 720;
    const camera = createDefaultAuthCamera(vw / vh);
    const footprints = scene.nodes
      .map((n) => getNodeScreenFootprint(n, camera, vw, vh))
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const candidates = [];
    for (const n of scene.nodes) {
      const { anchor } = getNodeLabelPositions(n);
      expect(anchor[1]).toBeGreaterThan(n.position[1] + 0.8);
      const scr = projectPointToScreen(anchor, camera, vw, vh);
      const scale = computeZoomLabelScale(
        camera.position.distanceTo(new THREE.Vector3(...anchor)),
        false
      );
      const style = resolveLabelStyle(n.textStyle, scene.defaultNodeLabelSize ?? 12);
      const sz = estimateLabelSizePx(n.name, style, scale);
      candidates.push({
        key: `node:${n.id}`,
        kind: 'node' as const,
        nodeId: n.id,
        screenX: scr.x,
        screenY: scr.y,
        width: sz.width,
        height: sz.height,
        selected: false,
        hovered: false,
        editing: false,
        manuallyPositioned: false,
        zoomScale: scale,
      });
    }
    for (const c of scene.connections) {
      const txt = c.titleSettings?.text ?? c.request.payloadLabel;
      if (!txt) continue;
      const pos = getConnectionLabelPositions(c, scene.nodes);
      if (!pos) continue;
      const scr = projectPointToScreen(pos.labelPos, camera, vw, vh);
      const scale = computeZoomLabelScale(
        camera.position.distanceTo(new THREE.Vector3(...pos.labelPos)),
        false
      );
      const style = resolveLabelStyle(c.titleSettings?.style, scene.defaultPathTitleSize ?? 12);
      const sz = estimateLabelSizePx(txt, style, scale);
      candidates.push({
        key: `path:${c.id}`,
        kind: 'path' as const,
        screenX: scr.x,
        screenY: scr.y,
        width: sz.width,
        height: sz.height,
        selected: false,
        hovered: false,
        editing: false,
        manuallyPositioned: false,
        zoomScale: scale,
      });
    }

    const fixed = resolveFixedAnchorLabelVisibility(candidates, footprints);
    expect(Object.values(fixed).every((r) => r.dxPx === 0 && r.dyPx === 0)).toBe(true);

    const resolved = resolveScreenLabelCollisions(candidates, footprints);
    const visibleRects = candidates
      .filter((c) => !resolved[c.key]?.hiddenByCrowding)
      .map((c) => {
        const res = resolved[c.key];
        const cx = c.screenX + res.dxPx;
        const cy = c.screenY + res.dyPx;
        return {
          key: c.key,
          left: cx - c.width * 0.5,
          right: cx + c.width * 0.5,
          top: cy - c.height * 0.5,
          bottom: cy + c.height * 0.5,
        };
      });

    // No two visible labels overlap
    for (let i = 0; i < visibleRects.length; i++) {
      for (let j = i + 1; j < visibleRects.length; j++) {
        const a = visibleRects[i];
        const b = visibleRects[j];
        const overlaps = !(
          a.right <= b.left ||
          a.left >= b.right ||
          a.bottom <= b.top ||
          a.top >= b.bottom
        );
        expect(overlaps).toBe(false);
      }
      // No visible label covers any node footprint
      for (const nr of footprints) {
        const a = visibleRects[i];
        const coversNode = !(
          a.right <= nr.left ||
          a.left >= nr.right ||
          a.bottom <= nr.top ||
          a.top >= nr.bottom
        );
        expect(coversNode).toBe(false);
      }
    }
  });

  it('Stage 1: preserves corrupted storage backups, normalizes legacy imports, and rejects invalid JSON safely', () => {
    const store = useWorkspaceStore.getState();
    const initialCount = store.projects.length;
    const initialActive = store.activeProjectId;

    // 1. Corrupted raw storage is backed up without wiping
    const corruptedRaw = '{bad-json';
    const recovered = recoverProjectsFromRaw(corruptedRaw);
    expect(recovered.projects.length).toBe(1);
    expect(recovered.corruptedBackupRaw).toBe(corruptedRaw);
    expect(recovered.recoveryNotice).toBeTruthy();
    expect(localStorage.getItem(CORRUPTED_BACKUP_KEY)).toBe(corruptedRaw);

    // 2. Partial/legacy storage format recovers user projects & nodes without loss
    const legacyStorage = JSON.stringify({
      projects: [
        {
          id: 'legacy_p1',
          name: 'Legacy User Project',
          scenes: [
            {
              id: 'legacy_s1',
              name: 'Auth Flow Template',
              nodes: [{ id: 'n_user', type: 'server', name: 'My Server', position: [1, 0, 2] }],
              connections: [],
            },
          ],
        },
      ],
    });
    const legacyRecovered = recoverProjectsFromRaw(legacyStorage);
    expect(legacyRecovered.recoveryNotice).toBeNull();
    expect(legacyRecovered.projects[0].name).toBe('Legacy User Project');
    expect(legacyRecovered.projects[0].componentTemplates).toEqual([]);
    expect(legacyRecovered.projects[0].connectionPresets).toEqual([]);
    expect(legacyRecovered.projects[0].scenes[0].nodes[0].ports.length).toBeGreaterThan(0);

    // 3. Invalid imports return clear errors and leave store untouched
    expect(store.importProjectJSON('').ok).toBe(false);
    expect(store.importProjectJSON('{invalid').ok).toBe(false);
    expect(store.importProjectJSON(JSON.stringify({ scenes: [] })).ok).toBe(false);
    expect(
      store.importProjectJSON(JSON.stringify({ scenes: [{ name: 'Bad', nodes: 'not-array' }] })).ok
    ).toBe(false);
    expect(useWorkspaceStore.getState().projects.length).toBe(initialCount);
    expect(useWorkspaceStore.getState().activeProjectId).toBe(initialActive);

    // 4. Backward-compatible partial JSON import succeeds and normalizes missing arrays
    const partialImport = JSON.stringify({
      name: 'Partial Legacy Import',
      scenes: [
        {
          id: 's1',
          name: 'Main',
          nodes: [{ id: 'n1', type: 'redis', name: 'Cache', position: [0, 0, 0] }],
          connections: [],
        },
      ],
    });
    const okRes = store.importProjectJSON(partialImport);
    expect(okRes.ok).toBe(true);
    const importedProj = useWorkspaceStore.getState().getActiveProject();
    expect(importedProj.componentTemplates).toEqual([]);
    expect(importedProj.connectionPresets).toEqual([]);
    expect(importedProj.scenes[0].nodes[0].ports.length).toBeGreaterThan(0);
  });

  it('Stage 1: isolates duplicateScene IDs, clears stale connectingFrom, protects locked nodes, and guards zero-length paths', () => {
    const store = useWorkspaceStore.getState();
    const n1 = store.addNode('server', [0, 0, 0]);
    const n2 = store.addNode('postgresql', [4, 0, 0]);
    store.selectNode(n1.id, false);
    store.selectNode(n2.id, true);
    store.groupSelection();
    store.startConnecting(n1.id, 'east');

    // duplicateScene resets transient state & generates unique IDs
    const origScene = useWorkspaceStore.getState().getActiveScene();
    store.duplicateScene(origScene.id);
    const dupState = useWorkspaceStore.getState();
    const dupScene = dupState.getActiveScene();
    expect(dupScene.id).not.toBe(origScene.id);
    expect(dupScene.nodes[0].id).not.toBe(origScene.nodes[0].id);
    expect(dupScene.groups[0].id).not.toBe(origScene.groups[0].id);
    expect(dupState.selectedGroupIds).toEqual([]);
    expect(dupState.connectingFrom).toBeNull();

    // completeConnection clears connectingFrom if source node does not exist in active scene
    store.startConnecting('missing_node_id', 'east');
    expect(store.completeConnection(dupScene.nodes[0].id, 'west')).toBeNull();
    expect(useWorkspaceStore.getState().connectingFrom).toBeNull();

    // Locked nodes cannot be deleted via deleteSelection
    const unlocked = store.addNode('redis', [-3, 0, 0]);
    const locked = store.addNode('firewall', [3, 0, 0]);
    store.toggleNodeLock(locked.id);
    store.setSelectedNodes([unlocked.id, locked.id]);
    store.deleteSelection();
    const afterDelNodes = useWorkspaceStore.getState().getActiveScene().nodes;
    expect(afterDelNodes.some((n) => n.id === unlocked.id)).toBe(false);
    expect(afterDelNodes.some((n) => n.id === locked.id)).toBe(true);

    // Zero-length coincident endpoints never produce NaN tangents/points
    const samePt = new THREE.Vector3(1, 0.4, 1);
    for (const geom of ['straight', 'curved', 'bezier', 'multi_bend'] as const) {
      const res = buildConnectionPath(samePt, samePt, geom, 0, 0, []);
      const pt = res.curve.getPointAt(0.5);
      const tan = res.curve.getTangentAt(0.95);
      expect(Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.z)).toBe(true);
      expect(Number.isFinite(tan.x) && Number.isFinite(tan.y) && Number.isFinite(tan.z)).toBe(true);
    }

    // Consecutive template builds generate distinct IDs
    const t1 = buildAuthFlowTemplateScene('T1');
    const t2 = buildAuthFlowTemplateScene('T2');
    expect(t1.id).not.toBe(t2.id);
    expect(t1.nodes[0].id).not.toBe(t2.nodes[0].id);
    expect(t1.connections[0].id).not.toBe(t2.connections[0].id);
  });

  it('Stage 2: enforces single authoritative timeline clock, speed, scrub, duration, long flows, and camera mode trigger isolation', () => {
    const store = useWorkspaceStore.getState();

    // Pause freezes exact frame and advanceTime does not move while paused
    store.pause();
    store.setCurrentTime(3.25);
    store.advanceTime(0.5);
    expect(useWorkspaceStore.getState().currentTime).toBeCloseTo(3.25, 5);

    // Resume continues without jump; delta > 0.1 is clamped to 0.1; speedMultiplier applies cleanly
    store.setSpeedMultiplier(2);
    store.play();
    store.advanceTime(0.05);
    expect(useWorkspaceStore.getState().currentTime).toBeCloseTo(3.35, 5);
    store.advanceTime(2.5); // clamped to 0.1 * 2 = 0.2
    expect(useWorkspaceStore.getState().currentTime).toBeCloseTo(3.55, 5);

    // Scrubbing works while playing and clamps to [0, timelineDuration]
    store.setCurrentTime(999);
    expect(useWorkspaceStore.getState().currentTime).toBe(useWorkspaceStore.getState().timelineDuration);
    store.setCurrentTime(-5);
    expect(useWorkspaceStore.getState().currentTime).toBe(0);

    // Non-looping play stops at timelineDuration and replays from 0 when play() is clicked again
    store.setLoopPlayback(false);
    store.setTimelineDuration(5);
    store.setSpeedMultiplier(1);
    store.setCurrentTime(4.95);
    store.play();
    store.advanceTime(0.1);
    expect(useWorkspaceStore.getState().playbackState).toBe('paused');
    expect(useWorkspaceStore.getState().currentTime).toBe(5);
    store.play();
    expect(useWorkspaceStore.getState().playbackState).toBe('playing');
    expect(useWorkspaceStore.getState().currentTime).toBe(0);

    // Reset restores currentTime = 0 and stops playback
    store.stop();
    expect(useWorkspaceStore.getState().playbackState).toBe('stopped');
    expect(useWorkspaceStore.getState().currentTime).toBe(0);

    // setTimelineDuration clamps [1, 300] and clamps currentTime
    store.setCurrentTime(4);
    store.setTimelineDuration(2.5);
    expect(useWorkspaceStore.getState().timelineDuration).toBe(2.5);
    expect(useWorkspaceStore.getState().currentTime).toBe(2.5);
    store.setTimelineDuration(999);
    expect(useWorkspaceStore.getState().timelineDuration).toBe(300);

    // Long flow delay + effectiveDuration (= duration / max(0.15, speed * 0.5)) expands timelineDuration
    store.setTimelineDuration(6);
    const n1 = store.addNode('server', [-4, 0, 0]);
    const n2 = store.addNode('postgresql', [4, 0, 0]);
    store.startConnecting(n1.id, 'east');
    const conn = store.completeConnection(n2.id, 'west')!;
    expect(conn).not.toBeNull();
    store.updateConnectionFlow(conn.id, 'request', conn.request.id, { delay: 12, duration: 8, speed: 1 });
    expect(useWorkspaceStore.getState().timelineDuration).toBe(28);
    store.setTimelineDuration(6);
    store.updateConnectionFlow(conn.id, 'request', conn.request.id, { delay: 12, duration: 8, speed: 2 });
    expect(useWorkspaceStore.getState().timelineDuration).toBe(20);

    // setCameraMode switches mode without incrementing cameraTrigger
    const triggerBefore = useWorkspaceStore.getState().cameraTrigger;
    store.setCameraMode('orthographic');
    expect(useWorkspaceStore.getState().cameraMode).toBe('orthographic');
    expect(useWorkspaceStore.getState().cameraTrigger).toBe(triggerBefore);
    store.setCameraMode('perspective');
    expect(useWorkspaceStore.getState().cameraMode).toBe('perspective');
    expect(useWorkspaceStore.getState().cameraTrigger).toBe(triggerBefore);
  });

  it('Stage 3: verifies LayersPanel single-select vs viewport Ctrl+Click, anchored corner resize, view-space clipping, and title metadata preservation', () => {
    const store = useWorkspaceStore.getState();
    const a = store.addNode('server', [-3, 0, 0]);
    const b = store.addNode('postgresql', [3, 0, 0]);
    const c = store.addNode('redis', [0, 0, 3]);

    // LayersPanel normal click (deep=true, toggleUngrouped=false) replaces selection with single node
    store.selectNode(a.id, false);
    store.selectNode(b.id, { additive: false, deep: true, toggleUngrouped: false });
    expect(useWorkspaceStore.getState().selectedNodeIds).toEqual([b.id]);

    // Existing viewport Ctrl+Click behavior (deep=true, default toggleUngrouped=true) keeps toggling ungrouped nodes
    store.selectNode(a.id, { additive: false, deep: true });
    expect(useWorkspaceStore.getState().selectedNodeIds).toEqual([b.id, a.id]);

    // Shift+Click additive works cleanly
    store.selectNode(c.id, { additive: true, deep: false });
    expect(useWorkspaceStore.getState().selectedNodeIds).toEqual([b.id, a.id, c.id]);

    // Opposite-corner-anchored resize keeps min edge fixed when dragging +X/+Z corner
    const updatesPlus = computeCornerResizeUpdates({
      startMin: [1, 0, 1],
      startMax: [3, 1, 3],
      cornerSign: [1, 1],
      hitPoint: [5, 0, 5],
      uniform: false,
      snapToGrid: false,
      startNodes: [{ id: a.id, position: [2, 0, 2], scale: [1, 1, 1] }],
    });
    expect(updatesPlus[0].patch.scale).toEqual([2, 1, 2]);
    // With center shifted to (3, 0, 3) and half-width doubled to 2, minX remains 3 - 2 = 1
    expect(updatesPlus[0].patch.position).toEqual([3, 0, 3]);

    // Dragging -X/-Z corner anchors max edge (3, 3)
    const updatesMinus = computeCornerResizeUpdates({
      startMin: [1, 0, 1],
      startMax: [3, 1, 3],
      cornerSign: [-1, -1],
      hitPoint: [-1, 0, -1],
      uniform: false,
      snapToGrid: false,
      startNodes: [{ id: a.id, position: [2, 0, 2], scale: [1, 1, 1] }],
    });
    expect(updatesMinus[0].patch.scale).toEqual([2, 1, 2]);
    // With center shifted to (1, 0, 1) and half-width doubled to 2, maxX remains 1 + 2 = 3
    expect(updatesMinus[0].patch.position).toEqual([1, 0, 1]);

    // View-space near-plane clipping (AUDIT-015)
    const cam = new THREE.PerspectiveCamera(45, 1280 / 720, 0.5, 100);
    cam.position.set(0, 1.5, 0);
    cam.lookAt(0, 1.5, -10);
    cam.updateMatrixWorld(true);

    // Point behind camera is strictly hidden
    const behind = projectPointToScreen([0, 1.5, 5], cam, 1280, 720);
    expect(behind.visible).toBe(false);

    // Node straddling near plane (center near z=0, extending in front z<0 and behind z>0) produces valid clipped rect
    const straddling = store.addNode('server', [0, 0.5, 0]);
    store.updateNode(straddling.id, { scale: [1, 1, 4] }, false);
    const updatedStraddle = useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === straddling.id)!;
    const straddleFootprint = getNodeScreenFootprint(updatedStraddle, cam, 1280, 720);
    expect(straddleFootprint).not.toBeNull();
    expect(Number.isFinite(straddleFootprint!.left) && Number.isFinite(straddleFootprint!.right)).toBe(true);

    // Node completely behind camera returns null footprint
    const behindNode = store.addNode('redis', [0, 0.5, 8]);
    expect(getNodeScreenFootprint(behindNode, cam, 1280, 720)).toBeNull();

    // Path title metadata preservation: applyTitleSizeToAllPaths does not materialize labels on untitled connections
    store.startConnecting(a.id, 'east');
    const conn = store.completeConnection(b.id, 'west')!;
    store.updateConnection(conn.id, { titleSettings: undefined }, false);
    store.applyTitleSizeToAllPaths(16);
    const connAfterSize = useWorkspaceStore.getState().getActiveScene().connections.find((x) => x.id === conn.id)!;
    expect(connAfterSize.titleSettings?.text).toBeUndefined();
    expect(connAfterSize.titleSettings?.size).toBe(16);

    // renamePathTitle preserves offset and manuallyPositioned
    store.updateConnection(conn.id, {
      titleSettings: {
        ...connAfterSize.titleSettings,
        visible: true,
        position: connAfterSize.titleSettings?.position ?? 0.5,
        offset: [0.5, 0.8, -0.2],
        manuallyPositioned: true,
      },
    });
    store.renamePathTitle(conn.id, 'Auth RPC');
    const connAfterRename = useWorkspaceStore.getState().getActiveScene().connections.find((x) => x.id === conn.id)!;
    expect(connAfterRename.titleSettings?.text).toBe('Auth RPC');
    expect(connAfterRename.titleSettings?.offset).toEqual([0.5, 0.8, -0.2]);
    expect(connAfterRename.titleSettings?.manuallyPositioned).toBe(true);
  });

  it('Stage 4: enforces full locked component immutability until explicit unlock while remaining selectable', () => {
    const store = useWorkspaceStore.getState();
    const srv = store.addNode('server', [1, 0, 2]);
    store.toggleNodeLock(srv.id);

    // Remains selectable for inspection
    store.clearSelection();
    store.selectNode(srv.id, false);
    expect(useWorkspaceStore.getState().selectedNodeIds).toEqual([srv.id]);

    // Position, transform, config, rename, text style, label placement, and deletion are blocked while locked
    store.updateNode(srv.id, { position: [9, 0, 9], scale: [2, 2, 2], opacity: 0.3 }, true);
    store.updateNodesBatch([{ id: srv.id, patch: { position: [5, 0, 5] } }], true);
    store.updateNodeConfig(srv.id, { cpuCores: 64 }, true);
    store.renameNode(srv.id, 'HackedName');
    store.updateNodeTextStyle(srv.id, { size: 28 }, true);
    store.updateNodeLabelPlacement(srv.id, [1, 2, 3], true, true);
    store.deleteSelection();

    const lockedNode = useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === srv.id)!;
    expect(lockedNode).toBeDefined();
    expect(lockedNode.locked).toBe(true);
    expect(lockedNode.position).toEqual([1, 0, 2]);
    expect(lockedNode.scale).toEqual([1, 1, 1]);
    expect(lockedNode.name).toBe(srv.name);
    expect(lockedNode.config.kind === 'server' && lockedNode.config.cpuCores).not.toBe(64);
    expect(lockedNode.labelOffset).toBeUndefined();

    // Visibility toggle and explicit unlock remain permitted
    store.updateNode(srv.id, { visible: false }, true);
    expect(useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === srv.id)?.visible).toBe(false);
    store.updateNode(srv.id, { locked: false }, true);
    expect(useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === srv.id)?.locked).toBe(false);

    // Once unlocked, edits succeed normally
    store.updateNode(srv.id, { position: [4, 0, 6] }, true);
    expect(useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === srv.id)?.position).toEqual([4, 0, 6]);
  });

  it('Stage 5: prevents self-child group drop corruption in moveLayerItem', () => {
    const store = useWorkspaceStore.getState();
    const n1 = store.addNode('server', [0, 0, 0]);
    const n2 = store.addNode('postgresql', [4, 0, 0]);
    const outsider = store.addNode('redis', [8, 0, 0]);
    store.setSelectedNodes([n1.id, n2.id]);
    store.groupSelection();

    const beforeScene = useWorkspaceStore.getState().getActiveScene();
    const grp = beforeScene.groups[0];
    const orderBefore = [...(beforeScene.layerOrder ?? [])];
    expect(orderBefore[0]).toBe(grp.id);
    expect(orderBefore).toContain(outsider.id);

    // Dropping a group onto one of its own child nodes must be a safe no-op
    store.moveLayerItem(grp.id, 'group', n1.id, 'node', 'after');
    const afterScene = useWorkspaceStore.getState().getActiveScene();
    expect(afterScene.layerOrder).toEqual(orderBefore);
    expect(afterScene.groups[0].nodeIds).toEqual([n1.id, n2.id]);
  });

  it('TEXT TOOL (T): places 3D text at any XYZ point, opens inline edit, switches to universal gizmo, and transforms across all XYZ dimensions & rotations', () => {
    const store = useWorkspaceStore.getState();
    store.setTransformMode('text');
    expect(useWorkspaceStore.getState().transformMode).toBe('text');

    // Place on an elevated surface at [2.4, 1.35, -1.7] with grid snap on -> XZ snaps to 0.5m step, Y preserves 1.35m elevation
    const txt = store.placeTextNode([2.4, 1.35, -1.7], { initialText: 'Edge Gateway' });
    expect(txt.type).toBe('text_object');
    expect(txt.position).toEqual([2.5, 1.35, -1.5]);
    expect(txt.name).toBe('Edge Gateway');
    expect(txt.config.kind === 'custom' && txt.config.textContent).toBe('Edge Gateway');

    const afterPlace = useWorkspaceStore.getState();
    expect(afterPlace.transformMode).toBe('universal');
    expect(afterPlace.selectedNodeIds).toEqual([txt.id]);
    expect(afterPlace.renamingTarget).toEqual({ kind: 'node', id: txt.id, source: 'viewport' });

    // Free Alt bypass preserves exact fractional XZ & Y coordinates
    const freeTxt = store.placeTextNode([3.17, 2.25, -4.42], { bypassSnap: true, startEditing: false });
    expect(freeTxt.position).toEqual([3.17, 2.25, -4.42]);

    // Modify W/H/D dimensions & XYZ rotation/scale like any 3D component
    store.updateNodeConfig(txt.id, { width: 3.2, height: 1.1, depth: 0.8 }, true);
    store.updateNode(txt.id, { rotation: [0.4, 1.2, -0.3], scale: [1.5, 1.2, 2.0] }, true);
    const updated = useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === txt.id)!;
    expect(updated.rotation).toEqual([0.4, 1.2, -0.3]);
    expect(updated.scale).toEqual([1.5, 1.2, 2.0]);
    const localBounds = getNodeLocalBounds(updated);
    expect(localBounds.max[0] - localBounds.min[0]).toBeCloseTo(3.36, 2);
    expect(localBounds.max[1] - localBounds.min[1]).toBeCloseTo(1.24, 2);
    expect(localBounds.max[2] - localBounds.min[2]).toBeCloseTo(0.48, 2);
    const worldBox = getNodeWorldBox(updated);
    expect(worldBox.max.y).toBeGreaterThan(updated.position[1] + 1);
  });

  it('ANIMATION TIMING & LOOPING: enforces animateResponseAfterRequest sequencing, individual Once/Repeat playback across wraps, and temporary stop markers', () => {
    const store = useWorkspaceStore.getState();
    const n1 = store.addNode('server', [-3, 0, 0]);
    const n2 = store.addNode('postgresql', [3, 0, 0]);
    store.startConnecting(n1.id, 'east');
    const conn = store.completeConnection(n2.id, 'west')!;

    // Set request duration=2, speed=2 (effDur=2.0s), delay=0.5s => ends at 2.5s
    store.updateConnectionFlow(conn.id, 'request', conn.request.id, { delay: 0.5, duration: 2, speed: 2 });
    store.updateConnectionFlow(conn.id, 'response', conn.response.id, { delay: 0.2, duration: 4, speed: 2 });
    let updatedConn = useWorkspaceStore.getState().getActiveScene().connections[0];
    expect(getEffectiveFlowDuration(updatedConn.request)).toBeCloseTo(2.0, 4);
    expect(getEffectiveFlowDelay(updatedConn, updatedConn.response)).toBeCloseTo(0.2, 4);

    // Enabling animateResponseAfterRequest chains response strictly after request finishes (2.5s) and expands timeline if needed
    store.updateConnection(conn.id, { animateResponseAfterRequest: true });
    updatedConn = useWorkspaceStore.getState().getActiveScene().connections[0];
    expect(getEffectiveFlowDelay(updatedConn, updatedConn.response)).toBeCloseTo(2.5, 4);
    expect(useWorkspaceStore.getState().timelineDuration).toBeGreaterThanOrEqual(7);

    const effResDelay = getEffectiveFlowDelay(updatedConn, updatedConn.response);
    // While request is running (t = 1.5s < 2.5s), sequential response packet stays hidden
    expect(
      evaluateFlowPacketFrame({
        flow: updatedConn.response,
        effectiveDelay: effResDelay,
        currentTime: 1.5,
        totalElapsedTime: 1.5,
        globalLoopPlayback: true,
        packetIndex: 0,
        packetCount: 1,
        waitBeforeDelay: true,
      }).visible
    ).toBe(false);
    // At t = 3.5s, response packet is 25% into its 4.0s return path
    const midRes = evaluateFlowPacketFrame({
      flow: updatedConn.response,
      effectiveDelay: effResDelay,
      currentTime: 3.5,
      totalElapsedTime: 3.5,
      globalLoopPlayback: true,
      packetIndex: 0,
      packetCount: 1,
      waitBeforeDelay: true,
    });
    expect(midRes.visible).toBe(true);
    expect(midRes.normalizedT).toBeCloseTo(0.25, 4);

    // Individual 'once' flow finishes permanently across global loop wraps using totalElapsedTime
    store.updateConnectionFlow(conn.id, 'request', conn.request.id, { playMode: 'once', loop: false });
    const reqOnce = useWorkspaceStore.getState().getActiveScene().connections[0].request;
    expect(
      evaluateFlowPacketFrame({
        flow: reqOnce,
        effectiveDelay: reqOnce.delay,
        currentTime: 1.0, // wrapped into loop #2!
        totalElapsedTime: 8.0, // already past 0.5 + 2.0 = 2.5s
        globalLoopPlayback: true,
        packetIndex: 0,
        packetCount: 1,
      })
    ).toEqual({ visible: false, normalizedT: 1 });

    // Saved individual node/flow settings remain intact when toggling Global mode Individual <-> Once
    store.updateNode(n1.id, { animationLoop: 'once' }, true);
    store.updateNode(n2.id, { animationLoop: 'repeat' }, true);
    store.setLoopPlayback(false); // Global Once forces everything once WITHOUT altering saved node/flow settings
    expect(useWorkspaceStore.getState().getActiveScene().globalAnimationMode).toBe('once');
    expect(useWorkspaceStore.getState().getActiveScene().globalPlayOnce).toBe(true);
    expect(resolveNodeAnimClock('repeat', 1.2, 9.0, 6, false)).toBe(6);
    expect(useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === n1.id)?.animationLoop).toBe('once');
    expect(useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === n2.id)?.animationLoop).toBe('repeat');

    store.setLoopPlayback(true); // Switching back to Individual restores saved per-component behaviors
    expect(useWorkspaceStore.getState().getActiveScene().globalAnimationMode).toBe('individual');
    expect(useWorkspaceStore.getState().getActiveScene().globalPlayOnce).toBe(false);
    expect(resolveNodeAnimClock('once', 1.2, 9.0, 6, true)).toBe(6);
    expect(resolveNodeAnimClock('repeat', 1.2, 9.0, 6, true)).toBe(9.0);

    // Renaming path on canvas syncs Timeline/request.name & request.payloadLabel cleanly
    store.renamePathTitle(conn.id, 'Email Verify');
    let syncedConn = useWorkspaceStore.getState().getActiveScene().connections[0];
    expect(syncedConn.titleSettings?.text).toBe('Email Verify');
    expect(syncedConn.request.name).toBe('Email Verify');
    expect(syncedConn.request.payloadLabel).toBe('Email Verify');

    store.renamePathTitle(conn.id, 'Dashboard Route');
    syncedConn = useWorkspaceStore.getState().getActiveScene().connections[0];
    expect(syncedConn.titleSettings?.text).toBe('Dashboard Route');
    expect(syncedConn.request.name).toBe('Dashboard Route');

    // Temporary Stop Markers pause right at marker timestamp and resume cleanly when play() is pressed again
    store.setTimelineDuration(8);
    store.addStopMarker(2.2);
    expect(useWorkspaceStore.getState().getActiveScene().stopMarkers).toEqual([2.2]);
    store.setSpeedMultiplier(1);
    store.setCurrentTime(2.15);
    store.play();
    store.advanceTime(0.1);
    expect(useWorkspaceStore.getState().playbackState).toBe('paused');
    expect(useWorkspaceStore.getState().currentTime).toBeCloseTo(2.2, 4);
    store.play();
    store.advanceTime(0.1);
    expect(useWorkspaceStore.getState().playbackState).toBe('playing');
    expect(useWorkspaceStore.getState().currentTime).toBeCloseTo(2.3, 4);
    store.removeStopMarker(2.2);
    expect(useWorkspaceStore.getState().getActiveScene().stopMarkers).toEqual([]);
  });

  it('2D CONVERTER & 2D TEXT TOOL (Shift+T): converts 3D flow <-> 2D planar while preserving elevations/rotations and syncs text_2d nodes', () => {
    const store = useWorkspaceStore.getState();
    const srv = store.addNode('server', [-2, 1.8, -1]);
    store.updateNode(srv.id, { rotation: [0.25, 0.5, -0.15] }, true);
    const db = store.addNode('postgresql', [3, 0.9, 2]);
    store.startConnecting(srv.id, 'east');
    const conn = store.completeConnection(db.id, 'west')!;
    store.updateConnection(conn.id, { pathHeight: 1.4 });

    const note2d = store.place2DTextNode([1.2, 0.6, -2.1], { initialText: '2D Label', startEditing: false });
    expect(note2d.type).toBe('text_2d');
    store.renameNode(note2d.id, 'Updated 2D Note');
    const renamed = useWorkspaceStore.getState().getActiveScene().nodes.find((n) => n.id === note2d.id)!;
    expect(renamed.config.kind === 'custom' && renamed.config.textContent).toBe('Updated 2D Note');

    // Convert 3D -> 2D
    store.convertSceneTo2D();
    let sc = useWorkspaceStore.getState().getActiveScene();
    expect(sc.dimension).toBe('2d');
    expect(sc.saved3DLayout).toBeDefined();
    const flatSrv = sc.nodes.find((n) => n.id === srv.id)!;
    expect(flatSrv.position[1]).toBe(0);
    expect(flatSrv.rotation[0]).toBe(0);
    expect(flatSrv.rotation[2]).toBe(0);
    expect(sc.connections[0].pathHeight).toBe(0);

    // Move node horizontally in 2D, then convert back 2D -> 3D
    store.updateNode(srv.id, { position: [-4.5, 0, 1.5] }, true);
    store.convertSceneTo3D();
    sc = useWorkspaceStore.getState().getActiveScene();
    expect(sc.dimension).toBe('3d');
    expect(sc.saved3DLayout).toBeUndefined();
    const restoredSrv = sc.nodes.find((n) => n.id === srv.id)!;
    expect(restoredSrv.position).toEqual([-4.5, 1.8, 1.5]);
    expect(restoredSrv.rotation[0]).toBeCloseTo(0.25, 4);
    expect(restoredSrv.rotation[2]).toBeCloseTo(-0.15, 4);
    expect(sc.connections[0].pathHeight).toBeCloseTo(1.4, 4);
  });

  it('TIMELINE LAYER REORDER, STAIRCASE FLOW & DESIGN SYSTEM TEMPLATES: reorders tracks with undo, cascades flows, and validates all 6 templates', () => {
    const store = useWorkspaceStore.getState();
    const a = store.addNode('user_group', [-4, 0, 0]);
    const b = store.addNode('api_gateway', [0, 0, 0]);
    const c = store.addNode('postgresql', [4, 0, 0]);
    store.startConnecting(a.id, 'east');
    const conn1 = store.completeConnection(b.id, 'west')!;
    store.updateConnection(conn1.id, { bidirectional: false });
    store.startConnecting(b.id, 'east');
    const conn2 = store.completeConnection(c.id, 'west')!;
    store.updateConnection(conn2.id, { bidirectional: false });

    const beforeRefs = getOrderedSceneTrackRefs(useWorkspaceStore.getState().getActiveScene());
    expect(beforeRefs.map((r) => r.connId)).toEqual([conn1.id, conn2.id]);

    // Drag/reorder track 2 before track 1 -> persisted & undoable
    store.reorderTimelineTracks(beforeRefs[1].key, beforeRefs[0].key, 'before');
    let afterRefs = getOrderedSceneTrackRefs(useWorkspaceStore.getState().getActiveScene());
    expect(afterRefs.map((r) => r.connId)).toEqual([conn2.id, conn1.id]);

    store.undo();
    afterRefs = getOrderedSceneTrackRefs(useWorkspaceStore.getState().getActiveScene());
    expect(afterRefs.map((r) => r.connId)).toEqual([conn1.id, conn2.id]);

    store.redo();
    afterRefs = getOrderedSceneTrackRefs(useWorkspaceStore.getState().getActiveScene());
    expect(afterRefs.map((r) => r.connId)).toEqual([conn2.id, conn1.id]);

    // Staircase flow cascades delays monotonically following ordered timeline tracks
    store.applyTimelinePattern('staircase');
    afterRefs = getOrderedSceneTrackRefs(useWorkspaceStore.getState().getActiveScene());
    expect(afterRefs[0].flow.delay).toBe(0);
    expect(afterRefs[1].flow.delay).toBeGreaterThan(afterRefs[0].flow.delay);

    // Parallel broadcast sets all track delays to 0
    store.applyTimelinePattern('parallel');
    afterRefs = getOrderedSceneTrackRefs(useWorkspaceStore.getState().getActiveScene());
    expect(afterRefs.every((r) => r.flow.delay === 0)).toBe(true);

    // Waterfall chains strictly end-to-end without overlap
    store.applyTimelinePattern('waterfall');
    afterRefs = getOrderedSceneTrackRefs(useWorkspaceStore.getState().getActiveScene());
    expect(afterRefs[1].flow.delay).toBeCloseTo(getEffectiveFlowDuration(afterRefs[0].flow), 1);

    // All 6 Design System Starters load cleanly with valid schemas, ports & 2D conversion round-trips
    expect(DESIGN_SYSTEM_TEMPLATES.length).toBeGreaterThanOrEqual(6);
    for (const tpl of DESIGN_SYSTEM_TEMPLATES) {
      store.loadDesignTemplate(tpl.id, true);
      const sc = useWorkspaceStore.getState().getActiveScene();
      expect(sc.nodes.length).toBeGreaterThanOrEqual(5);
      expect(sc.connections.length).toBeGreaterThanOrEqual(5);
      for (const n of sc.nodes) {
        expect(COMPONENT_SCHEMAS[n.type]).toBeDefined();
      }
      for (const conn of sc.connections) {
        const src = sc.nodes.find((n) => n.id === conn.sourceId);
        const dst = sc.nodes.find((n) => n.id === conn.targetId);
        expect(src?.ports.some((p) => p.id === conn.sourcePortId)).toBe(true);
        expect(dst?.ports.some((p) => p.id === conn.targetPortId)).toBe(true);
      }
      store.convertSceneTo2D();
      expect(useWorkspaceStore.getState().getActiveScene().dimension).toBe('2d');
      store.convertSceneTo3D();
      expect(useWorkspaceStore.getState().getActiveScene().dimension).toBe('3d');
    }
  });

  it('supports magnetic candidate port snapping & dragging source/target arrow endpoints with undo/redo', () => {
    const store = useWorkspaceStore.getState();
    const nodeA = store.addNode('server', [-4, 0, 0]);
    const nodeB = store.addNode('api_gateway', [0, 0, 0]);
    const nodeC = store.addNode('postgresql', [4, 0, 0]);

    const portCWest = getPortWorldPosition(nodeC, 'west');
    const snapNearC = findNearestCandidatePort(
      useWorkspaceStore.getState().getActiveScene().nodes,
      { x: portCWest.x + 0.15, y: 0.4, z: portCWest.z - 0.1 },
      nodeA.id,
      0.95,
      { planarXZ: true }
    );
    expect(snapNearC?.nodeId).toBe(nodeC.id);
    expect(snapNearC?.portId).toBe('west');

    const missFar = findNearestCandidatePort(
      useWorkspaceStore.getState().getActiveScene().nodes,
      { x: 50, y: 0, z: 50 },
      nodeA.id,
      0.95,
      { planarXZ: true }
    );
    expect(missFar).toBeNull();

    // Connect A (east) -> B (west)
    store.startConnecting(nodeA.id, 'east');
    const conn = store.completeConnection(nodeB.id, 'west');
    expect(conn).not.toBeNull();

    // Drag Target arrowhead from B to C (west)
    store.startReconnectingEndpoint(conn!.id, 'target');
    expect(useWorkspaceStore.getState().reconnectingEndpoint).toEqual({
      connectionId: conn!.id,
      endpoint: 'target',
      fixedNodeId: nodeA.id,
      fixedPortId: 'east',
    });
    expect(store.completeReconnectingEndpoint(nodeC.id, 'west')).toBe(true);
    let updated = useWorkspaceStore
      .getState()
      .getActiveScene()
      .connections.find((c) => c.id === conn!.id)!;
    expect(updated.sourceId).toBe(nodeA.id);
    expect(updated.targetId).toBe(nodeC.id);
    expect(updated.targetPortId).toBe('west');
    expect(updated.label).toBe(`${nodeA.name} → ${nodeC.name}`);

    // Prevent self-loop when dragging Source endpoint onto C (same fixed node)
    store.startReconnectingEndpoint(conn!.id, 'source');
    expect(store.completeReconnectingEndpoint(nodeC.id, 'east')).toBe(false);
    expect(useWorkspaceStore.getState().reconnectingEndpoint).toBeNull();

    // Drag Source endpoint cleanly onto B (north)
    store.startReconnectingEndpoint(conn!.id, 'source');
    expect(store.completeReconnectingEndpoint(nodeB.id, 'north')).toBe(true);
    updated = useWorkspaceStore
      .getState()
      .getActiveScene()
      .connections.find((c) => c.id === conn!.id)!;
    expect(updated.sourceId).toBe(nodeB.id);
    expect(updated.sourcePortId).toBe('north');
    expect(updated.targetId).toBe(nodeC.id);
    expect(updated.label).toBe(`${nodeB.name} → ${nodeC.name}`);

    // Undo restores A -> C, second Undo restores A -> B, Redo restores A -> C
    store.undo();
    updated = useWorkspaceStore
      .getState()
      .getActiveScene()
      .connections.find((c) => c.id === conn!.id)!;
    expect(updated.sourceId).toBe(nodeA.id);
    expect(updated.sourcePortId).toBe('east');
    expect(updated.targetId).toBe(nodeC.id);

    store.undo();
    updated = useWorkspaceStore
      .getState()
      .getActiveScene()
      .connections.find((c) => c.id === conn!.id)!;
    expect(updated.sourceId).toBe(nodeA.id);
    expect(updated.targetId).toBe(nodeB.id);
    expect(updated.targetPortId).toBe('west');

    store.redo();
    updated = useWorkspaceStore
      .getState()
      .getActiveScene()
      .connections.find((c) => c.id === conn!.id)!;
    expect(updated.targetId).toBe(nodeC.id);

    // Rewiring a titled connection preserves its " (Title)" suffix for Layers sync
    store.renamePathTitle(conn!.id, 'DB Route');
    store.startReconnectingEndpoint(conn!.id, 'source');
    expect(store.completeReconnectingEndpoint(nodeB.id, 'north')).toBe(true);
    const updatedTitled = useWorkspaceStore
      .getState()
      .getActiveScene()
      .connections.find((c) => c.id === conn!.id)!;
    expect(updatedTitled.label).toBe(`${nodeB.name} → ${nodeC.name} (DB Route)`);
  });
});
