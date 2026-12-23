import type { TransitMapData } from './types';

export interface TransitNetwork {
  name: string;
  label: string;
}

export interface MapRepository {
  listNetworks(): Promise<TransitNetwork[]>;
  loadNetwork(name: string): Promise<TransitMapData>;
  saveNetwork(
    name: string,
    data: TransitMapData,
    overwrite: boolean,
  ): Promise<TransitNetwork>;
  deleteNetwork(name: string): Promise<void>;
}

export interface NewMapDraft {
  name: string;
  data: TransitMapData;
}

export const isStaticMode = import.meta.env.VITE_APP_MODE === 'static';

const newMapDraftStorageKey = 'transit-map-editor:new-map-draft';

export const loadNewMapDraft = (): NewMapDraft | null => {
  const stored = localStorage.getItem(newMapDraftStorageKey);
  if (!stored) return null;

  const draft: unknown = JSON.parse(stored);
  if (
    typeof draft !== 'object'
    || draft === null
    || !('name' in draft)
    || typeof draft.name !== 'string'
    || !('data' in draft)
    || typeof draft.data !== 'object'
    || draft.data === null
    || !('lines' in draft.data)
    || !Array.isArray(draft.data.lines)
  ) {
    throw new Error('The saved map draft is invalid');
  }
  return draft as NewMapDraft;
};

export const saveNewMapDraft = (draft: NewMapDraft): void => {
  localStorage.setItem(newMapDraftStorageKey, JSON.stringify(draft));
};

export const clearNewMapDraft = (): void => {
  localStorage.removeItem(newMapDraftStorageKey);
};

const staticPresetModules = import.meta.glob('../../data/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, TransitMapData>;

const staticPresets = new Map(
  Object.entries(staticPresetModules).map(([path, data]) => {
    const name = decodeURIComponent(path.split('/').at(-1)!.replace(/\.json$/, ''));
    return [name, data];
  }),
);

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

class LocalMapRepository implements MapRepository {
  async listNetworks(): Promise<TransitNetwork[]> {
    return [...staticPresets.keys()]
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ name, label: name }));
  }

  async loadNetwork(name: string): Promise<TransitMapData> {
    const data = staticPresets.get(name);
    if (!data) throw new Error(`Could not load network "${name}"`);
    return clone(data);
  }

  async saveNetwork(): Promise<TransitNetwork> {
    throw new Error('Static mode cannot save maps to the server');
  }

  async deleteNetwork(): Promise<void> {
    throw new Error('Static mode cannot delete server-side maps');
  }
}

class RemoteMapRepository implements MapRepository {
  async listNetworks(): Promise<TransitNetwork[]> {
    const response = await fetch('/maps/networks');
    if (!response.ok) throw new Error('Could not load available maps');
    return response.json();
  }

  async loadNetwork(name: string): Promise<TransitMapData> {
    const response = await fetch(`/maps/data?network=${encodeURIComponent(name)}`);
    if (!response.ok) throw new Error('Could not load network');
    return response.json();
  }

  async saveNetwork(
    name: string,
    data: TransitMapData,
    overwrite: boolean,
  ): Promise<TransitNetwork> {
    const response = await fetch(
      `/maps/data?name=${encodeURIComponent(name)}&overwrite=${overwrite}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      },
    );
    const result = await response.json() as TransitNetwork & { message?: string };
    if (!response.ok) throw new Error(result.message ?? 'Could not save map');
    return result;
  }

  async deleteNetwork(name: string): Promise<void> {
    const response = await fetch(`/maps/data?name=${encodeURIComponent(name)}`, {
      method: 'DELETE',
    });
    if (!response.ok) {
      const result = await response.json() as { message?: string };
      throw new Error(result.message ?? 'Could not delete map');
    }
  }
}

export const mapRepository: MapRepository = isStaticMode
  ? new LocalMapRepository()
  : new RemoteMapRepository();

export const listNetworks = (): Promise<TransitNetwork[]> =>
  mapRepository.listNetworks();

export const loadNetwork = (name: string): Promise<TransitMapData> =>
  mapRepository.loadNetwork(name);

export const saveNetwork = (
  name: string,
  data: TransitMapData,
  overwrite: boolean,
): Promise<TransitNetwork> =>
  mapRepository.saveNetwork(name, data, overwrite);

export const deleteNetwork = (name: string): Promise<void> =>
  mapRepository.deleteNetwork(name);
