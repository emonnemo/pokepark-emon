import * as THREE from 'three';
import type { ParkWorld } from '../scene/parkWorld';
import type { ParticleSystem } from './particles';
import type { CozySoundRig } from '../audio/soundEffects';

interface HuntBerry {
  mesh: THREE.Group;
  position: THREE.Vector3;
  collected: boolean;
  phase: number;
}

export interface BerryHuntState {
  active: boolean;
  found: number;
  total: number;
  completed: boolean;
}

export interface BerryHuntRig {
  group: THREE.Group;
  getState: () => BerryHuntState;
  start: () => void;
  stop: () => void;
  update: (
    delta: number,
    elapsed: number,
    collectorPos: THREE.Vector3 | null,
    onCollect?: () => void,
    onComplete?: () => void,
  ) => void;
}

// 8 scenic hiding spots tucked around the park landmarks
const HUNT_SPOTS: Array<[number, number]> = [
  [-6.8, 4.6],   // Behind the Picnic Meadow
  [-3.8, 7.6],   // Near the front bench
  [3.4, 7.4],    // Right side of the park entrance
  [8.6, 1.4],    // Far side of the Lilypad Pond
  [4.8, -6.2],   // Behind the pond bench
  [-0.8, -8.8],  // Deep in the Shady Grove
  [-7.9, -4.4],  // Under the west berry trees
  [0.2, 1.2],    // Right along the central stepping stones
];

function createGoldenBerryMesh(): THREE.Group {
  const group = new THREE.Group();

  const berryMat = new THREE.MeshStandardMaterial({
    color: 0xffd75e,
    emissive: 0xffa826,
    emissiveIntensity: 0.45,
    roughness: 0.28,
    metalness: 0.15,
  });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x62cc5e, roughness: 0.65 });
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffe478,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), berryMat);
  body.position.y = 0.44;
  body.castShadow = true;
  group.add(body);

  for (const side of [-1, 1]) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), leafMat);
    leaf.scale.set(1.4, 0.32, 0.78);
    leaf.position.set(side * 0.12, 0.72, 0);
    leaf.rotation.z = -side * 0.35;
    group.add(leaf);
  }

  const halo = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.48, 24), ringMat);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.06;
  group.add(halo);

  return group;
}

export function createBerryHunt(
  park: ParkWorld,
  particles: ParticleSystem,
  sound: CozySoundRig,
): BerryHuntRig {
  const group = new THREE.Group();
  let active = false;
  let completed = false;
  let found = 0;
  let berries: HuntBerry[] = [];

  function clearMeshes(): void {
    for (const b of berries) {
      group.remove(b.mesh);
    }
    berries = [];
  }

  return {
    group,
    getState() {
      return {
        active,
        found,
        total: HUNT_SPOTS.length,
        completed,
      };
    },
    start() {
      clearMeshes();
      active = true;
      completed = false;
      found = 0;

      HUNT_SPOTS.forEach(([x, z], idx) => {
        const mesh = createGoldenBerryMesh();
        const y = park.getTerrainHeight(x, z);
        mesh.position.set(x, y, z);
        group.add(mesh);
        berries.push({
          mesh,
          position: new THREE.Vector3(x, y, z),
          collected: false,
          phase: idx * 0.85,
        });
      });
      sound.playMoodSwitch();
    },
    stop() {
      clearMeshes();
      active = false;
      completed = false;
      found = 0;
    },
    update(_delta, elapsed, collectorPos, onCollect, onComplete) {
      if (!active || completed) return;

      for (const b of berries) {
        if (b.collected) continue;

        // Gentle bob & spin so hidden berries catch the eye
        b.mesh.position.y = b.position.y + Math.sin(elapsed * 3.0 + b.phase) * 0.08;
        b.mesh.rotation.y = elapsed * 1.4 + b.phase;

        if (collectorPos) {
          const dist = Math.hypot(
            collectorPos.x - b.position.x,
            collectorPos.z - b.position.z,
          );
          if (dist < 1.15) {
            b.collected = true;
            group.remove(b.mesh);
            found += 1;
            const fxPos = b.position.clone().add(new THREE.Vector3(0, 0.55, 0));
            particles.spawnSparkles(fxPos, 7);
            particles.spawnHearts(fxPos, 3);
            sound.playHuntPickup(found);
            onCollect?.();

            if (found >= berries.length) {
              completed = true;
              sound.playHuntWin();
              particles.spawnHearts(collectorPos.clone().add(new THREE.Vector3(0, 1.5, 0)), 10);
              particles.spawnSparkles(collectorPos.clone().add(new THREE.Vector3(0, 1.3, 0)), 10);
              onComplete?.();
            }
          }
        }
      }
    },
  };
}
