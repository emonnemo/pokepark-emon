import * as THREE from 'three';
import type { ParticleSystem } from '../interaction/particles';
import type { CozySoundRig } from '../audio/soundEffects';

export interface PlushAnimRig {
  plushId: string;
  // Kaoya articulated parts (reparented from kaoya.glb)
  headPivot?: THREE.Group;
  leftArmPivot?: THREE.Group;
  rightArmPivot?: THREE.Group;
  // Udon tail part (reparented from udon.glb)
  tailPivot?: THREE.Group;
  tailMesh?: THREE.Object3D;
}

export interface SignatureMoveMeta {
  buttonLabel: string;
  moodText: string;
}

export const SIGNATURE_MOVES: Record<string, SignatureMoveMeta> = {
  munchy: {
    buttonLabel: '🍓 Big Feast',
    moodText: 'Opening WIDE for a giant berry feast!',
  },
  kaoya: {
    buttonLabel: '❓ Confused',
    moodText: 'Psy... duck?! So confused!',
  },
  udon: {
    buttonLabel: '🚀 Tail Cannon',
    moodText: 'Shooting out tails & growing new ones!',
  },
};

interface FlyingTail {
  mesh: THREE.Object3D;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
  maxAge: number;
}

interface ConfusionRing {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

/**
 * Reparent named sub-meshes from loaded GLB models into clean pivot groups
 * so Kaoya can lift both flippers to his head & tilt it, and Udon can shoot/regrow his tail.
 */
export function buildPlushAnimRig(plushId: string, gltfScene: THREE.Group): PlushAnimRig {
  const rig: PlushAnimRig = { plushId };
  gltfScene.updateMatrixWorld(true);

  if (plushId === 'munchy') {
    const headParts: THREE.Object3D[] = [];
    const leftArmParts: THREE.Object3D[] = [];
    const rightArmParts: THREE.Object3D[] = [];

    gltfScene.traverse((child) => {
      if (child === gltfScene) return;
      const n = child.name;
      if (/^Munchy(Head|Ear|Eye|Pupil|Fang)/.test(n)) {
        headParts.push(child);
      } else if (/^Munchy(Arm|Finger)_Left/.test(n)) {
        leftArmParts.push(child);
      } else if (/^Munchy(Arm|Finger)_Right/.test(n)) {
        rightArmParts.push(child);
      }
    });

    const createPivot = (name: string, pos: THREE.Vector3, parts: THREE.Object3D[]) => {
      if (parts.length === 0) return undefined;
      const pivot = new THREE.Group();
      pivot.name = name;
      pivot.position.copy(pos);
      gltfScene.add(pivot);
      pivot.updateMatrixWorld(true);
      for (const p of parts) {
        pivot.attach(p);
      }
      return pivot;
    };

    rig.headPivot = createPivot('MunchyHeadPivot', new THREE.Vector3(0, 0.72, 0.0), headParts);
    rig.leftArmPivot = createPivot(
      'MunchyLeftArmPivot',
      new THREE.Vector3(0.24, 0.56, 0.01),
      leftArmParts,
    );
    rig.rightArmPivot = createPivot(
      'MunchyRightArmPivot',
      new THREE.Vector3(-0.24, 0.56, 0.01),
      rightArmParts,
    );
  } else if (plushId === 'kaoya') {
    const headParts: THREE.Object3D[] = [];
    const leftArmParts: THREE.Object3D[] = [];
    const rightArmParts: THREE.Object3D[] = [];

    gltfScene.traverse((child) => {
      if (child === gltfScene) return;
      const n = child.name;
      if (/^Kaoya(Head|Beak|Nostril|Hair|Eye|Pupil)/.test(n)) {
        headParts.push(child);
      } else if (/^Kaoya(Arm|Finger)_Left/.test(n)) {
        leftArmParts.push(child);
      } else if (/^Kaoya(Arm|Finger)_Right/.test(n)) {
        rightArmParts.push(child);
      }
    });

    const createPivot = (name: string, pos: THREE.Vector3, parts: THREE.Object3D[]) => {
      if (parts.length === 0) return undefined;
      const pivot = new THREE.Group();
      pivot.name = name;
      pivot.position.copy(pos);
      gltfScene.add(pivot);
      pivot.updateMatrixWorld(true);
      for (const p of parts) {
        pivot.attach(p);
      }
      return pivot;
    };

    // Normalized Kaoya height = 1.38; neck sits around y = 0.65, shoulders at (±0.28, 0.56, 0.02)
    rig.headPivot = createPivot('KaoyaHeadPivot', new THREE.Vector3(0, 0.66, 0.01), headParts);
    rig.leftArmPivot = createPivot(
      'KaoyaLeftArmPivot',
      new THREE.Vector3(0.28, 0.57, 0.02),
      leftArmParts,
    );
    rig.rightArmPivot = createPivot(
      'KaoyaRightArmPivot',
      new THREE.Vector3(-0.28, 0.57, 0.02),
      rightArmParts,
    );
  } else if (plushId === 'udon') {
    let tailObj: THREE.Object3D | undefined;
    gltfScene.traverse((child) => {
      if (child.name === 'UdonTail') {
        tailObj = child;
      }
    });

    if (tailObj) {
      // Normalized Udon rump tail root sits near (0, 0.28, -0.48)
      const tailPivot = new THREE.Group();
      tailPivot.name = 'UdonTailPivot';
      tailPivot.position.set(0, 0.28, -0.46);
      gltfScene.add(tailPivot);
      tailPivot.updateMatrixWorld(true);
      tailPivot.attach(tailObj);
      rig.tailPivot = tailPivot;
      rig.tailMesh = tailObj;
    }
  }

  return rig;
}

function createGiantSnackBerry(color = 0x4ea6ff, scale = 1.0): THREE.Group {
  const g = new THREE.Group();
  const berryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.36 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x5cc458, roughness: 0.72 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 14), berryMat);
  body.castShadow = true;
  g.add(body);

  for (const side of [-1, 1]) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), leafMat);
    leaf.scale.set(1.4, 0.35, 0.75);
    leaf.position.set(side * 0.14, 0.31, 0);
    leaf.rotation.z = -side * 0.35;
    g.add(leaf);
  }
  g.scale.setScalar(scale);
  return g;
}

/**
 * Cute cartoon-plush wide-open mouth mounted on Munchy's face when inhaling giant berries!
 */
function createBigOpenMouth(): THREE.Group {
  const g = new THREE.Group();

  // Outer cream plush rim so the wide-open mouth blends seamlessly with Munchy's lower face
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe6d9bf, roughness: 0.9 });
  const rim = new THREE.Mesh(new THREE.SphereGeometry(0.225, 20, 14), rimMat);
  rim.scale.set(1.12, 1.04, 0.35);
  rim.position.set(0, 0, -0.02);
  g.add(rim);

  // Deep dark-berry open mouth interior
  const cavityMat = new THREE.MeshStandardMaterial({ color: 0x591424, roughness: 0.75 });
  const cavity = new THREE.Mesh(new THREE.SphereGeometry(0.195, 20, 14), cavityMat);
  cavity.scale.set(1.06, 0.96, 0.36);
  cavity.position.set(0, 0, 0.01);
  g.add(cavity);

  // Cute plump pink tongue inside the lower half of the open mouth
  const tongueMat = new THREE.MeshStandardMaterial({ color: 0xf47b93, roughness: 0.6 });
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 12), tongueMat);
  tongue.scale.set(1.15, 0.65, 0.42);
  tongue.position.set(0, -0.075, 0.045);
  g.add(tongue);

  // Two cute little white triangular bottom fangs peeking up at the corners!
  const fangMat = new THREE.MeshStandardMaterial({ color: 0xfffcf5, roughness: 0.55 });
  const fangGeo = new THREE.ConeGeometry(0.036, 0.078, 4);
  for (const side of [-1, 1]) {
    const fang = new THREE.Mesh(fangGeo, fangMat);
    fang.position.set(side * 0.11, -0.105, 0.055);
    fang.rotation.z = -side * 0.18;
    g.add(fang);
  }

  return g;
}

export interface SignatureEffectsSystem {
  group: THREE.Group;
  launchFlyingTail: (
    tailSource: THREE.Object3D,
    worldPos: THREE.Vector3,
    worldQuat: THREE.Quaternion,
    backwardDir: THREE.Vector3,
  ) => void;
  spawnConfusionRing: (worldPos: THREE.Vector3) => void;
  createGiantSnack: (color?: number, scale?: number) => THREE.Group;
  createBigOpenMouth: () => THREE.Group;
  update: (delta: number) => void;
}

export function createSignatureEffects(
  particles: ParticleSystem,
  sound?: CozySoundRig,
): SignatureEffectsSystem {
  const group = new THREE.Group();
  const flyingTails: FlyingTail[] = [];
  const rings: ConfusionRing[] = [];
  const ringGeo = new THREE.TorusGeometry(0.32, 0.032, 10, 28);

  return {
    group,
    launchFlyingTail(tailSource, worldPos, worldQuat, backwardDir) {
      const clone = tailSource.clone(true);
      clone.position.copy(worldPos);
      clone.quaternion.copy(worldQuat);
      clone.scale.setScalar(1.0);
      group.add(clone);

      const dir = backwardDir.clone().normalize();
      const vel = new THREE.Vector3(
        dir.x * (4.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.2,
        4.6 + Math.random() * 1.1,
        dir.z * (4.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.2,
      );
      flyingTails.push({
        mesh: clone,
        velocity: vel,
        spin: new THREE.Vector3(6.5, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 4),
        age: 0,
        maxAge: 1.55,
      });

      particles.spawnSparkles(worldPos, 5);
      sound?.playTailShoot();
    },
    spawnConfusionRing(worldPos) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xc29cff,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.position.copy(worldPos);
      mesh.rotation.x = Math.PI / 2;
      group.add(mesh);
      rings.push({ mesh, age: 0, maxAge: 1.05 });
    },
    createGiantSnack: createGiantSnackBerry,
    createBigOpenMouth,
    update(delta) {
      // Flying Slowpoke tail projectiles!
      for (let i = flyingTails.length - 1; i >= 0; i--) {
        const ft = flyingTails[i];
        ft.age += delta;
        ft.velocity.y -= 12.5 * delta;
        ft.mesh.position.addScaledVector(ft.velocity, delta);
        ft.mesh.rotation.x += ft.spin.x * delta;
        ft.mesh.rotation.y += ft.spin.y * delta;
        ft.mesh.rotation.z += ft.spin.z * delta;

        if (ft.mesh.position.y < 0.15 && ft.velocity.y < 0) {
          ft.mesh.position.y = 0.15;
          ft.velocity.y = -ft.velocity.y * 0.45;
          ft.velocity.x *= 0.65;
          ft.velocity.z *= 0.65;
          particles.spawnHopDust(ft.mesh.position);
        }

        if (ft.age > ft.maxAge - 0.25) {
          const shrink = Math.max(0.01, (ft.maxAge - ft.age) / 0.25);
          ft.mesh.scale.setScalar(shrink);
        }

        if (ft.age >= ft.maxAge) {
          particles.spawnSparkles(ft.mesh.position, 4);
          group.remove(ft.mesh);
          flyingTails.splice(i, 1);
        }
      }

      // Psyduck confusion psychic rings
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.age += delta;
        if (r.age >= r.maxAge) {
          group.remove(r.mesh);
          (r.mesh.material as THREE.Material).dispose();
          rings.splice(i, 1);
          continue;
        }
        const t = r.age / r.maxAge;
        r.mesh.scale.setScalar(0.55 + t * 2.5);
        r.mesh.position.y += delta * 0.65;
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.82;
      }
    },
  };
}
