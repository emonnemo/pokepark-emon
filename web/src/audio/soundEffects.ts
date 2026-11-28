/**
 * Lightweight, zero-dependency procedural Web Audio SFX & cozy music box engine.
 */
export interface CozySoundRig {
  isMuted: () => boolean;
  setMuted: (muted: boolean) => void;
  toggleMute: () => boolean;
  playPet: () => void;
  playTossBall: () => void;
  playDropBerry: () => void;
  playBoopBall: () => void;
  playNibble: (finished: boolean) => void;
  playWhistle: () => void;
  playShutter: () => void;
  playMoodSwitch: () => void;
  playBubbleBlow: () => void;
  playBubblePop: () => void;
  playMusicBoxNote: (step: number) => void;
  playHuntPickup: (count: number) => void;
  playHuntWin: () => void;
  playSplash: () => void;
  playBoing: () => void;
  playTailShoot: () => void;
  playConfused: () => void;
  playClimbStep: (step: number) => void;
  playSlideWhoosh: () => void;
  playGulp: () => void;
  setRainAmbience: (active: boolean) => void;
  setCampfireAmbience: (active: boolean) => void;
}

const STORAGE_KEY = 'plush-park-muted';

// Gentle pentatonic music-box lullaby melody (Hz)
const MUSIC_BOX_MELODY = [
  523.25, // C5
  659.25, // E5
  783.99, // G5
  987.77, // B5
  880.0,  // A5
  783.99, // G5
  659.25, // E5
  587.33, // D5
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  659.25, // E5
  587.33, // D5
  523.25, // C5
  392.0,  // G4
];

const HUNT_SCALE = [523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77, 1046.5];

export function createCozySound(): CozySoundRig {
  let ctx: AudioContext | null = null;
  let muted = false;
  let rainWanted = false;
  let rainNode: AudioBufferSourceNode | null = null;
  let rainGain: GainNode | null = null;
  let fireWanted = false;
  let fireNode: AudioBufferSourceNode | null = null;
  let fireGain: GainNode | null = null;

  try {
    muted = window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    muted = false;
  }

  function ensureContext(): AudioContext | null {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    return ctx;
  }

  function syncRainLoop(): void {
    if (!rainWanted || muted) {
      if (rainNode) {
        try {
          rainNode.stop();
        } catch {
          // Already stopped
        }
        rainNode.disconnect();
        rainNode = null;
      }
      if (rainGain) {
        rainGain.disconnect();
        rainGain = null;
      }
      return;
    }

    if (rainNode) return;
    const audio = ensureContext();
    if (!audio) return;

    const length = audio.sampleRate * 2;
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    // Soft pink-ish filtered rain hiss
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.85 + white * 0.15;
      data[i] = last;
    }

    const src = audio.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1100;

    const gain = audio.createGain();
    gain.gain.value = 0.032;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    src.start();

    rainNode = src;
    rainGain = gain;
  }

  function syncFireLoop(): void {
    if (!fireWanted || muted) {
      if (fireNode) {
        try {
          fireNode.stop();
        } catch {
          // Already stopped
        }
        fireNode.disconnect();
        fireNode = null;
      }
      if (fireGain) {
        fireGain.disconnect();
        fireGain = null;
      }
      return;
    }

    if (fireNode) return;
    const audio = ensureContext();
    if (!audio) return;

    const length = audio.sampleRate * 2;
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    // Warm soft hearth crackle + low rumble
    let low = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      low = low * 0.96 + white * 0.04;
      const crackle = Math.random() < 0.0014 ? (Math.random() * 2 - 1) * 0.8 : 0;
      data[i] = low * 0.65 + crackle;
    }

    const src = audio.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;

    const gain = audio.createGain();
    gain.gain.value = 0.05;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    src.start();

    fireNode = src;
    fireGain = gain;
  }

  function playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'sine',
    delay = 0,
  ): void {
    const audio = ensureContext();
    if (!audio) return;

    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + Math.min(0.02, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playNoiseBurst(duration: number, gainPeak: number, filterFreq: number, delay = 0): void {
    const audio = ensureContext();
    if (!audio) return;

    const now = audio.currentTime + delay;
    const sampleCount = Math.max(1, Math.floor(audio.sampleRate * duration));
    const buffer = audio.createBuffer(1, sampleCount, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }

    const src = audio.createBufferSource();
    src.buffer = buffer;

    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(1.4, now);

    const gain = audio.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    src.start(now);
  }

  return {
    isMuted: () => muted,
    setMuted(next: boolean) {
      muted = next;
      try {
        window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
      } catch {
        // Ignore storage restrictions
      }
      syncRainLoop();
      syncFireLoop();
    },
    toggleMute() {
      this.setMuted(!muted);
      if (!muted) {
        this.playMoodSwitch();
      }
      return muted;
    },
    playPet() {
      playTone(523.25, 554.37, 0.14, 0.09, 'triangle', 0);
      playTone(783.99, 880.0, 0.2, 0.085, 'sine', 0.075);
    },
    playTossBall() {
      playTone(280, 520, 0.13, 0.07, 'sine', 0);
      playNoiseBurst(0.07, 0.035, 1600, 0.01);
    },
    playDropBerry() {
      playTone(620, 420, 0.11, 0.075, 'triangle', 0);
      playTone(460, 680, 0.09, 0.055, 'sine', 0.06);
    },
    playBoopBall() {
      playTone(340, 210, 0.11, 0.09, 'triangle', 0);
      playTone(660, 740, 0.12, 0.055, 'sine', 0.03);
    },
    playNibble(finished: boolean) {
      playNoiseBurst(0.055, 0.055, 1250, 0);
      playTone(440, 520, 0.07, 0.045, 'triangle', 0.015);
      if (finished) {
        playTone(587.33, 587.33, 0.14, 0.065, 'sine', 0.08);
        playTone(783.99, 783.99, 0.16, 0.07, 'sine', 0.15);
        playTone(1046.5, 1046.5, 0.24, 0.075, 'sine', 0.22);
      }
    },
    playWhistle() {
      playTone(659.25, 880.0, 0.16, 0.085, 'sine', 0);
      playTone(880.0, 1174.66, 0.24, 0.09, 'sine', 0.14);
    },
    playShutter() {
      playNoiseBurst(0.04, 0.11, 2400, 0);
      playTone(1200, 320, 0.035, 0.06, 'triangle', 0.01);
      playNoiseBurst(0.045, 0.07, 1800, 0.055);
    },
    playMoodSwitch() {
      playTone(440, 440, 0.22, 0.05, 'sine', 0);
      playTone(554.37, 554.37, 0.24, 0.045, 'sine', 0.04);
      playTone(659.25, 659.25, 0.28, 0.05, 'sine', 0.08);
    },
    playBubbleBlow() {
      playTone(420, 760, 0.11, 0.045, 'sine', 0);
      playTone(580, 920, 0.1, 0.038, 'sine', 0.06);
    },
    playBubblePop() {
      playTone(620, 1380, 0.065, 0.065, 'sine', 0);
    },
    playMusicBoxNote(step: number) {
      const freq = MUSIC_BOX_MELODY[step % MUSIC_BOX_MELODY.length];
      playTone(freq, freq, 0.42, 0.048, 'sine', 0);
      playTone(freq * 2, freq * 2, 0.24, 0.016, 'triangle', 0);
    },
    playHuntPickup(count: number) {
      const freq = HUNT_SCALE[Math.min(HUNT_SCALE.length - 1, Math.max(0, count - 1))];
      playTone(freq, freq, 0.18, 0.08, 'triangle', 0);
      playTone(freq * 1.5, freq * 1.5, 0.22, 0.06, 'sine', 0.07);
    },
    playHuntWin() {
      const chord = [523.25, 659.25, 783.99, 1046.5];
      chord.forEach((f, idx) => {
        playTone(f, f, 0.36, 0.075, 'triangle', idx * 0.09);
      });
    },
    playSplash() {
      // Soft playful water plop + airy splash
      playTone(320, 680, 0.11, 0.06, 'sine', 0);
      playNoiseBurst(0.14, 0.05, 1350, 0.015);
    },
    playBoing() {
      // Joyful springy trampoline boing!
      playTone(190, 560, 0.24, 0.095, 'sine', 0);
      playTone(320, 740, 0.18, 0.05, 'triangle', 0.06);
    },
    playTailShoot() {
      // Comical plush pop-whoosh!
      playTone(260, 680, 0.14, 0.085, 'triangle', 0);
      playNoiseBurst(0.08, 0.05, 1500, 0.02);
    },
    playConfused() {
      // Wobbly Psyduck psychic confusion woo-woo!
      playTone(520, 660, 0.16, 0.06, 'sine', 0);
      playTone(660, 480, 0.18, 0.06, 'sine', 0.15);
      playTone(480, 640, 0.2, 0.055, 'sine', 0.31);
    },
    playClimbStep(step: number) {
      const freq = 392 + Math.min(step, 6) * 52;
      playTone(freq, freq * 1.06, 0.075, 0.055, 'triangle', 0);
    },
    playSlideWhoosh() {
      // Playful downward slide whistle + cheerful landing chime!
      playTone(900, 330, 0.64, 0.075, 'sine', 0);
      playTone(587, 987, 0.15, 0.055, 'triangle', 0.56);
    },
    playGulp() {
      // Comical wide-mouth CHOMP + happy GULP pop!
      playTone(460, 210, 0.12, 0.085, 'triangle', 0);
      playTone(230, 560, 0.11, 0.07, 'sine', 0.1);
    },
    setRainAmbience(active: boolean) {
      rainWanted = active;
      syncRainLoop();
    },
    setCampfireAmbience(active: boolean) {
      fireWanted = active;
      syncFireLoop();
    },
  };
}
