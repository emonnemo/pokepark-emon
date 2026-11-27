import * as THREE from 'three';

export type ParkZoneId = 'picnic' | 'pond' | 'grove' | 'entrance';

export interface ParkZone {
  id: ParkZoneId;
  label: string;
  center: THREE.Vector2;
  radius: number;
}

export interface ObstacleCircle {
  x: number;
  z: number;
  radius: number;
  isPond?: boolean;
}

export interface ParkWorld {
  group: THREE.Group;
  islandRadius: number;
  walkableRadius: number;
  waterLevel: number;
  pondRadii: { rx: number; rz: number };
  zones: Record<ParkZoneId, ParkZone>;
  obstacles: ObstacleCircle[];
  pathPoints: THREE.Vector2[];
  getTerrainHeight: (x: number, z: number) => number;
  isInsidePond: (x: number, z: number, margin?: number) => boolean;
  isOnPath: (x: number, z: number, margin?: number) => boolean;
  isOnPicnicBlanket: (x: number, z: number, margin?: number) => boolean;
  update: (elapsed: number) => void;
}

const ISLAND_RADIUS = 16.5;
const WALKABLE_RADIUS = 14.0;

const POND_CENTER = new THREE.Vector2(5.4, -2.0);
const POND_RX = 3.65;
const POND_RZ = 2.85;
const WATER_LEVEL = -0.14;

const PICNIC_CENTER = new THREE.Vector2(-4.7, 1.7);
const PICNIC_ANGLE = -0.24;
const PICNIC_HALF_W = 2.15;
const PICNIC_HALF_H = 1.65;

const PATH_CONTROL_POINTS = [
  new THREE.Vector3(0.5, 0, 13.4),
  new THREE.Vector3(0.8, 0, 8.8),
  new THREE.Vector3(0.0, 0, 4.4),
  new THREE.Vector3(-1.1, 0, 0.5),
  new THREE.Vector3(0.3, 0, -3.2),
  new THREE.Vector3(-1.4, 0, -7.2),
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function pondNormDist(x: number, z: number): number {
  const dx = (x - POND_CENTER.x) / POND_RX;
  const dz = (z - POND_CENTER.y) / POND_RZ;
  const angle = Math.atan2(dz, dx);
  // Subtle organic wobble so the pond isn't a stiff geometric oval
  const wobble = 1 + 0.08 * Math.sin(angle * 3 + 0.7) + 0.05 * Math.cos(angle * 2 - 0.5);
  return Math.hypot(dx, dz) / wobble;
}

export function getTerrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);

  // Base gentle meadow undulation
  let h =
    0.16 * Math.sin(x * 0.22 + 0.4) * Math.cos(z * 0.22 - 0.2) +
    0.11 * Math.cos((x - z) * 0.16);

  // Soft hill rise in the back Shady Grove for miniature diorama framing
  const groveDist = Math.hypot(x + 3.2, z + 8.0);
  h += 0.62 * (1 - smoothstep(1.5, 8.8, groveDist));

  // Flatten slightly around the Picnic Meadow so the blanket rests smoothly
  const picnicDist = Math.hypot(x - PICNIC_CENTER.x, z - PICNIC_CENTER.y);
  const picnicFlat = 1 - smoothstep(1.8, 4.4, picnicDist);
  h = THREE.MathUtils.lerp(h, 0.08, picnicFlat * 0.85);

  // Carve smooth Lilypad Pond basin
  const pd = pondNormDist(x, z);
  if (pd < 1.38) {
    const basin = 1 - smoothstep(0.18, 1.32, pd);
    h -= basin * 0.96;
  }

  // Soft chamfer near the island edge
  if (r > ISLAND_RADIUS - 1.4) {
    const edgeT = smoothstep(ISLAND_RADIUS - 1.4, ISLAND_RADIUS, r);
    h -= edgeT * 0.28;
  }

  return h;
}

function createPicnicBlanketTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#fff8ee';
  ctx.fillRect(0, 0, size, size);

  const cells = 8;
  const step = size / cells;

  // Soft gingham pattern: coral-red stripes crossing cream
  ctx.fillStyle = 'rgba(238, 122, 102, 0.38)';
  for (let i = 0; i < cells; i += 2) {
    ctx.fillRect(i * step, 0, step, size);
    ctx.fillRect(0, i * step, size, step);
  }

  ctx.fillStyle = 'rgba(224, 96, 78, 0.55)';
  for (let x = 0; x < cells; x += 2) {
    for (let y = 0; y < cells; y += 2) {
      ctx.fillRect(x * step, y * step, step, step);
    }
  }

  // Subtle stitched cream trim border
  ctx.strokeStyle = '#fffaf2';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, size - 10, size - 10);

  ctx.strokeStyle = 'rgba(205, 88, 70, 0.65)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(12, 12, size - 24, size - 24);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildIslandTerrain(): THREE.Group {
  const terrainGroup = new THREE.Group();

  // Polar disc mesh for smooth circular silhouette & crisp vertex colors
  const rings = 38;
  const segments = 76;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const grassSunny = new THREE.Color(0x95db6c);
  const grassMid = new THREE.Color(0x7cc85a);
  const grassRich = new THREE.Color(0x63b251);
  const pondSand = new THREE.Color(0xdcc999);
  const shoreMoss = new THREE.Color(0x88c96d);
  const tmpColor = new THREE.Color();

  // Center vertex (index 0)
  const centerY = getTerrainHeight(0, 0);
  positions.push(0, centerY, 0);
  colors.push(grassSunny.r, grassSunny.g, grassSunny.b);

  for (let rIdx = 1; rIdx <= rings; rIdx++) {
    const frac = rIdx / rings;
    // Slightly denser sampling toward the middle and pond
    const radius = Math.pow(frac, 0.96) * ISLAND_RADIUS;
    for (let s = 0; s < segments; s++) {
      const theta = (s / segments) * Math.PI * 2;
      const x = Math.cos(theta) * radius;
      const z = Math.sin(theta) * radius;
      const y = getTerrainHeight(x, z);
      positions.push(x, y, z);

      // Compute cozy vertex coloring
      const n1 = 0.5 + 0.5 * Math.sin(x * 0.35 + z * 0.25);
      tmpColor.copy(grassMid).lerp(grassSunny, n1 * 0.65);

      // Slightly deeper green in the Shady Grove
      const groveT = 1 - smoothstep(2.0, 9.0, Math.hypot(x + 3.2, z + 8.0));
      tmpColor.lerp(grassRich, groveT * 0.52);

      // Sandy bed & mossy rim around the pond
      const pd = pondNormDist(x, z);
      if (pd < 1.28) {
        const shoreT = 1 - smoothstep(0.95, 1.28, pd);
        tmpColor.lerp(shoreMoss, shoreT * 0.45);
        const bedT = 1 - smoothstep(0.76, 1.08, pd);
        tmpColor.lerp(pondSand, bedT * 0.92);
      }

      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  // First ring triangles around center
  for (let s = 0; s < segments; s++) {
    const next = (s + 1) % segments;
    indices.push(0, 1 + next, 1 + s);
  }

  // Remaining rings
  for (let rIdx = 1; rIdx < rings; rIdx++) {
    const rowA = 1 + (rIdx - 1) * segments;
    const rowB = 1 + rIdx * segments;
    for (let s = 0; s < segments; s++) {
      const next = (s + 1) % segments;
      const a0 = rowA + s;
      const a1 = rowA + next;
      const b0 = rowB + s;
      const b1 = rowB + next;
      indices.push(a0, a1, b1);
      indices.push(a0, b1, b0);
    }
  }

  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  topGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  topGeo.setIndex(indices);
  topGeo.computeVertexNormals();

  const topMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
  });

  const topMesh = new THREE.Mesh(topGeo, topMat);
  topMesh.receiveShadow = true;
  topMesh.name = 'park-ground';
  terrainGroup.add(topMesh);

  // Crafted miniature diorama base skirt (grass rim + warm soil + stone underside)
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x6cb852,
    roughness: 0.9,
  });
  const rimMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(ISLAND_RADIUS + 0.04, ISLAND_RADIUS - 0.12, 0.55, 64),
    rimMat,
  );
  rimMesh.position.y = -0.5;
  rimMesh.receiveShadow = true;
  terrainGroup.add(rimMesh);

  const soilMat = new THREE.MeshStandardMaterial({
    color: 0x9b704e,
    roughness: 0.95,
  });
  const soilMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(ISLAND_RADIUS - 0.12, ISLAND_RADIUS - 1.35, 1.85, 48),
    soilMat,
  );
  soilMesh.position.y = -1.68;
  terrainGroup.add(soilMesh);

  const rockBaseMat = new THREE.MeshStandardMaterial({
    color: 0xb99d80,
    roughness: 0.96,
    flatShading: true,
  });
  const rockBase = new THREE.Mesh(
    new THREE.CylinderGeometry(ISLAND_RADIUS - 1.35, ISLAND_RADIUS - 4.4, 1.5, 32),
    rockBaseMat,
  );
  rockBase.position.y = -3.32;
  terrainGroup.add(rockBase);

  return terrainGroup;
}

interface PondRig {
  group: THREE.Group;
  update: (elapsed: number) => void;
}

function createLilypadGeometry(radius: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const notch = 0.34;
  shape.moveTo(0, 0);
  shape.absarc(0, 0, radius, notch, Math.PI * 2 - notch, false);
  shape.lineTo(0, 0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.035,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function createLotusFlower(): THREE.Group {
  const flower = new THREE.Group();
  const petalMat = new THREE.MeshStandardMaterial({
    color: 0xffb3cb,
    roughness: 0.65,
  });
  const centerMat = new THREE.MeshStandardMaterial({
    color: 0xffe074,
    roughness: 0.6,
  });

  const petalGeo = new THREE.SphereGeometry(0.11, 8, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const petal = new THREE.Mesh(petalGeo, petalMat);
    petal.scale.set(0.65, 0.55, 1.45);
    petal.position.set(Math.cos(a) * 0.11, 0.07, Math.sin(a) * 0.11);
    petal.rotation.y = -a + Math.PI / 2;
    petal.rotation.x = 0.35;
    flower.add(petal);
  }

  const center = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), centerMat);
  center.position.y = 0.08;
  flower.add(center);

  return flower;
}

function buildPond(): PondRig {
  const group = new THREE.Group();

  // Animated pastel turquoise water surface matching the organic pond contour
  const waterGeo = new THREE.CircleGeometry(1, 44);
  waterGeo.rotateX(-Math.PI / 2);
  const pos = waterGeo.getAttribute('position') as THREE.BufferAttribute;
  const basePositions = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uz = pos.getZ(i);
    const r = Math.hypot(ux, uz);
    const angle = Math.atan2(uz, ux);
    const wobble = 1 + 0.08 * Math.sin(angle * 3 + 0.7) + 0.05 * Math.cos(angle * 2 - 0.5);
    const wx = POND_CENTER.x + ux * POND_RX * wobble * 0.96;
    const wz = POND_CENTER.y + uz * POND_RZ * wobble * 0.96;
    const wy = WATER_LEVEL + (1 - r) * 0.01;
    pos.setXYZ(i, wx, wy, wz);
    basePositions[i * 3] = wx;
    basePositions[i * 3 + 1] = wy;
    basePositions[i * 3 + 2] = wz;
  }
  waterGeo.computeVertexNormals();

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x67d3df,
    emissive: 0x1e6f7a,
    emissiveIntensity: 0.16,
    roughness: 0.22,
    metalness: 0.06,
    transparent: true,
    opacity: 0.84,
  });

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // Smooth river stones tucked along the pond rim
  const stoneColors = [0xb6b2a8, 0xc7c0b3, 0x9fa3a0, 0xd1c7b8];
  const stoneGeo = new THREE.DodecahedronGeometry(0.32, 1);
  const stoneCount = 26;
  for (let i = 0; i < stoneCount; i++) {
    const a = (i / stoneCount) * Math.PI * 2 + (i % 2) * 0.06;
    // Leave a cute welcoming opening on the path side (west edge)
    if (a > 2.65 && a < 3.55) continue;
    const wobble = 1 + 0.08 * Math.sin(a * 3 + 0.7) + 0.05 * Math.cos(a * 2 - 0.5);
    const distScale = 0.97 + ((i * 37) % 10) * 0.014;
    const sx = POND_CENTER.x + Math.cos(a) * POND_RX * wobble * distScale;
    const sz = POND_CENTER.y + Math.sin(a) * POND_RZ * wobble * distScale;
    const sy = getTerrainHeight(sx, sz);

    const stone = new THREE.Mesh(
      stoneGeo,
      new THREE.MeshStandardMaterial({
        color: stoneColors[i % stoneColors.length],
        roughness: 0.88,
        flatShading: true,
      }),
    );
    const scale = 0.65 + ((i * 19) % 10) * 0.09;
    stone.scale.set(scale * 1.15, scale * 0.62, scale * 0.95);
    stone.position.set(sx, sy + 0.06, sz);
    stone.rotation.set((i % 3) * 0.15, a, ((i + 1) % 3) * 0.12);
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
  }

  // Cute bobbing lilypads (two with lotus blossoms)
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x5fb85c,
    roughness: 0.72,
  });
  const lilyConfigs = [
    { dx: -1.1, dz: -0.75, r: 0.48, rot: 0.4, lotus: true },
    { dx: 1.35, dz: 0.55, r: 0.54, rot: 2.1, lotus: true },
    { dx: 0.45, dz: -1.1, r: 0.36, rot: 4.0, lotus: false },
    { dx: -0.35, dz: 1.05, r: 0.42, rot: 1.2, lotus: false },
    { dx: 1.85, dz: -0.55, r: 0.34, rot: 5.1, lotus: false },
    { dx: -1.65, dz: 0.35, r: 0.33, rot: 3.3, lotus: false },
  ];

  const pads: Array<{ mesh: THREE.Group; baseRot: number; phase: number }> = [];
  lilyConfigs.forEach((cfg, idx) => {
    const padGroup = new THREE.Group();
    const padMesh = new THREE.Mesh(createLilypadGeometry(cfg.r), padMat);
    padMesh.receiveShadow = true;
    padGroup.add(padMesh);
    if (cfg.lotus) {
      const lotus = createLotusFlower();
      lotus.position.y = 0.03;
      padGroup.add(lotus);
    }
    padGroup.position.set(
      POND_CENTER.x + cfg.dx,
      WATER_LEVEL + 0.02,
      POND_CENTER.y + cfg.dz,
    );
    padGroup.rotation.y = cfg.rot;
    group.add(padGroup);
    pads.push({ mesh: padGroup, baseRot: cfg.rot, phase: idx * 1.15 });
  });

  return {
    group,
    update(elapsed: number) {
      // Gentle water ripples
      for (let i = 0; i < pos.count; i++) {
        const bx = basePositions[i * 3];
        const by = basePositions[i * 3 + 1];
        const bz = basePositions[i * 3 + 2];
        const ripple =
          Math.sin(bx * 1.4 + elapsed * 1.8) * 0.014 +
          Math.cos(bz * 1.6 - elapsed * 1.4) * 0.012;
        pos.setY(i, by + ripple);
      }
      pos.needsUpdate = true;

      // Lilypad gentle bob
      for (const p of pads) {
        p.mesh.position.y = WATER_LEVEL + 0.025 + Math.sin(elapsed * 1.6 + p.phase) * 0.016;
        p.mesh.rotation.y = p.baseRot + Math.sin(elapsed * 0.55 + p.phase) * 0.07;
      }
    },
  };
}

function buildWindingPath(): { group: THREE.Group; points: THREE.Vector2[] } {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(PATH_CONTROL_POINTS);
  const sampleCount = 54;
  const sampled3D = curve.getPoints(sampleCount);
  const points = sampled3D.map((p) => new THREE.Vector2(p.x, p.z));

  // Soft warm sandstone stepping stones along the path
  const stonePalette = [0xf2e4c9, 0xead8b8, 0xf6ebd4, 0xe4cfa9];
  const stoneCount = 24;
  for (let i = 0; i < stoneCount; i++) {
    const t = i / (stoneCount - 1);
    const pt = curve.getPoint(t);
    const tangent = curve.getTangent(t);
    const perpX = -tangent.z;
    const perpZ = tangent.x;

    // Slight alternating side-to-side charm
    const offset = ((i % 2 === 0 ? 1 : -1) * 0.18 + Math.sin(i * 1.7) * 0.1);
    const sx = pt.x + perpX * offset;
    const sz = pt.z + perpZ * offset;
    const sy = getTerrainHeight(sx, sz);

    const radius = 0.54 + ((i * 23) % 5) * 0.05;
    const stone = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.92, radius, 0.1, 10),
      new THREE.MeshStandardMaterial({
        color: stonePalette[i % stonePalette.length],
        roughness: 0.92,
      }),
    );
    stone.scale.set(1.15, 1, 0.88);
    stone.position.set(sx, sy + 0.015, sz);
    stone.rotation.y = Math.atan2(tangent.x, tangent.z) + ((i % 3) - 1) * 0.2;
    stone.receiveShadow = true;
    group.add(stone);

    // Occasional tiny companion pebble beside the stepping stone
    if (i % 3 === 1) {
      const px = sx - perpX * 0.72;
      const pz = sz - perpZ * 0.72;
      const pebble = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.22, 0.07, 8),
        new THREE.MeshStandardMaterial({
          color: stonePalette[(i + 2) % stonePalette.length],
          roughness: 0.94,
        }),
      );
      pebble.position.set(px, getTerrainHeight(px, pz) + 0.01, pz);
      pebble.receiveShadow = true;
      group.add(pebble);
    }
  }

  return { group, points };
}

function buildPicnicArea(): THREE.Group {
  const group = new THREE.Group();

  // Checkered picnic blanket draped cleanly over the terrain
  const blanketW = PICNIC_HALF_W * 2;
  const blanketH = PICNIC_HALF_H * 2;
  const geo = new THREE.PlaneGeometry(blanketW, blanketH, 16, 12);
  geo.rotateX(-Math.PI / 2);

  const cosA = Math.cos(PICNIC_ANGLE);
  const sinA = Math.sin(PICNIC_ANGLE);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const wx = PICNIC_CENTER.x + lx * cosA - lz * sinA;
    const wz = PICNIC_CENTER.y + lx * sinA + lz * cosA;
    const wy = getTerrainHeight(wx, wz) + 0.04;
    pos.setXYZ(i, wx, wy, wz);
  }
  geo.computeVertexNormals();

  const blanket = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: createPicnicBlanketTexture(),
      roughness: 0.94,
      side: THREE.DoubleSide,
    }),
  );
  blanket.receiveShadow = true;
  group.add(blanket);

  // Cute woven picnic basket on the upper-left corner of the blanket
  const basketGroup = new THREE.Group();
  const bx = PICNIC_CENTER.x - 1.2 * cosA + 0.85 * sinA;
  const bz = PICNIC_CENTER.y - 1.2 * sinA - 0.85 * cosA;
  const by = getTerrainHeight(bx, bz) + 0.04;

  const wickerMat = new THREE.MeshStandardMaterial({
    color: 0xd49b57,
    roughness: 0.88,
  });
  const wickerDarkMat = new THREE.MeshStandardMaterial({
    color: 0xb97e3e,
    roughness: 0.9,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.46, 0.62), wickerMat);
  body.position.y = 0.23;
  body.castShadow = true;
  body.receiveShadow = true;
  basketGroup.add(body);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.1, 0.68), wickerDarkMat);
  lid.position.y = 0.49;
  lid.castShadow = true;
  basketGroup.add(lid);

  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.04, 8, 20, Math.PI),
    wickerDarkMat,
  );
  handle.position.y = 0.5;
  handle.castShadow = true;
  basketGroup.add(handle);

  // Little wooden snack plate + colorful berries next to the basket
  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.26, 0.05, 16),
    new THREE.MeshStandardMaterial({ color: 0xf4e8d2, roughness: 0.72 }),
  );
  plate.position.set(0.82, 0.03, 0.35);
  plate.receiveShadow = true;
  basketGroup.add(plate);

  const berryColors = [0x4c9eff, 0xff8ab4, 0xffd24c];
  berryColors.forEach((col, i) => {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    const berry = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.48 }),
    );
    berry.position.set(0.82 + Math.cos(a) * 0.12, 0.14, 0.35 + Math.sin(a) * 0.12);
    berry.castShadow = true;
    basketGroup.add(berry);
  });

  basketGroup.position.set(bx, by, bz);
  basketGroup.rotation.y = -PICNIC_ANGLE + 0.3;
  group.add(basketGroup);

  return group;
}

export function createParkWorld(): ParkWorld {
  const group = new THREE.Group();

  const terrain = buildIslandTerrain();
  group.add(terrain);

  const pond = buildPond();
  group.add(pond.group);

  const path = buildWindingPath();
  group.add(path.group);

  const picnic = buildPicnicArea();
  group.add(picnic);

  const zones: Record<ParkZoneId, ParkZone> = {
    picnic: {
      id: 'picnic',
      label: 'Picnic Meadow',
      center: PICNIC_CENTER.clone(),
      radius: 3.1,
    },
    pond: {
      id: 'pond',
      label: 'Lilypad Pond',
      center: POND_CENTER.clone(),
      radius: 3.8,
    },
    grove: {
      id: 'grove',
      label: 'Shady Grove',
      center: new THREE.Vector2(-3.2, -7.8),
      radius: 4.0,
    },
    entrance: {
      id: 'entrance',
      label: 'Park Entrance',
      center: new THREE.Vector2(0.5, 11.4),
      radius: 2.5,
    },
  };

  // Initial obstacles (pond water area + picnic basket)
  const obstacles: ObstacleCircle[] = [
    { x: POND_CENTER.x, z: POND_CENTER.y, radius: Math.max(POND_RX, POND_RZ) + 0.2, isPond: true },
    { x: PICNIC_CENTER.x - 1.0, z: PICNIC_CENTER.y - 0.9, radius: 0.85 },
  ];

  const isInsidePond = (x: number, z: number, margin = 0) => {
    const scale = 1 + margin / POND_RZ;
    return pondNormDist(x, z) < scale;
  };

  const isOnPath = (x: number, z: number, margin = 1.05) => {
    for (const p of path.points) {
      if (Math.hypot(x - p.x, z - p.y) < margin) return true;
    }
    return false;
  };

  const isOnPicnicBlanket = (x: number, z: number, margin = 0.25) => {
    const dx = x - PICNIC_CENTER.x;
    const dz = z - PICNIC_CENTER.y;
    const cosA = Math.cos(-PICNIC_ANGLE);
    const sinA = Math.sin(-PICNIC_ANGLE);
    const lx = dx * cosA - dz * sinA;
    const lz = dx * sinA + dz * cosA;
    return (
      Math.abs(lx) < PICNIC_HALF_W + margin &&
      Math.abs(lz) < PICNIC_HALF_H + margin
    );
  };

  return {
    group,
    islandRadius: ISLAND_RADIUS,
    walkableRadius: WALKABLE_RADIUS,
    waterLevel: WATER_LEVEL,
    pondRadii: { rx: POND_RX, rz: POND_RZ },
    zones,
    obstacles,
    pathPoints: path.points,
    getTerrainHeight,
    isInsidePond,
    isOnPath,
    isOnPicnicBlanket,
    update(elapsed: number) {
      pond.update(elapsed);
    },
  };
}
