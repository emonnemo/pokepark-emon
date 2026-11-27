import * as THREE from 'three';
import type { ParkWorld } from '../scene/parkWorld';
import type { ParticleSystem } from './particles';
import type { CozySoundRig } from '../audio/soundEffects';

export type ParkToyKind = 'ball' | 'berry';
export type BerryFlavor = 'Oran Berry' | 'Pecha Berry' | 'Sitrus Berry';

export interface ActiveToy {
  id: number;
  kind: ParkToyKind;
  label: string;
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
  resting: boolean;
  boopCooldown: number;
  claimedById: string | null;
  bitesTaken: number;
  consumed: boolean;
}

export interface ActiveBubble {
  id: number;
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
  phase: number;
  popped: boolean;
}

export interface MusicBoxState {
  active: boolean;
  position: THREE.Vector3;
  beatPhase: number;
}

export interface CushionState {
  active: boolean;
  position: THREE.Vector3;
}

export interface ToySystem {
  group: THREE.Group;
  toys: ActiveToy[];
  bubbles: ActiveBubble[];
  musicBox: MusicBoxState;
  cushion: CushionState;
  tossBall: (fromPos: THREE.Vector3, targetGround: THREE.Vector3) => void;
  dropBerry: (targetGround: THREE.Vector3) => void;
  placeMusicBox: (targetGround: THREE.Vector3) => void;
  removeMusicBox: () => void;
  placeCushion: (targetGround: THREE.Vector3) => void;
  removeCushion: () => void;
  triggerCushionBounce: () => void;
  blowBubbles: (targetGround: THREE.Vector3) => void;
  popBubble: (bubble: ActiveBubble) => void;
  boopBall: (toy: ActiveToy, kickerPos: THREE.Vector3) => void;
  nibbleBerry: (toy: ActiveToy) => boolean;
  update: (delta: number, elapsed: number) => void;
}

const BERRY_SPECS: Array<{ flavor: BerryFlavor; color: number; leafColor: number }> = [
  { flavor: 'Oran Berry', color: 0x4ca2ff, leafColor: 0x5cc458 },
  { flavor: 'Pecha Berry', color: 0xff8bb5, leafColor: 0x67cc5e },
  { flavor: 'Sitrus Berry', color: 0xffd24c, leafColor: 0x58ba56 },
];

function createPlushPokeBallMesh(): THREE.Group {
  const group = new THREE.Group();
  const radius = 0.28;

  const redMat = new THREE.MeshStandardMaterial({ color: 0xe95f55, roughness: 0.78 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfbf6ea, roughness: 0.82 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x353230, roughness: 0.68 });

  const topGeo = new THREE.SphereGeometry(radius, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.46);
  const top = new THREE.Mesh(topGeo, redMat);
  top.castShadow = true;
  group.add(top);

  const botGeo = new THREE.SphereGeometry(
    radius,
    20,
    12,
    0,
    Math.PI * 2,
    Math.PI * 0.54,
    Math.PI * 0.46,
  );
  const bot = new THREE.Mesh(botGeo, whiteMat);
  bot.castShadow = true;
  group.add(bot);

  const band = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.96, 18, 12), bandMat);
  group.add(band);

  const btnRing = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.05, 16), bandMat);
  btnRing.rotation.x = Math.PI / 2;
  btnRing.position.z = radius * 0.92;
  group.add(btnRing);

  const btnCore = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.062, 16), whiteMat);
  btnCore.rotation.x = Math.PI / 2;
  btnCore.position.z = radius * 0.94;
  group.add(btnCore);

  return group;
}

function createBerryMesh(color: number, leafColor: number): THREE.Group {
  const group = new THREE.Group();

  const berryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.44 });
  const leafMat = new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.75 });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x7c5534, roughness: 0.9 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), berryMat);
  body.scale.set(1.04, 0.94, 1.04);
  body.position.y = 0.2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.12, 8), stemMat);
  stem.position.y = 0.42;
  group.add(stem);

  for (const side of [-1, 1]) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), leafMat);
    leaf.scale.set(1.4, 0.32, 0.75);
    leaf.position.set(side * 0.1, 0.41, 0);
    leaf.rotation.z = -side * 0.35;
    group.add(leaf);
  }

  return group;
}

function createMusicBoxMesh(): { group: THREE.Group; crank: THREE.Group } {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc98a52, roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.72 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    roughness: 0.35,
    metalness: 0.55,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.52), woodMat);
  base.position.y = 0.21;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 0.56), trimMat);
  lid.position.y = 0.45;
  lid.castShadow = true;
  group.add(lid);

  // Cute golden musical emblem button on top
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), goldMat);
  gem.position.y = 0.58;
  group.add(gem);

  // Rotating side wind-up key
  const crank = new THREE.Group();
  crank.position.set(0.36, 0.24, 0);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.14, 8), goldMat);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = 0.06;
  crank.add(shaft);

  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 8, 16), goldMat);
  bow.position.x = 0.15;
  bow.rotation.y = Math.PI / 2;
  crank.add(bow);
  group.add(crank);

  return { group, crank };
}

function createBouncyCushionMesh(): THREE.Group {
  const group = new THREE.Group();
  const coralMat = new THREE.MeshStandardMaterial({ color: 0xf27d63, roughness: 0.86 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff5e0, roughness: 0.88 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.55 });

  // Giant plump Poké-inspired bouncy trampoline cushion!
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.34, 28), coralMat);
  body.position.y = 0.17;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const topPad = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.92, 0.12, 28), creamMat);
  topPad.position.y = 0.36;
  topPad.receiveShadow = true;
  group.add(topPad);

  const centerBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.08, 20), goldMat);
  centerBtn.position.y = 0.43;
  group.add(centerBtn);

  return group;
}

export function createToySystem(
  park: ParkWorld,
  particles: ParticleSystem,
  sound?: CozySoundRig,
): ToySystem {
  const group = new THREE.Group();
  const toys: ActiveToy[] = [];
  const bubbles: ActiveBubble[] = [];
  let nextId = 1;
  let berryCycle = 0;

  // Wind-up Music Box (max 1 active at a time)
  const musicVisual = createMusicBoxMesh();
  musicVisual.group.visible = false;
  group.add(musicVisual.group);

  const musicBox: MusicBoxState = {
    active: false,
    position: new THREE.Vector3(),
    beatPhase: 0,
  };
  let musicStep = 0;
  let musicNoteTimer = 0;
  let musicAge = 0;

  // Bouncy Plush Trampoline Cushion (max 1 active at a time)
  const cushionMesh = createBouncyCushionMesh();
  cushionMesh.visible = false;
  group.add(cushionMesh);

  const cushion: CushionState = {
    active: false,
    position: new THREE.Vector3(),
  };
  let cushionSquish = 0;

  // Shared iridescent bubble geometry/material colors
  const bubbleGeo = new THREE.SphereGeometry(0.24, 16, 12);
  const bubbleColors = [0xd6f4ff, 0xffe2f6, 0xe8ffea, 0xfff5d4];

  function removeToyAt(index: number): void {
    const toy = toys[index];
    group.remove(toy.mesh);
    toys.splice(index, 1);
  }

  function removeBubbleAt(index: number): void {
    const b = bubbles[index];
    group.remove(b.mesh);
    (b.mesh.material as THREE.Material).dispose();
    bubbles.splice(index, 1);
  }

  return {
    group,
    toys,
    bubbles,
    musicBox,
    cushion,
    tossBall(fromPos: THREE.Vector3, targetGround: THREE.Vector3) {
      for (let i = toys.length - 1; i >= 0; i--) {
        if (toys[i].kind === 'ball') {
          particles.spawnHopDust(toys[i].position);
          removeToyAt(i);
        }
      }

      const mesh = createPlushPokeBallMesh();
      const dir = targetGround.clone().sub(fromPos);
      dir.y = 0;
      if (dir.lengthSq() < 0.01) dir.set(0, 0, -1);
      dir.normalize();

      const spawnPos = targetGround
        .clone()
        .addScaledVector(dir, -4.6)
        .add(new THREE.Vector3(0, 3.2, 0));

      const flightTime = 0.62;
      const gravity = 15.0;
      const vx = (targetGround.x - spawnPos.x) / flightTime;
      const vz = (targetGround.z - spawnPos.z) / flightTime;
      const vy =
        (targetGround.y + 0.28 - spawnPos.y + 0.5 * gravity * flightTime * flightTime) /
        flightTime;

      mesh.position.copy(spawnPos);
      group.add(mesh);
      sound?.playTossBall();

      toys.push({
        id: nextId++,
        kind: 'ball',
        label: 'Poké Ball',
        mesh,
        position: spawnPos,
        velocity: new THREE.Vector3(vx, vy, vz),
        age: 0,
        maxAge: 28,
        resting: false,
        boopCooldown: 0,
        claimedById: null,
        bitesTaken: 0,
        consumed: false,
      });
    },
    dropBerry(targetGround: THREE.Vector3) {
      const berryIndices = toys
        .map((t, i) => (t.kind === 'berry' ? i : -1))
        .filter((i) => i >= 0);
      if (berryIndices.length >= 5) {
        removeToyAt(berryIndices[0]);
      }

      const spec = BERRY_SPECS[berryCycle % BERRY_SPECS.length];
      berryCycle++;

      const mesh = createBerryMesh(spec.color, spec.leafColor);
      const spawnPos = new THREE.Vector3(targetGround.x, targetGround.y + 2.4, targetGround.z);
      mesh.position.copy(spawnPos);
      group.add(mesh);
      sound?.playDropBerry();

      toys.push({
        id: nextId++,
        kind: 'berry',
        label: spec.flavor,
        mesh,
        position: spawnPos,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 0.4,
          1.2,
          (Math.random() - 0.5) * 0.4,
        ),
        age: 0,
        maxAge: 35,
        resting: false,
        boopCooldown: 0,
        claimedById: null,
        bitesTaken: 0,
        consumed: false,
      });
    },
    placeMusicBox(targetGround: THREE.Vector3) {
      const y = park.getTerrainHeight(targetGround.x, targetGround.z);
      musicBox.position.set(targetGround.x, y, targetGround.z);
      musicBox.active = true;
      musicAge = 0;
      musicStep = 0;
      musicNoteTimer = 0.05;
      musicVisual.group.position.copy(musicBox.position);
      musicVisual.group.visible = true;
      particles.spawnSparkles(musicBox.position.clone().add(new THREE.Vector3(0, 0.5, 0)), 5);
    },
    removeMusicBox() {
      if (!musicBox.active) return;
      particles.spawnHopDust(musicBox.position);
      musicBox.active = false;
      musicVisual.group.visible = false;
    },
    placeCushion(targetGround: THREE.Vector3) {
      const y = park.getTerrainHeight(targetGround.x, targetGround.z);
      cushion.position.set(targetGround.x, y, targetGround.z);
      cushion.active = true;
      cushionMesh.position.copy(cushion.position);
      cushionMesh.visible = true;
      cushionSquish = 1.0;
      particles.spawnSparkles(cushion.position.clone().add(new THREE.Vector3(0, 0.5, 0)), 6);
      sound?.playBoing();
    },
    removeCushion() {
      if (!cushion.active) return;
      particles.spawnHopDust(cushion.position);
      cushion.active = false;
      cushionMesh.visible = false;
    },
    triggerCushionBounce() {
      cushionSquish = 1.0;
      particles.spawnSparkles(cushion.position.clone().add(new THREE.Vector3(0, 0.55, 0)), 7);
      sound?.playBoing();
    },
    blowBubbles(targetGround: THREE.Vector3) {
      sound?.playBubbleBlow();
      const count = 6;
      for (let i = 0; i < count; i++) {
        if (bubbles.length >= 18) {
          removeBubbleAt(0);
        }
        const mat = new THREE.MeshStandardMaterial({
          color: bubbleColors[(nextId + i) % bubbleColors.length],
          emissive: 0x99d9ff,
          emissiveIntensity: 0.25,
          roughness: 0.08,
          metalness: 0.15,
          transparent: true,
          opacity: 0.52,
        });
        const mesh = new THREE.Mesh(bubbleGeo, mat);
        const scale = 0.72 + Math.random() * 0.58;
        mesh.scale.setScalar(scale);

        const pos = new THREE.Vector3(
          targetGround.x + (Math.random() - 0.5) * 1.4,
          targetGround.y + 0.55 + Math.random() * 0.55,
          targetGround.z + (Math.random() - 0.5) * 1.4,
        );
        mesh.position.copy(pos);
        group.add(mesh);

        bubbles.push({
          id: nextId++,
          mesh,
          position: pos,
          velocity: new THREE.Vector3(
            (Math.random() - 0.5) * 0.9,
            0.28 + Math.random() * 0.26,
            (Math.random() - 0.5) * 0.9,
          ),
          age: 0,
          maxAge: 7.5 + Math.random() * 3.5,
          phase: Math.random() * Math.PI * 2,
          popped: false,
        });
      }
    },
    popBubble(bubble: ActiveBubble) {
      if (bubble.popped) return;
      bubble.popped = true;
      particles.spawnSparkles(bubble.position, 4);
      sound?.playBubblePop();
    },
    boopBall(toy: ActiveToy, kickerPos: THREE.Vector3) {
      if (toy.kind !== 'ball' || toy.boopCooldown > 0) return;
      const away = new THREE.Vector3(
        toy.position.x - kickerPos.x,
        0,
        toy.position.z - kickerPos.z,
      );
      if (away.lengthSq() < 0.001) {
        away.set(Math.random() - 0.5, 0, Math.random() - 0.5);
      }
      away.normalize();
      const distFromCenter = Math.hypot(toy.position.x, toy.position.z);
      if (distFromCenter > park.walkableRadius - 2.6) {
        away.x = -toy.position.x / distFromCenter + (Math.random() - 0.5) * 0.4;
        away.z = -toy.position.z / distFromCenter + (Math.random() - 0.5) * 0.4;
        away.normalize();
      }

      toy.velocity.set(away.x * 4.4, 3.6, away.z * 4.4);
      toy.resting = false;
      toy.boopCooldown = 1.4;
      toy.age = Math.max(0, toy.age - 6);
      particles.spawnSparkles(toy.position.clone().add(new THREE.Vector3(0, 0.3, 0)), 5);
      sound?.playBoopBall();
    },
    nibbleBerry(toy: ActiveToy): boolean {
      if (toy.kind !== 'berry' || toy.consumed) return true;
      toy.bitesTaken += 1;
      particles.spawnSparkles(toy.position.clone().add(new THREE.Vector3(0, 0.25, 0)), 3);
      if (toy.bitesTaken >= 3) {
        toy.consumed = true;
        particles.spawnHearts(toy.position.clone().add(new THREE.Vector3(0, 0.4, 0)), 4);
        sound?.playNibble(true);
        return true;
      }
      sound?.playNibble(false);
      const scale = Math.max(0.35, 1 - toy.bitesTaken * 0.28);
      toy.mesh.scale.setScalar(scale);
      return false;
    },
    update(delta: number, elapsed: number) {
      const gravity = 15.0;

      // Update active Music Box wind-up melody
      if (musicBox.active) {
        musicAge += delta;
        musicBox.beatPhase = elapsed * 5.2;
        musicVisual.crank.rotation.x += delta * 3.4;
        const pulse = 1 + Math.sin(musicBox.beatPhase) * 0.035;
        musicVisual.group.scale.set(1 / Math.sqrt(pulse), pulse, 1 / Math.sqrt(pulse));

        musicNoteTimer -= delta;
        if (musicNoteTimer <= 0) {
          musicNoteTimer = 0.42;
          sound?.playMusicBoxNote(musicStep);
          if (musicStep % 3 === 0) {
            particles.spawnEmote(
              musicBox.position.clone().add(new THREE.Vector3(0, 0.55, 0)),
              'music',
            );
          }
          musicStep += 1;
        }
        if (musicAge > 32) {
          this.removeMusicBox();
        }
      }

      // Springy cushion squish animation
      if (cushion.active && cushionSquish > 0.001) {
        cushionSquish = Math.max(0, cushionSquish - delta * 2.6);
        const wobble = Math.sin(cushionSquish * Math.PI * 3) * cushionSquish * 0.28;
        cushionMesh.scale.set(1 + wobble * 0.5, 1 - wobble, 1 + wobble * 0.5);
      } else if (cushion.active) {
        cushionMesh.scale.set(1, 1, 1);
      }

      // Update floating Bubbles
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i];
        b.age += delta;
        if (b.popped || b.age >= b.maxAge || b.position.y > 7.5) {
          if (!b.popped && b.age >= b.maxAge) {
            particles.spawnSparkles(b.position, 2);
          }
          removeBubbleAt(i);
          continue;
        }
        b.position.x += (b.velocity.x + Math.sin(elapsed * 2.1 + b.phase) * 0.35) * delta;
        b.position.y += b.velocity.y * delta;
        b.position.z += (b.velocity.z + Math.cos(elapsed * 1.8 + b.phase) * 0.35) * delta;
        b.mesh.position.copy(b.position);
        const wobble = 1 + Math.sin(elapsed * 5.0 + b.phase) * 0.06;
        b.mesh.scale.set(wobble, 1 / wobble, wobble);
      }

      // Update Balls & Berries
      for (let i = toys.length - 1; i >= 0; i--) {
        const toy = toys[i];
        toy.age += delta;
        toy.boopCooldown = Math.max(0, toy.boopCooldown - delta);

        if (toy.consumed || toy.age >= toy.maxAge) {
          particles.spawnHopDust(toy.position);
          removeToyAt(i);
          continue;
        }

        const radius = toy.kind === 'ball' ? 0.28 : 0.0;
        const groundY = park.getTerrainHeight(toy.position.x, toy.position.z) + radius;

        toy.velocity.y -= gravity * delta;
        toy.position.addScaledVector(toy.velocity, delta);

        if (toy.position.y <= groundY) {
          toy.position.y = groundY;
          if (Math.abs(toy.velocity.y) > 1.2) {
            toy.velocity.y = -toy.velocity.y * (toy.kind === 'ball' ? 0.56 : 0.34);
            toy.velocity.x *= 0.82;
            toy.velocity.z *= 0.82;
            particles.spawnHopDust(
              new THREE.Vector3(toy.position.x, groundY - radius, toy.position.z),
            );
          } else {
            toy.velocity.y = 0;
            toy.resting = true;
          }
        }

        if (toy.position.y <= groundY + 0.02) {
          const drag = Math.exp(-delta * (toy.kind === 'ball' ? 1.85 : 6.0));
          toy.velocity.x *= drag;
          toy.velocity.z *= drag;
        }

        const r = Math.hypot(toy.position.x, toy.position.z);
        const maxR = park.walkableRadius - 0.8;
        if (r > maxR && r > 0.001) {
          const nx = toy.position.x / r;
          const nz = toy.position.z / r;
          toy.position.x = nx * maxR;
          toy.position.z = nz * maxR;
          const dot = toy.velocity.x * nx + toy.velocity.z * nz;
          if (dot > 0) {
            toy.velocity.x -= 1.6 * dot * nx;
            toy.velocity.z -= 1.6 * dot * nz;
          }
        }

        if (park.isInsidePond(toy.position.x, toy.position.z, 0.35)) {
          const pc = park.zones.pond.center;
          const dx = toy.position.x - pc.x;
          const dz = toy.position.z - pc.y;
          const len = Math.hypot(dx, dz) || 1;
          toy.position.x += (dx / len) * 0.22;
          toy.position.z += (dz / len) * 0.22;
          toy.velocity.x = (dx / len) * 1.8;
          toy.velocity.z = (dz / len) * 1.8;
          toy.velocity.y = Math.max(toy.velocity.y, 1.5);
        }

        toy.mesh.position.copy(toy.position);

        if (toy.kind === 'ball') {
          const speed = Math.hypot(toy.velocity.x, toy.velocity.z);
          if (speed > 0.05) {
            toy.mesh.rotation.x += toy.velocity.z * delta * 3.1;
            toy.mesh.rotation.z -= toy.velocity.x * delta * 3.1;
          }
        } else if (toy.resting) {
          toy.mesh.rotation.y = Math.sin(elapsed * 2.2 + toy.id) * 0.25;
        }
      }
    },
  };
}
