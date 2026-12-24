import type { RadioTrack, UniversalRadioItem } from '../types/radio';
import { DEFAULT_SEED_UNIVERSAL_ITEMS } from './universalItemHelpers';

const LS_KEY = 'lichtreich_radio_deck_state_v1';
const IDB_NAME = 'lichtreich_radio_media_v1';
const IDB_STORE = 'media_blobs';

export interface PersistedRadioState {
  activeChannelId?: string;
  trackIndexByChannel?: Record<string, number>;
  crossfadeSec?: number;
  volume?: number;
  fullness?: number;
  autoBuild?: boolean;
  uploadedTracksByChannel: Record<string, RadioTrack[]>;
  customCoverByChannel: Record<string, string>;
  universalItems?: UniversalRadioItem[];
  dismissedSeedIds?: string[];
}

const EMPTY_STATE: PersistedRadioState = {
  uploadedTracksByChannel: {},
  customCoverByChannel: {},
  universalItems: DEFAULT_SEED_UNIVERSAL_ITEMS,
  dismissedSeedIds: [],
};

export function loadPersistedRadioState(): PersistedRadioState {
  if (typeof window === 'undefined') return EMPTY_STATE;
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedRadioState>;
    const dismissed = new Set(Array.isArray(parsed.dismissedSeedIds) ? parsed.dismissedSeedIds : []);
    const existingItems = Array.isArray(parsed.universalItems) ? parsed.universalItems : [];
    const existingIds = new Set(existingItems.map((it) => it.id));
    const missingSeeds = DEFAULT_SEED_UNIVERSAL_ITEMS.filter(
      (seed) => !existingIds.has(seed.id) && !dismissed.has(seed.id)
    );
    return {
      activeChannelId: parsed.activeChannelId,
      trackIndexByChannel: parsed.trackIndexByChannel ?? {},
      crossfadeSec: typeof parsed.crossfadeSec === 'number' ? parsed.crossfadeSec : undefined,
      volume: typeof parsed.volume === 'number' ? parsed.volume : undefined,
      fullness: typeof parsed.fullness === 'number' ? parsed.fullness : undefined,
      autoBuild: typeof parsed.autoBuild === 'boolean' ? parsed.autoBuild : undefined,
      uploadedTracksByChannel: parsed.uploadedTracksByChannel ?? {},
      customCoverByChannel: parsed.customCoverByChannel ?? {},
      universalItems: [...missingSeeds, ...existingItems],
      dismissedSeedIds: Array.from(dismissed),
    };
  } catch {
    return EMPTY_STATE;
  }
}

/**
 * Wird ein Kanal umbenannt, indem ein Zusatz wegfällt („name-zusatz“ → „name“),
 * bleiben eigene Stücke, Cover und Auswahl aus diesem Browser erhalten.
 */
export function adoptRenamedChannels(
  state: PersistedRadioState,
  channelIds: string[]
): PersistedRadioState {
  const rename = (id: string) =>
    channelIds.includes(id) ? id : (channelIds.find((c) => id.startsWith(`${c}-`)) ?? id);
  const tracks: Record<string, RadioTrack[]> = {};
  for (const [id, list] of Object.entries(state.uploadedTracksByChannel)) {
    const key = rename(id);
    tracks[key] = [...(tracks[key] ?? []), ...list];
  }
  const covers: Record<string, string> = {};
  for (const [id, cover] of Object.entries(state.customCoverByChannel)) {
    const key = rename(id);
    if (key === id || !covers[key]) covers[key] = cover;
  }
  return {
    ...state,
    activeChannelId: state.activeChannelId && rename(state.activeChannelId),
    uploadedTracksByChannel: tracks,
    customCoverByChannel: covers,
  };
}

export function savePersistedRadioState(state: PersistedRadioState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors on localStorage metadata
  }
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open error'));
  });
}

export async function saveMediaBlob(key: string, blob: Blob): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write error'));
    });
    db.close();
  } catch {
    // Non-fatal if browser blocks IndexedDB
  }
}

export async function loadMediaBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openMediaDb();
    const result = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read error'));
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function clearAllPersistedMedia(): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      const prev = loadPersistedRadioState();
      savePersistedRadioState({
        ...prev,
        uploadedTracksByChannel: {},
        customCoverByChannel: {},
      });
    } catch {
      // Ignore
    }
  }

  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB clear error'));
    });
    db.close();
  } catch {
    // Ignore
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(file);
  });
}
