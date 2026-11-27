import type { ParkZoneId } from '../scene/parkWorld';
import type { AccessoryAnchors } from './accessories';

export interface PlushPersonality {
  hopSpeed: number;
  hopHeight: number;
  napChance: number;
  bio: string;
}

export interface PlushEntry {
  id: string;
  name: string;
  species: string;
  /** Path under web/public/ (e.g. 'models/munchy.glb'). Omit to use placeholder buddy. */
  modelUrl?: string;
  /** Optional real-life photo thumbnail path under web/public/ */
  realPhotoUrl?: string;
  defaultNote: string;
  x: number;
  z: number;
  rotY: number;
  scale: number;
  favoriteZone: ParkZoneId;
  /** Whether this plush can wade into and swim across the Lilypad Pond */
  canSwim?: boolean;
  personality: PlushPersonality;
  accessoryAnchors: AccessoryAnchors;
  startNapping?: boolean;
  /** Optional styling when rendering a placeholder buddy */
  placeholderStyle?: {
    bodyColor: number;
    bellyColor: number;
    cheekColor: number;
    earStyle: 'pointy' | 'round' | 'droopy';
  };
}

export const PLUSH_ROSTER: PlushEntry[] = [
  {
    id: 'munchy',
    name: 'Munchy',
    species: 'Munchlax Plush',
    modelUrl: 'models/munchy.glb',
    realPhotoUrl: 'photos/munchy.jpg',
    defaultNote: 'My real Banpresto Munchlax plushie — first resident of the park!',
    x: -1.8,
    z: 2.4,
    rotY: 0.42,
    scale: 1.0,
    favoriteZone: 'picnic',
    personality: {
      hopSpeed: 1.85,
      hopHeight: 0.34,
      napChance: 0.32,
      bio: 'Loves picnic berries, big bouncy hops, and head pats.',
    },
    accessoryAnchors: {
      hatPos: [0, 1.15, 0.01],
      hatScale: 0.92,
      glassesPos: [0, 0.92, 0.31],
      glassesScale: 0.92,
      scarfPos: [0, 0.65, 0.0],
      scarfRadius: 0.28,
    },
  },
  {
    id: 'kaoya',
    name: 'Kaoya',
    species: 'Psyduck Plush',
    modelUrl: 'models/kaoya.glb',
    realPhotoUrl: 'photos/kaoya.jpg',
    defaultNote: 'My real sitting Psyduck plushie hanging out by the Lilypad Pond!',
    x: 4.4,
    z: -1.6,
    rotY: -1.2,
    scale: 1.0,
    favoriteZone: 'pond',
    canSwim: true,
    personality: {
      hopSpeed: 1.75,
      hopHeight: 0.32,
      napChance: 0.24,
      bio: 'Stares blankly at the bobbing lilypads and chases shiny bubbles.',
    },
    accessoryAnchors: {
      hatPos: [0, 1.22, 0.02],
      hatScale: 0.9,
      glassesPos: [0, 1.02, 0.34],
      glassesScale: 0.96,
      scarfPos: [0, 0.63, 0.02],
      scarfRadius: 0.28,
    },
  },
  {
    id: 'udon',
    name: 'Udon',
    species: 'Slowpoke Plush',
    modelUrl: 'models/udon.glb',
    realPhotoUrl: 'photos/udon.jpg',
    defaultNote: 'My real lying Slowpoke plushie — champion napper on the picnic blanket!',
    x: -4.4,
    z: 2.1,
    rotY: -0.45,
    scale: 1.0,
    favoriteZone: 'picnic',
    canSwim: true,
    startNapping: true,
    personality: {
      hopSpeed: 1.4,
      hopHeight: 0.24,
      napChance: 0.58,
      bio: 'Takes life super slow — loves picnic naps and dipping his tail near the pond.',
    },
    accessoryAnchors: {
      hatPos: [0, 0.72, 0.54],
      hatScale: 0.9,
      glassesPos: [0, 0.62, 0.75],
      glassesScale: 1.04,
      scarfPos: [0, 0.4, 0.34],
      scarfRadius: 0.36,
    },
  },
];
