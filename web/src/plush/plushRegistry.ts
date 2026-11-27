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
    id: 'mint',
    name: 'Mint',
    species: 'Park Buddy (Placeholder)',
    defaultNote: 'Hanging out by the Lilypad Pond until the next plush arrives!',
    x: 1.6,
    z: -1.2,
    rotY: 1.45,
    scale: 0.88,
    favoriteZone: 'pond',
    personality: {
      hopSpeed: 2.05,
      hopHeight: 0.38,
      napChance: 0.16,
      bio: 'Always watching the lilypads bob by the pond.',
    },
    accessoryAnchors: {
      hatPos: [0, 1.29, 0.05],
      hatScale: 0.88,
      glassesPos: [0, 0.99, 0.39],
      glassesScale: 0.88,
      scarfPos: [0, 0.68, 0.03],
      scarfRadius: 0.34,
    },
    placeholderStyle: {
      bodyColor: 0x8de0cb,
      bellyColor: 0xe6fbf3,
      cheekColor: 0xffa6b8,
      earStyle: 'round',
    },
  },
  {
    id: 'lavender',
    name: 'Lavender',
    species: 'Park Buddy (Placeholder)',
    defaultNote: 'Professional picnic blanket napper.',
    x: -4.4,
    z: 2.1,
    rotY: -0.45,
    scale: 0.9,
    favoriteZone: 'picnic',
    startNapping: true,
    personality: {
      hopSpeed: 1.55,
      hopHeight: 0.28,
      napChance: 0.55,
      bio: 'Champion napper on the checkered picnic blanket.',
    },
    accessoryAnchors: {
      hatPos: [0, 1.29, 0.05],
      hatScale: 0.88,
      glassesPos: [0, 0.99, 0.39],
      glassesScale: 0.88,
      scarfPos: [0, 0.68, 0.03],
      scarfRadius: 0.34,
    },
    placeholderStyle: {
      bodyColor: 0xd4b5f5,
      bellyColor: 0xf6ecff,
      cheekColor: 0xff9ec2,
      earStyle: 'droopy',
    },
  },
];
