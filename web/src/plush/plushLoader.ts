import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ParkWorld } from '../scene/parkWorld';
import type { SlideDef } from '../scene/slides';
import type { WeatherKind } from '../scene/weather';
import type { ParticleSystem } from '../interaction/particles';
import type { ToySystem } from '../interaction/toys';
import type { FriendshipStore } from './friendship';
import { createPlaceholderBuddy } from './placeholders';
import { PLUSH_ROSTER } from './plushRegistry';
import {
  PlushAgent,
  type CampfireInfo,
  type PlayerMoveInput,
  type PlushActivityCallbacks,
} from './plushAgent';
import { buildPlushAnimRig } from './signatureMoves';

export interface PlushCollectionRig {
  group: THREE.Group;
  agents: PlushAgent[];
  readyPromise: Promise<void>;
  getAgentById: (id: string) => PlushAgent | undefined;
  update: (
    delta: number,
    elapsed: number,
    toySystem: ToySystem,
    weather: WeatherKind,
    controlledId: string | null,
    playerInput?: PlayerMoveInput,
    callbacks?: PlushActivityCallbacks,
    campfire?: CampfireInfo,
    slides?: SlideDef[],
  ) => void;
}

function tagPlushMeshes(obj: THREE.Object3D, plushId: string): void {
  obj.traverse((child) => {
    child.userData.plushId = plushId;
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

export function resolvePublicAssetUrl(relativeOrAbsolute: string): string {
  if (/^https?:\/\//.test(relativeOrAbsolute)) return relativeOrAbsolute;
  const base = import.meta.env.BASE_URL || './';
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  const cleanPath = relativeOrAbsolute.replace(/^\/+/, '');
  return `${cleanBase}${cleanPath}`;
}

export function createPlushCollection(
  park: ParkWorld,
  particles: ParticleSystem,
  friendship: FriendshipStore,
  onProgress?: (loaded: number, total: number) => void,
): PlushCollectionRig {
  const group = new THREE.Group();
  const loader = new GLTFLoader();
  const agents: PlushAgent[] = [];

  const modelsToLoad = PLUSH_ROSTER.filter((e) => Boolean(e.modelUrl)).length;
  let modelsLoaded = 0;
  const loadPromises: Promise<void>[] = [];

  const markLoaded = () => {
    modelsLoaded += 1;
    onProgress?.(modelsLoaded, Math.max(1, modelsToLoad));
  };

  if (modelsToLoad === 0) {
    onProgress?.(1, 1);
  }

  PLUSH_ROSTER.forEach((entry, idx) => {
    const root = new THREE.Group();
    root.name = `plush-${entry.id}`;
    root.userData.plushId = entry.id;

    const y = park.getTerrainHeight(entry.x, entry.z);
    root.position.set(entry.x, y, entry.z);
    root.rotation.y = entry.rotY;
    root.scale.setScalar(entry.scale);

    const modelHolder = new THREE.Group();
    modelHolder.userData.plushId = entry.id;
    root.add(modelHolder);

    const hitMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.55, 0.72, 4, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitMesh.position.y = 0.78;
    hitMesh.userData.plushId = entry.id;
    hitMesh.userData.isHitbox = true;
    root.add(hitMesh);

    group.add(root);

    const agent = new PlushAgent(entry, root, modelHolder, park, particles, idx);
    // Restore saved dress-up accessory from localStorage
    const saved = friendship.get(entry.id, entry.defaultNote);
    if (saved.outfit !== 'none') {
      agent.setAccessory(saved.outfit, false);
    }
    agents.push(agent);

    if (entry.modelUrl) {
      const url = resolvePublicAssetUrl(entry.modelUrl);
      const promise = new Promise<void>((resolve) => {
        loader.load(
          url,
          (gltf) => {
            tagPlushMeshes(gltf.scene, entry.id);
            modelHolder.add(gltf.scene);
            agent.attachAnimRig(buildPlushAnimRig(entry.id, gltf.scene));
            markLoaded();
            resolve();
          },
          undefined,
          (err) => {
            console.warn(`Could not load ${url}, falling back to placeholder:`, err);
            const fallback = createPlaceholderBuddy({
              name: entry.id,
              bodyColor: 0x638da5,
              bellyColor: 0xe6d9bf,
              cheekColor: 0xf07167,
              earStyle: 'pointy',
            });
            tagPlushMeshes(fallback, entry.id);
            modelHolder.add(fallback);
            markLoaded();
            resolve();
          },
        );
      });
      loadPromises.push(promise);
    } else {
      const style = entry.placeholderStyle ?? {
        bodyColor: 0xfad961,
        bellyColor: 0xfff3be,
        cheekColor: 0xf07167,
        earStyle: 'pointy' as const,
      };
      const buddy = createPlaceholderBuddy({
        name: entry.id,
        ...style,
      });
      tagPlushMeshes(buddy, entry.id);
      modelHolder.add(buddy);
    }
  });

  const readyPromise = Promise.all(loadPromises).then(() => undefined);

  return {
    group,
    agents,
    readyPromise,
    getAgentById(id: string) {
      return agents.find((a) => a.entry.id === id);
    },
    update(delta, elapsed, toySystem, weather, controlledId, playerInput, callbacks, campfire, slides) {
      for (const agent of agents) {
        const input = agent.entry.id === controlledId ? playerInput : undefined;
        agent.update(delta, elapsed, agents, toySystem, weather, input, callbacks, campfire, slides);
      }
    },
  };
}
