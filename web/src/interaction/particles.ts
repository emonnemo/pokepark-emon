import * as THREE from 'three';

export type ParticleKind =
  | 'heart'
  | 'sparkle'
  | 'zzz'
  | 'dust'
  | 'splash'
  | 'emote_alert'
  | 'emote_berry'
  | 'emote_music'
  | 'emote_confused';

export type EmoteKind = 'alert' | 'berry' | 'music' | 'confused';

interface ActiveParticle {
  sprite: THREE.Sprite;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
  baseScale: number;
  swayPhase: number;
  swayAmp: number;
  kind: ParticleKind;
}

interface ActiveRipple {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

export interface ParticleSystem {
  group: THREE.Group;
  spawnHearts: (origin: THREE.Vector3, count?: number) => void;
  spawnSparkles: (origin: THREE.Vector3, count?: number) => void;
  spawnZzz: (origin: THREE.Vector3) => void;
  spawnHopDust: (origin: THREE.Vector3) => void;
  spawnSplash: (origin: THREE.Vector3, count?: number) => void;
  spawnWaterRipple: (x: number, y: number, z: number) => void;
  spawnEmote: (origin: THREE.Vector3, emote: EmoteKind) => void;
  update: (delta: number, elapsed: number) => void;
}

function makeCanvasTexture(draw: (ctx: CanvasRenderingContext2D, size: number) => void): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHeartTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, s) => {
    ctx.translate(s / 2, s / 2 + 8);
    ctx.beginPath();
    ctx.moveTo(0, 28);
    ctx.bezierCurveTo(-48, -6, -46, -48, -18, -46);
    ctx.bezierCurveTo(-4, -45, 0, -30, 0, -24);
    ctx.bezierCurveTo(0, -30, 4, -45, 18, -46);
    ctx.bezierCurveTo(46, -48, 48, -6, 0, 28);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, -48, 0, 32);
    grad.addColorStop(0, '#ff9aa8');
    grad.addColorStop(1, '#ef6078');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = 6;
    ctx.strokeStyle = '#fff9f5';
    ctx.stroke();

    // Cute tiny specular shine dot
    ctx.beginPath();
    ctx.arc(-16, -24, 6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fill();
  });
}

function createSparkleTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, s) => {
    const cx = s / 2;
    const cy = s / 2;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? 48 : 15;
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 48);
    grad.addColorStop(0, '#fffef2');
    grad.addColorStop(0.55, '#ffe174');
    grad.addColorStop(1, '#ffb84d');
    ctx.fillStyle = grad;
    ctx.fill();
  });
}

function createZzzTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, s) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 76px "Nunito", "SF Pro Rounded", sans-serif';
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#fffdf8';
    ctx.lineJoin = 'round';
    ctx.strokeText('Z', s / 2, s / 2 + 4);
    ctx.fillStyle = '#8b83d6';
    ctx.fillText('Z', s / 2, s / 2 + 4);
  });
}

function createDustTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, s) => {
    const grad = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2 - 8);
    grad.addColorStop(0, 'rgba(255, 250, 236, 0.9)');
    grad.addColorStop(0.6, 'rgba(244, 236, 214, 0.5)');
    grad.addColorStop(1, 'rgba(244, 236, 214, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
  });
}

function createSplashTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, s) => {
    const grad = ctx.createRadialGradient(s / 2 - 6, s / 2 - 6, 4, s / 2, s / 2, s / 2 - 12);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.55, 'rgba(155, 235, 245, 0.92)');
    grad.addColorStop(1, 'rgba(103, 211, 223, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s / 2 - 12, 0, Math.PI * 2);
    ctx.fill();
  });
}

function createEmoteBubbleTexture(emote: EmoteKind): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, s) => {
    const cx = s / 2;
    const cy = s / 2 - 6;

    // Cozy cream comic speech bubble + tiny tail
    ctx.beginPath();
    ctx.arc(cx, cy, 44, 0, Math.PI * 2);
    ctx.fillStyle = '#fffdf7';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#4a3d33';
    ctx.stroke();

    // Small downward pointer dot
    ctx.beginPath();
    ctx.arc(cx, cy + 50, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#fffdf7';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#4a3d33';
    ctx.stroke();

    if (emote === 'alert') {
      ctx.fillStyle = '#eb5d52';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 54px "Nunito", "SF Pro Rounded", sans-serif';
      ctx.fillText('!', cx, cy + 3);
    } else if (emote === 'confused') {
      ctx.fillStyle = '#8c64d8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 52px "Nunito", "SF Pro Rounded", sans-serif';
      ctx.fillText('?', cx, cy + 3);
    } else if (emote === 'music') {
      ctx.fillStyle = '#f08c46';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 48px "Nunito", "SF Pro Rounded", sans-serif';
      ctx.fillText('♪', cx, cy + 3);
    } else {
      // Cute plump Oran berry icon inside bubble
      ctx.beginPath();
      ctx.arc(cx, cy + 7, 20, 0, Math.PI * 2);
      ctx.fillStyle = '#4ca2ff';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#2d6eb5';
      ctx.stroke();

      // Tiny highlight
      ctx.beginPath();
      ctx.arc(cx - 6, cy + 1, 5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fill();

      // Little green leaves on top
      ctx.fillStyle = '#5dc458';
      ctx.beginPath();
      ctx.ellipse(cx - 8, cy - 15, 9, 4.5, -0.45, 0, Math.PI * 2);
      ctx.ellipse(cx + 8, cy - 15, 9, 4.5, 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

export function createParticleSystem(): ParticleSystem {
  const group = new THREE.Group();
  const textures: Record<ParticleKind, THREE.CanvasTexture> = {
    heart: createHeartTexture(),
    sparkle: createSparkleTexture(),
    zzz: createZzzTexture(),
    dust: createDustTexture(),
    splash: createSplashTexture(),
    emote_alert: createEmoteBubbleTexture('alert'),
    emote_berry: createEmoteBubbleTexture('berry'),
    emote_music: createEmoteBubbleTexture('music'),
    emote_confused: createEmoteBubbleTexture('confused'),
  };

  const active: ActiveParticle[] = [];
  const ripples: ActiveRipple[] = [];
  const rippleGeo = new THREE.RingGeometry(0.28, 0.38, 28);
  rippleGeo.rotateX(-Math.PI / 2);

  function spawn(
    kind: ParticleKind,
    pos: THREE.Vector3,
    velocity: THREE.Vector3,
    baseScale: number,
    maxAge: number,
    swayAmp: number,
  ): void {
    const mat = new THREE.SpriteMaterial({
      map: textures[kind],
      transparent: true,
      opacity: 1,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(pos);
    sprite.scale.setScalar(0.01);
    group.add(sprite);

    active.push({
      sprite,
      velocity,
      age: 0,
      maxAge,
      baseScale,
      swayPhase: Math.random() * Math.PI * 2,
      swayAmp,
      kind,
    });
  }

  return {
    group,
    spawnHearts(origin: THREE.Vector3, count = 5) {
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        const spread = 0.28 + Math.random() * 0.25;
        const pos = origin
          .clone()
          .add(new THREE.Vector3(Math.cos(angle) * 0.25, 0.1 + Math.random() * 0.25, Math.sin(angle) * 0.25));
        const vel = new THREE.Vector3(
          Math.cos(angle) * spread,
          1.15 + Math.random() * 0.55,
          Math.sin(angle) * spread,
        );
        spawn('heart', pos, vel, 0.34 + Math.random() * 0.16, 1.15 + Math.random() * 0.35, 0.35);
      }
    },
    spawnSparkles(origin: THREE.Vector3, count = 5) {
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        const pos = origin
          .clone()
          .add(new THREE.Vector3(Math.cos(angle) * 0.3, Math.random() * 0.3, Math.sin(angle) * 0.3));
        const vel = new THREE.Vector3(
          Math.cos(angle) * 0.55,
          0.95 + Math.random() * 0.45,
          Math.sin(angle) * 0.55,
        );
        spawn('sparkle', pos, vel, 0.26 + Math.random() * 0.14, 0.85 + Math.random() * 0.3, 0.15);
      }
    },
    spawnZzz(origin: THREE.Vector3) {
      const pos = origin.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.16, 0.1, 0));
      const vel = new THREE.Vector3(0.16, 0.62, 0.08);
      spawn('zzz', pos, vel, 0.32, 1.85, 0.4);
    },
    spawnHopDust(origin: THREE.Vector3) {
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * Math.PI * 2;
        const pos = origin.clone().add(new THREE.Vector3(Math.cos(a) * 0.18, 0.08, Math.sin(a) * 0.18));
        const vel = new THREE.Vector3(Math.cos(a) * 0.45, 0.28 + Math.random() * 0.15, Math.sin(a) * 0.45);
        spawn('dust', pos, vel, 0.26 + Math.random() * 0.1, 0.48, 0.0);
      }
    },
    spawnSplash(origin: THREE.Vector3, count = 7) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        const pos = origin.clone().add(new THREE.Vector3(Math.cos(a) * 0.22, 0.12, Math.sin(a) * 0.22));
        const vel = new THREE.Vector3(
          Math.cos(a) * (0.7 + Math.random() * 0.5),
          1.45 + Math.random() * 0.65,
          Math.sin(a) * (0.7 + Math.random() * 0.5),
        );
        spawn('splash', pos, vel, 0.22 + Math.random() * 0.12, 0.58 + Math.random() * 0.18, 0.0);
      }
    },
    spawnWaterRipple(x: number, y: number, z: number) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf0fdff,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(0.65);
      group.add(mesh);
      ripples.push({ mesh, age: 0, maxAge: 1.25 });
    },
    spawnEmote(origin: THREE.Vector3, emote: EmoteKind) {
      const kind: ParticleKind =
        emote === 'alert'
          ? 'emote_alert'
          : emote === 'berry'
            ? 'emote_berry'
            : emote === 'confused'
              ? 'emote_confused'
              : 'emote_music';
      const pos = origin.clone().add(new THREE.Vector3(0, 0.36, 0));
      spawn(kind, pos, new THREE.Vector3(0, 0.28, 0), 0.62, 1.35, 0.0);
    },
    update(delta: number, elapsed: number) {
      for (let i = active.length - 1; i >= 0; i--) {
        const p = active[i];
        p.age += delta;
        if (p.age >= p.maxAge) {
          group.remove(p.sprite);
          (p.sprite.material as THREE.SpriteMaterial).dispose();
          active.splice(i, 1);
          continue;
        }

        const t = p.age / p.maxAge;
        if (p.kind === 'splash') {
          p.velocity.y -= 4.8 * delta;
        }
        p.sprite.position.addScaledVector(p.velocity, delta);
        // Gentle air drag on horizontal velocity
        p.velocity.x *= Math.exp(-delta * 1.6);
        p.velocity.z *= Math.exp(-delta * 1.6);

        if (p.swayAmp > 0) {
          p.sprite.position.x += Math.sin(elapsed * 4.5 + p.swayPhase) * p.swayAmp * delta;
        }

        // Cute pop-in scale curve
        const popIn = Math.min(1, t / 0.18);
        const scale =
          p.kind === 'dust'
            ? p.baseScale * (0.6 + t * 1.1)
            : p.baseScale * popIn * (1 - 0.25 * Math.max(0, (t - 0.65) / 0.35));
        p.sprite.scale.setScalar(scale);

        // Smooth fade-out
        const mat = p.sprite.material as THREE.SpriteMaterial;
        mat.opacity = t < 0.6 ? 1 : Math.max(0, 1 - (t - 0.6) / 0.4);
      }

      // Expand & fade flat water ripples on the pond surface
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.age += delta;
        if (r.age >= r.maxAge) {
          group.remove(r.mesh);
          (r.mesh.material as THREE.Material).dispose();
          ripples.splice(i, 1);
          continue;
        }
        const t = r.age / r.maxAge;
        r.mesh.scale.setScalar(0.65 + t * 2.4);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.62;
      }
    },
  };
}
