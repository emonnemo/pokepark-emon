import * as THREE from 'three';
import type { ParkWorld } from './parkWorld';

export interface ParkPropsRig {
  group: THREE.Group;
  update: (elapsed: number, lampFactor?: number) => void;
}

function createWelcomeSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Warm wood plank background
  ctx.fillStyle = '#f5e4c3';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle wood grain lines
  ctx.strokeStyle = 'rgba(176, 134, 86, 0.16)';
  ctx.lineWidth = 4;
  for (let y = 18; y < 256; y += 26) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(256, y + ((y % 52) - 26) * 0.2, 512, y);
    ctx.stroke();
  }

  // Painted cozy border
  ctx.strokeStyle = '#c87e4b';
  ctx.lineWidth = 14;
  ctx.strokeRect(12, 12, 488, 232);

  // Cute mini Poké Ball emblem at top center
  const cx = 256;
  const cy = 62;
  ctx.beginPath();
  ctx.arc(cx, cy, 24, Math.PI, 0);
  ctx.fillStyle = '#eb6b5b';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI);
  ctx.fillStyle = '#fffdf8';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#4a3a2f';
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 24, cy);
  ctx.lineTo(cx + 24, cy);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#fffdf8';
  ctx.fill();
  ctx.stroke();

  // Title text
  ctx.fillStyle = '#4a3525';
  ctx.textAlign = 'center';
  ctx.font = '800 44px "Nunito", "SF Pro Rounded", sans-serif';
  ctx.fillText('Pokémon', 256, 146);
  ctx.fillStyle = '#c95c44';
  ctx.font = '800 40px "Nunito", "SF Pro Rounded", sans-serif';
  ctx.fillText('Plush Park', 256, 198);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createStylizedTree(
  scale: number,
  leafHue: 'lush' | 'sunny' | 'mint',
  berryColor?: number,
): { group: THREE.Group; crown: THREE.Group } {
  const group = new THREE.Group();

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x9b6b49,
    roughness: 0.92,
  });

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.36, 1.95, 10),
    trunkMat,
  );
  trunk.position.y = 0.92;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  // Small cozy root flare bumps
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const root = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), trunkMat);
    root.scale.set(1.2, 0.65, 0.9);
    root.position.set(Math.cos(a) * 0.24, 0.1, Math.sin(a) * 0.24);
    root.castShadow = true;
    group.add(root);
  }

  const palette =
    leafHue === 'sunny'
      ? [0x74c957, 0x86d663, 0x67ba4e]
      : leafHue === 'mint'
        ? [0x58b878, 0x6cc98a, 0x4ba66a]
        : [0x5ab552, 0x6ec661, 0x4ea349];

  const crown = new THREE.Group();
  crown.position.y = 2.05;

  const puffSpecs = [
    { x: 0, y: 0.72, z: 0, r: 1.12, c: 0 },
    { x: -0.78, y: 0.22, z: 0.38, r: 0.82, c: 1 },
    { x: 0.8, y: 0.28, z: 0.25, r: 0.84, c: 2 },
    { x: 0.15, y: 0.2, z: -0.78, r: 0.86, c: 1 },
    { x: -0.52, y: 0.35, z: -0.58, r: 0.74, c: 2 },
    { x: 0.38, y: 1.15, z: 0.2, r: 0.68, c: 1 },
  ];

  for (const p of puffSpecs) {
    const mat = new THREE.MeshStandardMaterial({
      color: palette[p.c],
      roughness: 0.86,
    });
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(p.r, 2), mat);
    puff.position.set(p.x, p.y, p.z);
    puff.scale.set(1.06, 0.92, 1.04);
    puff.castShadow = true;
    puff.receiveShadow = true;
    crown.add(puff);
  }

  // Optional plump glossy berries dotted around the canopy
  if (berryColor !== undefined) {
    const berryMat = new THREE.MeshStandardMaterial({
      color: berryColor,
      roughness: 0.42,
    });
    const berryGeo = new THREE.SphereGeometry(0.14, 10, 8);
    const berryAngles = [0.2, 1.3, 2.5, 3.6, 4.8, 5.7];
    berryAngles.forEach((a, i) => {
      const b = new THREE.Mesh(berryGeo, berryMat);
      const radius = 0.98 + (i % 2) * 0.2;
      const y = 0.12 + (i % 3) * 0.35;
      b.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
      b.castShadow = true;
      crown.add(b);
    });
  }

  group.add(crown);
  group.scale.setScalar(scale);
  return { group, crown };
}

function createBush(scale: number, flowerColor?: number): THREE.Group {
  const group = new THREE.Group();
  const mat1 = new THREE.MeshStandardMaterial({ color: 0x62bc59, roughness: 0.88 });
  const mat2 = new THREE.MeshStandardMaterial({ color: 0x74cc66, roughness: 0.88 });

  const puffs = [
    { x: 0, y: 0.36, z: 0, r: 0.54, m: mat1 },
    { x: -0.4, y: 0.26, z: 0.15, r: 0.38, m: mat2 },
    { x: 0.38, y: 0.28, z: -0.1, r: 0.4, m: mat2 },
    { x: 0.05, y: 0.3, z: -0.32, r: 0.36, m: mat1 },
  ];

  for (const p of puffs) {
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(p.r, 2), p.m);
    mesh.position.set(p.x, p.y, p.z);
    mesh.scale.set(1.08, 0.86, 1.04);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  if (flowerColor !== undefined) {
    const fMat = new THREE.MeshStandardMaterial({ color: flowerColor, roughness: 0.65 });
    const fGeo = new THREE.SphereGeometry(0.085, 8, 6);
    const spots = [
      [0.24, 0.64, 0.28],
      [-0.28, 0.56, 0.26],
      [0.44, 0.48, -0.05],
      [-0.1, 0.72, -0.18],
    ];
    for (const [fx, fy, fz] of spots) {
      const f = new THREE.Mesh(fGeo, fMat);
      f.position.set(fx, fy, fz);
      group.add(f);
    }
  }

  group.scale.setScalar(scale);
  return group;
}

function createParkBench(): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc98a55, roughness: 0.85 });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x4e5257,
    roughness: 0.55,
    metalness: 0.35,
  });

  // Seat planks
  for (let i = 0; i < 3; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.075, 0.18), woodMat);
    plank.position.set(0, 0.46, -0.19 + i * 0.19);
    plank.castShadow = true;
    plank.receiveShadow = true;
    group.add(plank);
  }

  // Backrest planks
  for (let i = 0; i < 2; i++) {
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.17, 0.065), woodMat);
    back.position.set(0, 0.76 + i * 0.21, -0.32 - i * 0.04);
    back.rotation.x = -0.18;
    back.castShadow = true;
    back.receiveShadow = true;
    group.add(back);
  }

  // Iron side frames & legs
  for (const side of [-0.76, 0.76]) {
    const legFront = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.46, 0.07), ironMat);
    legFront.position.set(side, 0.23, 0.22);
    legFront.castShadow = true;
    group.add(legFront);

    const legBack = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.98, 0.07), ironMat);
    legBack.position.set(side, 0.49, -0.28);
    legBack.castShadow = true;
    group.add(legBack);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.06, 0.56), ironMat);
    arm.position.set(side, 0.64, -0.02);
    arm.castShadow = true;
    group.add(arm);
  }

  return group;
}

interface LampEntry {
  group: THREE.Group;
  glassMat: THREE.MeshStandardMaterial;
  light: THREE.PointLight;
  phase: number;
}

function createLampPost(phase: number): LampEntry {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x4b5156,
    roughness: 0.5,
    metalness: 0.4,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xfff5cf,
    emissive: 0xffc864,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.35, 10), poleMat);
  base.position.y = 0.175;
  base.castShadow = true;
  group.add(base);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 2.55, 10), poleMat);
  pole.position.y = 1.45;
  pole.castShadow = true;
  group.add(pole);

  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.42, 6), glassMat);
  lantern.position.y = 2.86;
  group.add(lantern);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.22, 6), poleMat);
  cap.position.y = 3.16;
  cap.castShadow = true;
  group.add(cap);

  // Warm lantern glow pool for Sunset & Night modes
  const light = new THREE.PointLight(0xffca72, 0, 12.5, 1.45);
  light.position.y = 2.8;
  group.add(light);

  return { group, glassMat, light, phase };
}

function createWelcomeSign(): THREE.Group {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x9c6d48, roughness: 0.9 });

  for (const sx of [-0.72, 0.72]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 1.55, 8), postMat);
    post.position.set(sx, 0.76, 0);
    post.castShadow = true;
    group.add(post);
  }

  const signTex = createWelcomeSignTexture();
  const boardMats = [
    postMat,
    postMat,
    postMat,
    postMat,
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.8 }),
    postMat,
  ];
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.94, 0.11), boardMats);
  board.position.set(0, 1.24, 0.03);
  board.castShadow = true;
  board.receiveShadow = true;
  group.add(board);

  return group;
}

function createPerimeterFence(park: ParkWorld): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xe8d5b7, roughness: 0.88 });
  const fenceRadius = 14.9;
  const totalPosts = 34;

  // Leave a welcoming opening around the front entrance (angle ~ PI/2)
  const isEntranceGap = (angle: number) => {
    const diff = Math.abs(Math.atan2(Math.sin(angle - Math.PI / 2), Math.cos(angle - Math.PI / 2)));
    return diff < 0.24;
  };

  const postPositions: Array<{ pos: THREE.Vector3; valid: boolean }> = [];
  for (let i = 0; i < totalPosts; i++) {
    const a = (i / totalPosts) * Math.PI * 2;
    const valid = !isEntranceGap(a);
    const x = Math.cos(a) * fenceRadius;
    const z = Math.sin(a) * fenceRadius;
    const y = park.getTerrainHeight(x, z);
    postPositions.push({ pos: new THREE.Vector3(x, y, z), valid });

    if (valid) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.92, 0.17), woodMat);
      post.position.set(x, y + 0.42, z);
      post.rotation.y = -a;
      post.castShadow = true;
      post.receiveShadow = true;
      group.add(post);

      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), woodMat);
      cap.position.set(x, y + 0.9, z);
      group.add(cap);
    }
  }

  // Horizontal rails connecting adjacent posts
  for (let i = 0; i < totalPosts; i++) {
    const curr = postPositions[i];
    const next = postPositions[(i + 1) % totalPosts];
    if (!curr.valid || !next.valid) continue;

    const mid = curr.pos.clone().add(next.pos).multiplyScalar(0.5);
    const dist = curr.pos.distanceTo(next.pos);
    const yaw = Math.atan2(next.pos.x - curr.pos.x, next.pos.z - curr.pos.z);

    for (const h of [0.34, 0.68]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, dist), woodMat);
      rail.position.set(mid.x, mid.y + h, mid.z);
      rail.rotation.y = yaw;
      rail.castShadow = true;
      group.add(rail);
    }
  }

  return group;
}

function createInstancedFoliage(park: ParkWorld): {
  group: THREE.Group;
  update: (elapsed: number) => void;
} {
  const group = new THREE.Group();

  // Deterministic pseudo-random helper so park layout stays pleasing and consistent
  let seed = 4217;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // --- Instanced Grass Tufts ---
  const bladeGeo = new THREE.ConeGeometry(0.065, 0.36, 4);
  bladeGeo.translate(0, 0.18, 0);
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0x76c957,
    roughness: 0.9,
  });

  const grassTransforms: Array<{
    x: number;
    y: number;
    z: number;
    rotY: number;
    scale: number;
    phase: number;
  }> = [];

  for (let i = 0; i < 420; i++) {
    const r = Math.sqrt(rand()) * 14.3;
    const a = rand() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;

    if (park.isInsidePond(x, z, 0.45)) continue;
    if (park.isOnPath(x, z, 0.95)) continue;
    if (park.isOnPicnicBlanket(x, z, 0.3)) continue;

    grassTransforms.push({
      x,
      y: park.getTerrainHeight(x, z) - 0.02,
      z,
      rotY: rand() * Math.PI * 2,
      scale: 0.72 + rand() * 0.65,
      phase: rand() * Math.PI * 2,
    });
  }

  const grassMesh = new THREE.InstancedMesh(bladeGeo, bladeMat, grassTransforms.length);
  const dummy = new THREE.Object3D();
  const grassPalette = [
    new THREE.Color(0x7fd25d),
    new THREE.Color(0x6ec052),
    new THREE.Color(0x90dc6a),
  ];

  grassTransforms.forEach((g, idx) => {
    dummy.position.set(g.x, g.y, g.z);
    dummy.rotation.set(0, g.rotY, 0);
    dummy.scale.setScalar(g.scale);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(idx, dummy.matrix);
    grassMesh.setColorAt(idx, grassPalette[idx % grassPalette.length]);
  });
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  group.add(grassMesh);

  // --- Instanced Cozy Wildflowers ---
  const flowerGeo = new THREE.DodecahedronGeometry(0.11, 0);
  const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.72 });
  const flowerPalette = [
    new THREE.Color(0xfff6d1), // daisy cream
    new THREE.Color(0xffb5cb), // sakura pink
    new THREE.Color(0xffe16e), // buttercup yellow
    new THREE.Color(0xc8beff), // soft lavender
  ];

  const flowerCoords: Array<{ x: number; y: number; z: number; scale: number }> = [];
  for (let i = 0; i < 110; i++) {
    const r = Math.sqrt(rand()) * 14.1;
    const a = rand() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;

    if (park.isInsidePond(x, z, 0.55)) continue;
    if (park.isOnPath(x, z, 1.05)) continue;
    if (park.isOnPicnicBlanket(x, z, 0.35)) continue;

    flowerCoords.push({
      x,
      y: park.getTerrainHeight(x, z) + 0.14,
      z,
      scale: 0.7 + rand() * 0.55,
    });
  }

  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCoords.length);
  flowerCoords.forEach((f, idx) => {
    dummy.position.set(f.x, f.y, f.z);
    dummy.rotation.set(0, idx * 0.9, 0);
    dummy.scale.set(f.scale * 1.15, f.scale * 0.65, f.scale * 1.15);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(idx, dummy.matrix);
    flowerMesh.setColorAt(idx, flowerPalette[idx % flowerPalette.length]);
  });
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  group.add(flowerMesh);

  return {
    group,
    update(elapsed: number) {
      // Subtle swaying breeze across the meadow grass
      for (let i = 0; i < grassTransforms.length; i++) {
        const g = grassTransforms[i];
        const sway = Math.sin(elapsed * 2.0 + g.phase + g.x * 0.3) * 0.14;
        dummy.position.set(g.x, g.y, g.z);
        dummy.rotation.set(sway, g.rotY, sway * 0.5);
        dummy.scale.setScalar(g.scale);
        dummy.updateMatrix();
        grassMesh.setMatrixAt(i, dummy.matrix);
      }
      grassMesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createParkProps(park: ParkWorld): ParkPropsRig {
  const group = new THREE.Group();
  const swayingCrowns: Array<{ crown: THREE.Group; phase: number }> = [];

  // --- Stylized Trees & Berry Trees framing the park ---
  const treeSpecs: Array<{
    x: number;
    z: number;
    scale: number;
    hue: 'lush' | 'sunny' | 'mint';
    berry?: number;
  }> = [
    // Back Shady Grove
    { x: -6.2, z: -8.6, scale: 1.25, hue: 'lush' },
    { x: -2.4, z: -10.8, scale: 1.38, hue: 'sunny', berry: 0xff85ad }, // Pecha berry tree
    { x: 2.2, z: -10.2, scale: 1.18, hue: 'mint' },
    { x: -9.8, z: -5.4, scale: 1.15, hue: 'sunny' },
    { x: -11.4, z: -0.6, scale: 1.22, hue: 'lush', berry: 0x4ca2ff }, // Oran berry tree
    // Right & Pond Backdrop
    { x: 9.2, z: -8.2, scale: 1.28, hue: 'lush', berry: 0xffd24c }, // Sitrus berry tree
    { x: 11.4, z: -3.4, scale: 1.05, hue: 'mint' },
    { x: 10.6, z: 3.4, scale: 1.14, hue: 'sunny' },
    // Front Left Framing
    { x: -10.2, z: 6.2, scale: 1.08, hue: 'mint' },
    { x: -6.8, z: 10.4, scale: 0.96, hue: 'lush' },
    { x: 7.4, z: 9.2, scale: 1.02, hue: 'sunny' },
  ];

  treeSpecs.forEach((spec, idx) => {
    const { group: tree, crown } = createStylizedTree(spec.scale, spec.hue, spec.berry);
    const y = park.getTerrainHeight(spec.x, spec.z);
    tree.position.set(spec.x, y, spec.z);
    tree.rotation.y = idx * 1.17;
    group.add(tree);
    swayingCrowns.push({ crown, phase: idx * 0.9 });
    park.obstacles.push({ x: spec.x, z: spec.z, radius: 0.85 * spec.scale });
  });

  // --- Flowering Bushes tucked near trees & fences ---
  const bushSpecs: Array<{ x: number; z: number; scale: number; flower?: number }> = [
    { x: -8.1, z: -7.1, scale: 1.1, flower: 0xffb6cc },
    { x: -4.2, z: -11.6, scale: 0.95, flower: 0xffe478 },
    { x: 5.5, z: -9.8, scale: 1.15, flower: 0xfff5d6 },
    { x: 11.4, z: -0.6, scale: 0.95, flower: 0xffb6cc },
    { x: -11.2, z: 3.4, scale: 1.05, flower: 0xd0c4ff },
    { x: -3.2, z: 12.1, scale: 0.9, flower: 0xffe478 },
    { x: 4.1, z: 11.8, scale: 0.95, flower: 0xffb6cc },
    { x: 9.2, z: 6.2, scale: 1.05, flower: 0xfff5d6 },
  ];

  for (const b of bushSpecs) {
    const bush = createBush(b.scale, b.flower);
    bush.position.set(b.x, park.getTerrainHeight(b.x, b.z), b.z);
    group.add(bush);
    park.obstacles.push({ x: b.x, z: b.z, radius: 0.72 * b.scale });
  }

  // --- Cozy Park Benches ---
  const benchConfigs = [
    // Overlooking the Lilypad Pond from the north-west side
    { x: 2.3, z: -5.5, rotY: 0.58 },
    // Along the sunny central path facing the Picnic Meadow
    { x: -2.9, z: 6.4, rotY: 2.65 },
  ];

  for (const cfg of benchConfigs) {
    const bench = createParkBench();
    bench.position.set(cfg.x, park.getTerrainHeight(cfg.x, cfg.z), cfg.z);
    bench.rotation.y = cfg.rotY;
    group.add(bench);
    park.obstacles.push({ x: cfg.x, z: cfg.z, radius: 1.15 });
  }

  // --- Vintage Park Lamp Posts ---
  const lampConfigs = [
    { x: 2.1, z: 8.4 },
    { x: -2.4, z: -2.6 },
    { x: 2.8, z: 1.9 },
  ];

  const lamps: LampEntry[] = [];
  lampConfigs.forEach((cfg, idx) => {
    const lamp = createLampPost(idx * 1.7);
    lamp.group.position.set(cfg.x, park.getTerrainHeight(cfg.x, cfg.z), cfg.z);
    group.add(lamp.group);
    lamps.push(lamp);
    park.obstacles.push({ x: cfg.x, z: cfg.z, radius: 0.42 });
  });

  // --- Welcome Sign near the Park Entrance ---
  const sign = createWelcomeSign();
  const signX = -2.1;
  const signZ = 12.3;
  sign.position.set(signX, park.getTerrainHeight(signX, signZ), signZ);
  sign.rotation.y = 0.25;
  group.add(sign);
  park.obstacles.push({ x: signX, z: signZ, radius: 1.05 });

  // --- Perimeter Picket Fence ---
  group.add(createPerimeterFence(park));

  // --- Instanced Swaying Grass & Wildflowers ---
  const foliage = createInstancedFoliage(park);
  group.add(foliage.group);

  return {
    group,
    update(elapsed: number, lampFactor = 0) {
      for (const item of swayingCrowns) {
        item.crown.rotation.z = Math.sin(elapsed * 1.1 + item.phase) * 0.032;
        item.crown.rotation.x = Math.cos(elapsed * 0.85 + item.phase) * 0.02;
      }
      for (const lamp of lamps) {
        const flicker = 0.94 + 0.06 * Math.sin(elapsed * 4.3 + lamp.phase);
        lamp.glassMat.emissiveIntensity = 0.28 + lampFactor * 2.1 * flicker;
        lamp.light.intensity = lampFactor * 8.5 * flicker;
      }
      foliage.update(elapsed);
    },
  };
}
