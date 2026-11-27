import type { AccessoryId } from './accessories';

export interface PlushFriendshipData {
  pets: number;
  berries: number;
  boops: number;
  outfit: AccessoryId;
  note: string;
}

export interface FriendshipLevelInfo {
  level: number;
  title: string;
  heartsFilled: number;
  totalPoints: number;
}

const STORAGE_KEY = 'plush-park-friendship-v1';

const LEVEL_THRESHOLDS: Array<{ points: number; level: number; title: string }> = [
  { points: 0, level: 1, title: 'New Friend' },
  { points: 4, level: 2, title: 'Park Buddy' },
  { points: 10, level: 3, title: 'Cozy Pal' },
  { points: 18, level: 4, title: 'Bestie' },
  { points: 28, level: 5, title: 'Soulmate Plush' },
];

export interface FriendshipStore {
  get: (plushId: string, defaultNote: string) => PlushFriendshipData;
  getLevelInfo: (plushId: string, defaultNote: string) => FriendshipLevelInfo;
  recordPet: (plushId: string, defaultNote: string) => PlushFriendshipData;
  recordBerry: (plushId: string, defaultNote: string) => PlushFriendshipData;
  recordBoop: (plushId: string, defaultNote: string) => PlushFriendshipData;
  setOutfit: (plushId: string, outfit: AccessoryId, defaultNote: string) => PlushFriendshipData;
  setNote: (plushId: string, note: string, defaultNote: string) => PlushFriendshipData;
}

export function createFriendshipStore(): FriendshipStore {
  let cache: Record<string, PlushFriendshipData> = {};

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      cache = JSON.parse(raw) as Record<string, PlushFriendshipData>;
    }
  } catch {
    cache = {};
  }

  function persist(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
    } catch {
      // Ignore storage quota errors
    }
  }

  function ensure(plushId: string, defaultNote: string): PlushFriendshipData {
    if (!cache[plushId]) {
      cache[plushId] = {
        pets: 0,
        berries: 0,
        boops: 0,
        outfit: 'none',
        note: defaultNote,
      };
    }
    return cache[plushId];
  }

  return {
    get(plushId, defaultNote) {
      return { ...ensure(plushId, defaultNote) };
    },
    getLevelInfo(plushId, defaultNote) {
      const data = ensure(plushId, defaultNote);
      const totalPoints = data.pets + data.berries * 2 + data.boops;
      let current = LEVEL_THRESHOLDS[0];
      for (const tier of LEVEL_THRESHOLDS) {
        if (totalPoints >= tier.points) {
          current = tier;
        }
      }
      return {
        level: current.level,
        title: current.title,
        heartsFilled: current.level,
        totalPoints,
      };
    },
    recordPet(plushId, defaultNote) {
      const d = ensure(plushId, defaultNote);
      d.pets += 1;
      persist();
      return { ...d };
    },
    recordBerry(plushId, defaultNote) {
      const d = ensure(plushId, defaultNote);
      d.berries += 1;
      persist();
      return { ...d };
    },
    recordBoop(plushId, defaultNote) {
      const d = ensure(plushId, defaultNote);
      d.boops += 1;
      persist();
      return { ...d };
    },
    setOutfit(plushId, outfit, defaultNote) {
      const d = ensure(plushId, defaultNote);
      d.outfit = outfit;
      persist();
      return { ...d };
    },
    setNote(plushId, note, defaultNote) {
      const d = ensure(plushId, defaultNote);
      d.note = note.trim().slice(0, 120);
      persist();
      return { ...d };
    },
  };
}
