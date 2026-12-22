import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface Direction {
  dx: number;
  dy: number;
}

export type CompassDirection =
  | 'N'
  | 'NE'
  | 'E'
  | 'SE'
  | 'S'
  | 'SW'
  | 'W'
  | 'NW';

export type DirectionInput = Direction | CompassDirection;

export type HintInput =
  | DirectionInput
  | {
    dir: DirectionInput;
    steps?: number;
  };

export interface TransitLineBranch {
  id?: string;
  name?: string;
  from: string;
  direction?: DirectionInput;
  hints?: Record<string, HintInput>;
  stations: string[];
}

export interface TransitLine {
  id: string;
  name: string;
  color: string;
  stations: string[];
  direction?: DirectionInput;
  hints?: Record<string, HintInput>;
  branches?: TransitLineBranch[];
  parallelWith?: {
    station: string;
    targetLineId: string;
    offsetDir: DirectionInput;
  };
}

export interface InterchangeGroup {
  stations: string[];
  style?: 'capsule' | 'connector';
}

export interface StationPosition {
  x: number;
  y: number;
  labelAngle?: number;
}

export type LegendPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'none';

export interface TransitMapConfig {
  gridSizeX: number;
  gridSizeY: number;
  lineWidth: number;
  cornerRadius: number;
  stationRadius: number;
  parallelOffset: number;
  padding: number;
  corridorBaseLineIds: string[];
  showLabels: boolean;
  showGrid?: boolean;
  snapToHalfGrid?: boolean;
  legend?: LegendPosition;
  legendX: number;
  legendY: number;
  labelFontSize: number;
  legendFontSize: number;
}

export interface TransitMapData {
  label?: string;
  lines: TransitLine[];
  stationChineseNames?: Record<string, string>;
  stationPositions?: Record<string, StationPosition>;
  stationLabelAngles?: Record<string, number>;
  interchanges?: InterchangeGroup[];
  config?: Partial<TransitMapConfig>;
}

export const placeInsertedStations = (
  data: TransitMapData,
  lineId: string,
  anchor: string,
  names: string[],
  after: boolean,
): void => {
  const line = data.lines.find((item) => item.id === lineId);
  if (!line || names.length === 0) return;

  const config = data.config ?? {};
  const gridX = Number(config.gridSizeX) || 85;
  const gridY = Number(config.gridSizeY) || 80;
  const padding = Number(config.padding) || 90;
  const stepX = config.snapToHalfGrid ? gridX / 2 : gridX;
  const stepY = config.snapToHalfGrid ? gridY / 2 : gridY;

  data.stationPositions ??= {};
  const oldIndex = line.stations.indexOf(anchor);
  if (oldIndex < 0) return;

  const inferDirection = (): { dx: number; dy: number } => {
    const anchorPosition = data.stationPositions?.[anchor];
    const neighbor = after
      ? line.stations[oldIndex + 1]
      : line.stations[oldIndex - 1];
    const neighborPosition = neighbor ? data.stationPositions?.[neighbor] : undefined;
    if (anchorPosition && neighborPosition) {
      return {
        dx: Math.sign(neighborPosition.x - anchorPosition.x),
        dy: Math.sign(neighborPosition.y - anchorPosition.y),
      };
    }
    return { dx: after ? 1 : -1, dy: 0 };
  };

  const direction = inferDirection();
  const stationIndex = after ? oldIndex + 1 : oldIndex;
  line.stations.splice(stationIndex, 0, ...names);

  const allStations = line.stations;
  let cursor = data.stationPositions[anchor];
  if (!cursor) {
    cursor = { x: padding + stepX * (oldIndex + 1), y: padding + stepY };
    data.stationPositions[anchor] = cursor;
  }

  line.hints ??= {};
  if (after) {
    let base = cursor;
    names.forEach((name) => {
      const next = {
        x: Number((base.x + direction.dx * stepX).toFixed(1)),
        y: Number((base.y + direction.dy * stepY).toFixed(1)),
      };
      data.stationPositions![name] = next;
      line.hints![name] = direction.dx > 0 ? 'E' : direction.dx < 0 ? 'W' : 'S';
      base = next;
    });
  } else {
    let base = cursor;
    [...names].reverse().forEach((name) => {
      const next = {
        x: Number((base.x - direction.dx * stepX).toFixed(1)),
        y: Number((base.y - direction.dy * stepY).toFixed(1)),
      };
      data.stationPositions![name] = next;
      line.hints![name] = direction.dx > 0 ? 'W' : direction.dx < 0 ? 'E' : 'N';
      base = next;
    });
  }

  allStations.forEach((name) => {
    if (!data.stationPositions![name]) {
      data.stationPositions![name] = {
        x: Number((padding + stepX * (allStations.indexOf(name) + 1)).toFixed(1)),
        y: padding + stepY,
      };
    }
  });
};

const DEFAULT_CONFIG: Required<TransitMapConfig> = {
  gridSizeX: 85,
  gridSizeY: 80,
  lineWidth: 10,
  cornerRadius: 24,
  stationRadius: 6,
  parallelOffset: 14,
  padding: 90,
  corridorBaseLineIds: [],
  showLabels: true,
  showGrid: true,
  snapToHalfGrid: true,
  legend: 'bottom-right',
  legendX: Number.NaN,
  legendY: Number.NaN,
  labelFontSize: 11,
  legendFontSize: 12,
};

const COMPASS_DIRECTIONS: Record<CompassDirection, Direction> = {
  N: { dx: 0, dy: -1 },
  NE: { dx: 1, dy: -1 },
  E: { dx: 1, dy: 0 },
  SE: { dx: 1, dy: 1 },
  S: { dx: 0, dy: 1 },
  SW: { dx: -1, dy: 1 },
  W: { dx: -1, dy: 0 },
  NW: { dx: -1, dy: -1 },
};

interface ResolvedHint {
  dir: Direction;
  steps: number;
}

interface Point {
  px: number;
  py: number;
}

interface Station extends Point {
  name: string;
  chineseName?: string;
  gridX: number | null;
  gridY: number | null;
  lines: RenderTrack[];
}

interface RenderTrack {
  id: string;
  parentLineId: string;
  name: string;
  color: string;
  stations: string[];
  direction?: DirectionInput;
  hints?: Record<string, HintInput>;
  parallelWith?: {
    station: string;
    targetLineId: string;
    offsetDir: DirectionInput;
  };
  isBranch: boolean;
  branchFrom?: string;
}

interface Capsule {
  stationName: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const escapeXml = (value: string): string =>
  value.replace(/[<>&'"]/g, (character) => {
    switch (character) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case "'":
        return '&apos;';
      default:
        return '&quot;';
    }
  });

const resolveConfig = (
  partial?: Partial<TransitMapConfig>,
): Required<TransitMapConfig> => {
  return {
    ...DEFAULT_CONFIG,
    ...partial,
  };
};

const resolveDirection = (input: DirectionInput): Direction => {
  if (typeof input === 'string') {
    const mapped = COMPASS_DIRECTIONS[input];
    if (!mapped) {
      throw new Error(`Invalid compass direction: ${input}`);
    }
    return mapped;
  }
  if (
    !input ||
    ![-1, 0, 1].includes(input.dx) ||
    ![-1, 0, 1].includes(input.dy) ||
    (!input.dx && !input.dy)
  ) {
    throw new Error('Directions must be non-zero octilinear unit vectors');
  }
  return input;
};

const resolveHint = (input: HintInput): ResolvedHint => {
  if (typeof input === 'object' && input !== null && 'dir' in input) {
    const steps = input.steps ?? 1;
    if (!Number.isInteger(steps) || steps < 1) {
      throw new Error('Hint steps must be a positive integer');
    }
    return {
      dir: resolveDirection(input.dir),
      steps,
    };
  }
  return {
    dir: resolveDirection(input),
    steps: 1,
  };
};

const expandTracks = (lines: TransitLine[]): RenderTrack[] => {
  const tracks: RenderTrack[] = [];
  for (const line of lines) {
    tracks.push({
      id: line.id,
      parentLineId: line.id,
      name: line.name,
      color: line.color,
      stations: line.stations,
      direction: line.direction,
      hints: line.hints,
      parallelWith: line.parallelWith,
      isBranch: false,
    });
    line.branches?.forEach((branch, index) => {
      const stations =
        branch.stations[0] === branch.from
          ? [...branch.stations]
          : [branch.from, ...branch.stations];
      tracks.push({
        id: branch.id ?? `${line.id}-branch-${index + 1}`,
        parentLineId: line.id,
        name: branch.name ?? line.name,
        color: line.color,
        stations,
        direction: branch.direction,
        hints: branch.hints,
        isBranch: true,
        branchFrom: branch.from,
      });
    });
  }
  return tracks;
};

const validateData = (data: TransitMapData): Required<TransitMapConfig> => {
  if (!data?.lines?.length) throw new Error('At least one line is required');
  const config = resolveConfig(data.config);
  for (const key of [
    'gridSizeX',
    'gridSizeY',
    'lineWidth',
    'cornerRadius',
    'stationRadius',
    'parallelOffset',
    'padding',
    'labelFontSize',
    'legendFontSize',
  ] as const) {
    if (!Number.isFinite(config[key]) || config[key] < 0) {
      throw new Error(`${key} must be a non-negative finite number`);
    }
  }
  if (!config.gridSizeX || !config.gridSizeY) {
    throw new Error('Grid sizes must be greater than zero');
  }
  for (const [name, position] of Object.entries(data.stationPositions ?? {})) {
    if (
      !position ||
      !Number.isFinite(position.x) ||
      !Number.isFinite(position.y)
    ) {
      throw new Error(`Invalid position for station: ${name}`);
    }
    if (
      position.labelAngle !== undefined &&
      !Number.isFinite(position.labelAngle)
    ) {
      throw new Error(`Invalid label angle for station: ${name}; expected finite degrees`);
    }
  }
  for (const [name, angle] of Object.entries(data.stationLabelAngles ?? {})) {
    if (!Number.isFinite(angle)) {
      throw new Error(`Invalid label angle for station: ${name}; expected finite degrees`);
    }
  }
  if (
    config.legend &&
    !['top-left', 'top-right', 'bottom-left', 'bottom-right', 'none'].includes(
      config.legend,
    )
  ) {
    throw new Error(`Invalid legend position: ${config.legend}`);
  }
  if (
    !Array.isArray(config.corridorBaseLineIds) ||
    config.corridorBaseLineIds.some(
      (lineId) => typeof lineId !== 'string' || !lineId,
    )
  ) {
    throw new Error('corridorBaseLineIds must contain line IDs');
  }

  const ids = new Set<string>();
  const allStations = new Set<string>();

  for (const line of data.lines) {
    if (!line.id || ids.has(line.id)) {
      throw new Error('Line IDs must be unique and non-empty');
    }
    ids.add(line.id);
    if (
      !line.name ||
      line.stations.length < 2 ||
      line.stations.some((name) => !name)
    ) {
      throw new Error(
        `Line ${line.id} must have a name and at least two named stations`,
      );
    }
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(line.color)) {
      throw new Error(`Line ${line.id} must have a hexadecimal color`);
    }
    if (line.direction !== undefined) {
      resolveDirection(line.direction);
    }
    for (const [station, hint] of Object.entries(line.hints ?? {})) {
      if (!line.stations.includes(station)) {
        throw new Error(`Unknown hint station: ${station}`);
      }
      resolveHint(hint);
    }
    if (line.parallelWith) {
      resolveDirection(line.parallelWith.offsetDir);
    }
    for (const station of line.stations) {
      allStations.add(station);
    }

    for (const branch of line.branches ?? []) {
      if (branch.id) {
        if (ids.has(branch.id)) {
          throw new Error('Line IDs must be unique and non-empty');
        }
        ids.add(branch.id);
      }
      if (!branch.from || !line.stations.includes(branch.from)) {
        throw new Error(
          `Branch on ${line.id} references unknown station: ${branch.from}`,
        );
      }
      if (!branch.stations.length || branch.stations.some((name) => !name)) {
        throw new Error(`Branch on ${line.id} must have at least one station`);
      }
      if (branch.direction !== undefined) {
        resolveDirection(branch.direction);
      }
      const branchStations =
        branch.stations[0] === branch.from
          ? branch.stations
          : [branch.from, ...branch.stations];
      for (const [station, hint] of Object.entries(branch.hints ?? {})) {
        if (!branchStations.includes(station)) {
          throw new Error(`Unknown hint station: ${station}`);
        }
        resolveHint(hint);
      }
      for (const station of branchStations) {
        allStations.add(station);
      }
    }
  }

  for (const lineId of config.corridorBaseLineIds) {
    if (!data.lines.some((line) => line.id === lineId)) {
      throw new Error(`Unknown corridor base line: ${lineId}`);
    }
  }

  for (const line of data.lines) {
    if (line.parallelWith) {
      const { station, targetLineId } = line.parallelWith;
      const target = data.lines.find(
        (candidate) => candidate.id === targetLineId,
      );
      if (
        !target ||
        target === line ||
        !target.stations.includes(station) ||
        !line.stations.includes(station)
      ) {
        throw new Error(
          `Invalid parallel station or target line for ${line.id}`,
        );
      }
    }
  }

  for (const name of Object.keys(data.stationPositions ?? {})) {
    if (!allStations.has(name)) {
      throw new Error(`Unknown station position: ${name}`);
    }
  }
  for (const name of Object.keys(data.stationLabelAngles ?? {})) {
    if (!allStations.has(name)) {
      throw new Error(`Unknown station label angle: ${name}`);
    }
  }

  for (const group of data.interchanges ?? []) {
    if (!group.stations || group.stations.length < 2) {
      throw new Error('Interchange groups must list at least two stations');
    }
    for (const station of group.stations) {
      if (!allStations.has(station)) {
        throw new Error(`Unknown interchange station: ${station}`);
      }
    }
  }

  return config;
}

const gridPosition = (station: Station): { x: number; y: number } => {
  if (station.gridX === null || station.gridY === null) {
    throw new Error(`Station ${station.name} has no grid position`);
  }
  return { x: station.gridX, y: station.gridY };
};

const buildLayout = (
  data: TransitMapData,
  config: Required<TransitMapConfig>,
) => {
  const tracks = expandTracks(data.lines);
  const stations = new Map<string, Station>();
  const occupied = new Set<string>();
  const overrides = new Map<string, Map<string, Point>>();
  const capsules: Capsule[] = [];
  const connectors: Array<{ stations: string[] }> = [];

  for (const track of tracks) {
    for (const name of track.stations) {
      let station = stations.get(name);
      if (!station) {
        station = {
          name,
          chineseName: data.stationChineseNames?.[name],
          gridX: null,
          gridY: null,
          px: 0,
          py: 0,
          lines: [],
        };
        stations.set(name, station);
      }
      if (!station.lines.includes(track)) station.lines.push(track);
    }
  }

  const getStation = (name: string): Station => {
    const station = stations.get(name);
    if (!station) throw new Error(`Unknown station: ${name}`);
    return station;
  };

  const interchangePartners = new Map<string, string[]>();
  for (const group of data.interchanges ?? []) {
    for (const name of group.stations) {
      const existing = interchangePartners.get(name) ?? [];
      for (const other of group.stations) {
        if (other !== name && !existing.includes(other)) {
          existing.push(other);
        }
      }
      interchangePartners.set(name, existing);
    }
  }

  const freeStep = (
    x: number,
    y: number,
    preferred: Direction,
  ): { dir: Direction; steps: number } => {
    const directions = [
      preferred,
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: -1 },
      { dx: 1, dy: 1 },
      { dx: -1, dy: 1 },
      { dx: 1, dy: -1 },
      { dx: -1, dy: -1 },
    ];
    for (let steps = 1; steps <= 6; steps++) {
      const direction = directions.find(
        (dir) => !occupied.has(`${x + dir.dx * steps},${y + dir.dy * steps}`),
      );
      if (direction) return { dir: direction, steps };
    }
    throw new Error(`No free grid position near ${x},${y}`);
  };

  const computeForwardEdges = (
    track: RenderTrack,
    anchor: number,
  ): ResolvedHint[] => {
    const edges: ResolvedHint[] = [];
    const anchorStation = getStation(track.stations[anchor]);
    let currentDir: Direction = track.direction
      ? resolveDirection(track.direction)
      : { dx: 1, dy: 0 };
    let currentSteps = 1;

    if (
      anchor === 0 &&
      !track.direction &&
      !track.hints?.[anchorStation.name]
    ) {
      if (track.parallelWith?.station === anchorStation.name) {
        currentDir = { dx: -1, dy: 0 };
      } else if (anchorStation.lines.length > 1 && anchorStation.gridX !== null) {
        const pos = gridPosition(anchorStation);
        currentDir = freeStep(pos.x, pos.y, { dx: 0, dy: 1 }).dir;
      }
    }

    for (let i = 0; i < track.stations.length - 1; i++) {
      const name = track.stations[i];
      const hintInput = track.hints?.[name];
      if (hintInput !== undefined) {
        const resolved = resolveHint(hintInput);
        currentDir = resolved.dir;
        currentSteps = resolved.steps;
      } else {
        currentSteps = 1;
      }
      edges.push({ dir: currentDir, steps: currentSteps });
    }
    return edges;
  };

  const findNextPlacedIndex = (
    track: RenderTrack,
    startIndex: number,
    step: 1 | -1,
  ): number => {
    for (
      let i = startIndex + step;
      i >= 0 && i < track.stations.length;
      i += step
    ) {
      if (getStation(track.stations[i]).gridX !== null) {
        return i;
      }
    }
    return -1;
  };

  const layoutSegment = (
    track: RenderTrack,
    anchor: number,
    step: 1 | -1,
    forwardEdges: ResolvedHint[],
  ): void => {
    for (
      let i = anchor;
      i + step >= 0 && i + step < track.stations.length;
      i += step
    ) {
      const current = getStation(track.stations[i]);
      const next = getStation(track.stations[i + step]);
      const currentPosition = gridPosition(current);

      if (next.gridX !== null) {
        continue;
      }

      const edgeIndex = step === 1 ? i : i - 1;
      const edge = forwardEdges[edgeIndex];
      const hasExplicitHint =
        step === 1
          ? track.hints?.[current.name] !== undefined
          : track.hints?.[next.name] !== undefined;

      let dir: Direction =
        step === 1 ? edge.dir : { dx: -edge.dir.dx, dy: -edge.dir.dy };
      const steps = edge.steps;

      // If there is a later placed station on this track and no explicit hint
      // at this step, steer smoothly toward that placed station so cycles close cleanly.
      const nextPlacedIdx = findNextPlacedIndex(track, i, step);
      if (nextPlacedIdx !== -1 && !hasExplicitHint) {
        const targetPos = gridPosition(
          getStation(track.stations[nextPlacedIdx]),
        );
        const remainingHops = Math.abs(nextPlacedIdx - i);
        const rawDx = (targetPos.x - currentPosition.x) / remainingHops;
        const rawDy = (targetPos.y - currentPosition.y) / remainingHops;
        const steered: Direction = {
          dx: Math.abs(rawDx) >= 0.35 ? Math.sign(rawDx) : 0,
          dy: Math.abs(rawDy) >= 0.35 ? Math.sign(rawDy) : 0,
        };
        if (steered.dx !== 0 || steered.dy !== 0) {
          dir = steered;
        }
      }

      let nextX = currentPosition.x + dir.dx * steps;
      let nextY = currentPosition.y + dir.dy * steps;

      if (occupied.has(`${nextX},${nextY}`)) {
        const fallback = freeStep(currentPosition.x, currentPosition.y, dir);
        dir = fallback.dir;
        nextX = currentPosition.x + dir.dx * fallback.steps;
        nextY = currentPosition.y + dir.dy * fallback.steps;
      }

      next.gridX = nextX;
      next.gridY = nextY;
      occupied.add(`${nextX},${nextY}`);
    }
  };

  // Order tracks by connected component so linked lines attach to existing
  // interchanges instead of starting disconnected islands.
  const remaining = [...tracks];
  while (remaining.length > 0) {
    let pickIndex = remaining.findIndex((track) =>
      track.stations.some((name) => getStation(name).gridX !== null),
    );

    if (pickIndex === -1) {
      pickIndex = remaining.findIndex((track) =>
        track.stations.some((name) =>
          (interchangePartners.get(name) ?? []).some(
            (partner) => getStation(partner).gridX !== null,
          ),
        ),
      );
    }

    if (pickIndex === -1) {
      pickIndex = 0;
    }

    const [track] = remaining.splice(pickIndex, 1);
    let anchor = track.stations.findIndex(
      (name) => getStation(name).gridX !== null,
    );

    if (anchor === -1) {
      // Check if any station on this track has an already-placed interchange partner
      const partnerAnchor = track.stations.findIndex((name) =>
        (interchangePartners.get(name) ?? []).some(
          (partner) => getStation(partner).gridX !== null,
        ),
      );
      if (partnerAnchor !== -1) {
        anchor = partnerAnchor;
        const station = getStation(track.stations[anchor]);
        const partnerName = (interchangePartners.get(station.name) ?? []).find(
          (p) => getStation(p).gridX !== null,
        )!;
        const partnerPos = gridPosition(getStation(partnerName));
        const offset = freeStep(partnerPos.x, partnerPos.y, {
          dx: 0,
          dy: -1,
        });
        station.gridX = partnerPos.x + offset.dir.dx * offset.steps;
        station.gridY = partnerPos.y + offset.dir.dy * offset.steps;
        occupied.add(`${station.gridX},${station.gridY}`);
      } else {
        anchor = 0;
        const first = getStation(track.stations[0]);
        const positioned = [...stations.values()].filter(
          (station) => station.gridX !== null,
        );
        first.gridX = positioned.length
          ? Math.max(...positioned.map((station) => gridPosition(station).x)) +
          2
          : 0;
        first.gridY = 0;
        occupied.add(`${first.gridX},0`);
      }
    }

    const forwardEdges = computeForwardEdges(track, anchor);
    layoutSegment(track, anchor, 1, forwardEdges);
    if (anchor > 0) layoutSegment(track, anchor, -1, forwardEdges);
  }

  const allStations = [...stations.values()];
  const xs = allStations.map(
    (station) => gridPosition(station).x * config.gridSizeX,
  );
  const ys = allStations.map(
    (station) => gridPosition(station).y * config.gridSizeY,
  );
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);

  let width = maxX - minX + config.padding * 2;
  let height = maxY - minY + config.padding * 2;
  allStations.forEach((station, index) => {
    station.px = xs[index] - minX + config.padding;
    station.py = ys[index] - minY + config.padding;
  });

  for (const station of allStations) {
    const position = data.stationPositions?.[station.name];
    if (!position) continue;
    station.px = position.x;
    station.py = position.y;
  }

  const positionedXs = allStations.map((station) => station.px);
  const positionedYs = allStations.map((station) => station.py);
  const positionedMaxX = Math.max(...positionedXs);
  const positionedMaxY = Math.max(...positionedYs);
  width = Math.max(width, positionedMaxX + config.padding);
  height = Math.max(height, positionedMaxY + config.padding);

  // Explicit single-station parallelWith overrides (backward compatible)
  for (const track of tracks) {
    if (!track.parallelWith) continue;
    const station = getStation(track.parallelWith.station);
    const offsetDir = resolveDirection(track.parallelWith.offsetDir);
    const point = {
      px: station.px + offsetDir.dx * config.parallelOffset,
      py: station.py + offsetDir.dy * config.parallelOffset,
    };
    overrides.set(track.id, new Map([[station.name, point]]));
    capsules.push({
      stationName: station.name,
      x1: station.px,
      y1: station.py,
      x2: point.px,
      y2: point.py,
    });
  }

  // Auto-detect shared multi-station corridors between distinct parent lines
  const edgeMap = new Map<string, RenderTrack[]>();
  for (const track of tracks) {
    for (let i = 0; i < track.stations.length - 1; i++) {
      const a = track.stations[i];
      const b = track.stations[i + 1];
      const key = a < b ? `${a}\0${b}` : `${b}\0${a}`;
      const list = edgeMap.get(key) ?? [];
      if (!list.some((t) => t.parentLineId === track.parentLineId)) {
        list.push(track);
      }
      edgeMap.set(key, list);
    }
  }

  const corridorGraph = new Map<string, Set<string>>();
  const sharedEdges: Array<{
    tracks: RenderTrack[];
    aName: string;
    bName: string;
  }> = [];

  for (const [key, tracks] of edgeMap) {
    if (tracks.length < 2) continue;
    const [aName, bName] = key.split('\0');
    sharedEdges.push({ tracks, aName, bName });
    const aNeighbors = corridorGraph.get(aName) ?? new Set<string>();
    aNeighbors.add(bName);
    corridorGraph.set(aName, aNeighbors);
    const bNeighbors = corridorGraph.get(bName) ?? new Set<string>();
    bNeighbors.add(aName);
    corridorGraph.set(bName, bNeighbors);
  }

  const corridorComponents: Set<string>[] = [];
  const seenCorridorStations = new Set<string>();
  for (const stationName of corridorGraph.keys()) {
    if (seenCorridorStations.has(stationName)) continue;
    const component = new Set<string>();
    const pending = [stationName];
    seenCorridorStations.add(stationName);
    while (pending.length) {
      const name = pending.shift()!;
      component.add(name);
      for (const neighbor of corridorGraph.get(name) ?? []) {
        if (seenCorridorStations.has(neighbor)) continue;
        seenCorridorStations.add(neighbor);
        pending.push(neighbor);
      }
    }
    corridorComponents.push(component);
  }

  const sharedCorridorOffsets = new Map<string, Map<string, Point>>();

  for (const component of corridorComponents) {
    const componentEdges = sharedEdges.filter(
      (edge) =>
        component.has(edge.aName) && component.has(edge.bName),
    );
    if (!componentEdges.length) continue;

    let dominantEdge = componentEdges[0];
    let dominantLength = 0;
    for (const edge of componentEdges) {
      const a = getStation(edge.aName);
      const b = getStation(edge.bName);
      const length = Math.hypot(b.px - a.px, b.py - a.py);
      if (length > dominantLength) {
        dominantLength = length;
        dominantEdge = edge;
      }
    }
    if (!dominantLength) continue;

    const a = getStation(dominantEdge.aName);
    const b = getStation(dominantEdge.bName);
    const vx = b.px - a.px;
    const vy = b.py - a.py;
    const nx = -vy / dominantLength;
    const ny = vx / dominantLength;

    const corridorTracks = new Map<string, RenderTrack>();
    for (const edge of componentEdges) {
      for (const track of edge.tracks) {
        if (!track.parallelWith) corridorTracks.set(track.id, track);
      }
    }
    const orderedTracks = [...corridorTracks.values()].sort((trackA, trackB) => {
      const aBase =
        config.corridorBaseLineIds.includes(trackA.id) ||
        config.corridorBaseLineIds.includes(trackA.parentLineId);
      const bBase =
        config.corridorBaseLineIds.includes(trackB.id) ||
        config.corridorBaseLineIds.includes(trackB.parentLineId);
      if (aBase === bBase) return 0;
      return aBase ? -1 : 1;
    });

    orderedTracks.forEach((track, lane) => {
      let trackMap = sharedCorridorOffsets.get(track.id);
      if (!trackMap) {
        trackMap = new Map();
        sharedCorridorOffsets.set(track.id, trackMap);
      }
      const offsetX = nx * lane * config.parallelOffset;
      const offsetY = ny * lane * config.parallelOffset;
      for (const stationName of component) {
        const base = getStation(stationName);
        trackMap.set(stationName, {
          px: Number((base.px + offsetX).toFixed(2)),
          py: Number((base.py + offsetY).toFixed(2)),
        });
      }
    });
  }

  const corridorCapsuleStations = new Set<string>();
  for (const [trackId, stationMap] of sharedCorridorOffsets) {
    let trackOverrides = overrides.get(trackId);
    if (!trackOverrides) {
      trackOverrides = new Map();
      overrides.set(trackId, trackOverrides);
    }
    for (const [stationName, point] of stationMap) {
      if (trackOverrides.has(stationName)) continue;
      trackOverrides.set(stationName, point);
      corridorCapsuleStations.add(stationName);
    }
  }

  for (const stationName of corridorCapsuleStations) {
    if (capsules.some((c) => c.stationName === stationName)) continue;
    const pts = tracks
      .filter((t) => t.stations.includes(stationName))
      .map((t) => overrides.get(t.id)?.get(stationName) ?? getStation(stationName));
    if (pts.length >= 2) {
      const minPx = Math.min(...pts.map((p) => p.px));
      const maxPx = Math.max(...pts.map((p) => p.px));
      const minPy = Math.min(...pts.map((p) => p.py));
      const maxPy = Math.max(...pts.map((p) => p.py));
      if (Math.hypot(maxPx - minPx, maxPy - minPy) > 1) {
        capsules.push({
          stationName,
          x1: minPx,
          y1: minPy,
          x2: maxPx,
          y2: maxPy,
        });
      }
    }
  }

  for (const group of data.interchanges ?? []) {
    connectors.push({ stations: group.stations });
  }

  const pointFor = (track: RenderTrack, name: string): Point =>
    overrides.get(track.id)?.get(name) ?? getStation(name);

  let modelViewBoxX = 0;
  let modelViewBoxY = 0;

  const renderXs: number[] = [];
  const renderYs: number[] = [];
  for (const station of allStations) {
    renderXs.push(station.px);
    renderYs.push(station.py);
  }

  if (renderXs.length && renderYs.length) {
    const minRenderX = Math.min(...renderXs);
    const maxRenderX = Math.max(...renderXs);
    const minRenderY = Math.min(...renderYs);
    const maxRenderY = Math.max(...renderYs);
    const viewBoxX = minRenderX < 0
      ? minRenderX - config.padding
      : Math.max(0, minRenderX - config.padding);
    const viewBoxY = minRenderY < 0
      ? minRenderY - config.padding
      : Math.max(0, minRenderY - config.padding);
    width = Math.max(
      1,
      maxRenderX - viewBoxX + config.padding,
    );
    height = Math.max(
      1,
      maxRenderY - viewBoxY + config.padding,
    );
    modelViewBoxX = viewBoxX;
    modelViewBoxY = viewBoxY;
  }

  return {
    tracks,
    stations: allStations,
    capsules,
    connectors,
    width,
    height,
    viewBoxX: modelViewBoxX,
    viewBoxY: modelViewBoxY,
    pointFor,
    getStation,
  };
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const rectsOverlap = (a: Rect, b: Rect): boolean => {
  return (
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
  );
};

const segmentsIntersect = (
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): boolean => {
  const ccw = (p1x: number, p1y: number, p2x: number, p2y: number, p3x: number, p3y: number) =>
    (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
  return (
    ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
    ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
  );
};

const segmentIntersectsRect = (seg: Segment, rect: Rect): boolean => {
  const { x1, y1, x2, y2 } = seg;
  const { x, y, w, h } = rect;
  const inside = (px: number, py: number) =>
    px >= x && px <= x + w && py >= y && py <= y + h;
  if (inside(x1, y1) || inside(x2, y2)) return true;
  return (
    segmentsIntersect(x1, y1, x2, y2, x, y, x + w, y) ||
    segmentsIntersect(x1, y1, x2, y2, x + w, y, x + w, y + h) ||
    segmentsIntersect(x1, y1, x2, y2, x + w, y + h, x, y + h) ||
    segmentsIntersect(x1, y1, x2, y2, x, y + h, x, y)
  );
};

const edgePath = (points: Point[], index: number, radius: number): string => {
  const corner = (previous: Point, current: Point, next: Point) => {
    const v1 = { x: previous.px - current.px, y: previous.py - current.py };
    const v2 = { x: next.px - current.px, y: next.py - current.py };
    const len1 = Math.hypot(v1.x, v1.y);
    const len2 = Math.hypot(v2.x, v2.y);
    if (Math.abs(v1.x * v2.y - v1.y * v2.x) < 0.01 || !len1 || !len2)
      return null;
    const r = Math.min(radius, len1 * 0.45, len2 * 0.45);
    return {
      start: {
        px: Number((current.px + (v1.x / len1) * r).toFixed(2)),
        py: Number((current.py + (v1.y / len1) * r).toFixed(2)),
      },
      end: {
        px: Number((current.px + (v2.x / len2) * r).toFixed(2)),
        py: Number((current.py + (v2.y / len2) * r).toFixed(2)),
      },
    };
  };
  const from = points[index];
  const to = points[index + 1];
  const fromCorner = index > 0 ? corner(points[index - 1], from, to) : null;
  const toCorner =
    index + 2 < points.length ? corner(from, to, points[index + 2]) : null;
  const start = fromCorner?.end ?? from;
  const end = toCorner?.start ?? to;
  let d = `M ${start.px} ${start.py} L ${end.px} ${end.py}`;
  if (toCorner)
    d += ` Q ${to.px} ${to.py} ${toCorner.end.px} ${toCorner.end.py}`;
  return d;
};

/** Generate an SVG string without writing files or starting a server. */
export const generateTransitMapSvg = (data: TransitMapData): string => {
  const config = validateData(data);
  const { lines } = data;
  const model = buildLayout(data, config);

  let paths =
    '<g id="network-lines" fill="none" stroke-linecap="butt" stroke-linejoin="round">\n';
  let badges = '<g id="terminus-badges">\n';
  const allSegments: Segment[] = [];

  for (const track of model.tracks) {
    const points = track.stations.map((station) =>
      model.pointFor(track, station),
    );
    for (let i = 0; i < points.length - 1; i++) {
      allSegments.push({
        x1: points[i].px,
        y1: points[i].py,
        x2: points[i + 1].px,
        y2: points[i + 1].py,
      });
      paths += `  <path id="${escapeXml(track.id)}-edge-${i}" d="${edgePath(points, i, config.cornerRadius)}" stroke="${track.color}" stroke-width="${config.lineWidth}" data-line-id="${escapeXml(track.id)}" data-from="${escapeXml(track.stations[i])}" data-to="${escapeXml(track.stations[i + 1])}" />\n`;
    }

    const endpoints: Array<[Point, Point]> = [];
    if (!track.isBranch || track.stations[0] !== track.branchFrom) {
      endpoints.push([points[0], points[1]]);
    }
    if (
      !track.isBranch ||
      track.stations[track.stations.length - 1] !== track.branchFrom
    ) {
      endpoints.push([points[points.length - 1], points[points.length - 2]]);
    }
    for (const [end, adjacent] of endpoints) {
      const length = Math.hypot(end.px - adjacent.px, end.py - adjacent.py);
      if (length) {
        const x = end.px + ((end.px - adjacent.px) / length) * 22;
        const y = end.py + ((end.py - adjacent.py) / length) * 22;
        // badges += `  <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8.5" fill="${track.color}" />\n`;
      }
    }
  }
  paths += '</g>\n';
  badges += '</g>\n';

  let interchangeLinks = '<g id="interchange-links">\n';
  for (const connector of model.connectors) {
    for (let i = 0; i < connector.stations.length - 1; i++) {
      const a = model.getStation(connector.stations[i]);
      const b = model.getStation(connector.stations[i + 1]);
      allSegments.push({ x1: a.px, y1: a.py, x2: b.px, y2: b.py });
      interchangeLinks += `  <line x1="${a.px}" y1="${a.py}" x2="${b.px}" y2="${b.py}" stroke="#111111" stroke-width="${config.stationRadius * 2 + 2}" stroke-linecap="round" />\n`;
      interchangeLinks += `  <line x1="${a.px}" y1="${a.py}" x2="${b.px}" y2="${b.py}" stroke="#ffffff" stroke-width="${config.stationRadius * 2 - 2}" stroke-linecap="round" />\n`;
    }
  }
  interchangeLinks += '</g>\n';

  let markers = '<g id="stations">\n';
  let labels = `<g id="labels" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="${config.labelFontSize}" font-weight="600" fill="#222222">\n`;
  const capsuleNames = new Set(
    model.capsules.map((capsule) => capsule.stationName),
  );
  const stationLabel = (station: Station): string =>
    station.chineseName
      ? `${station.name} (${station.chineseName})`
      : station.name;

  const placedLabels: Rect[] = [];
  const stationMarkers: Rect[] = model.stations.map((s) => {
    const cap = model.capsules.find((c) => c.stationName === s.name);
    const pad = config.stationRadius + 4;
    if (cap) {
      const x = Math.min(cap.x1, cap.x2) - pad;
      const y = Math.min(cap.y1, cap.y2) - pad;
      return {
        x,
        y,
        w: Math.abs(cap.x2 - cap.x1) + pad * 2,
        h: Math.abs(cap.y2 - cap.y1) + pad * 2,
      };
    }
    return { x: s.px - pad, y: s.py - pad, w: pad * 2, h: pad * 2 };
  });

  for (const station of model.stations) {
    const name = escapeXml(station.name);
    const aria = escapeXml(stationLabel(station));
    if (!capsuleNames.has(station.name)) {
      markers += `  <circle data-station="${name}" data-position-x="${station.px}" data-position-y="${station.py}" aria-label="${aria}" tabindex="0" role="button" cx="${station.px}" cy="${station.py}" r="${config.stationRadius}" fill="#ffffff" stroke="#111111" stroke-width="2.2" />\n`;
    }
    if (!config.showLabels) continue;

    const track = station.lines[0];
    const index = track.stations.indexOf(station.name);
    const previous =
      index > 0 ? model.pointFor(track, track.stations[index - 1]) : null;
    const next =
      index < track.stations.length - 1
        ? model.pointFor(track, track.stations[index + 1])
        : null;
    const dx =
      previous && next
        ? next.px - previous.px
        : next
          ? next.px - station.px
          : previous
            ? station.px - previous.px
            : 0;
    const dy =
      previous && next
        ? next.py - previous.py
        : next
          ? next.py - station.py
          : previous
            ? station.py - previous.py
            : 0;
    const vertical = Math.abs(dy) > Math.abs(dx);

    const cap = model.capsules.find((c) => c.stationName === station.name);
    const minX = cap ? Math.min(cap.x1, cap.x2) : station.px;
    const maxX = cap ? Math.max(cap.x1, cap.x2) : station.px;
    const minY = cap ? Math.min(cap.y1, cap.y2) : station.py;
    const maxY = cap ? Math.max(cap.y1, cap.y2) : station.py;

    const textW = Math.max(
      station.name.length * config.labelFontSize * 0.59,
      (station.chineseName?.length ?? 0) * 11,
      28,
    );
    const textH = station.chineseName
      ? config.labelFontSize * 2
      : config.labelFontSize + 2;
    const gap = config.stationRadius + 8;
    const neighborDistances = [
      previous ? Math.hypot(previous.px - station.px, previous.py - station.py) : Infinity,
      next ? Math.hypot(next.px - station.px, next.py - station.py) : Infinity,
    ].filter(Number.isFinite);
    const neighborSpacing = neighborDistances.length
      ? Math.min(...neighborDistances)
      : Infinity;
    const crowdedHorizontal =
      !vertical &&
      Number.isFinite(neighborSpacing) &&
      textW + 8 > neighborSpacing;
    const configuredLabelAngle =
      data.stationPositions?.[station.name]?.labelAngle ??
      data.stationLabelAngles?.[station.name];

    interface LabelCandidate {
      x: number;
      y: number;
      anchor: 'start' | 'middle' | 'end';
      transform: string;
      boxes: Rect[];
    }

    const rotatedBox = (
      ox: number,
      oy: number,
      angleDeg: number,
    ): Rect[] => {
      const rad = (angleDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      // Sample 3 sub-boxes along the rotated text baseline so diagonal lines are detected accurately
      return [0.15, 0.5, 0.85].map((t) => {
        const cx = ox + cos * (textW * t);
        const cy = oy + sin * (textW * t) - 4;
        return { x: cx - 10, y: cy - textH / 2, w: 20, h: textH };
      });
    };

    const candidates: LabelCandidate[] = vertical
      ? [
        {
          x: maxX + gap,
          y: station.py + 3,
          anchor: 'start',
          transform: '',
          boxes: [{ x: maxX + gap, y: station.py - 8, w: textW, h: textH }],
        },
        {
          x: minX - gap,
          y: station.py + 3,
          anchor: 'end',
          transform: '',
          boxes: [
            { x: minX - gap - textW, y: station.py - 8, w: textW, h: textH },
          ],
        },
        {
          x: station.px,
          y: minY - gap - (station.chineseName ? 12 : 0),
          anchor: 'middle',
          transform: '',
          boxes: [
            {
              x: station.px - textW / 2,
              y: minY - gap - textH,
              w: textW,
              h: textH,
            },
          ],
        },
        {
          x: station.px,
          y: maxY + gap + 10,
          anchor: 'middle',
          transform: '',
          boxes: [{ x: station.px - textW / 2, y: maxY + gap, w: textW, h: textH }],
        },
      ]
      : [
        ...(crowdedHorizontal
          ? [
            {
              x: station.px,
              y: minY - gap,
              anchor: 'start' as const,
              transform: ` transform="rotate(-45 ${station.px} ${minY - gap})"`,
              boxes: rotatedBox(station.px, minY - gap, -45),
            },
            {
              x: station.px,
              y: minY - gap,
              anchor: 'start' as const,
              transform: ` transform="rotate(45 ${station.px} ${minY - gap})"`,
              boxes: rotatedBox(station.px, minY - gap, 45),
            },
          ]
          : []),
        {
          x: station.px,
          y: maxY + gap + 10,
          anchor: 'middle',
          transform: '',
          boxes: [
            { x: station.px - textW / 2, y: maxY + gap, w: textW, h: textH },
          ],
        },
        {
          x: station.px,
          y: minY - gap - (station.chineseName ? 12 : 0),
          anchor: 'middle',
          transform: '',
          boxes: [
            {
              x: station.px - textW / 2,
              y: minY - gap - textH,
              w: textW,
              h: textH,
            },
          ],
        },
        {
          x: maxX + gap,
          y: station.py + 3,
          anchor: 'start',
          transform: '',
          boxes: [{ x: maxX + gap, y: station.py - 8, w: textW, h: textH }],
        },
        {
          x: minX - gap,
          y: station.py + 3,
          anchor: 'end',
          transform: '',
          boxes: [
            { x: minX - gap - textW, y: station.py - 8, w: textW, h: textH },
          ],
        },
      ];

    if (configuredLabelAngle !== undefined) {
      const labelY = minY - gap;
      candidates.unshift({
        x: station.px,
        y: labelY,
        anchor: 'start',
        transform: ` transform="rotate(${configuredLabelAngle} ${station.px} ${labelY})"`,
        boxes: rotatedBox(station.px, labelY, configuredLabelAngle),
      });
    }

    const linePad = config.lineWidth / 2 + 2;
    let best = candidates[0];
    let bestScore = Infinity;

    const placementCandidates = configuredLabelAngle !== undefined
      ? candidates.slice(0, 1)
      : crowdedHorizontal
        ? candidates.slice(0, 2)
        : candidates;
    for (const candidate of placementCandidates) {
      let score = 0;
      for (const box of candidate.boxes) {
        const paddedBox: Rect = {
          x: box.x - linePad,
          y: box.y - linePad,
          w: box.w + linePad * 2,
          h: box.h + linePad * 2,
        };
        for (const seg of allSegments) {
          if (segmentIntersectsRect(seg, paddedBox)) {
            score += 100;
          }
        }
        for (const marker of stationMarkers) {
          if (rectsOverlap(box, marker)) {
            score += 50;
          }
        }
        for (const prevLabel of placedLabels) {
          if (rectsOverlap(box, prevLabel)) {
            score += 30;
          }
        }
      }
      if (score < bestScore) {
        bestScore = score;
        best = candidate;
        if (score === 0) break;
      }
    }

    placedLabels.push(...best.boxes);
    const translation = station.chineseName
      ? `<tspan x="${best.x}" dy="12">${escapeXml(station.chineseName)}</tspan>`
      : '';
    labels += `  <text data-station="${name}" aria-label="${aria}" x="${best.x}" y="${best.y}" text-anchor="${best.anchor}" pointer-events="none" style="user-select:none;-webkit-user-select:none"${best.transform}><tspan>${name}</tspan>${translation}</text>\n`;
  }

  for (const capsule of model.capsules) {
    const station = model.stations.find(
      (item) => item.name === capsule.stationName,
    );
    if (!station) {
      throw new Error(`Unknown capsule station: ${capsule.stationName}`);
    }
    const r = config.stationRadius + 1;
    markers += `  <rect data-station="${escapeXml(station.name)}" data-position-x="${station.px}" data-position-y="${station.py}" aria-label="${escapeXml(stationLabel(station))}" tabindex="0" role="button" x="${Math.min(capsule.x1, capsule.x2) - r}" y="${Math.min(capsule.y1, capsule.y2) - r}" width="${Math.abs(capsule.x2 - capsule.x1) + r * 2}" height="${Math.abs(capsule.y2 - capsule.y1) + r * 2}" rx="${r}" ry="${r}" fill="#ffffff" stroke="#111111" stroke-width="2.2" />\n`;
  }
  markers += '</g>\n';
  labels = config.showLabels ? labels + '</g>\n' : '';

  let legend = '';
  if (config.legend !== 'none') {
    const legendWidth = 220;
    const legendHeight = lines.length * 24;
    const stationPositions = model.stations.map((station) => station.px);
    const leftStationX = stationPositions.length
      ? Math.min(...stationPositions)
      : 24;
    const rightStationX = stationPositions.length
      ? Math.max(...stationPositions)
      : 24;
    const leftLegendX = Math.max(
      model.viewBoxX + 24,
      Math.min(leftStationX, model.viewBoxX + model.width - legendWidth),
    );
    const rightLegendX = Math.max(
      model.viewBoxX + 24,
      Math.min(
        rightStationX - legendWidth,
        model.viewBoxX + model.width - legendWidth,
      ),
    );
    const gridPeriodY = config.snapToHalfGrid
      ? config.gridSizeY / 2
      : config.gridSizeY;
    const topGridY = config.padding + Math.max(
      0,
      Math.ceil((model.viewBoxY - config.padding) / gridPeriodY),
    ) * gridPeriodY;
    let legendX = 24;
    let legendY = topGridY;
    if (Number.isFinite(config.legendX) && Number.isFinite(config.legendY)) {
      legendX = Number(config.legendX);
      legendY = Number(config.legendY);
    } else {
      switch (config.legend) {
        case 'top-right':
          legendX = rightLegendX;
          legendY = topGridY;
          break;
        case 'bottom-left':
          legendX = leftLegendX;
          legendY = Math.max(24, model.height - legendHeight - 24);
          break;
        case 'bottom-right':
          legendX = rightLegendX;
          legendY = Math.max(24, model.height - legendHeight - 24);
          break;
        case 'top-left':
        default:
          legendX = leftLegendX;
          legendY = topGridY;
          break;
      }

      const candidates = [
        { x: legendX, y: legendY },
        { x: leftLegendX, y: topGridY },
        { x: rightLegendX, y: topGridY },
        { x: leftLegendX, y: Math.max(24, model.height - legendHeight - 24) },
        { x: rightLegendX, y: Math.max(24, model.height - legendHeight - 24) },
      ];
      const stationAvoidance = (candidate: { x: number; y: number }) =>
        model.stations.reduce((score, station) => {
          const overlapX = Math.max(
            0,
            Math.min(candidate.x + legendWidth, station.px + config.stationRadius * 2) -
              Math.max(candidate.x, station.px - config.stationRadius * 2),
          );
          const overlapY = Math.max(
            0,
            Math.min(candidate.y + legendHeight, station.py + config.stationRadius * 2) -
              Math.max(candidate.y, station.py - config.stationRadius * 2),
          );
          return score + overlapX * overlapY;
        }, 0);
      if (stationAvoidance({ x: legendX, y: legendY }) > 0) {
        const preferred = [...candidates].sort((a, b) => stationAvoidance(a) - stationAvoidance(b))[0];
        legendX = preferred.x;
        legendY = preferred.y;
      }
    }

    legend = `<g id="legend" transform="translate(${legendX}, ${legendY})" data-legend-x="${legendX}" data-legend-y="${legendY}" style="cursor:move">\n`;
    lines.forEach((line, index) => {
      const y = index * 24;
      legend += `  <line x1="0" y1="${y}" x2="36" y2="${y}" stroke="${line.color}" stroke-width="8" />\n`;
      legend += `  <circle cx="18" cy="${y}" r="8.5" fill="${line.color}" stroke="#ffffff" stroke-width="2" />\n`;
      if (config.showLabels)
        legend += `  <text x="46" y="${y + 4}" font-family="Inter, sans-serif" font-size="${config.legendFontSize}" font-weight="600" fill="#333333">${escapeXml(line.name)}</text>\n`;
    });
    legend += '</g>\n';
  }

  const gridHint = config.showGrid
    ? `<defs>
  <pattern id="hint-grid" width="${config.snapToHalfGrid ? config.gridSizeX / 2 : config.gridSizeX}" height="${config.snapToHalfGrid ? config.gridSizeY / 2 : config.gridSizeY}" patternUnits="userSpaceOnUse" x="${config.padding}" y="${config.padding}">
    <path d="M ${config.snapToHalfGrid ? config.gridSizeX / 2 : config.gridSizeX} 0 L 0 0 0 ${config.snapToHalfGrid ? config.gridSizeY / 2 : config.gridSizeY}" fill="none" stroke="#dfe4ea" stroke-width="1" />
    <circle cx="0" cy="0" r="1.5" fill="#b3bdc7" />
  </pattern>
</defs>
  <rect x="${model.viewBoxX}" y="${model.viewBoxY}" width="${model.width}" height="${model.height}" fill="#ffffff" />
  <rect x="${model.viewBoxX}" y="${model.viewBoxY}" width="${model.width}" height="${model.height}" fill="url(#hint-grid)" />`
    : `  <rect x="${model.viewBoxX}" y="${model.viewBoxY}" width="${model.width}" height="${model.height}" fill="#ffffff" />`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${model.viewBoxX} ${model.viewBoxY} ${model.width} ${model.height}" width="100%" height="100%">
${gridHint}
${paths}${badges}${interchangeLinks}${markers}${labels}${legend}</svg>`;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.stdout.write(
    `${generateTransitMapSvg({
      lines: [
        {
          id: 'red',
          name: 'Red line',
          color: '#d61a21',
          stations: ['West', 'Central'],
        },
      ],
      stationChineseNames: { Central: '中央' },
    })}\n`,
  );
}
