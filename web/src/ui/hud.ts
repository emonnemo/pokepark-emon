import type { CameraPresetId } from '../interaction/cameraRig';
import type { ParkToolMode } from '../interaction/raycaster';
import type { BerryHuntState } from '../interaction/berryHunt';
import { ACCESSORIES, type AccessoryId } from '../plush/accessories';
import type { FriendshipStore } from '../plush/friendship';
import { resolvePublicAssetUrl } from '../plush/plushLoader';
import type { PlushAgent } from '../plush/plushAgent';
import { SIGNATURE_MOVES } from '../plush/signatureMoves';
import { DECOR_CATALOG, type DecorKind } from '../scene/decorations';
import type { MoodSelection } from '../scene/lighting';
import type { WeatherKind } from '../scene/weather';

export interface HudCallbacks {
  onSelectPreset: (preset: CameraPresetId) => void;
  onSelectPlushById: (id: string) => void;
  onSelectTool: (tool: ParkToolMode) => void;
  onSelectMood: (mood: MoodSelection) => void;
  onSelectWeather: (weather: WeatherKind) => void;
  onCallEveryone: () => void;
  onToggleBerryHunt: () => void;
  onToggleCampfire: () => void;
  onOpenAlbum: () => void;
  onSelectDecorKind: (kind: DecorKind) => void;
  onUndoDecor: () => void;
  onClearDecor: () => void;
  onToggleMute: () => boolean;
  onEnterPhotoMode: () => void;
  onPetSelected: () => void;
  onTriggerSignature: () => void;
  onToggleFollow: () => void;
  onToggleControl: () => void;
  onEquipAccessory: (accessory: AccessoryId) => void;
  onSaveNote: (note: string) => void;
  onCloseCard: () => void;
}

export interface ParkHud {
  setActivePreset: (preset: CameraPresetId | null) => void;
  setActiveTool: (tool: ParkToolMode) => void;
  setActiveMood: (mood: MoodSelection) => void;
  setActiveWeather: (weather: WeatherKind) => void;
  setCampfireLit: (lit: boolean) => void;
  setAlbumCount: (count: number) => void;
  setActiveDecorKind: (kind: DecorKind) => void;
  setMuted: (muted: boolean) => void;
  syncBerryHunt: (state: BerryHuntState) => void;
  syncSelection: (
    selected: PlushAgent | null,
    isFollowing: boolean,
    isControlling: boolean,
    toolMode: ParkToolMode,
  ) => void;
  refreshFriendship: (selected: PlushAgent | null) => void;
  updateMood: (selected: PlushAgent | null) => void;
}

const PRESET_BUTTONS: Array<{ id: CameraPresetId; label: string }> = [
  { id: 'overview', label: 'Park Overview' },
  { id: 'picnic', label: 'Picnic Meadow' },
  { id: 'pond', label: 'Lilypad Pond' },
  { id: 'slides', label: 'Slides' },
  { id: 'grove', label: 'Shady Grove' },
];

const MOOD_BUTTONS: Array<{ id: MoodSelection; icon: string; label: string }> = [
  { id: 'day', icon: '☀', label: 'Day' },
  { id: 'sunset', icon: '🌅', label: 'Sunset' },
  { id: 'night', icon: '🌙', label: 'Night' },
  { id: 'auto', icon: '🕐', label: 'Auto (Real Time)' },
];

const WEATHER_BUTTONS: Array<{ id: WeatherKind; icon: string; label: string }> = [
  { id: 'clear', icon: '✨', label: 'Clear' },
  { id: 'sakura', icon: '🌸', label: 'Sakura' },
  { id: 'rain', icon: '🌧', label: 'Rain' },
  { id: 'snow', icon: '❄', label: 'Snow' },
];

type CardTab = 'play' | 'dress' | 'tag';

export function createHud(
  root: HTMLElement,
  agents: PlushAgent[],
  friendship: FriendshipStore,
  initialMuted: boolean,
  callbacks: HudCallbacks,
): ParkHud {
  root.innerHTML = `
    <div class="hud-top">
      <div class="title-wrap">
        <div class="title-card">
          <div class="title-row">
            <span class="title-dot"></span>
            <h1>Pokémon Plush Park</h1>
            <span class="phase-badge">${agents.length} Plushies</span>
            <button class="help-btn" id="btn-help" title="Controls & Guide (?)">?</button>
          </div>
          <div class="title-subtitle">Pet, dress up, play music & bubbles, or hunt golden berries</div>
        </div>

        <div class="help-popover hidden" id="help-popover" role="dialog" aria-label="Park controls guide">
          <h3>Park Guide</h3>
          <ul>
            <li><strong>Head Pats &amp; Click</strong> — Move your cursor gently over a plush's head to pet it, or click for its card &amp; <strong>Signature Move (<code>G</code>)</strong></li>
            <li><strong>Hop (WASD)</strong> — Steer a plush with <code>WASD</code> / Arrows + <code>Space</code> (Kaoya &amp; Udon can swim!)</li>
            <li><strong>Toys (<code>1</code>–<code>5</code>)</strong> — Ball, Berry, Music Box, Bubbles, Bouncy Cushion</li>
            <li><strong>Click Slides &amp; Campfire (<code>F</code>)</strong> — Send plushies down the Rainbow Slide or Pond Water Slide, or light the hearth</li>
            <li><strong>Berry Hunt (<code>H</code>) &amp; Call All (<code>C</code>)</strong> — Hunt 8 golden berries or gather for a photo</li>
            <li><strong>Time (<code>T</code>) &amp; Weather (<code>E</code>)</strong> — Day/Sunset/Night/Auto + Sakura/Rain/Snow</li>
            <li><strong>Photo Mode (<code>P</code>) &amp; Album (<code>B</code>)</strong> — Snap PNG postcards &amp; browse your scrapbook</li>
            <li><strong>Sound (<code>M</code>) / Reset (<code>R</code>)</strong> — Toggle cozy audio or reset camera</li>
          </ul>
        </div>
      </div>

      <div class="hunt-banner hidden" id="hunt-banner" aria-live="polite">
        <span class="hunt-icon">🍓</span>
        <span id="hunt-label">Berry Hunt · 0 / 8</span>
        <button class="hunt-action-btn" id="hunt-stop-btn">Stop</button>
      </div>

      <div class="hud-top-right">
        <div class="mood-bar" role="toolbar" aria-label="Time of day">
          ${MOOD_BUTTONS.map(
            (m, idx) =>
              `<button class="mood-btn${idx === 0 ? ' active' : ''}" data-mood="${m.id}" title="${m.label} (T)">${m.icon}</button>`,
          ).join('')}
        </div>

        <div class="weather-bar" role="toolbar" aria-label="Park weather">
          ${WEATHER_BUTTONS.map(
            (w, idx) =>
              `<button class="weather-btn${idx === 0 ? ' active' : ''}" data-weather="${w.id}" title="${w.label} (E)">${w.icon}</button>`,
          ).join('')}
        </div>

        <button class="album-btn" id="btn-album" title="Postcard Scrapbook (B)">
          📖 <span class="album-badge hidden" id="album-badge">0</span>
        </button>

        <button class="sound-btn${initialMuted ? ' muted' : ''}" id="btn-sound" title="Toggle Sound (M)">
          ${initialMuted ? '🔇' : '🔊'}
        </button>

        <div class="roster-bar" role="toolbar" aria-label="Plush residents">
          ${agents
            .map(
              (a) =>
                `<button class="roster-pill" data-plush-id="${a.entry.id}">
                  <span class="roster-dot ${a.entry.modelUrl ? 'real' : 'placeholder'}"></span>
                  ${a.entry.name}
                </button>`,
            )
            .join('')}
        </div>
      </div>
    </div>

    <div class="hud-bottom-row">
      <div class="hud-bottom-center">
        <div class="toolbar-stack">
          <div class="decor-subbar hidden" id="decor-subbar" role="toolbar" aria-label="Park decorations">
            ${DECOR_CATALOG.map(
              (d, idx) =>
                `<button class="decor-chip${idx === 0 ? ' active' : ''}" data-decor="${d.id}" title="${d.label}">
                  ${d.icon} ${d.label}
                </button>`,
            ).join('')}
            <span class="toolbar-divider"></span>
            <button class="decor-chip util" id="btn-decor-undo" title="Remove last placed prop">↩ Undo</button>
            <button class="decor-chip util" id="btn-decor-clear" title="Clear all placed props">Clear</button>
          </div>

          <div class="toy-bar" role="toolbar" aria-label="Park toys and actions">
            <button class="toy-btn" id="tool-ball" data-tool="ball" title="Toss a Poké Ball (1)">
              <span class="toy-icon ball-icon"></span> Ball
            </button>
            <button class="toy-btn" id="tool-berry" data-tool="berry" title="Drop a Berry (2)">
              <span class="toy-icon berry-icon"></span> Berry
            </button>
            <button class="toy-btn" id="tool-music" data-tool="music" title="Place Wind-Up Music Box (3)">
              🎵 Music
            </button>
            <button class="toy-btn" id="tool-bubbles" data-tool="bubbles" title="Blow Soap Bubbles (4)">
              🫧 Bubbles
            </button>
            <button class="toy-btn" id="tool-cushion" data-tool="cushion" title="Place Bouncy Plush Cushion (5)">
              🟠 Bounce
            </button>
            <span class="toolbar-divider"></span>
            <button class="toy-btn fire-btn" id="btn-campfire" title="Light / Extinguish Shady Grove Campfire (F)">
              🔥 Fire
            </button>
            <button class="toy-btn" id="tool-decor" data-tool="decor" title="Decorate Meadow (D)">
              🪴 Decor
            </button>
            <span class="toolbar-divider"></span>
            <button class="toy-btn whistle-btn" id="btn-call-all" title="Call everyone to the Picnic Meadow (C)">
              📣 Call
            </button>
            <button class="toy-btn hunt-btn" id="btn-berry-hunt" title="Start Golden Berry Hunt (H)">
              🍓 Hunt
            </button>
            <button class="toy-btn photo-trigger" id="btn-photo-mode" title="Photo Mode (P)">
              📷 Photo
            </button>
          </div>

          <div class="camera-bar" role="toolbar" aria-label="Park camera viewpoints">
            ${PRESET_BUTTONS.map(
              (btn, idx) =>
                `<button class="cam-btn${idx === 0 ? ' active' : ''}" data-preset="${btn.id}">${btn.label}</button>`,
            ).join('')}
          </div>
        </div>
        <div class="controls-hint" id="controls-hint">
          Click plush to pet · G Signature Move · 1–5 Toys · F Fire · D Decor · B Album · P Photo
        </div>
      </div>

      <aside class="plush-card hidden" id="plush-card" aria-live="polite">
        <div class="plush-card-header">
          <div>
            <div class="plush-name-row">
              <h2 id="plush-card-name">Munchy</h2>
              <span class="species-tag" id="plush-card-species">Munchlax Plush</span>
            </div>
            <div class="friendship-row">
              <span class="friendship-hearts" id="plush-hearts">♥♡♡♡♡</span>
              <span class="friendship-level" id="plush-level">Lv. 1 · New Friend</span>
            </div>
          </div>
          <button class="close-btn" id="plush-card-close" title="Close (Esc)">✕</button>
        </div>

        <div class="card-tabs" role="tablist">
          <button class="card-tab active" data-tab="play">Play</button>
          <button class="card-tab" data-tab="dress">Dress-Up</button>
          <button class="card-tab" data-tab="tag">Tush Tag</button>
        </div>

        <div class="tab-panel" data-panel="play">
          <div class="mood-pill">
            <span class="mood-pulse"></span>
            <span id="plush-card-mood">Exploring the park</span>
          </div>
          <p class="plush-bio" id="plush-card-bio"></p>
          <button class="action-btn signature-btn" id="btn-signature" title="Trigger signature move (G)">
            ✨ Signature Move
          </button>
          <div class="plush-actions">
            <button class="action-btn pet-btn" id="btn-pet">♥ Pet</button>
            <button class="action-btn" id="btn-follow">Follow</button>
            <button class="action-btn" id="btn-control">Hop (WASD)</button>
          </div>
        </div>

        <div class="tab-panel hidden" data-panel="dress">
          <div class="accessory-grid">
            ${ACCESSORIES.map(
              (acc) =>
                `<button class="acc-btn" data-accessory="${acc.id}">
                  <span>${acc.icon}</span> ${acc.label}
                </button>`,
            ).join('')}
          </div>
        </div>

        <div class="tab-panel hidden" data-panel="tag">
          <div class="tush-tag-top">
            <img id="tush-photo" class="tush-photo hidden" alt="Real plush reference photo" />
            <div class="tush-stats">
              <div><strong id="stat-pets">0</strong><span>Pets</span></div>
              <div><strong id="stat-berries">0</strong><span>Berries</span></div>
              <div><strong id="stat-boops">0</strong><span>Boops</span></div>
            </div>
          </div>
          <label class="tush-note-label" for="tush-note-input">Memory Note</label>
          <textarea id="tush-note-input" class="tush-note-input" rows="2" maxlength="120" placeholder="Add a cute memory about this plush..."></textarea>
        </div>
      </aside>
    </div>
  `;

  const camButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.cam-btn'));
  const moodButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.mood-btn'));
  const weatherButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.weather-btn'));
  const rosterButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.roster-pill'));
  const toolButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.toy-btn[data-tool]'));
  const tabButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.card-tab'));
  const tabPanels = Array.from(root.querySelectorAll<HTMLElement>('.tab-panel'));
  const accButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.acc-btn'));
  const decorButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.decor-chip[data-decor]'));

  const decorSubbar = root.querySelector<HTMLElement>('#decor-subbar')!;
  const decorUndoBtn = root.querySelector<HTMLButtonElement>('#btn-decor-undo')!;
  const decorClearBtn = root.querySelector<HTMLButtonElement>('#btn-decor-clear')!;
  const campfireBtn = root.querySelector<HTMLButtonElement>('#btn-campfire')!;
  const albumBtn = root.querySelector<HTMLButtonElement>('#btn-album')!;
  const albumBadge = root.querySelector<HTMLElement>('#album-badge')!;
  const callAllBtn = root.querySelector<HTMLButtonElement>('#btn-call-all')!;
  const huntBtn = root.querySelector<HTMLButtonElement>('#btn-berry-hunt')!;
  const photoBtn = root.querySelector<HTMLButtonElement>('#btn-photo-mode')!;
  const soundBtn = root.querySelector<HTMLButtonElement>('#btn-sound')!;
  const huntBanner = root.querySelector<HTMLElement>('#hunt-banner')!;
  const huntLabel = root.querySelector<HTMLElement>('#hunt-label')!;
  const huntStopBtn = root.querySelector<HTMLButtonElement>('#hunt-stop-btn')!;

  const cardEl = root.querySelector<HTMLElement>('#plush-card')!;
  const nameEl = root.querySelector<HTMLElement>('#plush-card-name')!;
  const speciesEl = root.querySelector<HTMLElement>('#plush-card-species')!;
  const heartsEl = root.querySelector<HTMLElement>('#plush-hearts')!;
  const levelEl = root.querySelector<HTMLElement>('#plush-level')!;
  const bioEl = root.querySelector<HTMLElement>('#plush-card-bio')!;
  const moodEl = root.querySelector<HTMLElement>('#plush-card-mood')!;
  const hintEl = root.querySelector<HTMLElement>('#controls-hint')!;
  const btnSignature = root.querySelector<HTMLButtonElement>('#btn-signature')!;
  const btnPet = root.querySelector<HTMLButtonElement>('#btn-pet')!;
  const btnFollow = root.querySelector<HTMLButtonElement>('#btn-follow')!;
  const btnControl = root.querySelector<HTMLButtonElement>('#btn-control')!;
  const btnClose = root.querySelector<HTMLButtonElement>('#plush-card-close')!;
  const btnHelp = root.querySelector<HTMLButtonElement>('#btn-help')!;
  const helpPopover = root.querySelector<HTMLElement>('#help-popover')!;

  const tushPhoto = root.querySelector<HTMLImageElement>('#tush-photo')!;
  const statPets = root.querySelector<HTMLElement>('#stat-pets')!;
  const statBerries = root.querySelector<HTMLElement>('#stat-berries')!;
  const statBoops = root.querySelector<HTMLElement>('#stat-boops')!;
  const noteInput = root.querySelector<HTMLTextAreaElement>('#tush-note-input')!;

  let activeTab: CardTab = 'play';
  let currentSelectedId: string | null = null;

  const setActiveTab = (tab: CardTab) => {
    activeTab = tab;
    for (const btn of tabButtons) {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    }
    for (const panel of tabPanels) {
      panel.classList.toggle('hidden', panel.dataset.panel !== tab);
    }
  };

  for (const btn of tabButtons) {
    btn.addEventListener('click', () => {
      setActiveTab(btn.dataset.tab as CardTab);
    });
  }

  for (const btn of accButtons) {
    btn.addEventListener('click', () => {
      const acc = btn.dataset.accessory as AccessoryId;
      callbacks.onEquipAccessory(acc);
    });
  }

  noteInput.addEventListener('input', () => {
    callbacks.onSaveNote(noteInput.value);
  });

  // Prevent WASD / hotkey shortcuts from firing while typing a memory note
  noteInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
  });

  btnHelp.addEventListener('click', () => {
    const opening = helpPopover.classList.contains('hidden');
    helpPopover.classList.toggle('hidden', !opening);
    btnHelp.classList.toggle('active', opening);
  });

  window.addEventListener('keydown', (e) => {
    if (document.activeElement === noteInput) return;
    if (e.key === '?' || (e.key === 'Escape' && !helpPopover.classList.contains('hidden'))) {
      const opening = e.key === '?' ? helpPopover.classList.contains('hidden') : false;
      helpPopover.classList.toggle('hidden', !opening);
      btnHelp.classList.toggle('active', opening);
    }
  });

  const setActivePreset = (preset: CameraPresetId | null) => {
    for (const btn of camButtons) {
      btn.classList.toggle('active', preset !== null && btn.dataset.preset === preset);
    }
  };

  const setActiveTool = (tool: ParkToolMode) => {
    for (const btn of toolButtons) {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    }
    decorSubbar.classList.toggle('hidden', tool !== 'decor');
  };

  const setActiveMood = (mood: MoodSelection) => {
    for (const btn of moodButtons) {
      btn.classList.toggle('active', btn.dataset.mood === mood);
    }
  };

  const setActiveWeather = (weather: WeatherKind) => {
    for (const btn of weatherButtons) {
      btn.classList.toggle('active', btn.dataset.weather === weather);
    }
  };

  const setCampfireLit = (lit: boolean) => {
    campfireBtn.classList.toggle('active', lit);
  };

  const setAlbumCount = (count: number) => {
    albumBadge.textContent = String(count);
    albumBadge.classList.toggle('hidden', count <= 0);
  };

  const setActiveDecorKind = (kind: DecorKind) => {
    for (const btn of decorButtons) {
      btn.classList.toggle('active', btn.dataset.decor === kind);
    }
  };

  const setMuted = (muted: boolean) => {
    soundBtn.classList.toggle('muted', muted);
    soundBtn.textContent = muted ? '🔇' : '🔊';
  };

  const refreshFriendship = (selected: PlushAgent | null) => {
    if (!selected) return;
    const data = friendship.get(selected.entry.id, selected.entry.defaultNote);
    const lvl = friendship.getLevelInfo(selected.entry.id, selected.entry.defaultNote);
    heartsEl.textContent = '♥'.repeat(lvl.heartsFilled) + '♡'.repeat(5 - lvl.heartsFilled);
    levelEl.textContent = `Lv. ${lvl.level} · ${lvl.title}`;
    statPets.textContent = String(data.pets);
    statBerries.textContent = String(data.berries);
    statBoops.textContent = String(data.boops);

    for (const btn of accButtons) {
      btn.classList.toggle('active', btn.dataset.accessory === selected.equippedAccessory);
    }

    if (currentSelectedId !== selected.entry.id) {
      currentSelectedId = selected.entry.id;
      noteInput.value = data.note;
      if (selected.entry.realPhotoUrl) {
        tushPhoto.src = resolvePublicAssetUrl(selected.entry.realPhotoUrl);
        tushPhoto.classList.remove('hidden');
      } else {
        tushPhoto.classList.add('hidden');
      }
    }
  };

  for (const btn of camButtons) {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset as CameraPresetId;
      setActivePreset(preset);
      callbacks.onSelectPreset(preset);
    });
  }

  for (const btn of moodButtons) {
    btn.addEventListener('click', () => {
      const mood = btn.dataset.mood as MoodSelection;
      setActiveMood(mood);
      callbacks.onSelectMood(mood);
    });
  }

  for (const btn of weatherButtons) {
    btn.addEventListener('click', () => {
      const w = btn.dataset.weather as WeatherKind;
      setActiveWeather(w);
      callbacks.onSelectWeather(w);
    });
  }

  for (const btn of decorButtons) {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.decor as DecorKind;
      setActiveDecorKind(kind);
      callbacks.onSelectDecorKind(kind);
    });
  }
  decorUndoBtn.addEventListener('click', () => callbacks.onUndoDecor());
  decorClearBtn.addEventListener('click', () => callbacks.onClearDecor());

  for (const pill of rosterButtons) {
    pill.addEventListener('click', () => {
      const id = pill.dataset.plushId;
      if (id) callbacks.onSelectPlushById(id);
    });
  }

  for (const btn of toolButtons) {
    btn.addEventListener('click', () => {
      const t = btn.dataset.tool as ParkToolMode;
      callbacks.onSelectTool(btn.classList.contains('active') ? 'interact' : t);
    });
  }

  campfireBtn.addEventListener('click', () => callbacks.onToggleCampfire());
  albumBtn.addEventListener('click', () => callbacks.onOpenAlbum());
  callAllBtn.addEventListener('click', () => callbacks.onCallEveryone());
  huntBtn.addEventListener('click', () => callbacks.onToggleBerryHunt());
  huntStopBtn.addEventListener('click', () => callbacks.onToggleBerryHunt());
  photoBtn.addEventListener('click', () => callbacks.onEnterPhotoMode());
  soundBtn.addEventListener('click', () => {
    const nowMuted = callbacks.onToggleMute();
    setMuted(nowMuted);
  });

  btnSignature.addEventListener('click', () => callbacks.onTriggerSignature());
  btnPet.addEventListener('click', () => callbacks.onPetSelected());
  btnFollow.addEventListener('click', () => callbacks.onToggleFollow());
  btnControl.addEventListener('click', () => callbacks.onToggleControl());
  btnClose.addEventListener('click', () => callbacks.onCloseCard());

  return {
    setActivePreset,
    setActiveTool,
    setActiveMood,
    setActiveWeather,
    setCampfireLit,
    setAlbumCount,
    setActiveDecorKind,
    setMuted,
    refreshFriendship,
    syncBerryHunt(state) {
      huntBtn.classList.toggle('active', state.active);
      if (!state.active) {
        huntBanner.classList.add('hidden');
        huntBanner.classList.remove('won');
        return;
      }
      huntBanner.classList.remove('hidden');
      huntBanner.classList.toggle('won', state.completed);
      if (state.completed) {
        huntLabel.textContent = `You found all ${state.total} Golden Berries!`;
        huntStopBtn.textContent = 'Done';
      } else {
        huntLabel.textContent = `Berry Hunt · ${state.found} / ${state.total}`;
        huntStopBtn.textContent = 'Stop';
      }
    },
    syncSelection(selected, isFollowing, isControlling, toolMode) {
      setActiveTool(toolMode);

      for (const pill of rosterButtons) {
        pill.classList.toggle('active', selected?.entry.id === pill.dataset.plushId);
      }

      if (!selected) {
        currentSelectedId = null;
        cardEl.classList.add('hidden');
        if (activeTab !== 'play') setActiveTab('play');
      } else {
        cardEl.classList.remove('hidden');
        nameEl.textContent = selected.entry.name;
        speciesEl.textContent = selected.entry.species;
        bioEl.textContent = selected.entry.personality.bio;
        moodEl.textContent = selected.moodText;
        const sigMeta = SIGNATURE_MOVES[selected.entry.id];
        btnSignature.textContent = sigMeta ? `${sigMeta.buttonLabel} (G)` : '✨ Signature Move (G)';
        refreshFriendship(selected);

        btnFollow.classList.toggle('active', isFollowing);
        btnFollow.textContent = isFollowing ? 'Following' : 'Follow';

        btnControl.classList.toggle('active', isControlling);
        btnControl.textContent = isControlling ? 'Stop Hopping' : 'Hop (WASD)';
      }

      if (toolMode === 'ball') {
        hintEl.textContent = 'Click grass to toss a Poké Ball! · Press Esc to cancel';
      } else if (toolMode === 'berry') {
        hintEl.textContent = 'Click grass to drop a tasty Berry! · Press Esc to cancel';
      } else if (toolMode === 'music') {
        hintEl.textContent = 'Click grass to place the Wind-Up Music Box! · Press Esc to cancel';
      } else if (toolMode === 'bubbles') {
        hintEl.textContent = 'Click anywhere on the meadow to blow floating Bubbles! · Esc to cancel';
      } else if (toolMode === 'cushion') {
        hintEl.textContent = 'Click grass to place the Bouncy Plush Cushion! · Press Esc to cancel';
      } else if (toolMode === 'decor') {
        hintEl.textContent = 'Click meadow to place saved park decorations! · Press Esc to finish';
      } else if (isControlling) {
        hintEl.textContent =
          'WASD / Arrows to hop around · Space to jump · G Signature Move · Esc to stop';
      } else if (isFollowing) {
        hintEl.textContent =
          'Following plush · G Signature Move · Click plush to pet · P Photo Mode · Esc to exit';
      } else {
        hintEl.textContent =
          'Click plush to pet · G Signature Move · 1–5 Toys · F Fire · D Decor · B Album · P Photo';
      }
    },
    updateMood(selected) {
      if (!selected) return;
      if (moodEl.textContent !== selected.moodText) {
        moodEl.textContent = selected.moodText;
      }
    },
  };
}
