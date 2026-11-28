import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { PlushAgent } from '../plush/plushAgent';

export type CameraPresetId = 'overview' | 'picnic' | 'pond' | 'slides' | 'grove';

interface CameraPreset {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

const PRESETS: Record<CameraPresetId, CameraPreset> = {
  overview: {
    position: new THREE.Vector3(0.8, 13.5, 22.8),
    target: new THREE.Vector3(0, 0.4, 0.5),
  },
  picnic: {
    position: new THREE.Vector3(-8.2, 5.2, 8.6),
    target: new THREE.Vector3(-4.4, 0.5, 1.8),
  },
  pond: {
    position: new THREE.Vector3(10.8, 5.6, 5.4),
    target: new THREE.Vector3(4.8, 0.1, -1.8),
  },
  slides: {
    position: new THREE.Vector3(1.6, 5.8, 12.6),
    target: new THREE.Vector3(5.6, 1.0, 2.8),
  },
  grove: {
    position: new THREE.Vector3(3.4, 6.2, 1.8),
    target: new THREE.Vector3(-2.6, 1.2, -7.2),
  },
};

export interface CameraRig {
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  goToPreset: (preset: CameraPresetId) => void;
  setFollowTarget: (agent: PlushAgent | null) => void;
  getFollowTarget: () => PlushAgent | null;
  getCameraYaw: () => number;
  onResize: (width: number, height: number) => void;
  update: (delta: number) => void;
}

export function createCameraRig(domElement: HTMLElement): CameraRig {
  const camera = new THREE.PerspectiveCamera(
    42,
    window.innerWidth / window.innerHeight,
    0.2,
    240,
  );
  camera.position.copy(PRESETS.overview.position);

  const controls = new OrbitControls(camera, domElement);
  controls.target.copy(PRESETS.overview.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.068;
  controls.rotateSpeed = 0.72;
  controls.zoomSpeed = 0.9;
  controls.panSpeed = 0.7;

  controls.minDistance = 4.2;
  controls.maxDistance = 36;
  controls.minPolarAngle = 0.24;
  controls.maxPolarAngle = Math.PI / 2 - 0.08;

  // Smooth transition state for presets and initial Follow glide-in
  let transitionActive = false;
  const desiredPos = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();

  // Follow mode state
  let followAgent: PlushAgent | null = null;
  let followGlideIn = false;
  const lastFollowPos = new THREE.Vector3();
  const tmpVec = new THREE.Vector3();

  controls.addEventListener('start', () => {
    transitionActive = false;
    followGlideIn = false;
  });

  const goToPreset = (presetId: CameraPresetId) => {
    followAgent = null;
    followGlideIn = false;
    controls.enablePan = true;
    const preset = PRESETS[presetId];
    desiredPos.copy(preset.position);
    desiredTarget.copy(preset.target);
    transitionActive = true;
  };

  const setFollowTarget = (agent: PlushAgent | null) => {
    followAgent = agent;
    transitionActive = false;

    if (!agent) {
      followGlideIn = false;
      controls.enablePan = true;
      return;
    }

    controls.enablePan = false;
    agent.getWorldPosition(lastFollowPos);

    // Pick a cozy close-up camera spot keeping the user's current viewing angle
    const targetPt = lastFollowPos.clone().add(new THREE.Vector3(0, 0.88 * agent.baseScale, 0));
    const offset = camera.position.clone().sub(controls.target);
    const horizontalDir = new THREE.Vector3(offset.x, 0, offset.z);
    if (horizontalDir.lengthSq() < 0.01) {
      horizontalDir.set(0.3, 0, 1);
    }
    horizontalDir.normalize();

    desiredTarget.copy(targetPt);
    desiredPos.copy(targetPt).addScaledVector(horizontalDir, 6.2).add(new THREE.Vector3(0, 2.7, 0));
    followGlideIn = true;
  };

  return {
    camera,
    controls,
    goToPreset,
    setFollowTarget,
    getFollowTarget: () => followAgent,
    getCameraYaw() {
      // Yaw around Y so forward vector (-sin(yaw), -cos(yaw)) matches camera look on XZ
      tmpVec.subVectors(controls.target, camera.position);
      return Math.atan2(-tmpVec.x, -tmpVec.z);
    },
    onResize(width: number, height: number) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
    update(delta: number) {
      if (followAgent) {
        const currPos = followAgent.getWorldPosition(tmpVec);
        const moveDeltaX = currPos.x - lastFollowPos.x;
        const moveDeltaZ = currPos.z - lastFollowPos.z;
        const targetY = currPos.y + 0.85 * followAgent.baseScale;

        if (followGlideIn) {
          desiredTarget.set(currPos.x, targetY, currPos.z);
          desiredPos.x += moveDeltaX;
          desiredPos.z += moveDeltaZ;

          const alpha = 1 - Math.exp(-delta * 5.6);
          camera.position.lerp(desiredPos, alpha);
          controls.target.lerp(desiredTarget, alpha);

          if (
            camera.position.distanceTo(desiredPos) < 0.08 &&
            controls.target.distanceTo(desiredTarget) < 0.06
          ) {
            followGlideIn = false;
          }
        } else {
          // Carry both camera and target smoothly with the plush while preserving free orbit
          camera.position.x += moveDeltaX;
          camera.position.z += moveDeltaZ;
          controls.target.x += moveDeltaX;
          controls.target.z += moveDeltaZ;
          const yLerp = 1 - Math.exp(-delta * 6.5);
          controls.target.y = THREE.MathUtils.lerp(controls.target.y, targetY, yLerp);
        }

        lastFollowPos.copy(currPos);
      } else if (transitionActive) {
        const lerpAlpha = 1 - Math.exp(-delta * 5.2);
        camera.position.lerp(desiredPos, lerpAlpha);
        controls.target.lerp(desiredTarget, lerpAlpha);
        if (
          camera.position.distanceTo(desiredPos) < 0.04 &&
          controls.target.distanceTo(desiredTarget) < 0.04
        ) {
          camera.position.copy(desiredPos);
          controls.target.copy(desiredTarget);
          transitionActive = false;
        }
      }

      if (!followAgent) {
        const horizontalDist = Math.hypot(controls.target.x, controls.target.z);
        if (horizontalDist > 12) {
          const clampScale = 12 / horizontalDist;
          controls.target.x *= clampScale;
          controls.target.z *= clampScale;
        }
        controls.target.y = THREE.MathUtils.clamp(controls.target.y, -0.5, 4.5);
      }

      controls.update();
    },
  };
}
