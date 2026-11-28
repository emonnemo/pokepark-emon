import * as THREE from 'three';
import './style.css';
import { setupLightingAndAtmosphere, type MoodSelection } from './scene/lighting';
import { createParkWorld } from './scene/parkWorld';
import { createParkProps } from './scene/props';
import { createCampfireAndPondExtras } from './scene/campfire';
import { createParkSlides } from './scene/slides';
import { createDecorationSystem, type DecorKind } from './scene/decorations';
import { createWeatherSystem, type WeatherKind } from './scene/weather';
import { createPlushCollection } from './plush/plushLoader';
import { createFriendshipStore } from './plush/friendship';
import { createSignatureEffects } from './plush/signatureMoves';
import type { PlushAgent } from './plush/plushAgent';
import { createCameraRig } from './interaction/cameraRig';
import { createParticleSystem } from './interaction/particles';
import { createToySystem } from './interaction/toys';
import { createBerryHunt } from './interaction/berryHunt';
import { createPlushInteraction, type ParkToolMode } from './interaction/raycaster';
import { createCozySound } from './audio/soundEffects';
import { createHud, type ParkHud } from './ui/hud';
import { createPhotoMode } from './ui/photoMode';
import { createPostcardAlbum } from './ui/album';

const MOOD_CYCLE: MoodSelection[] = ['day', 'sunset', 'night', 'auto'];
const WEATHER_CYCLE: WeatherKind[] = ['clear', 'sakura', 'rain', 'snow'];

function init(): void {
  const canvas = document.getElementById('park-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');
  if (!canvas || !hudRoot) {
    throw new Error('Missing #park-canvas or #hud-root in index.html');
  }

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();

  // Audio, friendship persistence, world, weather, particles, toys, and mini-game
  const sound = createCozySound();
  const friendship = createFriendshipStore();
  const atmosphere = setupLightingAndAtmosphere(scene);

  const parkWorld = createParkWorld();
  scene.add(parkWorld.group);

  const parkProps = createParkProps(parkWorld);
  scene.add(parkProps.group);

  const campfireRig = createCampfireAndPondExtras(parkWorld);
  scene.add(campfireRig.group);

  const parkSlides = createParkSlides(parkWorld);
  scene.add(parkSlides.group);

  const weatherSystem = createWeatherSystem();
  scene.add(weatherSystem.group);

  const particles = createParticleSystem();
  scene.add(particles.group);

  const decorations = createDecorationSystem(parkWorld, particles);
  scene.add(decorations.group);

  const signatureEffects = createSignatureEffects(particles, sound);
  scene.add(signatureEffects.group);

  const toySystem = createToySystem(parkWorld, particles, sound);
  scene.add(toySystem.group);

  const berryHunt = createBerryHunt(parkWorld, particles, sound);
  scene.add(berryHunt.group);

  const loadingScreen = document.getElementById('loading-screen');
  const loadingFill = document.getElementById('loading-fill');
  const loadingText = document.getElementById('loading-text');

  const plushCollection = createPlushCollection(
    parkWorld,
    particles,
    friendship,
    (loaded, total) => {
      const pct = Math.round((loaded / total) * 100);
      if (loadingFill) loadingFill.style.width = `${Math.max(25, pct)}%`;
      if (loadingText) {
        loadingText.textContent =
          loaded >= total ? 'Park is ready!' : `Loading plushies (${loaded}/${total})...`;
      }
    },
  );
  scene.add(plushCollection.group);

  const dismissLoading = () => {
    if (loadingFill) loadingFill.style.width = '100%';
    window.setTimeout(() => {
      loadingScreen?.classList.add('loaded');
    }, 180);
  };
  void Promise.race([
    plushCollection.readyPromise,
    new Promise<void>((resolve) => window.setTimeout(resolve, 4000)),
  ]).then(dismissLoading);

  const cameraRig = createCameraRig(canvas);

  let selectedAgent: PlushAgent | null = null;
  let controlledAgent: PlushAgent | null = null;
  let toolMode: ParkToolMode = 'interact';
  let activeDecorKind: DecorKind = 'tent';
  let hud: ParkHud | undefined;

  const album = createPostcardAlbum((count) => {
    hud?.setAlbumCount(count);
  });

  const stopControlling = () => {
    if (controlledAgent) {
      controlledAgent.setControlled(false);
      controlledAgent = null;
    }
  };

  const setToolMode = (nextMode: ParkToolMode) => {
    // Clicking Music Box or Cushion again while active also turns it off cleanly
    if (nextMode === 'interact' && toolMode === 'music' && toySystem.musicBox.active) {
      toySystem.removeMusicBox();
    }
    if (nextMode === 'interact' && toolMode === 'cushion' && toySystem.cushion.active) {
      toySystem.removeCushion();
    }
    toolMode = nextMode;
    interaction.setToolMode(nextMode);
    syncUi();
  };

  const syncUi = () => {
    const isFollowing =
      selectedAgent !== null && cameraRig.getFollowTarget() === selectedAgent;
    const isControlling =
      selectedAgent !== null && controlledAgent === selectedAgent;
    interaction.setSelected(selectedAgent);
    hud?.syncSelection(selectedAgent, isFollowing, isControlling, toolMode);
    if (isFollowing) {
      hud?.setActivePreset(null);
    }
  };

  const selectAgent = (agent: PlushAgent | null, petOnSelect = false) => {
    if (controlledAgent && controlledAgent !== agent) {
      stopControlling();
    }
    selectedAgent = agent;
    if (!agent) {
      cameraRig.setFollowTarget(null);
    } else if (petOnSelect) {
      agent.pet(cameraRig.camera.position);
      friendship.recordPet(agent.entry.id, agent.entry.defaultNote);
      sound.playPet();
    }
    syncUi();
  };

  const callEveryoneToPicnic = () => {
    stopControlling();
    if (toolMode !== 'interact') setToolMode('interact');
    sound.playWhistle();

    const picnicCenter = parkWorld.zones.picnic.center;
    const count = plushCollection.agents.length;
    plushCollection.agents.forEach((agent, idx) => {
      const spread = count > 1 ? idx / (count - 1) - 0.5 : 0;
      const x = picnicCenter.x + 0.4 + spread * 2.55;
      const z = picnicCenter.y + 0.45 - Math.abs(spread) * 0.7;
      const faceYaw = Math.atan2(-8.2 - x, 8.6 - z);
      agent.callToGather(new THREE.Vector2(x, z), faceYaw);
    });

    hud?.setActivePreset('picnic');
    cameraRig.goToPreset('picnic');
    syncUi();
  };

  const toggleCampfire = () => {
    const nowLit = campfireRig.toggleCampfire();
    sound.setCampfireAmbience(nowLit);
    sound.playMoodSwitch();
    hud?.setCampfireLit(nowLit);
    if (nowLit) {
      particles.spawnSparkles(
        campfireRig.campfirePos.clone().add(new THREE.Vector3(0, 0.7, 0)),
        6,
      );
    }
  };

  const triggerSelectedSignature = () => {
    const target = selectedAgent ?? controlledAgent;
    if (!target) return;
    target.triggerSignatureMove(
      signatureEffects,
      cameraRig.camera.position,
      plushActivityCallbacks,
    );
    hud?.updateMood(selectedAgent);
  };

  const toggleBerryHunt = () => {
    const state = berryHunt.getState();
    if (state.active) {
      berryHunt.stop();
      hud?.syncBerryHunt(berryHunt.getState());
      return;
    }

    // Start Berry Hunt with the selected plush (or Munchy by default) in WASD Hop mode!
    const runner = selectedAgent ?? plushCollection.agents[0];
    if (runner) {
      stopControlling();
      selectedAgent = runner;
      controlledAgent = runner;
      controlledAgent.setControlled(true);
      cameraRig.setFollowTarget(runner);
      if (toolMode !== 'interact') {
        toolMode = 'interact';
        interaction.setToolMode('interact');
      }
    }
    berryHunt.start();
    hud?.syncBerryHunt(berryHunt.getState());
    syncUi();
  };

  const applyMood = (mood: MoodSelection) => {
    atmosphere.setMood(mood);
    hud?.setActiveMood(mood);
    sound.playMoodSwitch();
  };

  const applyWeather = (weather: WeatherKind) => {
    weatherSystem.setWeather(weather);
    hud?.setActiveWeather(weather);
    sound.setRainAmbience(weather === 'rain');
    sound.playMoodSwitch();
  };

  const interaction = createPlushInteraction(
    canvas,
    cameraRig.camera,
    plushCollection.agents,
    parkWorld,
    campfireRig.getCampfireHitbox(),
    parkSlides.getHitboxes(),
    {
      onClickPlush(agent) {
        selectAgent(agent, true);
      },
      onStrokeHead(agent, rubDirX, fullReward) {
        agent.strokeHead(cameraRig.camera.position, rubDirX, fullReward);
        if (fullReward) {
          friendship.recordPet(agent.entry.id, agent.entry.defaultNote);
          if (selectedAgent?.entry.id === agent.entry.id) {
            hud?.refreshFriendship(selectedAgent);
          }
          sound.playPet();
        }
      },
      onClickCampfire() {
        toggleCampfire();
      },
      onClickSlide(slideId) {
        const slide = parkSlides.getSlideById(slideId);
        if (!slide || slide.occupiedBy) return;
        // Send the currently selected plush, or pick the closest available plush!
        let rider = selectedAgent ?? controlledAgent;
        if (!rider) {
          let bestDist = Infinity;
          for (const a of plushCollection.agents) {
            if (a.state === 'ride_slide') continue;
            const d = a.root.position.distanceTo(slide.entryPos);
            const bias = slide.isWaterSlide && a.entry.canSwim ? 0.65 : 1.0;
            if (d * bias < bestDist) {
              bestDist = d * bias;
              rider = a;
            }
          }
        }
        if (rider) {
          rider.sendToSlide(slide);
          sound.playWhistle();
          hud?.updateMood(selectedAgent);
        }
      },
      onClickEmpty() {
        if (!cameraRig.getFollowTarget() && !controlledAgent) {
          selectAgent(null);
        }
      },
      onUseToolAtGround(tool, groundPoint) {
        if (tool === 'ball') {
          toySystem.tossBall(cameraRig.camera.position, groundPoint);
        } else if (tool === 'berry') {
          toySystem.dropBerry(groundPoint);
        } else if (tool === 'music') {
          toySystem.placeMusicBox(groundPoint);
        } else if (tool === 'bubbles') {
          toySystem.blowBubbles(groundPoint);
        } else if (tool === 'cushion') {
          toySystem.placeCushion(groundPoint);
        } else if (tool === 'decor') {
          decorations.place(activeDecorKind, groundPoint);
          sound.playDropBerry();
        }
      },
    },
  );
  scene.add(interaction.group);

  const photoMode = createPhotoMode(canvas, hudRoot, {
    onChange(active) {
      interaction.setIndicatorsHidden(active);
      if (active && toolMode !== 'interact') {
        toolMode = 'interact';
        interaction.setToolMode('interact');
        syncUi();
      }
    },
    renderBeforeCapture() {
      interaction.setIndicatorsHidden(true);
      renderer.render(scene, cameraRig.camera);
    },
    onSnap(composedCanvas) {
      sound.playShutter();
      album.saveFromCanvas(composedCanvas);
    },
  });

  hud = createHud(hudRoot, plushCollection.agents, friendship, sound.isMuted(), {
    onSelectPreset(preset) {
      stopControlling();
      cameraRig.goToPreset(preset);
      syncUi();
    },
    onSelectPlushById(id) {
      const agent = plushCollection.getAgentById(id);
      if (!agent) return;
      if (toolMode !== 'interact') setToolMode('interact');
      selectAgent(agent, true);
      cameraRig.setFollowTarget(agent);
      syncUi();
    },
    onSelectTool(tool) {
      setToolMode(tool);
    },
    onSelectMood(mood) {
      applyMood(mood);
    },
    onSelectWeather(weather) {
      applyWeather(weather);
    },
    onCallEveryone() {
      callEveryoneToPicnic();
    },
    onToggleBerryHunt() {
      toggleBerryHunt();
    },
    onToggleCampfire() {
      toggleCampfire();
    },
    onOpenAlbum() {
      album.open();
    },
    onSelectDecorKind(kind) {
      activeDecorKind = kind;
    },
    onUndoDecor() {
      decorations.undo();
      sound.playMoodSwitch();
    },
    onClearDecor() {
      decorations.clearAll();
      sound.playMoodSwitch();
    },
    onToggleMute() {
      return sound.toggleMute();
    },
    onEnterPhotoMode() {
      photoMode.enter();
    },
    onPetSelected() {
      if (selectedAgent) {
        selectedAgent.pet(cameraRig.camera.position);
        friendship.recordPet(selectedAgent.entry.id, selectedAgent.entry.defaultNote);
        hud?.refreshFriendship(selectedAgent);
        sound.playPet();
      }
    },
    onTriggerSignature() {
      triggerSelectedSignature();
    },
    onToggleFollow() {
      if (!selectedAgent) return;
      const alreadyFollowing = cameraRig.getFollowTarget() === selectedAgent;
      if (alreadyFollowing) {
        stopControlling();
        cameraRig.setFollowTarget(null);
      } else {
        cameraRig.setFollowTarget(selectedAgent);
      }
      syncUi();
    },
    onToggleControl() {
      if (!selectedAgent) return;
      if (controlledAgent === selectedAgent) {
        stopControlling();
      } else {
        stopControlling();
        if (toolMode !== 'interact') setToolMode('interact');
        controlledAgent = selectedAgent;
        controlledAgent.setControlled(true);
        cameraRig.setFollowTarget(selectedAgent);
      }
      syncUi();
    },
    onEquipAccessory(accessory) {
      if (!selectedAgent) return;
      selectedAgent.setAccessory(accessory, true);
      friendship.setOutfit(selectedAgent.entry.id, accessory, selectedAgent.entry.defaultNote);
      hud?.refreshFriendship(selectedAgent);
      sound.playPet();
    },
    onSaveNote(note) {
      if (!selectedAgent) return;
      friendship.setNote(selectedAgent.entry.id, note, selectedAgent.entry.defaultNote);
    },
    onCloseCard() {
      stopControlling();
      selectAgent(null);
    },
  });
  hud.setAlbumCount(album.getCount());

  const plushActivityCallbacks = {
    onBerryMunched(plushId: string) {
      const a = plushCollection.getAgentById(plushId);
      if (!a) return;
      friendship.recordBerry(plushId, a.entry.defaultNote);
      if (selectedAgent?.entry.id === plushId) {
        hud?.refreshFriendship(selectedAgent);
      }
    },
    onBoop(plushId: string) {
      const a = plushCollection.getAgentById(plushId);
      if (!a) return;
      friendship.recordBoop(plushId, a.entry.defaultNote);
      if (selectedAgent?.entry.id === plushId) {
        hud?.refreshFriendship(selectedAgent);
      }
    },
    onSplash() {
      sound.playSplash();
    },
    onConfused() {
      sound.playConfused();
    },
    onBoing() {
      sound.playBoing();
    },
    onNibble(finished: boolean) {
      sound.playNibble(finished);
    },
    onClimbStep(step: number) {
      sound.playClimbStep(step);
    },
    onSlideWhoosh() {
      sound.playSlideWhoosh();
    },
    onGulp() {
      sound.playGulp();
    },
  };

  // Keyboard controls
  const keysDown = new Set<string>();
  let jumpQueued = false;

  window.addEventListener('keydown', (event) => {
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') return;

    const key = event.key.toLowerCase();
    keysDown.add(key);

    if (photoMode.isActive()) {
      if (key === 'escape' || key === 'p') {
        photoMode.exit();
      } else if (event.code === 'Space' || key === 'enter') {
        event.preventDefault();
        photoMode.capturePostcard();
      }
      return;
    }

    if (event.code === 'Space' && controlledAgent) {
      event.preventDefault();
      jumpQueued = true;
    } else if (key === 'p' && !event.metaKey && !event.ctrlKey) {
      photoMode.enter();
    } else if (key === 'b' && !event.metaKey && !event.ctrlKey) {
      album.open();
    } else if (key === 'g' && !event.metaKey && !event.ctrlKey) {
      triggerSelectedSignature();
    } else if (key === 'f' && !event.metaKey && !event.ctrlKey) {
      toggleCampfire();
    } else if (key === 'm' && !event.metaKey && !event.ctrlKey) {
      hud?.setMuted(sound.toggleMute());
    } else if (key === 't' && !event.metaKey && !event.ctrlKey && !controlledAgent) {
      const nextIdx =
        (MOOD_CYCLE.indexOf(atmosphere.getMoodSelection()) + 1) % MOOD_CYCLE.length;
      applyMood(MOOD_CYCLE[nextIdx]);
    } else if (key === 'e' && !event.metaKey && !event.ctrlKey && !controlledAgent) {
      const nextIdx = (WEATHER_CYCLE.indexOf(weatherSystem.getWeather()) + 1) % WEATHER_CYCLE.length;
      applyWeather(WEATHER_CYCLE[nextIdx]);
    } else if (key === 'c' && !event.metaKey && !event.ctrlKey && !controlledAgent) {
      callEveryoneToPicnic();
    } else if (key === 'h' && !event.metaKey && !event.ctrlKey) {
      toggleBerryHunt();
    } else if (key === '1' && !controlledAgent) {
      setToolMode(toolMode === 'ball' ? 'interact' : 'ball');
    } else if (key === '2' && !controlledAgent) {
      setToolMode(toolMode === 'berry' ? 'interact' : 'berry');
    } else if (key === '3' && !controlledAgent) {
      setToolMode(toolMode === 'music' ? 'interact' : 'music');
    } else if (key === '4' && !controlledAgent) {
      setToolMode(toolMode === 'bubbles' ? 'interact' : 'bubbles');
    } else if (key === '5' && !controlledAgent) {
      setToolMode(toolMode === 'cushion' ? 'interact' : 'cushion');
    } else if (key === 'd' && !event.metaKey && !event.ctrlKey && !controlledAgent) {
      setToolMode(toolMode === 'decor' ? 'interact' : 'decor');
    } else if (key === 'escape') {
      if (toolMode !== 'interact') {
        setToolMode('interact');
      } else if (controlledAgent) {
        stopControlling();
        syncUi();
      } else if (cameraRig.getFollowTarget()) {
        cameraRig.setFollowTarget(null);
        syncUi();
      } else if (selectedAgent) {
        selectAgent(null);
      }
    } else if (key === 'r' && !event.metaKey && !event.ctrlKey && !controlledAgent) {
      stopControlling();
      setToolMode('interact');
      hud?.setActivePreset('overview');
      cameraRig.goToPreset('overview');
      syncUi();
    }
  });

  window.addEventListener('keyup', (event) => {
    keysDown.delete(event.key.toLowerCase());
  });

  window.addEventListener('blur', () => {
    keysDown.clear();
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h);
    cameraRig.onResize(w, h);
  });

  const clock = new THREE.Clock();
  let paused = false;

  document.addEventListener('visibilitychange', () => {
    paused = document.hidden;
    if (!paused) {
      clock.getDelta();
    }
  });

  const collectorVec = new THREE.Vector3();

  function animate(): void {
    requestAnimationFrame(animate);
    if (paused) return;

    const delta = Math.min(clock.getDelta(), 0.1);
    const elapsed = clock.elapsedTime;

    const forward =
      (keysDown.has('w') || keysDown.has('arrowup') ? 1 : 0) -
      (keysDown.has('s') || keysDown.has('arrowdown') ? 1 : 0);
    const right =
      (keysDown.has('d') || keysDown.has('arrowright') ? 1 : 0) -
      (keysDown.has('a') || keysDown.has('arrowleft') ? 1 : 0);

    const playerInput = controlledAgent
      ? {
          forward,
          right,
          jumpPressed: jumpQueued,
          cameraYaw: cameraRig.getCameraYaw(),
        }
      : undefined;
    jumpQueued = false;

    const activeWeather = weatherSystem.getWeather();
    atmosphere.update(delta, elapsed);
    const nightFactor = atmosphere.getNightFactor();
    parkWorld.update(elapsed);
    parkProps.update(elapsed, nightFactor);
    campfireRig.update(delta, elapsed);
    parkSlides.update(delta, elapsed);
    decorations.update(elapsed, nightFactor);
    weatherSystem.update(delta, elapsed);
    toySystem.update(delta, elapsed);
    signatureEffects.update(delta);
    plushCollection.update(
      delta,
      elapsed,
      toySystem,
      activeWeather,
      controlledAgent?.entry.id ?? null,
      playerInput,
      plushActivityCallbacks,
      { lit: campfireRig.isCampfireLit(), position: campfireRig.campfirePos },
      parkSlides.slides,
    );

    // Update Berry Hunt collector (controlled plush or Munchy)
    const hunter = controlledAgent ?? selectedAgent ?? plushCollection.agents[0];
    berryHunt.update(
      delta,
      elapsed,
      hunter ? hunter.getWorldPosition(collectorVec) : null,
      () => {
        if (hunter) {
          friendship.recordBerry(hunter.entry.id, hunter.entry.defaultNote);
          hud?.refreshFriendship(selectedAgent);
        }
        hud?.syncBerryHunt(berryHunt.getState());
      },
      () => {
        hud?.syncBerryHunt(berryHunt.getState());
      },
    );

    particles.update(delta, elapsed);
    interaction.update(elapsed);
    cameraRig.update(delta);
    hud?.updateMood(selectedAgent);

    renderer.render(scene, cameraRig.camera);
  }

  animate();
}

init();
