import * as THREE from 'three';
import type { ParkWorld } from './parkWorld';

export interface CampfireAndPondExtrasRig {
  group: THREE.Group;
  campfirePos: THREE.Vector3;
  poolRingPos: THREE.Vector3;
  isCampfireLit: () => boolean;
  setCampfireLit: (lit: boolean) => void;
  toggleCampfire: () => boolean;
  getCampfireHitbox: () => THREE.Object3D;
  update: (delta: number, elapsed: number) => void;
}

interface Ember {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
}

function buildPondPoolRing(park: ParkWorld): { group: THREE.Group; basePos: THREE.Vector3 } {
  const group = new THREE.Group();
  const basePos = new THREE.Vector3(6.3, park.waterLevel + 0.08, -2.5);

  // Cute striped pastel mint & cream floatie ring!
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const stripes = 8;
  const sw = canvas.width / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#7ae0cf' : '#fffaf0';
    ctx.fillRect(i * sw, 0, sw, canvas.height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;

  const ringMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.36,
    metalness: 0.04,
  });

  const torus = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.16, 14, 28), ringMat);
  torus.rotation.x = Math.PI / 2;
  torus.castShadow = true;
  torus.receiveShadow = true;
  group.add(torus);

  group.position.copy(basePos);
  return { group, basePos };
}

export function createCampfireAndPondExtras(park: ParkWorld): CampfireAndPondExtrasRig {
  const group = new THREE.Group();

  // --- 1. Cozy Campfire in the Shady Grove clearing ---
  const fireGroup = new THREE.Group();
  const cx = -1.1;
  const cz = -5.6;
  const cy = park.getTerrainHeight(cx, cz);
  const campfirePos = new THREE.Vector3(cx, cy, cz);
  fireGroup.position.copy(campfirePos);

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x9b9891,
    roughness: 0.92,
    flatShading: true,
  });
  const logMat = new THREE.MeshStandardMaterial({ color: 0x7e5335, roughness: 0.92 });
  const ashMat = new THREE.MeshStandardMaterial({ color: 0x4b433d, roughness: 0.96 });

  const ashBed = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 0.08, 14), ashMat);
  ashBed.position.y = 0.04;
  ashBed.receiveShadow = true;
  fireGroup.add(ashBed);

  // Ring of cozy stones
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.21, 0), stoneMat);
    stone.scale.set(1.1, 0.72, 0.95);
    stone.position.set(Math.cos(a) * 0.74, 0.12, Math.sin(a) * 0.74);
    stone.rotation.set(i * 0.4, a, i * 0.3);
    stone.castShadow = true;
    stone.receiveShadow = true;
    fireGroup.add(stone);
  }

  // Crossed wooden logs
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35;
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.95, 8), logMat);
    log.position.set(Math.cos(a) * 0.16, 0.24, Math.sin(a) * 0.16);
    log.rotation.set(Math.sin(a) * 0.85, a, Math.cos(a) * 0.85);
    log.castShadow = true;
    fireGroup.add(log);
  }

  // Stylized warm multi-layer flames
  const flameGroup = new THREE.Group();
  flameGroup.position.y = 0.28;
  const outerFlameMat = new THREE.MeshBasicMaterial({ color: 0xff7b36 });
  const midFlameMat = new THREE.MeshBasicMaterial({ color: 0xffb33f });
  const coreFlameMat = new THREE.MeshBasicMaterial({ color: 0xfff099 });

  const outerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.82, 7), outerFlameMat);
  outerFlame.position.y = 0.36;
  flameGroup.add(outerFlame);

  const midFlame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.62, 7), midFlameMat);
  midFlame.position.set(0.05, 0.28, -0.04);
  flameGroup.add(midFlame);

  const coreFlame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.38, 6), coreFlameMat);
  coreFlame.position.y = 0.18;
  flameGroup.add(coreFlame);

  // Warm flickering campfire light pool
  const fireLight = new THREE.PointLight(0xff9b42, 0, 14, 1.4);
  fireLight.position.y = 0.95;
  flameGroup.add(fireLight);

  fireGroup.add(flameGroup);

  // Rising glowing embers
  const embers: Ember[] = [];
  const emberGeo = new THREE.SphereGeometry(0.036, 6, 5);
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
  for (let i = 0; i < 12; i++) {
    const mesh = new THREE.Mesh(emberGeo, emberMat);
    mesh.visible = false;
    fireGroup.add(mesh);
    embers.push({
      mesh,
      age: Math.random() * 1.4,
      maxAge: 1.1 + Math.random() * 0.8,
      vx: (Math.random() - 0.5) * 0.35,
      vy: 0.9 + Math.random() * 0.6,
      vz: (Math.random() - 0.5) * 0.35,
    });
  }

  // Click hitbox so users can click directly on the campfire to toggle it!
  const hitbox = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.9, 1.2, 12),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitbox.position.y = 0.6;
  hitbox.userData.isCampfire = true;
  fireGroup.add(hitbox);

  group.add(fireGroup);
  park.obstacles.push({ x: cx, z: cz, radius: 1.05 });

  let lit = false;
  flameGroup.visible = false;

  // --- 2. Floating Pastel Pool Ring on the Lilypad Pond ---
  const poolRing = buildPondPoolRing(park);
  group.add(poolRing.group);

  const setLit = (next: boolean) => {
    lit = next;
    flameGroup.visible = lit;
    if (!lit) {
      fireLight.intensity = 0;
      for (const e of embers) e.mesh.visible = false;
    }
  };

  return {
    group,
    campfirePos,
    poolRingPos: poolRing.group.position,
    isCampfireLit: () => lit,
    setCampfireLit: setLit,
    toggleCampfire() {
      setLit(!lit);
      return lit;
    },
    getCampfireHitbox: () => hitbox,
    update(delta: number, elapsed: number) {
      // Gentle float & drift for the Pond Pool Ring
      poolRing.group.position.x = poolRing.basePos.x + Math.sin(elapsed * 0.55) * 0.32;
      poolRing.group.position.z = poolRing.basePos.z + Math.cos(elapsed * 0.45) * 0.25;
      poolRing.group.position.y =
        poolRing.basePos.y + Math.sin(elapsed * 1.9 + 0.5) * 0.025;
      poolRing.group.rotation.y = elapsed * 0.28;
      poolRing.group.rotation.z = Math.sin(elapsed * 1.6) * 0.07;

      if (!lit) return;

      // Lively cozy flame flicker
      const flick1 = 0.88 + 0.16 * Math.sin(elapsed * 11.5);
      const flick2 = 0.9 + 0.14 * Math.cos(elapsed * 15.2);
      outerFlame.scale.set(0.95 + 0.08 * flick2, flick1, 0.95 + 0.08 * flick1);
      midFlame.scale.set(flick2, 0.92 + 0.18 * flick2, flick1);
      coreFlame.scale.setScalar(0.9 + 0.15 * flick1);
      fireLight.intensity = 10.5 * (0.86 + 0.14 * Math.sin(elapsed * 9.3));

      for (const e of embers) {
        e.age += delta;
        if (e.age >= e.maxAge) {
          e.age = 0;
          e.mesh.position.set(
            (Math.random() - 0.5) * 0.35,
            0.35,
            (Math.random() - 0.5) * 0.35,
          );
        }
        e.mesh.visible = true;
        e.mesh.position.x += (e.vx + Math.sin(elapsed * 4 + e.maxAge * 10) * 0.18) * delta;
        e.mesh.position.y += e.vy * delta;
        e.mesh.position.z += e.vz * delta;
        const t = e.age / e.maxAge;
        e.mesh.scale.setScalar(Math.max(0.05, 1 - t));
      }
    },
  };
}
