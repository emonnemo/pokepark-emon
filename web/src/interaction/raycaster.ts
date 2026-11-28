import * as THREE from 'three';
import type { PlushAgent } from '../plush/plushAgent';
import type { ParkWorld } from '../scene/parkWorld';
import type { SlideId } from '../scene/slides';

export type ParkToolMode =
  | 'interact'
  | 'ball'
  | 'berry'
  | 'music'
  | 'bubbles'
  | 'cushion'
  | 'decor';
export type GroundToolMode = Exclude<ParkToolMode, 'interact'>;

export interface RaycasterCallbacks {
  onClickPlush: (agent: PlushAgent) => void;
  onStrokeHead: (agent: PlushAgent, rubDirX: number, fullReward: boolean) => void;
  onClickCampfire: () => void;
  onClickSlide: (slideId: SlideId) => void;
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
  cushion: 0xf27d63,
  decor: 0x6ec96b,
};

export function createPlushInteraction(
  domElement: HTMLElement,
  camera: THREE.Camera,
  agents: PlushAgent[],
  park: ParkWorld,
  campfireHitbox: THREE.Object3D,
  slideHitboxes: THREE.Object3D[],
  callbacks: RaycasterCallbacks,
): PlushInteractionRig {
  const group = new THREE.Group();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  let hoveredAgent: PlushAgent | null = null;
  let hoveredInteractiveProp = false;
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

  function pickInteractive(clientX: number, clientY: number): {
    agent: PlushAgent | null;
    campfire: boolean;
    slideId: SlideId | null;
  } {
    updatePointer(clientX, clientY);
    const targets: THREE.Object3D[] = [
      ...agents.map((a) => a.root),
      campfireHitbox,
      ...slideHitboxes,
    ];
    const hits = raycaster.intersectObjects(targets, true);
    for (const hit of hits) {
      if (hit.object.userData?.isCampfire) {
        return { agent: null, campfire: true, slideId: null };
      }
      const sId = hit.object.userData?.slideId as SlideId | undefined;
      if (sId) {
        return { agent: null, campfire: false, slideId: sId };
      }
      const id = hit.object.userData?.plushId as string | undefined;
      if (id && agentById.has(id)) {
        return { agent: agentById.get(id)!, campfire: false, slideId: null };
      }
    }
    return { agent: null, campfire: false, slideId: null };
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

  // Cursor-near-head gentle petting tracker
  const projHead = new THREE.Vector3();
  let lastMoveX = 0;
  let lastMoveY = 0;
  let hasLastMove = false;
  let headPetAgentId: string | null = null;
  let strokeAccumPx = 0;
  let rewardAccumPx = 0;
  let lastStrokeTime = 0;
  let lastRewardTime = 0;

  function findAgentNearHead(clientX: number, clientY: number): PlushAgent | null {
    const rect = domElement.getBoundingClientRect();
    let best: PlushAgent | null = null;
    let bestDist = Infinity;

    for (const agent of agents) {
      agent.getHeadCenterWorld(projHead);
      const camDist = camera.position.distanceTo(projHead);
      projHead.project(camera);
      // Ignore if behind camera
      if (projHead.z < -1 || projHead.z > 1) continue;

      const sx = rect.left + (projHead.x * 0.5 + 0.5) * rect.width;
      const sy = rect.top + (-projHead.y * 0.5 + 0.5) * rect.height;
      const distPx = Math.hypot(clientX - sx, clientY - sy);

      // Perspective-friendly head pet radius in screen pixels
      const headRadiusPx = THREE.MathUtils.clamp((640 / Math.max(2.5, camDist)) * agent.baseScale, 38, 125);
      if (distPx <= headRadiusPx && distPx < bestDist) {
        bestDist = distPx;
        best = agent;
      }
    }
    return best;
  }

  domElement.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    isPointerDown = true;
    downX = e.clientX;
    downY = e.clientY;
    domElement.classList.remove('petting-cursor');
  });

  domElement.addEventListener('pointerleave', () => {
    hasLastMove = false;
    headPetAgentId = null;
    strokeAccumPx = 0;
    rewardAccumPx = 0;
    domElement.classList.remove('petting-cursor');
  });

  domElement.addEventListener('pointermove', (e) => {
    if (isPointerDown) return;
    if (indicatorsHidden) {
      hoveredAgent = null;
      hoveredInteractiveProp = false;
      aimPoint = null;
      domElement.classList.remove('petting-cursor');
      domElement.style.cursor = 'grab';
      return;
    }

    if (toolMode !== 'interact') {
      hoveredAgent = null;
      hoveredInteractiveProp = false;
      aimPoint = pickWalkableGround(e.clientX, e.clientY);
      domElement.classList.remove('petting-cursor');
      domElement.style.cursor = aimPoint ? 'crosshair' : 'grab';
    } else {
      aimPoint = null;
      const picked = pickInteractive(e.clientX, e.clientY);
      const headAgent = findAgentNearHead(e.clientX, e.clientY);
      hoveredAgent = picked.agent ?? headAgent;
      hoveredInteractiveProp = picked.campfire || picked.slideId !== null;

      const dx = hasLastMove ? e.clientX - lastMoveX : 0;
      const dy = hasLastMove ? e.clientY - lastMoveY : 0;
      const movePx = Math.hypot(dx, dy);
      lastMoveX = e.clientX;
      lastMoveY = e.clientY;
      hasLastMove = true;

      if (headAgent) {
        domElement.classList.add('petting-cursor');
        domElement.style.cursor = '';

        if (headPetAgentId !== headAgent.entry.id) {
          headPetAgentId = headAgent.entry.id;
          strokeAccumPx = 0;
          rewardAccumPx = 0;
        }

        const stepPx = Math.min(movePx, 36);
        strokeAccumPx += stepPx;
        rewardAccumPx += stepPx;

        const now = performance.now();
        if (strokeAccumPx >= 24 && now - lastStrokeTime >= 115) {
          strokeAccumPx = 0;
          lastStrokeTime = now;
          const fullReward = rewardAccumPx >= 135 && now - lastRewardTime >= 750;
          if (fullReward) {
            rewardAccumPx = 0;
            lastRewardTime = now;
          }
          const rubDir = Math.abs(dx) > 1 ? Math.sign(dx) : Math.sin(now * 0.01);
          callbacks.onStrokeHead(headAgent, rubDir, fullReward);
        }
      } else {
        headPetAgentId = null;
        strokeAccumPx = 0;
        rewardAccumPx = 0;
        domElement.classList.remove('petting-cursor');
        domElement.style.cursor = hoveredAgent || hoveredInteractiveProp ? 'pointer' : 'grab';
      }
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

    const picked = pickInteractive(e.clientX, e.clientY);
    if (picked.campfire) {
      callbacks.onClickCampfire();
    } else if (picked.slideId) {
      callbacks.onClickSlide(picked.slideId);
    } else if (picked.agent) {
      callbacks.onClickPlush(picked.agent);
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
      const terrainY = park.getTerrainHeight(pos.x, pos.z);
      const surfaceY = park.isInsidePond(pos.x, pos.z, 0)
        ? Math.max(terrainY, park.waterLevel)
        : terrainY;
      indicatorRing.position.set(pos.x, surfaceY + 0.055, pos.z);

      const isSelected = target === selectedAgent;
      const pulse = 1 + Math.sin(elapsed * (isSelected ? 4.2 : 3.0)) * 0.06;
      indicatorRing.scale.setScalar(pulse * target.baseScale);
      ringMat.color.setHex(isSelected ? 0xf27d5e : 0xffd27a);
      ringMat.opacity = isSelected ? 0.85 : 0.55;
    },
  };
}
