import * as THREE from 'three';

export type WeatherKind = 'clear' | 'sakura' | 'rain' | 'snow';

export interface WeatherRig {
  group: THREE.Group;
  setWeather: (weather: WeatherKind) => void;
  getWeather: () => WeatherKind;
  update: (delta: number, elapsed: number) => void;
}

interface PetalParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  spin: number;
  scale: number;
}

interface RainDrop {
  x: number;
  y: number;
  z: number;
  speed: number;
}

interface RippleRing {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

function createSnowflakeTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2 - 4);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.55, 'rgba(240, 248, 255, 0.85)');
  grad.addColorStop(1, 'rgba(240, 248, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWeatherSystem(): WeatherRig {
  const group = new THREE.Group();
  let currentWeather: WeatherKind = 'clear';
  const dummy = new THREE.Object3D();

  // --- 1. Sakura Petals (Instanced pink ovals) ---
  const petalCount = 150;
  const petalGeo = new THREE.CircleGeometry(0.11, 6);
  petalGeo.scale(1.35, 0.78, 1);
  const petalMat = new THREE.MeshStandardMaterial({
    color: 0xffb7cf,
    emissive: 0xff8cb2,
    emissiveIntensity: 0.14,
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  const petalMesh = new THREE.InstancedMesh(petalGeo, petalMat, petalCount);
  const petals: PetalParticle[] = [];
  const petalColors = [
    new THREE.Color(0xffb8d0),
    new THREE.Color(0xffd0df),
    new THREE.Color(0xff9fbe),
  ];

  for (let i = 0; i < petalCount; i++) {
    petals.push({
      x: (Math.random() - 0.5) * 30,
      y: 0.5 + Math.random() * 14,
      z: (Math.random() - 0.5) * 30,
      vx: 0.9 + Math.random() * 0.7,
      vy: -(0.75 + Math.random() * 0.55),
      vz: 0.35 + Math.random() * 0.45,
      rx: Math.random() * Math.PI,
      ry: Math.random() * Math.PI,
      rz: Math.random() * Math.PI,
      spin: 1.2 + Math.random() * 1.8,
      scale: 0.75 + Math.random() * 0.55,
    });
    petalMesh.setColorAt(i, petalColors[i % petalColors.length]);
  }
  if (petalMesh.instanceColor) petalMesh.instanceColor.needsUpdate = true;
  petalMesh.visible = false;
  group.add(petalMesh);

  // --- 2. Cozy Rain Streaks + Lilypad Pond Ripples ---
  const rainCount = 240;
  const rainGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.85, 4);
  const rainMat = new THREE.MeshBasicMaterial({
    color: 0xcbe6ff,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
  const drops: RainDrop[] = [];
  for (let i = 0; i < rainCount; i++) {
    drops.push({
      x: (Math.random() - 0.5) * 30,
      y: Math.random() * 16,
      z: (Math.random() - 0.5) * 30,
      speed: 13 + Math.random() * 5,
    });
  }
  rainMesh.visible = false;
  group.add(rainMesh);

  // Pond raindrop ripples (centered around pond at (5.4, -2.0), y = -0.11)
  const rippleGroup = new THREE.Group();
  const rippleGeo = new THREE.RingGeometry(0.08, 0.14, 20);
  rippleGeo.rotateX(-Math.PI / 2);
  const ripples: RippleRing[] = [];
  for (let i = 0; i < 12; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: 0xe6fbff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(rippleGeo, rMat);
    mesh.position.set(
      5.4 + (Math.random() - 0.5) * 4.8,
      -0.11,
      -2.0 + (Math.random() - 0.5) * 3.6,
    );
    rippleGroup.add(mesh);
    ripples.push({ mesh, age: Math.random() * 1.1, maxAge: 0.85 + Math.random() * 0.45 });
  }
  rippleGroup.visible = false;
  group.add(rippleGroup);

  // --- 3. Cozy Snowfall ---
  const snowCount = 230;
  const snowPos = new Float32Array(snowCount * 3);
  const snowPhases = new Float32Array(snowCount);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * 32;
    snowPos[i * 3 + 1] = Math.random() * 15;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * 32;
    snowPhases[i] = Math.random() * Math.PI * 2;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({
    size: 0.34,
    map: createSnowflakeTexture(),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.visible = false;
  group.add(snowPoints);

  return {
    group,
    setWeather(weather: WeatherKind) {
      currentWeather = weather;
      petalMesh.visible = weather === 'sakura';
      rainMesh.visible = weather === 'rain';
      rippleGroup.visible = weather === 'rain';
      snowPoints.visible = weather === 'snow';
    },
    getWeather: () => currentWeather,
    update(delta: number, elapsed: number) {
      if (currentWeather === 'sakura') {
        for (let i = 0; i < petalCount; i++) {
          const p = petals[i];
          p.x += (p.vx + Math.sin(elapsed * 1.4 + i) * 0.45) * delta;
          p.y += p.vy * delta;
          p.z += (p.vz + Math.cos(elapsed * 1.1 + i) * 0.35) * delta;
          p.rx += p.spin * delta;
          p.ry += p.spin * 0.8 * delta;

          if (p.y < 0.1 || p.x > 16 || p.z > 16) {
            p.x = -15 + Math.random() * 26;
            p.y = 11 + Math.random() * 4;
            p.z = -15 + Math.random() * 26;
          }

          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(p.rx, p.ry, p.rz);
          dummy.scale.setScalar(p.scale);
          dummy.updateMatrix();
          petalMesh.setMatrixAt(i, dummy.matrix);
        }
        petalMesh.instanceMatrix.needsUpdate = true;
      } else if (currentWeather === 'rain') {
        for (let i = 0; i < rainCount; i++) {
          const d = drops[i];
          d.y -= d.speed * delta;
          d.x += 1.4 * delta;
          if (d.y < 0.0) {
            d.y = 12 + Math.random() * 5;
            d.x = (Math.random() - 0.5) * 30;
            d.z = (Math.random() - 0.5) * 30;
          }
          dummy.position.set(d.x, d.y, d.z);
          dummy.rotation.set(0, 0, 0.1);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          rainMesh.setMatrixAt(i, dummy.matrix);
        }
        rainMesh.instanceMatrix.needsUpdate = true;

        // Expanding pond ripples
        for (const r of ripples) {
          r.age += delta;
          if (r.age >= r.maxAge) {
            r.age = 0;
            r.mesh.position.set(
              5.4 + (Math.random() - 0.5) * 4.8,
              -0.11,
              -2.0 + (Math.random() - 0.5) * 3.6,
            );
          }
          const t = r.age / r.maxAge;
          r.mesh.scale.setScalar(0.5 + t * 3.6);
          (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.58;
        }
      } else if (currentWeather === 'snow') {
        const attr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < snowCount; i++) {
          const ph = snowPhases[i];
          let x = attr.getX(i) + Math.sin(elapsed * 1.1 + ph) * 0.55 * delta;
          let y = attr.getY(i) - (1.25 + (i % 4) * 0.2) * delta;
          let z = attr.getZ(i) + Math.cos(elapsed * 0.9 + ph) * 0.45 * delta;
          if (y < 0.05) {
            y = 13 + Math.random() * 3;
            x = (Math.random() - 0.5) * 32;
            z = (Math.random() - 0.5) * 32;
          }
          attr.setXYZ(i, x, y, z);
        }
        attr.needsUpdate = true;
      }
    },
  };
}
