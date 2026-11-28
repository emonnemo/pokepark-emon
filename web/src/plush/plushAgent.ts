import * as THREE from 'three';
import type { ParkWorld, ParkZoneId } from '../scene/parkWorld';
import type { SlideDef } from '../scene/slides';
import type { WeatherKind } from '../scene/weather';
import type { ParticleSystem } from '../interaction/particles';
import type { ActiveToy, ToySystem } from '../interaction/toys';
import { createAccessoryMesh, type AccessoryId } from './accessories';
import type { PlushEntry } from './plushRegistry';
import {
  SIGNATURE_MOVES,
  type PlushAnimRig,
  type SignatureEffectsSystem,
} from './signatureMoves';

export type PlushState =
  | 'idle'
  | 'wander'
  | 'nap'
  | 'admire'
  | 'swim'
  | 'greet'
  | 'happy'
  | 'chase_toy'
  | 'munch'
  | 'gather'
  | 'dance'
  | 'campfire'
  | 'super_bounce'
  | 'ride_slide'
  | 'signature'
  | 'controlled';

export interface CampfireInfo {
  lit: boolean;
  position: THREE.Vector3;
}

export interface PlayerMoveInput {
  forward: number;
  right: number;
  jumpPressed: boolean;
  cameraYaw: number;
}

export interface PlushActivityCallbacks {
  onBerryMunched?: (plushId: string) => void;
  onBoop?: (plushId: string) => void;
  onSplash?: () => void;
  onConfused?: () => void;
  onBoing?: () => void;
  onNibble?: (finished: boolean) => void;
  onClimbStep?: (step: number) => void;
  onSlideWhoosh?: () => void;
  onGulp?: () => void;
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
  private animRig: PlushAnimRig | null = null;
  private activeSigEffects: SignatureEffectsSystem | null = null;
  private giantSnackMesh: THREE.Group | null = null;
  private bigMouthMesh: THREE.Group | null = null;
  private feastBerryIndex = -1;
  private sigElapsed = 0;
  private sigDuration = 2.5;
  private sigStep = 0;
  private sigPulseTimer = 0;
  private superBounceTime = 0;
  private returnToControlled = false;
  private cushionCooldown = 0;
  private campfireCooldown = 0;
  private campfireArrived = false;
  private headPetTimer = 0;
  private headPetDir = 0;
  private activeSlide: SlideDef | null = null;
  private slidePhase: 'approach' | 'climb' | 'pause' | 'slide' | 'launch' = 'approach';
  private slideProgress = 0;
  private slideClimbStep = 0;
  private slideSparkleTimer = 0;
  private slideLaunchStart = new THREE.Vector3();
  private slideCooldown = 0;
  private steerDirX = 0;
  private steerDirZ = 1;
  private stuckTimer = 0;
  private avoidTurnSign = 1;
  private stateTimer = 0;
  private targetPos = new THREE.Vector2();
  private targetZone: ParkZoneId | null = null;
  private targetToy: ActiveToy | null = null;
  private gatherFaceYaw = 0;
  private gatherArrived = false;
  private munchTimer = 0;
  private swimWaypoint = new THREE.Vector2();
  private swimPauseTimer = 0;
  private wasInWater = false;
  private rippleTimer = 0;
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
    this.avoidTurnSign = index % 2 === 0 ? 1 : -1;
    this.lookYaw = entry.rotY;

    if (entry.startNapping) {
      this.enterNap();
    } else if (this.isCurrentlySwimming()) {
      this.wasInWater = true;
      this.enterSwim();
    } else {
      this.enterIdle(1.4 + index * 0.9);
    }
  }

  getWorldPosition(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.root.position);
  }

  getHeadPosition(out = new THREE.Vector3()): THREE.Vector3 {
    const [hx, hy, hz] = this.entry.accessoryAnchors.hatPos;
    out.set(hx, hy + 0.16, hz);
    this.root.updateMatrixWorld(false);
    out.applyMatrix4(this.root.matrixWorld);
    return out;
  }

  getHeadCenterWorld(out = new THREE.Vector3()): THREE.Vector3 {
    const [hx, hy, hz] = this.entry.accessoryAnchors.hatPos;
    out.set(hx, Math.max(0.35, hy - 0.14), hz);
    this.root.updateMatrixWorld(false);
    out.applyMatrix4(this.root.matrixWorld);
    return out;
  }

  strokeHead(cameraPosition: THREE.Vector3, rubDirX: number, fullReward: boolean): void {
    const dx = cameraPosition.x - this.root.position.x;
    const dz = cameraPosition.z - this.root.position.z;
    this.lookYaw = Math.atan2(dx, dz);

    this.headPetTimer = 0.42;
    if (Math.abs(rubDirX) > 0.05) {
      this.headPetDir = THREE.MathUtils.clamp(rubDirX, -1, 1);
    }

    // Gently pause wandering/napping to soak in the head rubs
    if (
      this.state === 'wander' ||
      this.state === 'admire' ||
      this.state === 'idle' ||
      this.state === 'nap'
    ) {
      this.state = 'idle';
      this.stateTimer = Math.max(this.stateTimer, 1.8);
      this.moodText = 'Loving the head pats ♥';
    }

    const headPos = this.getHeadPosition();
    if (fullReward) {
      this.particles.spawnHearts(headPos, 4);
      this.particles.spawnSparkles(headPos, 3);
      if (this.state === 'idle') {
        this.state = 'happy';
        this.happyJumpTime = 0;
        this.happyDuration = 0.72;
        this.moodText = 'So happy from head pats! ♥';
      }
    } else {
      this.particles.spawnHearts(headPos, 1);
    }
  }

  attachAnimRig(rig: PlushAnimRig): void {
    this.animRig = rig;
  }

  private clearGiantSnack(): void {
    if (this.giantSnackMesh) {
      this.giantSnackMesh.parent?.remove(this.giantSnackMesh);
      this.giantSnackMesh = null;
    }
    if (this.bigMouthMesh) {
      this.bigMouthMesh.parent?.remove(this.bigMouthMesh);
      this.bigMouthMesh = null;
    }
    this.feastBerryIndex = -1;
  }

  private releaseSlide(): void {
    if (this.activeSlide && this.activeSlide.occupiedBy === this.entry.id) {
      this.activeSlide.occupiedBy = null;
    }
    this.activeSlide = null;
  }

  sendToSlide(slide: SlideDef): void {
    if (slide.occupiedBy && slide.occupiedBy !== this.entry.id) return;
    this.releaseToyClaim();
    this.clearGiantSnack();
    this.releaseSlide();

    this.returnToControlled = this.state === 'controlled';
    this.activeSlide = slide;
    slide.occupiedBy = this.entry.id;
    this.slidePhase = 'approach';
    this.slideProgress = 0;
    this.slideClimbStep = 0;
    this.slideSparkleTimer = 0;
    this.state = 'ride_slide';
    this.stateTimer = 15.0;
    this.stuckTimer = 0;
    this.hopPhase = 0;
    this.lastHopCycle = 0;
    this.moodText = `Running to the ${slide.label}!`;
    this.particles.spawnEmote(this.getHeadPosition(), 'alert');
  }

  triggerSignatureMove(
    effects: SignatureEffectsSystem,
    cameraPosition?: THREE.Vector3,
    callbacks?: PlushActivityCallbacks,
  ): void {
    if (cameraPosition) {
      const dx = cameraPosition.x - this.root.position.x;
      const dz = cameraPosition.z - this.root.position.z;
      this.lookYaw = Math.atan2(dx, dz);
    }

    this.releaseToyClaim();
    this.clearGiantSnack();
    this.releaseSlide();
    this.returnToControlled = this.state === 'controlled';
    this.activeSigEffects = effects;
    this.state = 'signature';
    this.sigElapsed = 0;
    this.sigStep = 0;
    this.sigPulseTimer = 0.25;

    const meta = SIGNATURE_MOVES[this.entry.id];
    this.moodText = meta ? meta.moodText : 'Showing off a special move!';

    if (this.entry.id === 'munchy') {
      // 4 giant berries in a row! Open mouth REALLY wide -> gulp whole -> chew & get plumper!
      this.sigDuration = 4.75;
      this.feastBerryIndex = -1;
      const mouth = effects.createBigOpenMouth();
      mouth.scale.setScalar(0.001);
      if (this.animRig?.headPivot) {
        // Attach to headPivot so the huge open mouth tilts up when Munchy leans his head back!
        mouth.position.set(0, 0.04, 0.31);
        this.animRig.headPivot.add(mouth);
      } else {
        mouth.position.set(0, 0.76, 0.31);
        this.modelHolder.add(mouth);
      }
      this.bigMouthMesh = mouth;
      this.particles.spawnEmote(this.getHeadPosition(), 'berry');
    } else if (this.entry.id === 'kaoya') {
      this.sigDuration = 3.2;
      this.particles.spawnEmote(this.getHeadPosition(), 'confused');
      effects.spawnConfusionRing(this.getHeadPosition());
      callbacks?.onConfused?.();
    } else if (this.entry.id === 'udon') {
      this.sigDuration = 3.95;
      this.particles.spawnEmote(this.getHeadPosition(), 'alert');
    } else {
      this.sigDuration = 2.0;
      this.particles.spawnSparkles(this.getHeadPosition(), 6);
    }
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
      this.clearGiantSnack();
      this.releaseSlide();
      this.returnToControlled = false;
      this.state = 'controlled';
      this.moodText = 'Hopping around with you!';
      this.manualJumpTime = 0;
      this.modelHolder.rotation.set(0, 0, 0);
    } else if (this.state === 'controlled' || this.returnToControlled) {
      this.returnToControlled = false;
      if (this.state === 'controlled') {
        this.enterIdle(1.8);
      }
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
    } else if (this.state !== 'ride_slide') {
      this.releaseToyClaim();
      this.clearGiantSnack();
      this.returnToControlled = false;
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
    this.clearGiantSnack();
    this.releaseSlide();
    this.returnToControlled = false;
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
    if (!this.entry.canSwim && this.park.isInsidePond(x, z, 0.65)) return false;
    for (const obs of this.park.obstacles) {
      if (obs.isPond && this.entry.canSwim) continue;
      if (Math.hypot(x - obs.x, z - obs.z) < obs.radius + this.colliderRadius + 0.15) {
        return false;
      }
    }
    return true;
  }

  private pickPondSwimPoint(): THREE.Vector2 {
    const pc = this.park.zones.pond.center;
    const angle = Math.random() * Math.PI * 2;
    const radFrac = 0.2 + Math.sqrt(Math.random()) * 0.56;
    return new THREE.Vector2(
      pc.x + Math.cos(angle) * this.park.pondRadii.rx * radFrac,
      pc.y + Math.sin(angle) * this.park.pondRadii.rz * radFrac,
    );
  }

  private pickDestination(weather: WeatherKind): { pos: THREE.Vector2; zone: ParkZoneId } {
    let zoneId: ParkZoneId = this.entry.favoriteZone;
    if (weather === 'rain' && Math.random() < 0.72) {
      zoneId = 'grove';
    } else if (this.entry.canSwim && Math.random() < 0.48) {
      zoneId = 'pond';
    } else if (Math.random() > 0.52) {
      const allZones: ParkZoneId[] = ['picnic', 'pond', 'grove', 'entrance'];
      zoneId = allZones[Math.floor(Math.random() * allZones.length)];
    }

    const zone = this.park.zones[zoneId];

    // Swimmers can head straight into the Lilypad Pond water!
    if (zoneId === 'pond' && this.entry.canSwim && Math.random() < 0.78) {
      return { pos: this.pickPondSwimPoint(), zone: 'pond' };
    }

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

  private enterSwim(): void {
    this.releaseToyClaim();
    this.state = 'swim';
    this.stateTimer = 9.0 + Math.random() * 5.5;
    this.swimWaypoint.copy(this.pickPondSwimPoint());
    this.swimPauseTimer = 0;
    this.moodText =
      this.entry.id === 'udon'
        ? 'Floating lazily in the pond'
        : 'Paddling around Lilypad Pond!';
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

  private enterCampfire(firePos: THREE.Vector3): void {
    this.releaseToyClaim();
    this.state = 'campfire';
    this.stateTimer = 10.5 + Math.random() * 4.0;
    this.campfireArrived = false;
    this.hopPhase = 0;
    this.lastHopCycle = 0;
    // Arrange plushies in a cozy semicircle on the meadow-facing side of the hearth
    const angle = 0.35 + (this.agentIndex - 1) * 0.85;
    this.targetPos.set(
      firePos.x + Math.sin(angle) * 2.15,
      firePos.z + Math.cos(angle) * 2.15,
    );
    this.moodText = 'Heading to the cozy campfire!';
  }

  private enterSuperBounce(toySystem: ToySystem): void {
    const wasControlled = this.state === 'controlled';
    if (!wasControlled) {
      this.releaseToyClaim();
    }
    this.returnToControlled = wasControlled;
    this.state = 'super_bounce';
    this.superBounceTime = 0;
    this.cushionCooldown = 2.4;
    this.moodText = 'Wheee! Super bounce!';
    toySystem.triggerCushionBounce();
    this.particles.spawnHearts(this.getHeadPosition(), 4);
    this.particles.spawnSparkles(this.root.position, 6);
  }

  private checkNearbyToysAndMusic(
    toySystem: ToySystem,
    campfire?: CampfireInfo,
    callbacks?: PlushActivityCallbacks,
  ): void {
    // 0. Check Bouncy Plush Trampoline Cushion contact!
    if (
      toySystem.cushion.active &&
      this.cushionCooldown <= 0 &&
      this.state !== 'signature' &&
      this.state !== 'super_bounce' &&
      this.state !== 'ride_slide'
    ) {
      const cd = Math.hypot(
        toySystem.cushion.position.x - this.root.position.x,
        toySystem.cushion.position.z - this.root.position.z,
      );
      if (cd < 1.05) {
        this.enterSuperBounce(toySystem);
        return;
      }
    }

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
        if (this.state !== 'controlled' && this.state !== 'munch' && this.state !== 'signature') {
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
      this.state === 'gather' ||
      this.state === 'signature' ||
      this.state === 'super_bounce' ||
      this.state === 'ride_slide'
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
        return;
      }
    }

    // 3. Check lit Campfire -> gather around and warm up!
    if (
      campfire?.lit &&
      this.campfireCooldown <= 0 &&
      this.state !== 'campfire' &&
      this.state !== 'dance' &&
      this.state !== 'swim'
    ) {
      const fd = Math.hypot(
        campfire.position.x - this.root.position.x,
        campfire.position.z - this.root.position.z,
      );
      if (fd < 13.5) {
        this.enterCampfire(campfire.position);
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
      if (obs.isPond && this.entry.canSwim) continue;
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
      if (other.state === 'ride_slide' && other.slidePhase !== 'approach') continue;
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

  /**
   * Steers smoothly around obstacles (slides, trees, benches, pond, other plushies)
   * using tangential look-ahead avoidance + stuck recovery so plushies never get blocked.
   */
  private moveTowardTarget(
    targetX: number,
    targetZ: number,
    speed: number,
    delta: number,
    allAgents: PlushAgent[],
  ): void {
    const startX = this.root.position.x;
    const startZ = this.root.position.z;
    const toTargetX = targetX - startX;
    const toTargetZ = targetZ - startZ;
    const targetDist = Math.hypot(toTargetX, toTargetZ);
    if (targetDist < 0.001) return;

    const goalX = toTargetX / targetDist;
    const goalZ = toTargetZ / targetDist;

    let steerX = goalX;
    let steerZ = goalZ;

    // 1. Tangential look-ahead avoidance around static obstacles
    for (const obs of this.park.obstacles) {
      if (obs.isPond && this.entry.canSwim) continue;
      const toObsX = obs.x - startX;
      const toObsZ = obs.z - startZ;
      const dist = Math.hypot(toObsX, toObsZ);
      const minClear = obs.radius + this.colliderRadius;
      const avoidRange = minClear + 1.35;
      if (dist > avoidRange || dist < 0.001) continue;

      const obsDirX = toObsX / dist;
      const obsDirZ = toObsZ / dist;
      const ahead = obsDirX * goalX + obsDirZ * goalZ;
      if (ahead < -0.15) continue;
      if (dist > targetDist + obs.radius * 0.5 && dist > minClear + 0.25) continue;

      const proximity = THREE.MathUtils.clamp(
        (avoidRange - dist) / Math.max(0.25, avoidRange - minClear * 0.8),
        0,
        1.45,
      );
      const weight = proximity * proximity * 2.5;

      const cross = goalX * obsDirZ - goalZ * obsDirX;
      const turnSign = Math.abs(cross) < 0.24 ? this.avoidTurnSign : cross > 0 ? -1 : 1;

      const tanX = -obsDirZ * turnSign;
      const tanZ = obsDirX * turnSign;
      steerX += (tanX * 1.4 - obsDirX * 0.65) * weight;
      steerZ += (tanZ * 1.4 - obsDirZ * 0.65) * weight;
    }

    // 2. Smooth side-step around other grounded plushies
    for (const other of allAgents) {
      if (other === this) continue;
      if (other.state === 'ride_slide' && other.slidePhase !== 'approach') continue;
      const toOtherX = other.root.position.x - startX;
      const toOtherZ = other.root.position.z - startZ;
      const dist = Math.hypot(toOtherX, toOtherZ);
      const avoidRange = 1.85;
      if (dist > avoidRange || dist < 0.001) continue;

      const ox = toOtherX / dist;
      const oz = toOtherZ / dist;
      const ahead = ox * goalX + oz * goalZ;
      if (ahead < 0) continue;

      const prox = (avoidRange - dist) / avoidRange;
      const cross = goalX * oz - goalZ * ox;
      const turnSign = Math.abs(cross) < 0.2 ? this.avoidTurnSign : cross > 0 ? -1 : 1;
      steerX += (-oz * turnSign - ox * 0.5) * prox * 1.35;
      steerZ += (ox * turnSign - oz * 0.5) * prox * 1.35;
    }

    // 3. Unstick tangential boost if squeezed in a tight corner
    if (this.stuckTimer > 0.22) {
      const nudge = Math.min(2.0, (this.stuckTimer - 0.22) * 2.6);
      steerX += -goalZ * this.avoidTurnSign * nudge;
      steerZ += goalX * this.avoidTurnSign * nudge;
    }

    const steerLen = Math.hypot(steerX, steerZ);
    if (steerLen > 0.001) {
      steerX /= steerLen;
      steerZ /= steerLen;
    } else {
      steerX = -goalZ * this.avoidTurnSign;
      steerZ = goalX * this.avoidTurnSign;
    }

    const blend = 1 - Math.exp(-delta * 10);
    this.steerDirX = THREE.MathUtils.lerp(this.steerDirX, steerX, blend);
    this.steerDirZ = THREE.MathUtils.lerp(this.steerDirZ, steerZ, blend);
    const sLen = Math.hypot(this.steerDirX, this.steerDirZ);
    if (sLen > 0.001) {
      this.steerDirX /= sLen;
      this.steerDirZ /= sLen;
    } else {
      this.steerDirX = steerX;
      this.steerDirZ = steerZ;
    }

    this.lookYaw = Math.atan2(this.steerDirX, this.steerDirZ);
    this.root.position.x += this.steerDirX * speed * delta;
    this.root.position.z += this.steerDirZ * speed * delta;
    this.resolveCollisions(allAgents);

    const moved = Math.hypot(this.root.position.x - startX, this.root.position.z - startZ);
    const expected = speed * delta;
    if (expected > 0.001 && moved < expected * 0.32) {
      this.stuckTimer += delta;
      if (this.stuckTimer > 1.3) {
        this.avoidTurnSign *= -1;
        this.stuckTimer = 0.25;
      }
    } else {
      this.stuckTimer = Math.max(0, this.stuckTimer - delta * 2.2);
    }
  }

  private isCurrentlySwimming(): boolean {
    if (!this.entry.canSwim) return false;
    return this.park.isInsidePond(this.root.position.x, this.root.position.z, -0.05);
  }

  private getGroundY(): number {
    const x = this.root.position.x;
    const z = this.root.position.z;
    const terrainY = this.park.getTerrainHeight(x, z);
    if (this.entry.canSwim && this.park.isInsidePond(x, z, 0.15)) {
      // Float buoyantly with bottom/feet submerged slightly under the translucent water
      const floatHeight = this.park.waterLevel - 0.18 * this.baseScale;
      return Math.max(terrainY, floatHeight);
    }
    const blanketBoost = this.park.isOnPicnicBlanket(x, z, 0.0) ? 0.045 : 0.0;
    return terrainY + blanketBoost;
  }

  update(
    delta: number,
    elapsed: number,
    allAgents: PlushAgent[],
    toySystem: ToySystem,
    weather: WeatherKind,
    playerInput?: PlayerMoveInput,
    callbacks?: PlushActivityCallbacks,
    campfire?: CampfireInfo,
    slides?: SlideDef[],
  ): void {
    this.greetCooldown = Math.max(0, this.greetCooldown - delta);
    this.toyInterestCooldown = Math.max(0, this.toyInterestCooldown - delta);
    this.cushionCooldown = Math.max(0, this.cushionCooldown - delta);
    this.campfireCooldown = Math.max(0, this.campfireCooldown - delta);
    this.headPetTimer = Math.max(0, this.headPetTimer - delta);
    this.slideCooldown = Math.max(0, this.slideCooldown - delta);

    this.checkNearbyToysAndMusic(toySystem, campfire, callbacks);

    // Let a WASD-controlled plush automatically climb a slide if you hop right up to the ladder!
    if (this.state === 'controlled' && slides && this.slideCooldown <= 0) {
      for (const s of slides) {
        if (s.occupiedBy) continue;
        const d = Math.hypot(
          s.entryPos.x - this.root.position.x,
          s.entryPos.z - this.root.position.z,
        );
        if (d < 1.0) {
          this.sendToSlide(s);
          break;
        }
      }
    }

    const inWater = this.isCurrentlySwimming();
    if (inWater && !this.wasInWater) {
      const splashPos = new THREE.Vector3(
        this.root.position.x,
        this.park.waterLevel + 0.04,
        this.root.position.z,
      );
      this.particles.spawnSplash(splashPos, 8);
      this.particles.spawnWaterRipple(splashPos.x, splashPos.y, splashPos.z);
      callbacks?.onSplash?.();
    }
    this.wasInWater = inWater;

    let hopOffsetY = 0;
    let stretchY = 1;
    let squashXZ = 1;
    let waddleZ = 0;
    let napTiltX = 0;
    let spinY = 0;
    let overrideWorldY = false;

    if (this.state === 'ride_slide') {
      const slide = this.activeSlide;
      if (!slide) {
        this.enterIdle(1.5, weather);
      } else if (this.slidePhase === 'approach') {
        this.stateTimer -= delta;
        const dx = slide.entryPos.x - this.root.position.x;
        const dz = slide.entryPos.z - this.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.72) {
          this.slidePhase = 'climb';
          this.slideProgress = 0;
          this.slideClimbStep = 0;
          this.lookYaw = slide.ladderDirYaw;
          this.moodText = `Climbing the ${slide.label}!`;
        } else if (this.stateTimer <= 0) {
          this.releaseSlide();
          this.enterIdle(1.5, weather);
        } else {
          const speed = this.entry.personality.hopSpeed * 1.38;
          this.moveTowardTarget(slide.entryPos.x, slide.entryPos.z, speed, delta, allAgents);

          this.hopPhase += delta * 9.0;
          const hopSin = Math.abs(Math.sin(this.hopPhase));
          hopOffsetY = hopSin * this.entry.personality.hopHeight * 1.05;
          stretchY = 1 + (hopSin - 0.3) * 0.14;
          squashXZ = 1 - (hopSin - 0.3) * 0.08;
          waddleZ = Math.sin(this.hopPhase) * 0.1;
        }
      } else if (this.slidePhase === 'climb') {
        overrideWorldY = true;
        this.slideProgress += delta / 1.05;
        const t = Math.min(1, this.slideProgress);
        slide.sampleClimb(t, this.root.position);
        this.lookYaw = slide.ladderDirYaw;

        const stepNum = Math.floor(t * 6);
        if (stepNum > this.slideClimbStep) {
          this.slideClimbStep = stepNum;
          callbacks?.onClimbStep?.(stepNum);
        }

        waddleZ = Math.sin(t * Math.PI * 10) * 0.16;
        napTiltX = 0.12;
        stretchY = 1 + Math.abs(Math.sin(t * Math.PI * 6)) * 0.1;
        squashXZ = 1 - Math.abs(Math.sin(t * Math.PI * 6)) * 0.05;

        if (this.slideProgress >= 1) {
          this.slidePhase = 'pause';
          this.slideProgress = 0;
          this.lookYaw = slide.slideYaw;
          this.moodText = 'Ready... set... WHEEE!';
          this.particles.spawnEmote(this.getHeadPosition(), 'music');
        }
      } else if (this.slidePhase === 'pause') {
        overrideWorldY = true;
        this.slideProgress += delta / 0.34;
        slide.sampleChute(0, this.root.position);
        this.lookYaw = slide.slideYaw;
        const wiggle = Math.sin(this.slideProgress * Math.PI * 4);
        waddleZ = wiggle * 0.14;
        stretchY = 0.94 + Math.abs(wiggle) * 0.12;
        squashXZ = 1.06 - Math.abs(wiggle) * 0.06;

        if (this.slideProgress >= 1) {
          this.slidePhase = 'slide';
          this.slideProgress = 0;
          this.slideSparkleTimer = 0;
          slide.boostSpin();
          callbacks?.onSlideWhoosh?.();
          this.moodText = slide.isWaterSlide ? 'SPLASH SLIDE!! Wheee!!' : 'WHEEEEE!!';
        }
      } else if (this.slidePhase === 'slide') {
        overrideWorldY = true;
        this.slideProgress += delta / 0.88;
        const rawT = Math.min(1, this.slideProgress);
        // Smooth accelerating gravity curve down the wavy chute!
        const easedT = Math.pow(rawT, 1.38);
        slide.sampleChute(easedT, this.root.position);
        this.lookYaw = slide.slideYaw;

        napTiltX = -0.34; // joyful lean-back sliding pose!
        waddleZ = Math.sin(rawT * Math.PI * 6) * 0.14;
        stretchY = 0.95;
        squashXZ = 1.06;

        this.slideSparkleTimer -= delta;
        if (this.slideSparkleTimer <= 0) {
          this.slideSparkleTimer = 0.14;
          if (slide.isWaterSlide) {
            this.particles.spawnSplash(this.root.position, 2);
          } else {
            this.particles.spawnSparkles(this.root.position, 2);
          }
        }

        if (this.slideProgress >= 1) {
          this.slidePhase = 'launch';
          this.slideProgress = 0;
          this.slideLaunchStart.copy(this.root.position);
        }
      } else {
        // Joyful airborne launch off the bottom lip of the slide!
        overrideWorldY = true;
        this.slideProgress += delta / 0.56;
        const t = Math.min(1, this.slideProgress);
        const targetLand =
          slide.isWaterSlide && !this.entry.canSwim ? slide.shoreReturnPos : slide.landingPos;
        this.root.position.lerpVectors(this.slideLaunchStart, targetLand, t);
        const arcH = slide.isWaterSlide ? 1.15 : 0.95;
        this.root.position.y += Math.sin(t * Math.PI) * arcH;
        spinY = t * Math.PI * 2;
        stretchY = 1 + (Math.sin(t * Math.PI) - 0.25) * 0.24;
        squashXZ = 1 - (Math.sin(t * Math.PI) - 0.25) * 0.14;

        if (this.slideProgress >= 1) {
          const wasWater = slide.isWaterSlide;
          this.releaseSlide();
          this.slideCooldown = 6.0;

          if (wasWater && this.entry.canSwim) {
            const splashPt = new THREE.Vector3(
              this.root.position.x,
              this.park.waterLevel + 0.05,
              this.root.position.z,
            );
            this.particles.spawnSplash(splashPt, 14);
            this.particles.spawnWaterRipple(splashPt.x, splashPt.y, splashPt.z);
            this.particles.spawnHearts(this.getHeadPosition(), 5);
            callbacks?.onSplash?.();
            this.wasInWater = true;

            if (this.returnToControlled) {
              this.returnToControlled = false;
              this.state = 'controlled';
              this.moodText = 'Big splash! Swimming in the pond!';
            } else {
              this.enterSwim();
              this.moodText = 'BIG SPLASH!! That water slide ruled!';
            }
          } else {
            this.particles.spawnHopDust(this.root.position);
            this.particles.spawnHearts(this.getHeadPosition(), 5);
            this.particles.spawnSparkles(this.getHeadPosition(), 5);
            callbacks?.onBoing?.();

            if (this.returnToControlled) {
              this.returnToControlled = false;
              this.state = 'controlled';
              this.moodText = 'Wheee! Ready to hop again!';
            } else {
              this.state = 'happy';
              this.happyJumpTime = 0;
              this.happyDuration = 0.85;
              this.moodText = 'Wheee!! Again! Again!';
            }
          }
        }
      }
    } else if (this.state === 'signature') {
      this.sigElapsed += delta;
      const t = this.sigElapsed;

      if (this.entry.id === 'munchy') {
        // 4-Berry Feast: Open mouth REALLY BIG -> Toss & Gulp -> Happy Plump Chew!
        const feastSpecs = [
          { color: 0x4ea6ff, scale: 1.0, label: 'Giant Oran Berry!' },
          { color: 0xff85b5, scale: 1.06, label: 'Giant Pecha Berry!' },
          { color: 0xffd24c, scale: 1.12, label: 'Giant Sitrus Berry!' },
          { color: 0xff6e5a, scale: 1.24, label: 'MEGA Feast Berry!!' },
        ];
        const cycleLen = 1.15;
        const berryIdx = Math.min(feastSpecs.length - 1, Math.floor(t / cycleLen));
        const localT = t - berryIdx * cycleLen;
        const spec = feastSpecs[berryIdx];
        const rigLerp = 1 - Math.exp(-delta * 14);

        // Spawn next giant berry at the start of each cycle
        if (berryIdx !== this.feastBerryIndex && berryIdx < feastSpecs.length && t < feastSpecs.length * cycleLen) {
          this.feastBerryIndex = berryIdx;
          if (this.giantSnackMesh) {
            this.giantSnackMesh.parent?.remove(this.giantSnackMesh);
            this.giantSnackMesh = null;
          }
          if (this.activeSigEffects) {
            const snack = this.activeSigEffects.createGiantSnack(spec.color, spec.scale);
            snack.position.set(0, 1.18, 0.72);
            this.modelHolder.add(snack);
            this.giantSnackMesh = snack;
          }
          this.moodText = `AAAAH!! Eating ${spec.label}`;
        }

        // Accumulate cute plump belly growth as Munchy swallows more berries!
        const eatenCount = this.sigStep;
        const plumpXZ = 1 + eatenCount * 0.045;

        if (localT < 0.44) {
          // Phase 1: OPEN MOUTH REALLY BIG & lean head back in giant inhale!
          const openT = THREE.MathUtils.clamp(localT / 0.28, 0, 1);
          const easeOpen = 1 - Math.pow(1 - openT, 3);
          const mouthStretch = 1.0 + berryIdx * 0.08;
          if (this.bigMouthMesh) {
            this.bigMouthMesh.scale.set(
              Math.max(0.01, easeOpen * 1.15 * mouthStretch),
              Math.max(0.01, easeOpen * 1.38 * mouthStretch),
              Math.max(0.01, easeOpen * 1.1),
            );
          }
          if (this.animRig?.headPivot) {
            this.animRig.headPivot.rotation.x = THREE.MathUtils.lerp(
              this.animRig.headPivot.rotation.x,
              -0.36 * easeOpen,
              rigLerp,
            );
          }
          if (this.animRig?.leftArmPivot) {
            this.animRig.leftArmPivot.rotation.z = THREE.MathUtils.lerp(
              this.animRig.leftArmPivot.rotation.z,
              0.82 * easeOpen,
              rigLerp,
            );
          }
          if (this.animRig?.rightArmPivot) {
            this.animRig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(
              this.animRig.rightArmPivot.rotation.z,
              -0.82 * easeOpen,
              rigLerp,
            );
          }
          stretchY = 1.08 + easeOpen * 0.08;
          squashXZ = plumpXZ * (0.96 - easeOpen * 0.03);
          napTiltX = -0.08 * easeOpen;

          if (this.giantSnackMesh) {
            const popS = Math.min(1, localT / 0.16) * spec.scale;
            this.giantSnackMesh.scale.setScalar(Math.max(0.01, popS));
            this.giantSnackMesh.position.set(
              0,
              1.18 + Math.sin(localT * 12) * 0.06,
              0.74,
            );
            this.giantSnackMesh.rotation.y = t * 3.4;
          }
        } else if (localT < 0.68) {
          // Phase 2: Giant berry zooms straight into Munchy's huge open mouth & GULP!
          const flyT = (localT - 0.44) / 0.24;
          const easeIn = flyT * flyT;

          if (this.giantSnackMesh) {
            this.giantSnackMesh.position.set(
              0,
              THREE.MathUtils.lerp(1.18, 0.78, easeIn) + Math.sin(flyT * Math.PI) * 0.18,
              THREE.MathUtils.lerp(0.74, 0.30, easeIn),
            );
            const shrink = Math.max(0.05, (1 - easeIn * 0.75) * spec.scale);
            this.giantSnackMesh.scale.setScalar(shrink);
            this.giantSnackMesh.rotation.y = t * 6.0;
          }

          // Snap mouth shut right as berry enters!
          if (this.bigMouthMesh) {
            const closeFactor = flyT > 0.72 ? Math.max(0.01, 1 - (flyT - 0.72) / 0.28) : 1.0;
            this.bigMouthMesh.scale.set(
              1.2 * closeFactor,
              1.42 * closeFactor,
              1.1 * closeFactor,
            );
          }

          if (this.animRig?.headPivot) {
            this.animRig.headPivot.rotation.x = THREE.MathUtils.lerp(
              this.animRig.headPivot.rotation.x,
              flyT > 0.7 ? 0.18 : -0.32,
              rigLerp,
            );
          }

          if (this.sigStep <= berryIdx && flyT >= 0.76) {
            this.sigStep = berryIdx + 1;
            if (this.giantSnackMesh) {
              this.giantSnackMesh.parent?.remove(this.giantSnackMesh);
              this.giantSnackMesh = null;
            }
            const isFinal = this.sigStep >= feastSpecs.length;
            callbacks?.onGulp?.();
            callbacks?.onBerryMunched?.(this.entry.id);
            this.particles.spawnSparkles(this.getHeadPosition(), isFinal ? 8 : 5);
            this.particles.spawnHearts(this.getHeadPosition(), isFinal ? 7 : 3);
            if (isFinal) {
              this.moodText = 'GULP!! Best berry feast EVER!!';
            }
          }
        } else {
          // Phase 3: Happy chubby chew & bounce before opening wide for the next berry!
          if (this.bigMouthMesh) {
            this.bigMouthMesh.scale.setScalar(0.001);
          }
          if (this.animRig?.headPivot) {
            this.animRig.headPivot.rotation.x = THREE.MathUtils.lerp(
              this.animRig.headPivot.rotation.x,
              0.12 + Math.sin(t * 24) * 0.08,
              rigLerp,
            );
          }
          if (this.animRig?.leftArmPivot) {
            this.animRig.leftArmPivot.rotation.z = THREE.MathUtils.lerp(
              this.animRig.leftArmPivot.rotation.z,
              0.25,
              rigLerp,
            );
          }
          if (this.animRig?.rightArmPivot) {
            this.animRig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(
              this.animRig.rightArmPivot.rotation.z,
              -0.25,
              rigLerp,
            );
          }
          const chew = Math.sin(t * 26.0);
          stretchY = 0.94 + chew * 0.09;
          squashXZ = plumpXZ * (1.06 - chew * 0.05);
          hopOffsetY = Math.abs(Math.sin(localT * 10.0)) * 0.18;
          waddleZ = Math.sin(t * 14.0) * 0.1;
        }
      } else if (this.entry.id === 'kaoya') {
        // Lift BOTH flipper arms up to the sides of the head & tilt head super confused!
        const armLerp = 1 - Math.exp(-delta * 10);
        const holdFactor = t > this.sigDuration - 0.35 ? Math.max(0, (this.sigDuration - t) / 0.35) : 1;

        if (this.animRig?.leftArmPivot) {
          this.animRig.leftArmPivot.rotation.z = THREE.MathUtils.lerp(
            this.animRig.leftArmPivot.rotation.z,
            1.38 * holdFactor,
            armLerp,
          );
          this.animRig.leftArmPivot.rotation.y = THREE.MathUtils.lerp(
            this.animRig.leftArmPivot.rotation.y,
            -0.3 * holdFactor,
            armLerp,
          );
          this.animRig.leftArmPivot.rotation.x = THREE.MathUtils.lerp(
            this.animRig.leftArmPivot.rotation.x,
            -0.18 * holdFactor,
            armLerp,
          );
        }
        if (this.animRig?.rightArmPivot) {
          this.animRig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(
            this.animRig.rightArmPivot.rotation.z,
            -1.38 * holdFactor,
            armLerp,
          );
          this.animRig.rightArmPivot.rotation.y = THREE.MathUtils.lerp(
            this.animRig.rightArmPivot.rotation.y,
            0.3 * holdFactor,
            armLerp,
          );
          this.animRig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(
            this.animRig.rightArmPivot.rotation.x,
            -0.18 * holdFactor,
            armLerp,
          );
        }
        if (this.animRig?.headPivot) {
          this.animRig.headPivot.rotation.z = THREE.MathUtils.lerp(
            this.animRig.headPivot.rotation.z,
            Math.sin(t * 7.0) * 0.36 * holdFactor,
            armLerp,
          );
          this.animRig.headPivot.rotation.x = THREE.MathUtils.lerp(
            this.animRig.headPivot.rotation.x,
            (-0.06 + Math.sin(t * 3.5) * 0.08) * holdFactor,
            armLerp,
          );
          this.animRig.headPivot.rotation.y = THREE.MathUtils.lerp(
            this.animRig.headPivot.rotation.y,
            Math.sin(t * 3.5) * 0.16 * holdFactor,
            armLerp,
          );
        }

        waddleZ = Math.sin(t * 7.0) * 0.08;
        stretchY = 1 + Math.sin(t * 9.0) * 0.04;
        squashXZ = 1 - Math.sin(t * 9.0) * 0.025;

        this.sigPulseTimer -= delta;
        if (this.sigPulseTimer <= 0 && t < this.sigDuration - 0.45) {
          this.sigPulseTimer = 0.85;
          this.particles.spawnEmote(this.getHeadPosition(), 'confused');
          this.activeSigEffects?.spawnConfusionRing(this.getHeadPosition());
          callbacks?.onConfused?.();
        }
      } else if (this.entry.id === 'udon') {
        // Tail Cannon! Shoot out tail and grow a brand-new one 3 times!
        const cycleLen = 1.28;
        const shotTimes = [0.18, 0.18 + cycleLen, 0.18 + cycleLen * 2];
        const tailPivot = this.animRig?.tailPivot;
        const tailMesh = this.animRig?.tailMesh;

        if (this.sigStep < shotTimes.length && t >= shotTimes[this.sigStep]) {
          this.sigStep += 1;
          if (tailPivot && tailMesh && this.activeSigEffects) {
            tailPivot.scale.setScalar(1);
            this.root.updateMatrixWorld(true);
            const tailWorldPos = new THREE.Vector3();
            const tailWorldQuat = new THREE.Quaternion();
            tailMesh.getWorldPosition(tailWorldPos);
            tailMesh.getWorldQuaternion(tailWorldQuat);
            const backDir = new THREE.Vector3(
              -Math.sin(this.root.rotation.y),
              0,
              -Math.cos(this.root.rotation.y),
            );
            this.activeSigEffects.launchFlyingTail(
              tailMesh,
              tailWorldPos,
              tailWorldQuat,
              backDir,
            );
            tailPivot.scale.setScalar(0.001);
          }
        }

        // Regrow tail smoothly with a bouncy elastic pop after each launch
        if (tailPivot && this.sigStep > 0) {
          const sinceShot = t - shotTimes[this.sigStep - 1];
          if (sinceShot < 0.22) {
            tailPivot.scale.setScalar(0.001);
            // Cute little recoil hop when tail shoots out
            const recoil = Math.sin((sinceShot / 0.22) * Math.PI);
            hopOffsetY = recoil * 0.24;
            napTiltX = recoil * 0.16;
          } else {
            const growT = Math.min(1, (sinceShot - 0.22) / 0.72);
            // Elastic overshoot curve: 0 -> 1.16 -> 1.0
            const elastic =
              growT < 0.72
                ? (growT / 0.72) * 1.16
                : 1.16 - ((growT - 0.72) / 0.28) * 0.16;
            const prevScale = tailPivot.scale.x;
            tailPivot.scale.setScalar(Math.max(0.001, elastic));
            if (prevScale < 0.95 && elastic >= 0.95) {
              const rumpPos = this.root.position
                .clone()
                .add(
                  new THREE.Vector3(
                    -Math.sin(this.root.rotation.y) * 0.55,
                    0.35,
                    -Math.cos(this.root.rotation.y) * 0.55,
                  ),
                );
              this.particles.spawnSparkles(rumpPos, 4);
              callbacks?.onBoing?.();
            }
          }
        }

        waddleZ = Math.sin(t * 6.5) * 0.08;
      }

      if (this.sigElapsed >= this.sigDuration) {
        this.clearGiantSnack();
        if (this.animRig?.tailPivot) {
          this.animRig.tailPivot.scale.setScalar(1);
        }
        if (this.returnToControlled) {
          this.returnToControlled = false;
          this.state = 'controlled';
          this.moodText = 'Hopping around with you!';
        } else {
          this.state = 'happy';
          this.happyJumpTime = 0;
          this.happyDuration = 0.75;
          this.moodText = 'Ta-da!!';
        }
      }
    } else if (this.state === 'super_bounce') {
      this.superBounceTime += delta;
      const dur = 1.15;
      const t = Math.min(1, this.superBounceTime / dur);
      const arc = Math.sin(t * Math.PI);
      hopOffsetY = arc * 2.3;
      stretchY = 1 + (arc - 0.25) * 0.28;
      squashXZ = 1 - (arc - 0.25) * 0.16;
      spinY = t * Math.PI * 2;
      if (this.superBounceTime >= dur) {
        this.particles.spawnHopDust(this.root.position);
        if (this.returnToControlled) {
          this.returnToControlled = false;
          this.state = 'controlled';
          this.moodText = 'Hopping around with you!';
        } else {
          this.enterIdle(1.8, weather);
        }
      }
    } else if (this.state === 'campfire') {
      this.stateTimer -= delta;
      if (!campfire?.lit || this.stateTimer <= 0) {
        this.campfireCooldown = 22.0;
        this.enterWander(weather);
      } else {
        const dx = this.targetPos.x - this.root.position.x;
        const dz = this.targetPos.y - this.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (!this.campfireArrived && dist > 0.45) {
          const speed = this.entry.personality.hopSpeed * 1.12;
          this.moveTowardTarget(this.targetPos.x, this.targetPos.y, speed, delta, allAgents);

          this.hopPhase += delta * 7.6;
          const hopSin = Math.abs(Math.sin(this.hopPhase));
          hopOffsetY = hopSin * this.entry.personality.hopHeight;
          stretchY = 1 + (hopSin - 0.3) * 0.14;
          squashXZ = 1 - (hopSin - 0.3) * 0.08;
          waddleZ = Math.sin(this.hopPhase) * 0.09;
        } else {
          if (!this.campfireArrived) {
            this.campfireArrived = true;
            this.particles.spawnHearts(this.getHeadPosition(), 3);
          }
          this.lookYaw = Math.atan2(
            campfire.position.x - this.root.position.x,
            campfire.position.z - this.root.position.z,
          );
          const cozySway = Math.sin(elapsed * 2.2 + this.phaseOffset);
          stretchY = 0.98 + cozySway * 0.04;
          squashXZ = 1.02 - cozySway * 0.02;
          waddleZ = cozySway * 0.07;
          this.moodText = 'Warming up by the campfire!';
        }
      }
    } else if (this.state === 'controlled' && playerInput) {
      const hasMove = Math.abs(playerInput.forward) > 0.01 || Math.abs(playerInput.right) > 0.01;
      if (playerInput.jumpPressed && this.manualJumpTime <= 0) {
        this.manualJumpTime = 0.52;
        if (inWater) {
          this.particles.spawnSplash(
            new THREE.Vector3(this.root.position.x, this.park.waterLevel + 0.05, this.root.position.z),
            9,
          );
          this.particles.spawnWaterRipple(
            this.root.position.x,
            this.park.waterLevel + 0.03,
            this.root.position.z,
          );
          callbacks?.onSplash?.();
        } else {
          this.particles.spawnHopDust(this.root.position);
        }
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

        const speed = this.entry.personality.hopSpeed * (inWater ? 1.15 : 1.45);
        this.root.position.x += mx * speed * delta;
        this.root.position.z += mz * speed * delta;
        this.lookYaw = Math.atan2(mx, mz);

        if (inWater) {
          hopOffsetY = Math.sin(elapsed * 4.2 + this.phaseOffset) * 0.045;
          waddleZ = Math.sin(elapsed * 6.5 + this.phaseOffset) * 0.1;
          napTiltX = 0.08;
          this.moodText = 'Swimming around the pond!';
        } else {
          this.hopPhase += delta * 9.5;
          const hopSin = Math.abs(Math.sin(this.hopPhase));
          hopOffsetY = hopSin * this.entry.personality.hopHeight * 1.1;
          stretchY = 1 + (hopSin - 0.3) * 0.14;
          squashXZ = 1 - (hopSin - 0.3) * 0.08;
          waddleZ = Math.sin(this.hopPhase) * 0.09;
          this.moodText = 'Hopping around with you!';
        }
      } else {
        const breathe = Math.sin(elapsed * 2.4 + this.phaseOffset);
        stretchY = 1 + breathe * 0.035;
        squashXZ = 1 - breathe * 0.018;
        if (inWater) {
          hopOffsetY = Math.sin(elapsed * 2.5 + this.phaseOffset) * 0.04;
          waddleZ = Math.sin(elapsed * 1.6 + this.phaseOffset) * 0.05;
          this.moodText = 'Floating in the pond! (WASD + Space)';
        } else {
          this.moodText = 'Ready to hop! (WASD + Space)';
        }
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
          const speed = this.entry.personality.hopSpeed * 1.2;
          this.moveTowardTarget(spotX, spotZ, speed, delta, allAgents);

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
        const gatherSpeed = this.entry.personality.hopSpeed * 1.48;
        this.moveTowardTarget(this.targetPos.x, this.targetPos.y, gatherSpeed, delta, allAgents);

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
          const chaseSpeed = this.entry.personality.hopSpeed * 1.38;
          this.moveTowardTarget(toy.position.x, toy.position.z, chaseSpeed, delta, allAgents);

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
    } else if (this.state === 'swim') {
      this.stateTimer -= delta;
      if (this.swimPauseTimer > 0) {
        this.swimPauseTimer -= delta;
        hopOffsetY = Math.sin(elapsed * 2.4 + this.phaseOffset) * 0.045;
        waddleZ = Math.sin(elapsed * 1.5 + this.phaseOffset) * 0.05;
        this.moodText =
          this.entry.id === 'udon'
            ? 'Floating peacefully in the pond'
            : 'Bobbing happily with the lilypads';
      } else {
        const dx = this.swimWaypoint.x - this.root.position.x;
        const dz = this.swimWaypoint.y - this.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.45) {
          this.swimWaypoint.copy(this.pickPondSwimPoint());
          this.swimPauseTimer = 1.2 + Math.random() * 1.8;
        } else {
          const dirX = dx / dist;
          const dirZ = dz / dist;
          this.lookYaw = Math.atan2(dirX, dirZ);
          const swimSpeed = this.entry.personality.hopSpeed * 0.72;
          this.root.position.x += dirX * swimSpeed * delta;
          this.root.position.z += dirZ * swimSpeed * delta;
          this.resolveCollisions(allAgents);

          hopOffsetY = Math.sin(elapsed * 4.0 + this.phaseOffset) * 0.045;
          waddleZ = Math.sin(elapsed * 5.6 + this.phaseOffset) * 0.095;
          napTiltX = 0.06;
          this.moodText =
            this.entry.id === 'udon'
              ? 'Gliding slowly through the pond'
              : 'Paddling around Lilypad Pond!';
        }
      }

      if (this.stateTimer <= 0) {
        this.enterWander(weather);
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
            other.state === 'gather' ||
            other.state === 'signature' ||
            other.state === 'super_bounce' ||
            other.state === 'campfire' ||
            other.state === 'ride_slide'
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
            if (this.entry.canSwim && this.isCurrentlySwimming()) {
              this.enterSwim();
            } else {
              this.enterAdmire();
            }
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
          const speed = this.entry.personality.hopSpeed * (inWater ? 0.78 : 1.0);
          this.moveTowardTarget(this.targetPos.x, this.targetPos.y, speed, delta, allAgents);

          if (inWater) {
            hopOffsetY = Math.sin(elapsed * 4.0 + this.phaseOffset) * 0.045;
            waddleZ = Math.sin(elapsed * 5.6 + this.phaseOffset) * 0.09;
            napTiltX = 0.06;
          } else {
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
      }
    } else {
      this.stateTimer -= delta;
      const breathe = Math.sin(elapsed * 2.25 + this.phaseOffset);
      stretchY = 1 + breathe * 0.036;
      squashXZ = 1 - breathe * 0.018;
      if (this.stateTimer <= 0) {
        const freeSlides =
          slides && this.slideCooldown <= 0
            ? slides.filter(
                (s) => !s.occupiedBy && (!s.isWaterSlide || this.entry.canSwim),
              )
            : [];
        if (freeSlides.length > 0 && Math.random() < 0.24) {
          const pick = freeSlides[Math.floor(Math.random() * freeSlides.length)];
          this.sendToSlide(pick);
        } else if (
          toySystem.cushion.active &&
          this.cushionCooldown <= 0 &&
          Math.hypot(
            toySystem.cushion.position.x - this.root.position.x,
            toySystem.cushion.position.z - this.root.position.z,
          ) < 11.5 &&
          Math.random() < 0.55
        ) {
          this.targetPos.set(toySystem.cushion.position.x, toySystem.cushion.position.z);
          this.targetZone = null;
          this.state = 'wander';
          this.stateTimer = 8.0;
          this.hopPhase = 0;
          this.lastHopCycle = 0;
          this.moodText = 'Heading for the Bouncy Cushion!';
        } else if (Math.random() < this.entry.personality.napChance * 0.45) {
          this.enterNap();
        } else {
          this.enterWander(weather);
        }
      }
    }

    // Periodic expanding water ripples whenever a swimmer floats or paddles in the pond
    if (inWater) {
      this.rippleTimer -= delta;
      if (this.rippleTimer <= 0) {
        const isMoving = this.state === 'swim' || this.state === 'wander' || this.state === 'controlled';
        this.rippleTimer = isMoving ? 0.58 : 1.15;
        this.particles.spawnWaterRipple(
          this.root.position.x,
          this.park.waterLevel + 0.028,
          this.root.position.z,
        );
      }
    }

    const turnAlpha = 1 - Math.exp(-delta * 7.5);
    this.root.rotation.y += shortestAngleDiff(this.root.rotation.y, this.lookYaw) * turnAlpha;

    // Smooth vertical transition when wading into/out of the pond (skip while riding slide curve)
    if (!overrideWorldY) {
      const desiredY = this.getGroundY() + hopOffsetY;
      const ySmooth = 1 - Math.exp(-delta * 14);
      this.root.position.y = THREE.MathUtils.lerp(this.root.position.y, desiredY, ySmooth);
    }

    // Soft tactile squish & nuzzle when the user rubs the cursor over the plush's head
    if (
      this.headPetTimer > 0 &&
      this.state !== 'signature' &&
      this.state !== 'super_bounce' &&
      this.state !== 'ride_slide'
    ) {
      const petStrength = Math.min(1, this.headPetTimer / 0.25);
      const purr = Math.sin(elapsed * 18.0) * 0.025 * petStrength;
      stretchY *= 1 - 0.08 * petStrength + purr;
      squashXZ *= 1 + 0.06 * petStrength - purr * 0.6;
      waddleZ += this.headPetDir * 0.14 * petStrength;
      napTiltX += 0.06 * petStrength;
    }

    const lerpPose = 1 - Math.exp(-delta * 12);
    this.modelHolder.scale.set(
      THREE.MathUtils.lerp(this.modelHolder.scale.x, squashXZ, lerpPose),
      THREE.MathUtils.lerp(this.modelHolder.scale.y, stretchY, lerpPose),
      THREE.MathUtils.lerp(this.modelHolder.scale.z, squashXZ, lerpPose),
    );
    this.modelHolder.rotation.z = THREE.MathUtils.lerp(this.modelHolder.rotation.z, waddleZ, lerpPose);
    this.modelHolder.rotation.x = THREE.MathUtils.lerp(this.modelHolder.rotation.x, napTiltX, lerpPose);
    this.modelHolder.rotation.y =
      this.state === 'super_bounce' || (this.state === 'ride_slide' && this.slidePhase === 'launch')
        ? spinY
        : THREE.MathUtils.lerp(this.modelHolder.rotation.y, 0, lerpPose);

    // Smoothly return articulated signature pivots to rest whenever not in signature state
    if (this.state !== 'signature' && this.animRig) {
      const restLerp = 1 - Math.exp(-delta * 9);
      const resetRot = (grp?: THREE.Group) => {
        if (!grp) return;
        grp.rotation.x = THREE.MathUtils.lerp(grp.rotation.x, 0, restLerp);
        grp.rotation.y = THREE.MathUtils.lerp(grp.rotation.y, 0, restLerp);
        grp.rotation.z = THREE.MathUtils.lerp(grp.rotation.z, 0, restLerp);
      };
      if (this.headPetTimer > 0 && this.animRig.headPivot) {
        const petStrength = Math.min(1, this.headPetTimer / 0.25);
        this.animRig.headPivot.rotation.z = THREE.MathUtils.lerp(
          this.animRig.headPivot.rotation.z,
          this.headPetDir * 0.22 * petStrength,
          restLerp,
        );
        this.animRig.headPivot.rotation.x = THREE.MathUtils.lerp(
          this.animRig.headPivot.rotation.x,
          -0.08 * petStrength,
          restLerp,
        );
        this.animRig.headPivot.rotation.y = THREE.MathUtils.lerp(
          this.animRig.headPivot.rotation.y,
          0,
          restLerp,
        );
      } else {
        resetRot(this.animRig.headPivot);
      }
      resetRot(this.animRig.leftArmPivot);
      resetRot(this.animRig.rightArmPivot);
      if (this.animRig.tailPivot) {
        const s = THREE.MathUtils.lerp(this.animRig.tailPivot.scale.x, 1, restLerp);
        this.animRig.tailPivot.scale.setScalar(s);
      }
    }
  }
}
