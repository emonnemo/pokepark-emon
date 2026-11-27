import * as THREE from 'three';
import type { ParkWorld, ParkZoneId } from '../scene/parkWorld';
import type { WeatherKind } from '../scene/weather';
import type { ParticleSystem } from '../interaction/particles';
import type { ActiveToy, ToySystem } from '../interaction/toys';
import { createAccessoryMesh, type AccessoryId } from './accessories';
import type { PlushEntry } from './plushRegistry';

export type PlushState =
  | 'idle'
  | 'wander'
  | 'nap'
  | 'admire'
  | 'greet'
  | 'happy'
  | 'chase_toy'
  | 'munch'
  | 'gather'
  | 'dance'
  | 'controlled';

export interface PlayerMoveInput {
  forward: number;
  right: number;
  jumpPressed: boolean;
  cameraYaw: number;
}

export interface PlushActivityCallbacks {
  onBerryMunched?: (plushId: string) => void;
  onBoop?: (plushId: string) => void;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export class PlushAgent {
  readonly entry: PlushEntry;
  readonly root: THREE.Group;
  readonly modelHolder: THREE.Group;
  readonly baseScale: number;

  state: PlushState = 'idle';
  moodText = 'Exploring the park';
  equippedAccessory: AccessoryId = 'none';

  private readonly park: ParkWorld;
  private readonly particles: ParticleSystem;
  private readonly agentIndex: number;
  private accessoryMesh: THREE.Group | null = null;
  private stateTimer = 0;
  private targetPos = new THREE.Vector2();
  private targetZone: ParkZoneId | null = null;
  private targetToy: ActiveToy | null = null;
  private gatherFaceYaw = 0;
  private gatherArrived = false;
  private munchTimer = 0;
  private lookYaw = 0;
  private hopPhase = 0;
  private lastHopCycle = 0;
  private zzzTimer = 0;
  private greetCooldown = 0;
  private toyInterestCooldown = 0;
  private happyJumpTime = 0;
  private happyDuration = 0.95;
  private manualJumpTime = 0;
  private readonly phaseOffset: number;
  private readonly colliderRadius = 0.52;

  constructor(
    entry: PlushEntry,
    root: THREE.Group,
    modelHolder: THREE.Group,
    park: ParkWorld,
    particles: ParticleSystem,
    index: number,
  ) {
    this.entry = entry;
    this.root = root;
    this.modelHolder = modelHolder;
    this.baseScale = entry.scale;
    this.park = park;
    this.particles = particles;
    this.agentIndex = index;
    this.phaseOffset = index * 1.9;
    this.lookYaw = entry.rotY;

    if (entry.startNapping) {
      this.enterNap();
    } else {
      this.enterIdle(1.4 + index * 0.9);
    }
  }

  getWorldPosition(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.root.position);
  }

  getHeadPosition(out = new THREE.Vector3()): THREE.Vector3 {
    out.copy(this.root.position);
    out.y += 1.48 * this.baseScale;
    return out;
  }

  setAccessory(id: AccessoryId, celebrate = false): void {
    if (this.accessoryMesh) {
      this.modelHolder.remove(this.accessoryMesh);
      this.accessoryMesh = null;
    }
    this.equippedAccessory = id;
    const mesh = createAccessoryMesh(id, this.entry.accessoryAnchors);
    if (mesh) {
      mesh.traverse((child) => {
        child.userData.plushId = this.entry.id;
      });
      this.modelHolder.add(mesh);
      this.accessoryMesh = mesh;
    }
    if (celebrate) {
      this.particles.spawnSparkles(this.getHeadPosition(), 5);
    }
  }

  setControlled(active: boolean): void {
    if (active) {
      this.releaseToyClaim();
      this.state = 'controlled';
      this.moodText = 'Hopping around with you!';
      this.manualJumpTime = 0;
      this.modelHolder.rotation.set(0, 0, 0);
    } else if (this.state === 'controlled') {
      this.enterIdle(1.8);
    }
  }

  pet(cameraPosition?: THREE.Vector3): void {
    if (cameraPosition) {
      const dx = cameraPosition.x - this.root.position.x;
      const dz = cameraPosition.z - this.root.position.z;
      this.lookYaw = Math.atan2(dx, dz);
    }

    const wasControlled = this.state === 'controlled';
    if (wasControlled) {
      this.manualJumpTime = 0.55;
    } else {
      this.releaseToyClaim();
      this.state = 'happy';
      this.happyJumpTime = 0;
      this.happyDuration = 1.05;
      this.moodText = 'So happy from pets!';
    }

    this.particles.spawnHearts(this.getHeadPosition(), 6);
  }

  callToGather(spot: THREE.Vector2, faceYaw: number): void {
    if (this.state === 'controlled') return;
    this.releaseToyClaim();
    this.targetPos.copy(spot);
    this.gatherFaceYaw = faceYaw;
    this.gatherArrived = false;
    this.state = 'gather';
    this.stateTimer = 11.0;
    this.hopPhase = 0;
    this.lastHopCycle = 0;
    this.moodText = 'Heard the whistle! On the way!';
    this.particles.spawnEmote(this.getHeadPosition(), 'alert');
  }

  private releaseToyClaim(): void {
    if (this.targetToy && this.targetToy.claimedById === this.entry.id) {
      this.targetToy.claimedById = null;
    }
    this.targetToy = null;
  }

  private isSafePoint(x: number, z: number): boolean {
    if (Math.hypot(x, z) > this.park.walkableRadius - 0.8) return false;
    if (this.park.isInsidePond(x, z, 0.65)) return false;
    for (const obs of this.park.obstacles) {
      if (Math.hypot(x - obs.x, z - obs.z) < obs.radius + this.colliderRadius + 0.15) {
        return false;
      }
    }
    return true;
  }

  private pickDestination(weather: WeatherKind): { pos: THREE.Vector2; zone: ParkZoneId } {
    let zoneId: ParkZoneId = this.entry.favoriteZone;
    if (weather === 'rain' && Math.random() < 0.72) {
      zoneId = 'grove';
    } else if (Math.random() > 0.52) {
      const allZones: ParkZoneId[] = ['picnic', 'pond', 'grove', 'entrance'];
      zoneId = allZones[Math.floor(Math.random() * allZones.length)];
    }

    const zone = this.park.zones[zoneId];

    for (let attempt = 0; attempt < 24; attempt++) {
      let cx = zone.center.x;
      let cz = zone.center.y;
      if (zoneId === 'pond') {
        const a = Math.random() * Math.PI * 2;
        const dist = 4.3 + Math.random() * 1.4;
        cx += Math.cos(a) * dist;
        cz += Math.sin(a) * dist * 0.85;
      } else {
        const a = Math.random() * Math.PI * 2;
        const dist = Math.sqrt(Math.random()) * zone.radius;
        cx += Math.cos(a) * dist;
        cz += Math.sin(a) * dist;
      }
      if (this.isSafePoint(cx, cz)) {
        return { pos: new THREE.Vector2(cx, cz), zone: zoneId };
      }
    }

    return { pos: new THREE.Vector2(-0.5, 2.2), zone: 'picnic' };
  }

  private enterIdle(duration?: number, weather: WeatherKind = 'clear'): void {
    this.releaseToyClaim();
    this.state = 'idle';
    this.stateTimer = duration ?? 2.2 + Math.random() * 2.8;
    if (weather === 'rain') {
      this.moodText = 'Listening to the cozy rain';
    } else if (weather === 'snow') {
      this.moodText = 'Catching soft snowflakes';
    } else if (weather === 'sakura') {
      this.moodText = 'Watching sakura petals drift';
    } else {
      const phrases = [
        'Taking in the sunny breeze',
        'Looking around the park',
        'Wiggling happily in the grass',
      ];
      this.moodText = phrases[Math.floor(Math.random() * phrases.length)];
    }
  }

  private enterWander(weather: WeatherKind): void {
    this.releaseToyClaim();
    const dest = this.pickDestination(weather);
    this.targetPos.copy(dest.pos);
    this.targetZone = dest.zone;
    this.state = 'wander';
    this.stateTimer = 10.0;
    this.hopPhase = 0;
    this.lastHopCycle = 0;
    const label = this.park.zones[dest.zone].label;
    this.moodText =
      weather === 'rain' && dest.zone === 'grove'
        ? 'Sheltering under Shady Grove'
        : `Hopping toward ${label}`;
  }

  private enterNap(): void {
    this.releaseToyClaim();
    this.state = 'nap';
    this.stateTimer = 5.5 + Math.random() * 4.5;
    this.zzzTimer = 0.6;
    const onBlanket = this.park.isOnPicnicBlanket(this.root.position.x, this.root.position.z, 0.4);
    this.moodText = onBlanket ? 'Napping on the picnic blanket' : 'Taking a cozy grass nap';
  }

  private enterAdmire(): void {
    this.releaseToyClaim();
    this.state = 'admire';
    this.stateTimer = 3.0 + Math.random() * 2.5;
    const pondCenter = this.park.zones.pond.center;
    this.lookYaw = Math.atan2(
      pondCenter.x - this.root.position.x,
      pondCenter.y - this.root.position.z,
    );
    this.moodText = 'Watching the lilypads bob';
  }

  private enterGreet(other: PlushAgent): void {
    this.releaseToyClaim();
    this.state = 'greet';
    this.stateTimer = 1.65;
    this.greetCooldown = 12.0;
    this.lookYaw = Math.atan2(
      other.root.position.x - this.root.position.x,
      other.root.position.z - this.root.position.z,
    );
    this.moodText = `Saying hi to ${other.entry.name}!`;
    this.particles.spawnSparkles(this.getHeadPosition(), 4);
    this.particles.spawnEmote(this.getHeadPosition(), 'music');
  }

  private enterChaseToy(toy: ActiveToy): void {
    this.releaseToyClaim();
    this.targetToy = toy;
    if (toy.kind === 'berry' && toy.claimedById === null) {
      toy.claimedById = this.entry.id;
    }
    this.state = 'chase_toy';
    this.stateTimer = 9.0;
    this.hopPhase = 0;
    this.lastHopCycle = 0;
    this.moodText =
      toy.kind === 'ball'
        ? 'Chasing the Poké Ball!'
        : `Smelled a tasty ${toy.label}!`;
    this.particles.spawnEmote(
      this.getHeadPosition(),
      toy.kind === 'ball' ? 'alert' : 'berry',
    );
  }

  private enterMunch(berry: ActiveToy): void {
    this.state = 'munch';
    this.targetToy = berry;
    this.munchTimer = 0.42;
    this.moodText = `Munching a ${berry.label}!`;
  }

  private checkNearbyToysAndMusic(toySystem: ToySystem, callbacks?: PlushActivityCallbacks): void {
    // Opportunistically pop any low bubble right overhead!
    for (const b of toySystem.bubbles) {
      if (b.popped) continue;
      const distXZ = Math.hypot(
        b.position.x - this.root.position.x,
        b.position.z - this.root.position.z,
      );
      if (distXZ < 1.15 && b.position.y < this.root.position.y + 2.3) {
        toySystem.popBubble(b);
        callbacks?.onBoop?.(this.entry.id);
        if (this.state !== 'controlled' && this.state !== 'munch') {
          this.moodText = 'Popped a shiny bubble!';
        }
        break;
      }
    }

    if (this.toyInterestCooldown > 0) return;
    if (
      this.state === 'controlled' ||
      this.state === 'happy' ||
      this.state === 'munch' ||
      this.state === 'chase_toy' ||
      this.state === 'gather'
    ) {
      return;
    }

    // 1. Check balls & berries (highest priority!)
    let bestToy: ActiveToy | null = null;
    let bestScore = Infinity;

    for (const toy of toySystem.toys) {
      if (toy.consumed) continue;
      if (toy.kind === 'berry' && toy.claimedById && toy.claimedById !== this.entry.id) {
        continue;
      }
      const dist = Math.hypot(
        toy.position.x - this.root.position.x,
        toy.position.z - this.root.position.z,
      );
      const maxRange = toy.kind === 'berry' ? 12.5 : 13.5;
      if (dist > maxRange) continue;
      const priorityBias = toy.kind === 'berry' && this.entry.id === 'munchy' ? 0.65 : 1.0;
      const score = dist * priorityBias;
      if (score < bestScore) {
        bestScore = score;
        bestToy = toy;
      }
    }

    if (bestToy) {
      this.enterChaseToy(bestToy);
      return;
    }

    // 2. Check active Wind-Up Music Box -> gather and dance!
    if (toySystem.musicBox.active && this.state !== 'dance') {
      const md = Math.hypot(
        toySystem.musicBox.position.x - this.root.position.x,
        toySystem.musicBox.position.z - this.root.position.z,
      );
      if (md < 12.5) {
        this.state = 'dance';
        this.moodText = 'Dancing to the Music Box!';
        this.particles.spawnEmote(this.getHeadPosition(), 'music');
      }
    }
  }

  private resolveCollisions(allAgents: PlushAgent[]): void {
    let x = this.root.position.x;
    let z = this.root.position.z;

    const r = Math.hypot(x, z);
    const maxR = this.park.walkableRadius - this.colliderRadius;
    if (r > maxR && r > 0.001) {
      x = (x / r) * maxR;
      z = (z / r) * maxR;
    }

    for (const obs of this.park.obstacles) {
      const dx = x - obs.x;
      const dz = z - obs.z;
      const dist = Math.hypot(dx, dz);
      const minDist = obs.radius + this.colliderRadius;
      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const nz = dist > 0.001 ? dz / dist : 0;
        x = obs.x + nx * minDist;
        z = obs.z + nz * minDist;
      }
    }

    for (const other of allAgents) {
      if (other === this) continue;
      const dx = x - other.root.position.x;
      const dz = z - other.root.position.z;
      const dist = Math.hypot(dx, dz);
      const minDist = 1.18;
      if (dist < minDist && dist > 0.001) {
        const push = (minDist - dist) * 0.5;
        x += (dx / dist) * push;
        z += (dz / dist) * push;
      }
    }

    this.root.position.x = x;
    this.root.position.z = z;
  }

  private getGroundY(): number {
    const x = this.root.position.x;
    const z = this.root.position.z;
    const blanketBoost = this.park.isOnPicnicBlanket(x, z, 0.0) ? 0.045 : 0.0;
    return this.park.getTerrainHeight(x, z) + blanketBoost;
  }

  update(
    delta: number,
    elapsed: number,
    allAgents: PlushAgent[],
    toySystem: ToySystem,
    weather: WeatherKind,
    playerInput?: PlayerMoveInput,
    callbacks?: PlushActivityCallbacks,
  ): void {
    this.greetCooldown = Math.max(0, this.greetCooldown - delta);
    this.toyInterestCooldown = Math.max(0, this.toyInterestCooldown - delta);

    this.checkNearbyToysAndMusic(toySystem, callbacks);

    let hopOffsetY = 0;
    let stretchY = 1;
    let squashXZ = 1;
    let waddleZ = 0;
    let napTiltX = 0;

    if (this.state === 'controlled' && playerInput) {
      const hasMove = Math.abs(playerInput.forward) > 0.01 || Math.abs(playerInput.right) > 0.01;
      if (playerInput.jumpPressed && this.manualJumpTime <= 0) {
        this.manualJumpTime = 0.52;
        this.particles.spawnHopDust(this.root.position);
      }

      if (hasMove) {
        const sinY = Math.sin(playerInput.cameraYaw);
        const cosY = Math.cos(playerInput.cameraYaw);
        const fwdX = -sinY;
        const fwdZ = -cosY;
        const rightX = cosY;
        const rightZ = -sinY;

        let mx = fwdX * playerInput.forward + rightX * playerInput.right;
        let mz = fwdZ * playerInput.forward + rightZ * playerInput.right;
        const len = Math.hypot(mx, mz);
        if (len > 0.001) {
          mx /= len;
          mz /= len;
        }

        const speed = this.entry.personality.hopSpeed * 1.45;
        this.root.position.x += mx * speed * delta;
        this.root.position.z += mz * speed * delta;
        this.lookYaw = Math.atan2(mx, mz);

        this.hopPhase += delta * 9.5;
        const hopSin = Math.abs(Math.sin(this.hopPhase));
        hopOffsetY = hopSin * this.entry.personality.hopHeight * 1.1;
        stretchY = 1 + (hopSin - 0.3) * 0.14;
        squashXZ = 1 - (hopSin - 0.3) * 0.08;
        waddleZ = Math.sin(this.hopPhase) * 0.09;
        this.moodText = 'Hopping around with you!';
      } else {
        const breathe = Math.sin(elapsed * 2.4 + this.phaseOffset);
        stretchY = 1 + breathe * 0.035;
        squashXZ = 1 - breathe * 0.018;
        this.moodText = 'Ready to hop! (WASD + Space)';
      }

      if (this.manualJumpTime > 0) {
        this.manualJumpTime = Math.max(0, this.manualJumpTime - delta);
        const jt = 1 - this.manualJumpTime / 0.52;
        const arc = Math.sin(jt * Math.PI);
        hopOffsetY = Math.max(hopOffsetY, arc * 0.85);
        stretchY = 1 + (arc - 0.25) * 0.22;
        squashXZ = 1 - (arc - 0.25) * 0.12;
      }

      for (const toy of toySystem.toys) {
        if (toy.consumed) continue;
        const d = Math.hypot(
          toy.position.x - this.root.position.x,
          toy.position.z - this.root.position.z,
        );
        if (toy.kind === 'ball' && d < 0.85) {
          toySystem.boopBall(toy, this.root.position);
          callbacks?.onBoop?.(this.entry.id);
        } else if (toy.kind === 'berry' && d < 0.8) {
          if (toySystem.nibbleBerry(toy)) {
            callbacks?.onBerryMunched?.(this.entry.id);
          }
        }
      }

      this.resolveCollisions(allAgents);
    } else if (this.state === 'dance') {
      if (!toySystem.musicBox.active) {
        this.enterIdle(2.0, weather);
      } else {
        const mb = toySystem.musicBox.position;
        const angle = (this.agentIndex / Math.max(1, allAgents.length)) * Math.PI * 2 + 0.4;
        const spotX = mb.x + Math.cos(angle) * 2.1;
        const spotZ = mb.z + Math.sin(angle) * 2.1;
        const dx = spotX - this.root.position.x;
        const dz = spotZ - this.root.position.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 0.55) {
          this.lookYaw = Math.atan2(dx, dz);
          const speed = this.entry.personality.hopSpeed * 1.2;
          this.root.position.x += (dx / dist) * speed * delta;
          this.root.position.z += (dz / dist) * speed * delta;
          this.resolveCollisions(allAgents);

          this.hopPhase += delta * 8.0;
          const hopSin = Math.abs(Math.sin(this.hopPhase));
          hopOffsetY = hopSin * this.entry.personality.hopHeight;
          stretchY = 1 + (hopSin - 0.3) * 0.14;
          squashXZ = 1 - (hopSin - 0.3) * 0.08;
        } else {
          // Synchronized happy dance bounce to the Music Box beat!
          this.lookYaw = Math.atan2(mb.x - this.root.position.x, mb.z - this.root.position.z);
          const beat = toySystem.musicBox.beatPhase;
          const bounce = Math.abs(Math.sin(beat));
          hopOffsetY = bounce * 0.28;
          stretchY = 1 + (bounce - 0.3) * 0.15;
          squashXZ = 1 - (bounce - 0.3) * 0.08;
          waddleZ = Math.sin(beat * 0.5 + this.agentIndex) * 0.14;
          this.moodText = 'Dancing to the Music Box!';
        }
      }
    } else if (this.state === 'gather') {
      this.stateTimer -= delta;
      const dx = this.targetPos.x - this.root.position.x;
      const dz = this.targetPos.y - this.root.position.z;
      const dist = Math.hypot(dx, dz);

      if (!this.gatherArrived && dist > 0.36 && this.stateTimer > 4.2) {
        const dirX = dx / dist;
        const dirZ = dz / dist;
        this.lookYaw = Math.atan2(dirX, dirZ);

        const gatherSpeed = this.entry.personality.hopSpeed * 1.48;
        this.root.position.x += dirX * gatherSpeed * delta;
        this.root.position.z += dirZ * gatherSpeed * delta;
        this.resolveCollisions(allAgents);

        this.hopPhase += delta * (8.6 + gatherSpeed * 0.8);
        const hopCycle = Math.floor(this.hopPhase / Math.PI);
        if (hopCycle > this.lastHopCycle) {
          this.lastHopCycle = hopCycle;
          this.particles.spawnHopDust(this.root.position);
        }

        const hopSin = Math.abs(Math.sin(this.hopPhase));
        hopOffsetY = hopSin * this.entry.personality.hopHeight * 1.15;
        stretchY = 1 + (hopSin - 0.3) * 0.16;
        squashXZ = 1 - (hopSin - 0.3) * 0.09;
        waddleZ = Math.sin(this.hopPhase) * 0.1;
      } else {
        if (!this.gatherArrived) {
          this.gatherArrived = true;
          this.stateTimer = Math.max(this.stateTimer, 6.2);
          this.lookYaw = this.gatherFaceYaw;
          this.moodText = 'Ready for a group photo!';
          this.particles.spawnEmote(this.getHeadPosition(), 'music');
          this.particles.spawnSparkles(this.getHeadPosition(), 4);
        }
        const poseBounce = Math.abs(Math.sin(elapsed * 3.8 + this.phaseOffset));
        hopOffsetY = poseBounce * 0.12;
        stretchY = 1 + (poseBounce - 0.3) * 0.08;
        squashXZ = 1 - (poseBounce - 0.3) * 0.05;
        waddleZ = Math.sin(elapsed * 2.4 + this.phaseOffset) * 0.05;
        if (this.stateTimer <= 0) {
          this.enterIdle(2.2, weather);
        }
      }
    } else if (this.state === 'chase_toy') {
      this.stateTimer -= delta;
      const toy = this.targetToy;
      if (!toy || toy.consumed || !toySystem.toys.includes(toy) || this.stateTimer <= 0) {
        this.enterIdle(1.5, weather);
      } else {
        const dx = toy.position.x - this.root.position.x;
        const dz = toy.position.z - this.root.position.z;
        const dist = Math.hypot(dx, dz);
        this.lookYaw = Math.atan2(dx, dz);

        const reachDist = toy.kind === 'ball' ? 0.88 : 0.78;
        if (dist < reachDist) {
          if (toy.kind === 'ball') {
            toySystem.boopBall(toy, this.root.position);
            callbacks?.onBoop?.(this.entry.id);
            this.toyInterestCooldown = 1.1;
            this.state = 'happy';
            this.happyJumpTime = 0;
            this.happyDuration = 0.72;
            this.moodText = 'Booped the Poké Ball!';
          } else {
            this.enterMunch(toy);
          }
        } else {
          const dirX = dx / dist;
          const dirZ = dz / dist;
          const chaseSpeed = this.entry.personality.hopSpeed * 1.38;
          this.root.position.x += dirX * chaseSpeed * delta;
          this.root.position.z += dirZ * chaseSpeed * delta;
          this.resolveCollisions(allAgents);

          this.hopPhase += delta * (8.4 + chaseSpeed * 0.9);
          const hopCycle = Math.floor(this.hopPhase / Math.PI);
          if (hopCycle > this.lastHopCycle) {
            this.lastHopCycle = hopCycle;
            this.particles.spawnHopDust(this.root.position);
          }

          const hopSin = Math.abs(Math.sin(this.hopPhase));
          hopOffsetY = hopSin * this.entry.personality.hopHeight * 1.18;
          stretchY = 1 + (hopSin - 0.3) * 0.16;
          squashXZ = 1 - (hopSin - 0.3) * 0.09;
          waddleZ = Math.sin(this.hopPhase) * 0.11;
        }
      }
    } else if (this.state === 'munch') {
      const berry = this.targetToy;
      if (!berry || berry.consumed || !toySystem.toys.includes(berry)) {
        this.enterIdle(1.8, weather);
      } else {
        const dx = berry.position.x - this.root.position.x;
        const dz = berry.position.z - this.root.position.z;
        this.lookYaw = Math.atan2(dx, dz);

        const chew = Math.sin(elapsed * 14.0);
        stretchY = 0.96 + chew * 0.08;
        squashXZ = 1.04 - chew * 0.05;
        napTiltX = 0.12 + Math.abs(chew) * 0.06;

        this.munchTimer -= delta;
        if (this.munchTimer <= 0) {
          this.munchTimer = 0.45;
          const finished = toySystem.nibbleBerry(berry);
          if (finished) {
            this.releaseToyClaim();
            callbacks?.onBerryMunched?.(this.entry.id);
            this.toyInterestCooldown = 1.8;
            this.state = 'happy';
            this.happyJumpTime = 0;
            this.happyDuration = 0.9;
            this.moodText = 'Yum! That berry was delicious!';
            this.particles.spawnEmote(this.getHeadPosition(), 'music');
          }
        }
      }
    } else if (this.state === 'happy') {
      this.happyJumpTime += delta;
      const t = Math.min(1, this.happyJumpTime / this.happyDuration);
      const bounce = Math.abs(Math.sin(t * Math.PI * 2));
      const decay = 1 - t * 0.3;
      hopOffsetY = bounce * 0.65 * decay;
      stretchY = 1 + (bounce - 0.3) * 0.24 * decay;
      squashXZ = 1 - (bounce - 0.3) * 0.14 * decay;
      waddleZ = Math.sin(t * Math.PI * 4) * 0.14 * decay;

      if (this.happyJumpTime >= this.happyDuration) {
        this.enterIdle(1.8, weather);
      }
    } else if (this.state === 'greet') {
      this.stateTimer -= delta;
      const bounce = Math.abs(Math.sin(elapsed * 7.5 + this.phaseOffset));
      hopOffsetY = bounce * 0.28;
      stretchY = 1 + (bounce - 0.3) * 0.14;
      squashXZ = 1 - (bounce - 0.3) * 0.08;
      waddleZ = Math.sin(elapsed * 7.5 + this.phaseOffset) * 0.08;
      if (this.stateTimer <= 0) {
        this.enterWander(weather);
      }
    } else if (this.state === 'nap') {
      this.stateTimer -= delta;
      this.zzzTimer -= delta;
      if (this.zzzTimer <= 0) {
        this.zzzTimer = 1.45 + Math.random() * 0.6;
        this.particles.spawnZzz(this.getHeadPosition());
      }
      const slowBreath = Math.sin(elapsed * 1.45 + this.phaseOffset);
      stretchY = 0.92 + slowBreath * 0.04;
      squashXZ = 1.06 - slowBreath * 0.025;
      napTiltX = 0.16;
      if (this.stateTimer <= 0) {
        this.enterIdle(1.6, weather);
      }
    } else if (this.state === 'admire') {
      this.stateTimer -= delta;
      const excited = Math.sin(elapsed * 3.4 + this.phaseOffset);
      stretchY = 1 + excited * 0.045;
      squashXZ = 1 - excited * 0.025;
      waddleZ = Math.sin(elapsed * 1.9 + this.phaseOffset) * 0.045;
      if (this.stateTimer <= 0) {
        this.enterWander(weather);
      }
    } else if (this.state === 'wander') {
      this.stateTimer -= delta;
      const dx = this.targetPos.x - this.root.position.x;
      const dz = this.targetPos.y - this.root.position.z;
      const dist = Math.hypot(dx, dz);

      if (this.greetCooldown <= 0) {
        for (const other of allAgents) {
          if (other === this) continue;
          if (
            other.state === 'nap' ||
            other.state === 'controlled' ||
            other.state === 'happy' ||
            other.state === 'chase_toy' ||
            other.state === 'munch' ||
            other.state === 'dance' ||
            other.state === 'gather'
          ) {
            continue;
          }
          const dOther = this.root.position.distanceTo(other.root.position);
          if (dOther < 2.25 && other.greetCooldown <= 0) {
            this.enterGreet(other);
            other.enterGreet(this);
            break;
          }
        }
      }

      if (this.state === 'wander') {
        if (dist < 0.45 || this.stateTimer <= 0) {
          if (this.targetZone === 'pond') {
            this.enterAdmire();
          } else if (
            this.targetZone === 'picnic' ||
            Math.random() < this.entry.personality.napChance
          ) {
            if (Math.random() < this.entry.personality.napChance + 0.25) {
              this.enterNap();
            } else {
              this.enterIdle(undefined, weather);
            }
          } else {
            this.enterIdle(undefined, weather);
          }
        } else {
          const dirX = dx / dist;
          const dirZ = dz / dist;
          this.lookYaw = Math.atan2(dirX, dirZ);

          const speed = this.entry.personality.hopSpeed;
          this.root.position.x += dirX * speed * delta;
          this.root.position.z += dirZ * speed * delta;
          this.resolveCollisions(allAgents);

          this.hopPhase += delta * (6.8 + speed * 0.8);
          const hopCycle = Math.floor(this.hopPhase / Math.PI);
          if (hopCycle > this.lastHopCycle) {
            this.lastHopCycle = hopCycle;
            this.particles.spawnHopDust(this.root.position);
          }

          const hopSin = Math.abs(Math.sin(this.hopPhase));
          hopOffsetY = hopSin * this.entry.personality.hopHeight;
          stretchY = 1 + (hopSin - 0.3) * 0.14;
          squashXZ = 1 - (hopSin - 0.3) * 0.08;
          waddleZ = Math.sin(this.hopPhase) * 0.085;
        }
      }
    } else {
      this.stateTimer -= delta;
      const breathe = Math.sin(elapsed * 2.25 + this.phaseOffset);
      stretchY = 1 + breathe * 0.036;
      squashXZ = 1 - breathe * 0.018;
      if (this.stateTimer <= 0) {
        if (Math.random() < this.entry.personality.napChance * 0.45) {
          this.enterNap();
        } else {
          this.enterWander(weather);
        }
      }
    }

    const turnAlpha = 1 - Math.exp(-delta * 7.5);
    this.root.rotation.y += shortestAngleDiff(this.root.rotation.y, this.lookYaw) * turnAlpha;

    this.root.position.y = this.getGroundY() + hopOffsetY;

    const lerpPose = 1 - Math.exp(-delta * 12);
    this.modelHolder.scale.set(
      THREE.MathUtils.lerp(this.modelHolder.scale.x, squashXZ, lerpPose),
      THREE.MathUtils.lerp(this.modelHolder.scale.y, stretchY, lerpPose),
      THREE.MathUtils.lerp(this.modelHolder.scale.z, squashXZ, lerpPose),
    );
    this.modelHolder.rotation.z = THREE.MathUtils.lerp(this.modelHolder.rotation.z, waddleZ, lerpPose);
    this.modelHolder.rotation.x = THREE.MathUtils.lerp(this.modelHolder.rotation.x, napTiltX, lerpPose);
  }
}
