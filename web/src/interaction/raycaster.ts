import * as THREE from 'three';
import type { PlushAgent } from '../plush/plushAgent';
import type { ParkWorld } from '../scene/parkWorld';

export type ParkToolMode = 'interact' | 'ball' | 'berry' | 'music' | 'bubbles';
export type GroundToolMode = Exclude<ParkToolMode, 'interact'>;

export interface RaycasterCallbacks {
  onClickPlush: (agent: PlushAgent) => void;
  onClickEmpty: () => void;
  onUseToolAtGround: (tool: GroundToolMode, groundPoint: THREE.Vector3) => void;
}

export interface PlushInteractionRig {
  group: THREE.Group;
  setSelected: (agent: PlushAgent | null) => void;
  setToolMode: (mode: ParkToolMode) => void;
  setIndicatorsHidden: (hidden: boolean) => void;
  update: (elapsed: number) => void;
}

const TOOL_AIM_COLORS: Record<GroundToolMode, number> = {
  ball: 0xe95f55,
  berry: 0x4ea3ff,
  music: 0xf4b64c,
  bubbles: 0x73d8e8,
};

export function createPlushInteraction(
  domElement: HTMLElement,
  camera: THREE.Camera,
  agents: PlushAgent[],
  park: ParkWorld,
  callbacks: RaycasterCallbacks,
): PlushInteractionRig {
  const group = new THREE.Group();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  let hoveredAgent: PlushAgent | null = null;
  let selectedAgent: PlushAgent | null = null;
  let toolMode: ParkToolMode = 'interact';
  let indicatorsHidden = false;
  let aimPoint: THREE.Vector3 | null = null;

  const ringGeo = new THREE.RingGeometry(0.62, 0.78, 36);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffb36b,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const indicatorRing = new THREE.Mesh(ringGeo, ringMat);
  indicatorRing.visible = false;
  group.add(indicatorRing);

  const aimRingGeo = new THREE.RingGeometry(0.38, 0.52, 32);
  aimRingGeo.rotateX(-Math.PI / 2);
  const aimRingMat = new THREE.MeshBasicMaterial({
    color: 0xe95f55,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const aimRing = new THREE.Mesh(aimRingGeo, aimRingMat);
  aimRing.visible = false;
  group.add(aimRing);

  const groundMesh = park.group.getObjectByName('park-ground');

  const agentById = new Map<string, PlushAgent>();
  for (const a of agents) {
    agentById.set(a.entry.id, a);
  }

  function updatePointer(clientX: number, clientY: number): void {
    const rect = domElement.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
  }

  function pickPlush(clientX: number, clientY: number): PlushAgent | null {
    updatePointer(clientX, clientY);
    const roots = agents.map((a) => a.root);
    const hits = raycaster.intersectObjects(roots, true);
    for (const hit of hits) {
      const id = hit.object.userData?.plushId as string | undefined;
      if (id && agentById.has(id)) {
        return agentById.get(id)!;
      }
    }
    return null;
  }

  function pickWalkableGround(clientX: number, clientY: number): THREE.Vector3 | null {
    if (!groundMesh) return null;
    updatePointer(clientX, clientY);
    const hits = raycaster.intersectObject(groundMesh, false);
    if (hits.length === 0) return null;
    const pt = hits[0].point;
    if (Math.hypot(pt.x, pt.z) > park.walkableRadius - 0.5) return null;
    if (park.isInsidePond(pt.x, pt.z, 0.3)) return null;
    return pt.clone();
  }

  let downX = 0;
  let downY = 0;
  let isPointerDown = false;

  domElement.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    isPointerDown = true;
    downX = e.clientX;
    downY = e.clientY;
  });

  domElement.addEventListener('pointermove', (e) => {
    if (isPointerDown) return;
    if (indicatorsHidden) {
      hoveredAgent = null;
      aimPoint = null;
      domElement.style.cursor = 'grab';
      return;
    }

    if (toolMode !== 'interact') {
      hoveredAgent = null;
      aimPoint = pickWalkableGround(e.clientX, e.clientY);
      domElement.style.cursor = aimPoint ? 'crosshair' : 'grab';
    } else {
      aimPoint = null;
      hoveredAgent = pickPlush(e.clientX, e.clientY);
      domElement.style.cursor = hoveredAgent ? 'pointer' : 'grab';
    }
  });

  domElement.addEventListener('pointerup', (e) => {
    if (e.button !== 0 || !isPointerDown) return;
    isPointerDown = false;

    const dragDist = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (dragDist > 6 || indicatorsHidden) return;

    if (toolMode !== 'interact') {
      const pt = pickWalkableGround(e.clientX, e.clientY);
      if (pt) {
        callbacks.onUseToolAtGround(toolMode, pt);
      }
      return;
    }

    const hitAgent = pickPlush(e.clientX, e.clientY);
    if (hitAgent) {
      callbacks.onClickPlush(hitAgent);
    } else {
      callbacks.onClickEmpty();
    }
  });

  return {
    group,
    setSelected(agent: PlushAgent | null) {
      selectedAgent = agent;
    },
    setToolMode(mode: ParkToolMode) {
      toolMode = mode;
      if (mode === 'interact') {
        aimPoint = null;
        aimRing.visible = false;
      }
    },
    setIndicatorsHidden(hidden: boolean) {
      indicatorsHidden = hidden;
      if (hidden) {
        indicatorRing.visible = false;
        aimRing.visible = false;
      }
    },
    update(elapsed: number) {
      if (indicatorsHidden) {
        indicatorRing.visible = false;
        aimRing.visible = false;
        return;
      }

      if (toolMode !== 'interact' && aimPoint) {
        aimRing.visible = true;
        aimRing.position.set(aimPoint.x, aimPoint.y + 0.06, aimPoint.z);
        const pulse = 1 + Math.sin(elapsed * 5.2) * 0.08;
        aimRing.scale.setScalar(pulse);
        aimRingMat.color.setHex(TOOL_AIM_COLORS[toolMode]);
      } else {
        aimRing.visible = false;
      }

      const target = selectedAgent ?? hoveredAgent;
      if (!target) {
        indicatorRing.visible = false;
        return;
      }
      indicatorRing.visible = true;
      const pos = target.root.position;
      const groundY = park.getTerrainHeight(pos.x, pos.z) + 0.055;
      indicatorRing.position.set(pos.x, groundY, pos.z);

      const isSelected = target === selectedAgent;
      const pulse = 1 + Math.sin(elapsed * (isSelected ? 4.2 : 3.0)) * 0.06;
      indicatorRing.scale.setScalar(pulse * target.baseScale);
      ringMat.color.setHex(isSelected ? 0xf27d5e : 0xffd27a);
      ringMat.opacity = isSelected ? 0.85 : 0.55;
    },
  };
}
