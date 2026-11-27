import * as THREE from 'three';
import type { ParkWorld } from './parkWorld';
import type { ParticleSystem } from '../interaction/particles';

export type DecorKind = 'tent' | 'mushrooms' | 'pillow' | 'lantern' | 'flowers';

export interface DecorCatalogItem {
  id: DecorKind;
  label: string;
  icon: string;
}

export const DECOR_CATALOG: DecorCatalogItem[] = [
  { id: 'tent', label: 'Plush Tent', icon: '⛺' },
  { id: 'mushrooms', label: 'Mushrooms', icon: '🍄' },
  { id: 'pillow', label: 'Floor Pillow', icon: '🛋️' },
  { id: 'lantern', label: 'Fairy Lamp', icon: '🏮' },
  { id: 'flowers', label: 'Flower Patch', icon: '💐' },
];

interface SavedDecor {
  kind: DecorKind;
  x: number;
  z: number;
  rotY: number;
}

interface PlacedDecor {
  data: SavedDecor;
  mesh: THREE.Group;
  light?: THREE.PointLight;
}

export interface DecorationSystem {
  group: THREE.Group;
  getCount: () => number;
  place: (kind: DecorKind, groundPoint: THREE.Vector3) => void;
  undo: () => void;
  clearAll: () => void;
  update: (elapsed: number, nightFactor: number) => void;
}

const STORAGE_KEY = 'plush-park-decor-v1';
const MAX_DECOR = 16;

function buildDecorMesh(kind: DecorKind): { group: THREE.Group; light?: THREE.PointLight } {
  const g = new THREE.Group();

  if (kind === 'tent') {
    // Cozy pastel cream & coral mini A-frame plush tent!
    const canvasMat = new THREE.MeshStandardMaterial({ color: 0xfff3dd, roughness: 0.9 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xea7c66, roughness: 0.85 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x8f623e, roughness: 0.9 });

    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.32, 4), canvasMat);
    roof.position.y = 0.66;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    const door = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.88, 3), trimMat);
    door.position.set(0, 0.44, 0.56);
    door.scale.set(0.95, 1, 0.25);
    g.add(door);

    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 4), trimMat);
    flag.position.set(0.12, 1.46, 0);
    flag.rotation.z = -Math.PI / 2;
    g.add(flag);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.62, 6), poleMat);
    pole.position.y = 0.81;
    g.add(pole);
    return { group: g };
  }

  if (kind === 'mushrooms') {
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xfff5e0, roughness: 0.88 });
    const capColors = [0xf07878, 0xffa6c4, 0xf7b95c];
    const spotMat = new THREE.MeshStandardMaterial({ color: 0xfffdf8, roughness: 0.8 });

    const specs = [
      { x: 0, z: 0, s: 1.0 },
      { x: 0.34, z: 0.16, s: 0.68 },
      { x: -0.28, z: 0.22, s: 0.58 },
    ];
    specs.forEach((sp, i) => {
      const m = new THREE.Group();
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.34, 10), stemMat);
      stem.position.y = 0.17;
      stem.castShadow = true;
      m.add(stem);

      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.26, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        new THREE.MeshStandardMaterial({ color: capColors[i % capColors.length], roughness: 0.72 }),
      );
      cap.position.y = 0.3;
      cap.castShadow = true;
      m.add(cap);

      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + i;
        const spot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), spotMat);
        spot.position.set(Math.cos(a) * 0.16, 0.44, Math.sin(a) * 0.16);
        m.add(spot);
      }

      m.position.set(sp.x, 0, sp.z);
      m.scale.setScalar(sp.s);
      g.add(m);
    });
    return { group: g };
  }

  if (kind === 'pillow') {
    const mat = new THREE.MeshStandardMaterial({ color: 0xf4a4b8, roughness: 0.94 });
    const btnMat = new THREE.MeshStandardMaterial({ color: 0xfff5dc, roughness: 0.78 });
    const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), mat);
    cushion.scale.set(1.1, 0.36, 1.1);
    cushion.position.y = 0.18;
    cushion.castShadow = true;
    cushion.receiveShadow = true;
    g.add(cushion);

    const button = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 12), btnMat);
    button.position.y = 0.37;
    g.add(button);
    return { group: g };
  }

  if (kind === 'lantern') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6e523d, roughness: 0.85 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xfff6d2,
      emissive: 0xffcc6e,
      emissiveIntensity: 0.95,
      roughness: 0.3,
    });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.35, 8), woodMat);
    post.position.y = 0.67;
    post.castShadow = true;
    g.add(post);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.05), woodMat);
    arm.position.set(0.18, 1.32, 0);
    g.add(arm);

    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), glowMat);
    orb.position.set(0.34, 1.12, 0);
    g.add(orb);

    const light = new THREE.PointLight(0xffcb74, 2.5, 8, 1.5);
    light.position.set(0.34, 1.12, 0);
    g.add(light);
    return { group: g, light };
  }

  // Flowers patch
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x62be59, roughness: 0.85 });
  const colors = [0xffb4cc, 0xffe478, 0xd4c4ff, 0xfff8db];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const r = i === 0 ? 0 : 0.34 + (i % 2) * 0.14;
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;

    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), leafMat);
    leaf.scale.set(1.2, 0.45, 1.2);
    leaf.position.set(bx, 0.08, bz);
    g.add(leaf);

    const bloom = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.13, 0),
      new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.68 }),
    );
    bloom.position.set(bx, 0.22 + (i % 2) * 0.05, bz);
    bloom.castShadow = true;
    g.add(bloom);
  }
  return { group: g };
}

export function createDecorationSystem(
  park: ParkWorld,
  particles: ParticleSystem,
): DecorationSystem {
  const group = new THREE.Group();
  const placed: PlacedDecor[] = [];

  function save(): void {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(placed.map((p) => p.data)),
      );
    } catch {
      // Ignore storage errors
    }
  }

  function addEntry(data: SavedDecor, withEffect: boolean): void {
    if (placed.length >= MAX_DECOR) {
      const oldest = placed.shift();
      if (oldest) group.remove(oldest.mesh);
    }

    const built = buildDecorMesh(data.kind);
    const y = park.getTerrainHeight(data.x, data.z);
    built.group.position.set(data.x, y, data.z);
    built.group.rotation.y = data.rotY;
    group.add(built.group);

    placed.push({ data, mesh: built.group, light: built.light });
    if (withEffect) {
      particles.spawnSparkles(new THREE.Vector3(data.x, y + 0.5, data.z), 5);
    }
  }

  // Restore saved park decorations on startup
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const items = JSON.parse(raw) as SavedDecor[];
      if (Array.isArray(items)) {
        for (const item of items.slice(0, MAX_DECOR)) {
          addEntry(item, false);
        }
      }
    }
  } catch {
    // Ignore corrupted storage
  }

  return {
    group,
    getCount: () => placed.length,
    place(kind, groundPoint) {
      const data: SavedDecor = {
        kind,
        x: Number(groundPoint.x.toFixed(2)),
        z: Number(groundPoint.z.toFixed(2)),
        rotY: Math.random() * Math.PI * 2,
      };
      addEntry(data, true);
      save();
    },
    undo() {
      const last = placed.pop();
      if (!last) return;
      particles.spawnHopDust(last.mesh.position);
      group.remove(last.mesh);
      save();
    },
    clearAll() {
      while (placed.length > 0) {
        const p = placed.pop()!;
        group.remove(p.mesh);
      }
      save();
    },
    update(elapsed: number, nightFactor: number) {
      for (const p of placed) {
        if (p.light) {
          p.light.intensity = (1.2 + nightFactor * 5.2) * (0.94 + 0.06 * Math.sin(elapsed * 5));
        }
      }
    },
  };
}
