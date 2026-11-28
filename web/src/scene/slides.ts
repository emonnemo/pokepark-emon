import * as THREE from 'three';
import type { ParkWorld } from './parkWorld';

export type SlideId = 'rainbow' | 'water';

export interface SlideDef {
  id: SlideId;
  label: string;
  isWaterSlide: boolean;
  entryPos: THREE.Vector3;
  ladderDirYaw: number;
  slideYaw: number;
  landingPos: THREE.Vector3;
  shoreReturnPos: THREE.Vector3;
  hitbox: THREE.Object3D;
  occupiedBy: string | null;
  sampleClimb: (t: number, out: THREE.Vector3) => THREE.Vector3;
  sampleChute: (t: number, out: THREE.Vector3) => THREE.Vector3;
  boostSpin: () => void;
}

export interface ParkSlidesRig {
  group: THREE.Group;
  slides: SlideDef[];
  getSlideById: (id: SlideId) => SlideDef | undefined;
  getHitboxes: () => THREE.Object3D[];
  update: (delta: number, elapsed: number) => void;
}

function createRainbowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const stripes = ['#ff7c7c', '#ffb26b', '#ffe57a', '#7fe08a', '#72c8ff', '#c59cff'];
  const sw = canvas.width / stripes.length;
  stripes.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(i * sw, 0, sw + 1, canvas.height);
  });
  // Soft glossy highlight sheen
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
  grad.addColorStop(1, 'rgba(255,255,255,0.16)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWaterSlideTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#53d6e8';
  ctx.fillRect(0, 0, 256, 256);

  // Playful white & aqua chevron wave stripes
  ctx.strokeStyle = 'rgba(255, 253, 245, 0.55)';
  ctx.lineWidth = 14;
  for (let y = -32; y < 300; y += 44) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + 26);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2.5);
  return tex;
}

/**
 * Builds a smooth curved U-trough chute mesh along a local-space CatmullRomCurve3.
 */
function buildChuteMesh(
  curve: THREE.CatmullRomCurve3,
  halfWidth: number,
  wallHeight: number,
  surfaceMat: THREE.Material,
  railMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const steps = 28;
  const pts = curve.getPoints(steps);

  // Build smooth curved bed ribbon
  const bedPositions: number[] = [];
  const bedUvs: number[] = [];
  const bedIndices: number[] = [];

  const leftRailPts: THREE.Vector3[] = [];
  const rightRailPts: THREE.Vector3[] = [];
  const leftEdgePts: THREE.Vector3[] = [];
  const rightEdgePts: THREE.Vector3[] = [];

  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = pts[i];
    curve.getTangent(t, tangent).normalize();
    side.crossVectors(up, tangent).normalize();
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);

    const pL = p.clone().addScaledVector(side, -halfWidth);
    const pR = p.clone().addScaledVector(side, halfWidth);
    bedPositions.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
    bedUvs.push(0, t, 1, t);

    leftEdgePts.push(pL);
    rightEdgePts.push(pR);
    leftRailPts.push(pL.clone().add(new THREE.Vector3(0, wallHeight, 0)));
    rightRailPts.push(pR.clone().add(new THREE.Vector3(0, wallHeight, 0)));

    if (i < steps) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      bedIndices.push(a, c, b, b, c, d);
    }
  }

  const bedGeo = new THREE.BufferGeometry();
  bedGeo.setAttribute('position', new THREE.Float32BufferAttribute(bedPositions, 3));
  bedGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bedUvs, 2));
  bedGeo.setIndex(bedIndices);
  bedGeo.computeVertexNormals();

  const bedMesh = new THREE.Mesh(bedGeo, surfaceMat);
  bedMesh.castShadow = true;
  bedMesh.receiveShadow = true;
  g.add(bedMesh);

  // Side walls connecting bed edges to top rails
  const buildWall = (bottomPts: THREE.Vector3[], topPts: THREE.Vector3[], flip: boolean) => {
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const b = bottomPts[i];
      const tp = topPts[i];
      pos.push(b.x, b.y, b.z, tp.x, tp.y, tp.z);
      if (i < steps) {
        const a = i * 2;
        const bI = a + 1;
        const c = a + 2;
        const d = a + 3;
        if (flip) {
          idx.push(a, bI, c, bI, d, c);
        } else {
          idx.push(a, c, bI, bI, c, d);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const wall = new THREE.Mesh(geo, railMat);
    wall.castShadow = true;
    wall.receiveShadow = true;
    return wall;
  };

  g.add(buildWall(leftEdgePts, leftRailPts, false));
  g.add(buildWall(rightEdgePts, rightRailPts, true));

  // Chunky rounded top safety tubes along both sides of the chute
  const leftTube = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(leftRailPts), 24, 0.068, 8, false),
    railMat,
  );
  leftTube.castShadow = true;
  g.add(leftTube);

  const rightTube = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rightRailPts), 24, 0.068, 8, false),
    railMat,
  );
  rightTube.castShadow = true;
  g.add(rightTube);

  return g;
}

function buildPinwheel(): THREE.Group {
  const wheel = new THREE.Group();
  const colors = [0xff7878, 0xffd15c, 0x72db87, 0x6dc7ff];
  const bladeGeo = new THREE.ConeGeometry(0.16, 0.36, 4);
  colors.forEach((col, i) => {
    const blade = new THREE.Mesh(
      bladeGeo,
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 }),
    );
    const a = (i / colors.length) * Math.PI * 2;
    blade.position.set(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0);
    blade.rotation.z = a - Math.PI / 2;
    blade.scale.set(0.95, 1.0, 0.25);
    wheel.add(blade);
  });
  const hub = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xfff8e6, roughness: 0.45 }),
  );
  wheel.add(hub);
  return wheel;
}

interface BuiltSlide {
  def: SlideDef;
  group: THREE.Group;
  pinwheel?: THREE.Group;
  waterTex?: THREE.CanvasTexture;
  spinSpeed: { value: number };
}

function createSingleSlide(
  park: ParkWorld,
  opts: {
    id: SlideId;
    label: string;
    isWaterSlide: boolean;
    x: number;
    z: number;
    rotY: number;
    platformHeight: number;
    chuteLength: number;
    endYOffset: number;
  },
): BuiltSlide {
  const root = new THREE.Group();
  const baseY = park.getTerrainHeight(opts.x, opts.z);
  root.position.set(opts.x, baseY, opts.z);
  root.rotation.y = opts.rotY;

  const H = opts.platformHeight;
  const L = opts.chuteLength;
  const platHalf = 0.62;

  const woodMat = new THREE.MeshStandardMaterial({
    color: opts.isWaterSlide ? 0xfff3de : 0xdea168,
    roughness: 0.82,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: opts.isWaterSlide ? 0xff826e : 0xf27a66,
    roughness: 0.52,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: opts.isWaterSlide ? 0xff937e : 0xffc65c,
    roughness: 0.48,
    side: THREE.DoubleSide,
  });

  // 4 sturdy support posts under platform
  const postGeo = new THREE.CylinderGeometry(0.085, 0.1, H + 0.9, 10);
  for (const px of [-platHalf + 0.08, platHalf - 0.08]) {
    for (const pz of [-platHalf + 0.08, platHalf - 0.08]) {
      const post = new THREE.Mesh(postGeo, woodMat);
      post.position.set(px, (H + 0.9) * 0.5 - 0.1, pz);
      post.castShadow = true;
      post.receiveShadow = true;
      root.add(post);

      // Cute pastel finial balls on top of the 4 posts
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), accentMat);
      cap.position.set(px, H + 0.82, pz);
      cap.castShadow = true;
      root.add(cap);
    }
  }

  // Cozy platform deck
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(platHalf * 2 + 0.16, 0.14, platHalf * 2 + 0.16),
    woodMat,
  );
  deck.position.y = H;
  deck.castShadow = true;
  deck.receiveShadow = true;
  root.add(deck);

  // Side safety rails on platform (open on -Z for ladder & +Z for chute)
  for (const sideX of [-platHalf + 0.08, platHalf - 0.08]) {
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, platHalf * 2 - 0.1, 8),
      accentMat,
    );
    bar.rotation.x = Math.PI / 2;
    bar.position.set(sideX, H + 0.52, 0);
    bar.castShadow = true;
    root.add(bar);
  }

  // Festive mini canopy awning on Rainbow Slide or beach umbrella pole on Water Slide
  let pinwheel: THREE.Group | undefined;
  const spinSpeed = { value: 1.8 };
  if (!opts.isWaterSlide) {
    // Pastel striped mini roof pennant + spinning pinwheel!
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.02, 0.58, 4),
      new THREE.MeshStandardMaterial({ color: 0xffe48a, roughness: 0.72 }),
    );
    roof.position.set(0, H + 1.24, 0);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    root.add(roof);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), woodMat);
    pole.position.set(0, H + 1.65, 0);
    root.add(pole);

    pinwheel = buildPinwheel();
    pinwheel.position.set(0, H + 1.88, 0.06);
    root.add(pinwheel);
  } else {
    // Cute coral-and-cream sun arch over the water slide entry!
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.065, 10, 22, Math.PI),
      accentMat,
    );
    arch.position.set(0, H + 0.72, 0.35);
    arch.castShadow = true;
    root.add(arch);
  }

  // Angled ladder on the -Z side of the tower
  const ladderFootZ = -platHalf - 0.92;
  const ladderTopZ = -platHalf + 0.05;
  const ladderLen = Math.hypot(ladderTopZ - ladderFootZ, H);
  const ladderTilt = Math.atan2(ladderTopZ - ladderFootZ, H);

  for (const lx of [-0.36, 0.36]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, ladderLen + 0.15, 8), accentMat);
    rail.position.set(lx, H * 0.5, (ladderFootZ + ladderTopZ) * 0.5);
    rail.rotation.x = ladderTilt;
    rail.castShadow = true;
    root.add(rail);
  }

  const rungCount = 6;
  const rungColors = [0xff8c82, 0xffc65c, 0x7be08a, 0x72c8ff, 0xc89eff, 0xffa4c8];
  for (let i = 1; i <= rungCount; i++) {
    const frac = i / (rungCount + 0.6);
    const ry = frac * H;
    const rz = THREE.MathUtils.lerp(ladderFootZ, ladderTopZ, frac);
    const rung = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.72, 8),
      new THREE.MeshStandardMaterial({
        color: opts.isWaterSlide ? 0xfffaf0 : rungColors[i % rungColors.length],
        roughness: 0.65,
      }),
    );
    rung.rotation.z = Math.PI / 2;
    rung.position.set(0, ry, rz);
    rung.castShadow = true;
    root.add(rung);
  }

  // Smooth wavy chute curve extending along +Z!
  const endY = opts.endYOffset;
  const chuteCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, H + 0.04, platHalf - 0.04),
    new THREE.Vector3(0, H * 0.72, platHalf + L * 0.24),
    new THREE.Vector3(0, H * 0.48, platHalf + L * 0.52), // fun gentle wave hump!
    new THREE.Vector3(0, Math.max(endY + 0.28, H * 0.2), platHalf + L * 0.78),
    new THREE.Vector3(0, endY + 0.12, platHalf + L),
  ]);

  let waterTex: THREE.CanvasTexture | undefined;
  let surfaceMat: THREE.MeshStandardMaterial;
  if (opts.isWaterSlide) {
    waterTex = createWaterSlideTexture();
    surfaceMat = new THREE.MeshStandardMaterial({
      map: waterTex,
      roughness: 0.22,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
  } else {
    surfaceMat = new THREE.MeshStandardMaterial({
      map: createRainbowTexture(),
      roughness: 0.32,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
  }

  const chuteGroup = buildChuteMesh(chuteCurve, 0.46, 0.26, surfaceMat, railMat);
  root.add(chuteGroup);

  // Mid-chute support strut so the slide looks physically grounded
  const midPt = chuteCurve.getPoint(0.55);
  const strutH = Math.max(0.4, midPt.y + 0.15);
  for (const sx of [-0.36, 0.36]) {
    const strut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.065, strutH, 8),
      woodMat,
    );
    strut.position.set(sx, strutH * 0.5 - 0.15, midPt.z);
    strut.castShadow = true;
    root.add(strut);
  }

  // Soft landing mat at the base of the Rainbow Slide
  if (!opts.isWaterSlide) {
    const matMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.02, 0.08, 18),
      new THREE.MeshStandardMaterial({ color: 0xffe49e, roughness: 0.9 }),
    );
    matMesh.position.set(0, endY + 0.02, platHalf + L + 0.65);
    matMesh.receiveShadow = true;
    root.add(matMesh);
  }

  // Generous invisible click hitbox wrapping tower + chute so users can click anywhere on the slide!
  const hitbox = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, H + 1.4, L + 2.5),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitbox.position.set(0, (H + 0.7) * 0.5, L * 0.32);
  hitbox.userData.slideId = opts.id;
  root.add(hitbox);

  root.updateMatrixWorld(true);
  const localToWorld = (v: THREE.Vector3, out = new THREE.Vector3()) =>
    out.copy(v).applyMatrix4(root.matrixWorld);

  const entryPos = localToWorld(new THREE.Vector3(0, 0, ladderFootZ - 0.48));
  entryPos.y = park.getTerrainHeight(entryPos.x, entryPos.z);

  const rawLand = localToWorld(new THREE.Vector3(0, 0, platHalf + L + 1.35));
  const landTerrainY = park.getTerrainHeight(rawLand.x, rawLand.z);
  rawLand.y = opts.isWaterSlide ? Math.max(landTerrainY, park.waterLevel - 0.12) : landTerrainY;

  const shoreReturnPos = localToWorld(new THREE.Vector3(1.15, 0, ladderFootZ - 0.2));
  shoreReturnPos.y = park.getTerrainHeight(shoreReturnPos.x, shoreReturnPos.z);

  // Register tower footprint as a clean obstacle so plushies steer smoothly around the posts
  park.obstacles.push({ x: opts.x, z: opts.z, radius: 0.92 });

  const climbStartLocal = new THREE.Vector3(0, 0.05, ladderFootZ - 0.12);
  const climbTopLocal = new THREE.Vector3(0, H + 0.1, -0.05);
  const tmpLocal = new THREE.Vector3();

  const def: SlideDef = {
    id: opts.id,
    label: opts.label,
    isWaterSlide: opts.isWaterSlide,
    entryPos,
    ladderDirYaw: opts.rotY,
    slideYaw: opts.rotY,
    landingPos: rawLand,
    shoreReturnPos,
    hitbox,
    occupiedBy: null,
    sampleClimb(t, out) {
      const clamped = THREE.MathUtils.clamp(t, 0, 1);
      tmpLocal.lerpVectors(climbStartLocal, climbTopLocal, clamped);
      // Cute rung-hop bounce as the plush climbs!
      tmpLocal.y += Math.abs(Math.sin(clamped * Math.PI * rungCount)) * 0.14;
      return localToWorld(tmpLocal, out);
    },
    sampleChute(t, out) {
      const clamped = THREE.MathUtils.clamp(t, 0, 1);
      chuteCurve.getPoint(clamped, tmpLocal);
      tmpLocal.y += 0.08;
      return localToWorld(tmpLocal, out);
    },
    boostSpin() {
      spinSpeed.value = 14.0;
    },
  };

  return { def, group: root, pinwheel, waterTex, spinSpeed };
}

export function createParkSlides(park: ParkWorld): ParkSlidesRig {
  const group = new THREE.Group();

  // 1. Rainbow Playground Slide on the sunny front-right meadow (facing center-front meadow)
  const rainbow = createSingleSlide(park, {
    id: 'rainbow',
    label: 'Rainbow Slide',
    isWaterSlide: false,
    x: 5.9,
    z: 4.8,
    rotY: -1.85,
    platformHeight: 2.35,
    chuteLength: 3.1,
    endYOffset: 0.02,
  });
  group.add(rainbow.group);

  // 2. Pond Splash Water Slide on the SE sandy shore plunging straight into Lilypad Pond!
  const water = createSingleSlide(park, {
    id: 'water',
    label: 'Pond Water Slide',
    isWaterSlide: true,
    x: 8.45,
    z: 0.35,
    rotY: -2.28,
    platformHeight: 2.05,
    chuteLength: 2.65,
    endYOffset: 0.05,
  });
  group.add(water.group);

  const built = [rainbow, water];
  const slides = built.map((b) => b.def);

  return {
    group,
    slides,
    getSlideById: (id) => slides.find((s) => s.id === id),
    getHitboxes: () => slides.map((s) => s.hitbox),
    update(delta: number, elapsed: number) {
      for (const b of built) {
        if (b.pinwheel) {
          b.spinSpeed.value = THREE.MathUtils.lerp(b.spinSpeed.value, 1.8, 1 - Math.exp(-delta * 1.4));
          b.pinwheel.rotation.z -= delta * b.spinSpeed.value;
        }
        if (b.waterTex) {
          // Animated glistening water flowing down the Pond Water Slide!
          b.waterTex.offset.y = -(elapsed * 0.95) % 1;
        }
      }
    },
  };
}
