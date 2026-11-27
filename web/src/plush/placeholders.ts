import * as THREE from 'three';

export interface PlaceholderBuddyOptions {
  name: string;
  bodyColor: number;
  bellyColor: number;
  cheekColor: number;
  earStyle: 'pointy' | 'round' | 'droopy';
  sleepy?: boolean;
}

/**
 * Stylized plush placeholder buddy used while waiting for Blender .glb models.
 */
export function createPlaceholderBuddy(spec: PlaceholderBuddyOptions): THREE.Group {
  const root = new THREE.Group();
  root.name = `placeholder-${spec.name}`;

  const plushMat = new THREE.MeshStandardMaterial({
    color: spec.bodyColor,
    roughness: 0.93,
    metalness: 0.0,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: spec.bellyColor,
    roughness: 0.94,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x26201c,
    roughness: 0.22,
    metalness: 0.05,
  });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const cheekMat = new THREE.MeshStandardMaterial({
    color: spec.cheekColor,
    roughness: 0.88,
  });
  const tagMat = new THREE.MeshStandardMaterial({
    color: 0xfbf8f0,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });

  // Plump rounded plush body
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 16), plushMat);
  body.scale.set(1.02, 1.08, 0.96);
  body.position.y = 0.48;
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  // Soft lighter belly patch
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), bellyMat);
  belly.scale.set(0.95, 0.98, 0.6);
  belly.position.set(0, 0.41, 0.29);
  root.add(belly);

  // Chubby plush head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 16), plushMat);
  head.scale.set(1.06, 0.96, 0.98);
  head.position.set(0, 0.96, 0.05);
  head.castShadow = true;
  head.receiveShadow = true;
  root.add(head);

  // Ears by silhouette
  for (const side of [-1, 1]) {
    if (spec.earStyle === 'pointy') {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.38, 12), plushMat);
      ear.position.set(side * 0.22, 1.32, 0.02);
      ear.rotation.z = -side * 0.34;
      ear.rotation.x = 0.1;
      ear.castShadow = true;
      root.add(ear);
    } else if (spec.earStyle === 'round') {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), plushMat);
      ear.scale.set(1, 1, 0.65);
      ear.position.set(side * 0.27, 1.24, 0.02);
      ear.castShadow = true;
      root.add(ear);
    } else {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.22, 6, 10), plushMat);
      ear.position.set(side * 0.34, 0.98, 0.0);
      ear.rotation.z = side * 0.48;
      ear.castShadow = true;
      root.add(ear);
    }
  }

  // Glossy button eyes + tiny white catchlight (or sleepy closed arcs)
  for (const side of [-1, 1]) {
    if (spec.sleepy) {
      const closedEye = new THREE.Mesh(
        new THREE.TorusGeometry(0.045, 0.013, 6, 12, Math.PI),
        eyeMat,
      );
      closedEye.position.set(side * 0.13, 0.97, 0.37);
      closedEye.rotation.z = Math.PI;
      root.add(closedEye);
    } else {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), eyeMat);
      eye.position.set(side * 0.13, 0.99, 0.36);
      root.add(eye);

      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 6), glintMat);
      glint.position.set(side * 0.13 + 0.016, 1.01, 0.4);
      root.add(glint);
    }

    // Rosy stitched blush cheeks
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), cheekMat);
    cheek.scale.set(1.2, 0.72, 0.5);
    cheek.position.set(side * 0.21, 0.9, 0.33);
    root.add(cheek);
  }

  // Stubby plush paws & feet
  for (const side of [-1, 1]) {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), plushMat);
    paw.scale.set(0.9, 0.85, 1.15);
    paw.position.set(side * 0.38, 0.56, 0.16);
    paw.castShadow = true;
    root.add(paw);

    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), plushMat);
    foot.scale.set(0.95, 0.65, 1.35);
    foot.position.set(side * 0.22, 0.11, 0.18);
    foot.castShadow = true;
    root.add(foot);
  }

  // Signature real-plush detail: tiny white woven cloth tag on the hip!
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.09), tagMat);
  tag.position.set(-0.46, 0.32, -0.14);
  tag.rotation.y = -0.7;
  tag.rotation.z = -0.25;
  root.add(tag);

  return root;
}
