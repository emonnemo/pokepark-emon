import * as THREE from 'three';

export type TimeOfDay = 'day' | 'sunset' | 'night';
export type MoodSelection = TimeOfDay | 'auto';

export function resolveLocalTimeOfDay(date = new Date()): TimeOfDay {
  const hour = date.getHours() + date.getMinutes() / 60;
  if (hour >= 6 && hour < 17) return 'day';
  if (hour >= 17 && hour < 19.5) return 'sunset';
  return 'night';
}

export interface AtmosphereRig {
  setMood: (mood: MoodSelection) => void;
  getMoodSelection: () => MoodSelection;
  getMood: () => TimeOfDay;
  getNightFactor: () => number;
  update: (delta: number, elapsed: number) => void;
}

interface MoodPalette {
  topColor: THREE.Color;
  midColor: THREE.Color;
  horizonColor: THREE.Color;
  bottomColor: THREE.Color;
  fogColor: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunPos: THREE.Vector3;
  fillColor: THREE.Color;
  fillIntensity: number;
  cloudColor: THREE.Color;
  fireflyFactor: number;
  starOpacity: number;
  lampFactor: number;
}

const MOOD_PALETTES: Record<TimeOfDay, MoodPalette> = {
  day: {
    topColor: new THREE.Color(0x7ac5f8),
    midColor: new THREE.Color(0xbce7ff),
    horizonColor: new THREE.Color(0xfff1d6),
    bottomColor: new THREE.Color(0xdaf0cc),
    fogColor: new THREE.Color(0xe6f2f6),
    hemiSky: new THREE.Color(0xd9f2ff),
    hemiGround: new THREE.Color(0x8bd16f),
    hemiIntensity: 1.15,
    sunColor: new THREE.Color(0xfff4dd),
    sunIntensity: 1.85,
    sunPos: new THREE.Vector3(16, 26, 15),
    fillColor: new THREE.Color(0xffe1c2),
    fillIntensity: 0.45,
    cloudColor: new THREE.Color(0xfffdf8),
    fireflyFactor: 0.0,
    starOpacity: 0.0,
    lampFactor: 0.0,
  },
  sunset: {
    topColor: new THREE.Color(0x5264a8),
    midColor: new THREE.Color(0xeb8e82),
    horizonColor: new THREE.Color(0xffcc88),
    bottomColor: new THREE.Color(0xe8a97a),
    fogColor: new THREE.Color(0xf5c39c),
    hemiSky: new THREE.Color(0xffc99e),
    hemiGround: new THREE.Color(0x6d7d4d),
    hemiIntensity: 0.92,
    sunColor: new THREE.Color(0xffab62),
    sunIntensity: 1.95,
    sunPos: new THREE.Vector3(-22, 11.5, -12),
    fillColor: new THREE.Color(0xd99cff),
    fillIntensity: 0.42,
    cloudColor: new THREE.Color(0xffdfc2),
    fireflyFactor: 0.42,
    starOpacity: 0.22,
    lampFactor: 0.65,
  },
  night: {
    topColor: new THREE.Color(0x162244),
    midColor: new THREE.Color(0x273a69),
    horizonColor: new THREE.Color(0x3f537f),
    bottomColor: new THREE.Color(0x223348),
    fogColor: new THREE.Color(0x2b3e62),
    hemiSky: new THREE.Color(0x7ca2e8),
    hemiGround: new THREE.Color(0x2b453d),
    hemiIntensity: 0.68,
    sunColor: new THREE.Color(0xb8d4ff), // Soft cozy moonlight
    sunIntensity: 0.92,
    sunPos: new THREE.Vector3(-12, 24, 16),
    fillColor: new THREE.Color(0xffc880),
    fillIntensity: 0.25,
    cloudColor: new THREE.Color(0x6c80a8),
    fireflyFactor: 1.0,
    starOpacity: 0.92,
    lampFactor: 1.0,
  },
};

function createSoftParticleTexture(innerHex: string, outerRgba: string): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    2,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, innerHex);
  grad.addColorStop(0.42, outerRgba);
  grad.addColorStop(1, 'rgba(255, 245, 200, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: {
    topColor: { value: THREE.Color };
    midColor: { value: THREE.Color };
    horizonColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
  };
} {
  const uniforms = {
    topColor: { value: MOOD_PALETTES.day.topColor.clone() },
    midColor: { value: MOOD_PALETTES.day.midColor.clone() },
    horizonColor: { value: MOOD_PALETTES.day.horizonColor.clone() },
    bottomColor: { value: MOOD_PALETTES.day.bottomColor.clone() },
  };

  const geo = new THREE.SphereGeometry(125, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPos;

      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.28, h);
          float t2 = smoothstep(0.22, 0.85, h);
          col = mix(horizonColor, midColor, t1);
          col = mix(col, topColor, t2);
        } else {
          float tb = smoothstep(0.0, -0.35, h);
          col = mix(horizonColor, bottomColor, tb);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  return { mesh: new THREE.Mesh(geo, mat), uniforms };
}

interface CloudEntry {
  group: THREE.Group;
  angle: number;
  radius: number;
  baseY: number;
  speed: number;
  bobPhase: number;
}

function createClouds(scene: THREE.Scene): {
  entries: CloudEntry[];
  material: THREE.MeshStandardMaterial;
} {
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xfffdf8,
    roughness: 0.95,
    metalness: 0.0,
  });

  const entries: CloudEntry[] = [];
  const count = 9;

  for (let i = 0; i < count; i++) {
    const group = new THREE.Group();
    const puffs = [
      { x: 0, y: 0.25, z: 0, r: 1.5 },
      { x: -1.25, y: 0.0, z: 0.15, r: 1.1 },
      { x: 1.25, y: -0.05, z: -0.1, r: 1.15 },
      { x: 0.45, y: 0.55, z: 0.3, r: 0.95 },
      { x: -0.55, y: 0.45, z: -0.25, r: 0.9 },
    ];

    for (const p of puffs) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(p.r, 12, 10), cloudMat);
      puff.position.set(p.x, p.y, p.z);
      puff.scale.set(1.15, 0.78, 0.95);
      group.add(puff);
    }

    const angle = (i / count) * Math.PI * 2 + (i % 2) * 0.22;
    const radius = 34 + (i % 3) * 9;
    const baseY = 14 + (i % 3) * 3.2;
    const scale = 0.85 + (i % 4) * 0.22;
    group.scale.setScalar(scale);

    scene.add(group);
    entries.push({
      group,
      angle,
      radius,
      baseY,
      speed: 0.012 + (i % 3) * 0.004,
      bobPhase: i * 1.1,
    });
  }

  return { entries, material: cloudMat };
}

function createStarfield(scene: THREE.Scene): THREE.PointsMaterial {
  const count = 220;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.15 + Math.random() * 0.85); // Upper hemisphere
    const r = 98;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    size: 1.5,
    map: createSoftParticleTexture('rgba(255,253,240,1)', 'rgba(215,232,255,0.7)'),
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const stars = new THREE.Points(geo, mat);
  scene.add(stars);
  return mat;
}

export function setupLightingAndAtmosphere(scene: THREE.Scene): AtmosphereRig {
  const fog = new THREE.FogExp2(MOOD_PALETTES.day.fogColor.getHex(), 0.0085);
  scene.fog = fog;

  const sky = createSkyDome();
  scene.add(sky.mesh);

  const starMat = createStarfield(scene);

  const hemiLight = new THREE.HemisphereLight(
    MOOD_PALETTES.day.hemiSky.getHex(),
    MOOD_PALETTES.day.hemiGround.getHex(),
    MOOD_PALETTES.day.hemiIntensity,
  );
  hemiLight.position.set(0, 30, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(
    MOOD_PALETTES.day.sunColor.getHex(),
    MOOD_PALETTES.day.sunIntensity,
  );
  sunLight.position.copy(MOOD_PALETTES.day.sunPos);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 4;
  sunLight.shadow.camera.far = 70;
  const shadowExtent = 21;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(
    MOOD_PALETTES.day.fillColor.getHex(),
    MOOD_PALETTES.day.fillIntensity,
  );
  fillLight.position.set(-15, 11, -14);
  scene.add(fillLight);

  const clouds = createClouds(scene);

  // Daytime sunlit pollen motes
  const moteCount = 80;
  const motePositions = new Float32Array(moteCount * 3);
  const motePhases = new Float32Array(moteCount);

  for (let i = 0; i < moteCount; i++) {
    const r = Math.sqrt(Math.random()) * 14.2;
    const theta = Math.random() * Math.PI * 2;
    motePositions[i * 3] = Math.cos(theta) * r;
    motePositions[i * 3 + 1] = 0.8 + Math.random() * 5.0;
    motePositions[i * 3 + 2] = Math.sin(theta) * r;
    motePhases[i] = Math.random() * Math.PI * 2;
  }

  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = new THREE.PointsMaterial({
    size: 0.24,
    map: createSoftParticleTexture('rgba(255,252,232,1)', 'rgba(255,245,200,0.75)'),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.Points(moteGeo, moteMat));

  // Cozy Sunset / Night fireflies drifting around the Lilypad Pond & meadow!
  const fireflyCount = 46;
  const ffPositions = new Float32Array(fireflyCount * 3);
  const ffAnchors = new Float32Array(fireflyCount * 3);
  const ffPhases = new Float32Array(fireflyCount);

  for (let i = 0; i < fireflyCount; i++) {
    // Cluster half near the Lilypad Pond (5.4, -2.0) and half across the meadow
    let fx: number;
    let fz: number;
    if (i < fireflyCount / 2) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.2 + Math.random() * 4.5;
      fx = 5.4 + Math.cos(a) * r;
      fz = -2.0 + Math.sin(a) * r;
    } else {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 13.0;
      fx = Math.cos(a) * r;
      fz = Math.sin(a) * r;
    }
    const fy = 0.7 + Math.random() * 2.8;
    ffPositions[i * 3] = fx;
    ffPositions[i * 3 + 1] = fy;
    ffPositions[i * 3 + 2] = fz;
    ffAnchors[i * 3] = fx;
    ffAnchors[i * 3 + 1] = fy;
    ffAnchors[i * 3 + 2] = fz;
    ffPhases[i] = Math.random() * Math.PI * 2;
  }

  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPositions, 3));
  const ffMat = new THREE.PointsMaterial({
    size: 0.44,
    map: createSoftParticleTexture('rgba(255,254,210,1)', 'rgba(246,216,94,0.85)'),
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  scene.add(fireflies);

  let moodSelection: MoodSelection = 'day';
  let currentMood: TimeOfDay = 'day';
  let autoCheckTimer = 0;
  let lampFactor = 0;
  let fireflyFactor = 0;

  return {
    setMood(mood: MoodSelection) {
      moodSelection = mood;
      currentMood = mood === 'auto' ? resolveLocalTimeOfDay() : mood;
    },
    getMoodSelection: () => moodSelection,
    getMood: () => currentMood,
    getNightFactor: () => lampFactor,
    update(delta: number, elapsed: number) {
      if (moodSelection === 'auto') {
        autoCheckTimer += delta;
        if (autoCheckTimer > 30) {
          autoCheckTimer = 0;
          currentMood = resolveLocalTimeOfDay();
        }
      }
      const target = MOOD_PALETTES[currentMood];
      const t = 1 - Math.exp(-delta * 2.8);

      // Smoothly transition sky, fog, clouds, and lights
      sky.uniforms.topColor.value.lerp(target.topColor, t);
      sky.uniforms.midColor.value.lerp(target.midColor, t);
      sky.uniforms.horizonColor.value.lerp(target.horizonColor, t);
      sky.uniforms.bottomColor.value.lerp(target.bottomColor, t);
      fog.color.lerp(target.fogColor, t);

      hemiLight.color.lerp(target.hemiSky, t);
      hemiLight.groundColor.lerp(target.hemiGround, t);
      hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, target.hemiIntensity, t);

      sunLight.color.lerp(target.sunColor, t);
      sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, target.sunIntensity, t);
      sunLight.position.lerp(target.sunPos, t);

      fillLight.color.lerp(target.fillColor, t);
      fillLight.intensity = THREE.MathUtils.lerp(fillLight.intensity, target.fillIntensity, t);

      clouds.material.color.lerp(target.cloudColor, t);

      lampFactor = THREE.MathUtils.lerp(lampFactor, target.lampFactor, t);
      fireflyFactor = THREE.MathUtils.lerp(fireflyFactor, target.fireflyFactor, t);

      // Twinkling night stars
      const starPulse = 0.88 + 0.12 * Math.sin(elapsed * 2.2);
      starMat.opacity = THREE.MathUtils.lerp(starMat.opacity, target.starOpacity * starPulse, t);

      // Daytime pollen fades gracefully at night
      moteMat.opacity = 0.72 * (1 - lampFactor * 0.78);

      // Firefly glow & lazy organic wander
      const ffPulse = 0.78 + 0.22 * Math.sin(elapsed * 3.1);
      ffMat.opacity = fireflyFactor * ffPulse;
      fireflies.visible = fireflyFactor > 0.01;
      if (fireflies.visible) {
        const ffAttr = ffGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < fireflyCount; i++) {
          const ph = ffPhases[i];
          const ax = ffAnchors[i * 3];
          const ay = ffAnchors[i * 3 + 1];
          const az = ffAnchors[i * 3 + 2];
          ffAttr.setXYZ(
            i,
            ax + Math.sin(elapsed * 0.75 + ph) * 0.9,
            ay + Math.sin(elapsed * 1.35 + ph * 1.4) * 0.45,
            az + Math.cos(elapsed * 0.65 + ph) * 0.9,
          );
        }
        ffAttr.needsUpdate = true;
      }

      // Drifting clouds
      for (const c of clouds.entries) {
        const a = c.angle + elapsed * c.speed;
        c.group.position.set(
          Math.cos(a) * c.radius,
          c.baseY + Math.sin(elapsed * 0.4 + c.bobPhase) * 0.35,
          Math.sin(a) * c.radius,
        );
        c.group.lookAt(0, c.baseY, 0);
      }

      // Drifting pollen
      const posAttr = moteGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        const ph = motePhases[i];
        const y = posAttr.getY(i) + Math.sin(elapsed * 0.7 + ph) * 0.0022;
        const x = posAttr.getX(i) + Math.cos(elapsed * 0.45 + ph) * 0.0025;
        const z = posAttr.getZ(i) + Math.sin(elapsed * 0.38 + ph) * 0.0025;
        posAttr.setXYZ(i, x, y > 6.4 ? 0.9 : y < 0.6 ? 5.6 : y, z);
      }
      posAttr.needsUpdate = true;
    },
  };
}
