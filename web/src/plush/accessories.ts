import * as THREE from 'three';

export type AccessoryId =
  | 'none'
  | 'flower_crown'
  | 'straw_hat'
  | 'sunglasses'
  | 'scarf'
  | 'nightcap';

export interface AccessoryMeta {
  id: AccessoryId;
  label: string;
  icon: string;
}

export const ACCESSORIES: AccessoryMeta[] = [
  { id: 'none', label: 'None', icon: '✕' },
  { id: 'flower_crown', label: 'Crown', icon: '🌸' },
  { id: 'straw_hat', label: 'Sunhat', icon: '👒' },
  { id: 'sunglasses', label: 'Shades', icon: '🕶️' },
  { id: 'scarf', label: 'Scarf', icon: '🧣' },
  { id: 'nightcap', label: 'Cap', icon: '🌙' },
];

export interface AccessoryAnchors {
  /** Top of head crown (between ears) */
  hatPos: [number, number, number];
  hatScale: number;
  /** Center of eyes on front face (+Z) */
  glassesPos: [number, number, number];
  glassesScale: number;
  /** Neck collar position */
  scarfPos: [number, number, number];
  scarfRadius: number;
}

function buildFlowerCrown(): THREE.Group {
  const group = new THREE.Group();
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x5fb85c, roughness: 0.85 });
  const vine = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 8, 24), vineMat);
  vine.rotation.x = Math.PI / 2;
  vine.castShadow = true;
  group.add(vine);

  const flowerPalette = [0xffa6c4, 0xfff5cf, 0xffe066, 0xcabdff, 0xffb399];
  const centerMat = new THREE.MeshStandardMaterial({ color: 0xffd24c, roughness: 0.6 });
  const petalGeo = new THREE.SphereGeometry(0.055, 8, 6);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const fGroup = new THREE.Group();
    const petalMat = new THREE.MeshStandardMaterial({
      color: flowerPalette[i % flowerPalette.length],
      roughness: 0.7,
    });
    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, petalMat);
      petal.scale.set(0.85, 0.55, 0.85);
      petal.position.set(Math.cos(pa) * 0.045, 0.02, Math.sin(pa) * 0.045);
      fGroup.add(petal);
    }
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), centerMat);
    core.position.y = 0.03;
    fGroup.add(core);

    fGroup.position.set(Math.cos(a) * 0.28, 0.025, Math.sin(a) * 0.28);
    fGroup.rotation.z = -Math.cos(a) * 0.28;
    fGroup.rotation.x = Math.sin(a) * 0.28;
    group.add(fGroup);
  }

  return group;
}

function buildStrawHat(): THREE.Group {
  const group = new THREE.Group();
  const strawMat = new THREE.MeshStandardMaterial({ color: 0xf1cf84, roughness: 0.88 });
  const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xe96b5c, roughness: 0.72 });

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.49, 0.04, 24), strawMat);
  brim.castShadow = true;
  group.add(brim);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.21, 20), strawMat);
  crown.position.y = 0.11;
  crown.castShadow = true;
  group.add(crown);

  const topCap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), strawMat);
  topCap.scale.set(1, 0.35, 1);
  topCap.position.y = 0.21;
  group.add(topCap);

  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.285, 0.055, 20), ribbonMat);
  ribbon.position.y = 0.055;
  group.add(ribbon);

  // Cute jaunty tilt so tall plush ears frame it nicely
  group.rotation.z = -0.14;
  group.rotation.x = -0.08;
  return group;
}

function buildSunglasses(): THREE.Group {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x262322,
    roughness: 0.32,
    metalness: 0.2,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x1b2434,
    emissive: 0x25486e,
    emissiveIntensity: 0.25,
    roughness: 0.12,
    metalness: 0.55,
  });

  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 8, 18), frameMat);
    rim.position.set(side * 0.145, 0, 0);
    group.add(rim);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.108, 18), lensMat);
    lens.position.set(side * 0.145, 0, 0.012);
    group.add(lens);

    // Side temple arms curving back cleanly
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.028, 0.26), frameMat);
    arm.position.set(side * 0.255, 0.015, -0.12);
    group.add(arm);
  }

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.028, 0.025), frameMat);
  bridge.position.set(0, 0.025, 0.006);
  group.add(bridge);

  return group;
}

function buildScarf(radius: number): THREE.Group {
  const group = new THREE.Group();
  const mainMat = new THREE.MeshStandardMaterial({ color: 0xe96d5e, roughness: 0.92 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfff3d9, roughness: 0.92 });

  const collar = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.072, 10, 26), mainMat);
  collar.rotation.x = Math.PI / 2;
  collar.castShadow = true;
  group.add(collar);

  // Cute dangling front scarf tail + cream stripe
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.045), mainMat);
  tail.position.set(0.1, -0.14, radius + 0.02);
  tail.rotation.z = 0.14;
  tail.rotation.x = -0.18;
  tail.castShadow = true;
  group.add(tail);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.144, 0.045, 0.048), stripeMat);
  stripe.position.set(0.115, -0.21, radius + 0.032);
  stripe.rotation.z = 0.14;
  stripe.rotation.x = -0.18;
  group.add(stripe);

  return group;
}

function buildNightcap(): THREE.Group {
  const group = new THREE.Group();
  const capMat = new THREE.MeshStandardMaterial({ color: 0x5c6eb8, roughness: 0.92 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xfbf6ea, roughness: 0.95 });

  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 10, 22), trimMat);
  brim.rotation.x = Math.PI / 2;
  brim.castShadow = true;
  group.add(brim);

  const baseCone = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.36, 16), capMat);
  baseCone.position.set(0.03, 0.17, -0.02);
  baseCone.rotation.z = -0.22;
  baseCone.rotation.x = -0.18;
  baseCone.castShadow = true;
  group.add(baseCone);

  const droopTip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 12), capMat);
  droopTip.position.set(0.16, 0.24, -0.1);
  droopTip.rotation.z = -1.25;
  droopTip.rotation.x = -0.35;
  group.add(droopTip);

  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), trimMat);
  pom.position.set(0.28, 0.17, -0.14);
  pom.castShadow = true;
  group.add(pom);

  return group;
}

export function createAccessoryMesh(
  id: AccessoryId,
  anchors: AccessoryAnchors,
): THREE.Group | null {
  if (id === 'none') return null;

  let mesh: THREE.Group;
  if (id === 'flower_crown') {
    mesh = buildFlowerCrown();
    mesh.position.set(...anchors.hatPos);
    mesh.scale.setScalar(anchors.hatScale);
  } else if (id === 'straw_hat') {
    mesh = buildStrawHat();
    mesh.position.set(anchors.hatPos[0], anchors.hatPos[1] + 0.04, anchors.hatPos[2]);
    mesh.scale.setScalar(anchors.hatScale);
  } else if (id === 'sunglasses') {
    mesh = buildSunglasses();
    mesh.position.set(...anchors.glassesPos);
    mesh.scale.setScalar(anchors.glassesScale);
  } else if (id === 'scarf') {
    mesh = buildScarf(anchors.scarfRadius);
    mesh.position.set(...anchors.scarfPos);
  } else {
    mesh = buildNightcap();
    mesh.position.set(anchors.hatPos[0], anchors.hatPos[1] + 0.02, anchors.hatPos[2]);
    mesh.scale.setScalar(anchors.hatScale);
  }

  mesh.name = `accessory-${id}`;
  return mesh;
}
