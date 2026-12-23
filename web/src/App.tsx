import { useEffect, useRef, useState } from 'react';
import {
  autoUpdate,
  flip,
  FloatingPortal,
  offset,
  shift,
  useFloating,
} from '@floating-ui/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  GitBranch,
  MarginTop,
  Pencil,
  Plus,
  RotateCcw,
  Route,
  Save,
  Settings2,
  Trash2,
  Unlink,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CompassDirection, TransitMapData, TransitLine } from './types';
import { generateTransitMapSvg } from '../../src/transit-map';
import {
  clearNewMapDraft,
  deleteNetwork,
  isStaticMode,
  listNetworks,
  loadNewMapDraft,
  loadNetwork,
  saveNewMapDraft,
  saveNetwork,
} from './map-repository';

const CREATE_NEW_MAP = '__create_new_map__';

const LINE_COLOR_OPTIONS = [
  { name: 'Red', value: '#dc2626' },
  { name: 'Orange', value: '#ea580c' },
  { name: 'Amber', value: '#d97706' },
  { name: 'Yellow', value: '#ca8a04' },
  { name: 'Lime', value: '#65a30d' },
  { name: 'Green', value: '#16a34a' },
  { name: 'Emerald', value: '#059669' },
  { name: 'Teal', value: '#0d9488' },
  { name: 'Cyan', value: '#0891b2' },
  { name: 'Sky', value: '#0284c7' },
  { name: 'Blue', value: '#2563eb' },
  { name: 'Indigo', value: '#4f46e5' },
  { name: 'Violet', value: '#7c3aed' },
  { name: 'Purple', value: '#9333ea' },
  { name: 'Fuchsia', value: '#c026d3' },
  { name: 'Pink', value: '#db2777' },
  { name: 'Rose', value: '#e11d48' },
];

const clone = <T,>(value: T): T => {
  return JSON.parse(JSON.stringify(value));
};

const defaultNewMap = (): TransitMapData => {
  const data: TransitMapData = {
    config: {
      gridSizeX: 85,
      gridSizeY: 80,
      lineWidth: 10,
      cornerRadius: 24,
      stationRadius: 6,
      parallelOffset: 14,
      padding: 90,
      showLabels: true,
      showGrid: true,
      snapToHalfGrid: true,
      legend: 'bottom-left',
    },
    lines: [{ id: 'line-1', name: 'Route 1', color: '#1677ff', stations: ['Dummy 1', 'Dummy 2'] }],
  };
  const config = data.config ?? {};
  const gridX = Number(config.gridSizeX) || 85;
  const gridY = Number(config.gridSizeY) || 80;
  const padding = Number(config.padding) || 90;
  const stepX = config.snapToHalfGrid ? gridX / 2 : gridX;
  const centerX = padding + stepX * 3;
  const centerY = padding + gridY;
  data.stationPositions = {
    'Dummy 1': { x: centerX - stepX, y: centerY },
    'Dummy 2': { x: centerX, y: centerY },
  };
  return data;
};

const App = () => {
  const [network, setNetwork] = useState('ottawa');
  const [networks, setNetworks] = useState<Array<{ name: string; label: string }>>([]);
  const [mapData, setMapData] = useState<TransitMapData | null>(null);
  const [svg, setSvg] = useState('');
  const [status, setStatus] = useState('');
  const [zoom, setZoom] = useState(1);
  const [mapFileName, setMapFileName] = useState('');
  const [activeLineIndex, setActiveLineIndex] = useState(0);
  const [stationBatch, setStationBatch] = useState('');
  const [direction, setDirection] = useState<CompassDirection | ''>('');
  const [svgPopover, setSvgPopover] = useState<{
    kind: 'station' | 'segment' | 'line' | 'station-delete' | 'line-delete' | 'segment-delete' | 'map-delete' | 'map-reset';
    name: string;
    x: number;
    y: number;
    clientX?: number;
    clientY?: number;
    from?: string;
    to?: string;
  } | null>(null);
  const [popoverValue, setPopoverValue] = useState('');
  const [popoverColor, setPopoverColor] = useState('#1677ff');
  const [popoverBatch, setPopoverBatch] = useState('');
  const previewRef = useRef<HTMLDivElement>(null);
  const dummyDragMovedRef = useRef(false);
  const autosaveNewMapDraftRef = useRef(true);
  const { refs, floatingStyles } = useFloating({
    open: Boolean(svgPopover),
    placement: 'right-start',
    middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8, crossAxis: true })],
    whileElementsMounted: autoUpdate,
  });
  const mapDataRef = useRef(mapData);
  mapDataRef.current = mapData;

  useEffect(() => {
    if (!svgPopover) return;
    if (svgPopover.clientX !== undefined && svgPopover.clientY !== undefined) {
      refs.setPositionReference({
        getBoundingClientRect: () => new DOMRect(svgPopover.clientX!, svgPopover.clientY!, 1, 1),
      });
      return;
    }
    const rect = previewRef.current?.getBoundingClientRect();
    const clientX = (rect?.left ?? 0) + svgPopover.x - 12;
    const clientY = (rect?.top ?? 0) + svgPopover.y - 12;
    refs.setPositionReference({
      getBoundingClientRect: () => new DOMRect(clientX, clientY, 1, 1),
    });
  }, [svgPopover, refs]);

  const activeLine = mapData?.lines[activeLineIndex] ?? null;

  const preserveSvgStationPositions = (data: TransitMapData) => {
    const next = clone(data);
    next.stationPositions ??= {};
    previewRef.current?.querySelectorAll('[data-station]').forEach((element) => {
      const stationName = (element as HTMLElement).dataset.station;
      if (!stationName || next.stationPositions?.[stationName]) return;
      const x = Number((element as HTMLElement).dataset.positionX);
      const y = Number((element as HTMLElement).dataset.positionY);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      next.stationPositions![stationName] = { x, y };
    });
    return next;
  };

  const preview = async (data: TransitMapData) => {
    const sanitized = clone(data);
    sanitized.lines.forEach((line) => {
      if (!line.branches) return;
      line.branches = line.branches
        .filter((branch) =>
          line.stations.includes(branch.from) &&
          branch.stations.length > 0 &&
          branch.stations.every((name) => name !== ''),
        );
    });
    const hasRenderableLine = sanitized.lines.some((line) => line.stations.length >= 2);
    if (!hasRenderableLine) {
      setSvg('');
      setStatus('Add at least two stations to preview');
      return;
    }
    try {
      const previewData = preserveSvgStationPositions(sanitized);
      previewData.lines = previewData.lines.filter((line) => line.stations.length >= 2);
      type LineWithBranches = TransitLine & {
        branches?: Array<{ from: string; stations: string[] }>;
      };
      const renderableStations = new Set(
        previewData.lines.flatMap((line) => [
          ...line.stations,
          ...((line as LineWithBranches).branches?.flatMap((branch) =>
            branch.stations[0] === branch.from
              ? branch.stations
              : [branch.from, ...branch.stations],
          ) ?? []),
        ]),
      );
      if (previewData.stationPositions) {
        previewData.stationPositions = Object.fromEntries(
          Object.entries(previewData.stationPositions)
            .filter(([name]) => renderableStations.has(name)),
        );
      }
      if (previewData.stationLabelAngles) {
        previewData.stationLabelAngles = Object.fromEntries(
          Object.entries(previewData.stationLabelAngles)
            .filter(([name]) => renderableStations.has(name)),
        );
      }
      if (previewData.interchanges) {
        previewData.interchanges = previewData.interchanges.filter((group) =>
          group.stations.every((name) => renderableStations.has(name)),
        );
      }
      setSvg(generateTransitMapSvg(previewData));
      setStatus('');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Preview failed');
    }
  };

  const loadPreset = async (name: string) => {
    try {
      const data = await loadNetwork(name);
      data.config ??= {};
      data.config.showGrid = true;
      data.config.snapToHalfGrid = true;
      setMapData(data);
      setActiveLineIndex(0);
      setMapFileName(name);
      await preview(data);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not load network');
    }
  };

  useEffect(() => {
    const loadNetworks = async () => {
      try {
        const available = await listNetworks();
        setNetworks(available);
        let draftExists = false;
        try {
          draftExists = Boolean(loadNewMapDraft());
        } catch (error) {
          setStatus(error instanceof Error ? error.message : 'Could not restore map draft');
        }
        if (draftExists) {
          setNetwork(CREATE_NEW_MAP);
        } else if (available.length > 0) {
          const defaultNetwork = available.find((item) => item.name === 'Ottawa O-Train')?.name ?? available[0].name;
          setNetwork(defaultNetwork);
        }
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Could not load available maps');
      }
    };
    void loadNetworks();
  }, []);

  useEffect(() => {
    if (network === CREATE_NEW_MAP) {
      let draft;
      let restoreError = '';
      try {
        draft = loadNewMapDraft();
      } catch (error) {
        restoreError = error instanceof Error ? error.message : 'Could not restore map draft';
      }
      const next = draft?.data ?? defaultNewMap();
      setMapData(next);
      setMapFileName(draft?.name ?? '');
      setActiveLineIndex(0);
      setDirection('');
      setStationBatch('');
      void preview(next);
      if (restoreError) setStatus(restoreError);
      return;
    }
    if (!networks.some((item) => item.name === network)) return;
    void loadPreset(network);
  }, [network, networks]);

  useEffect(() => {
    if (network !== CREATE_NEW_MAP || !mapData) return;
    if (!autosaveNewMapDraftRef.current) {
      autosaveNewMapDraftRef.current = true;
      return;
    }
    try {
      saveNewMapDraft({ name: mapFileName, data: mapData });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save map draft');
    }
  }, [mapData, mapFileName, network]);

  useEffect(() => {
    if (!svg || !previewRef.current) return;
    setSvgPopover(null);
    const svgElement = previewRef.current.querySelector('svg');
    if (!svgElement) return;

    const pointFromEvent = (event: PointerEvent) => {
      const point = (svgElement as unknown as SVGSVGElement).createSVGPoint();
      point.x = event.clientX;
      point.y = event.clientY;
      return point.matrixTransform((svgElement as unknown as SVGSVGElement).getScreenCTM()!.inverse());
    };
    const snap = (x: number, y: number) => {
      const data = mapDataRef.current;
      const config = data?.config ?? {};
      const gridX = Number(config.gridSizeX) || 85;
      const gridY = Number(config.gridSizeY) || 80;
      const padding = Number(config.padding) || 90;
      return {
        x: Number((padding + Math.round((x - padding) / (gridX / 2)) * (gridX / 2)).toFixed(1)),
        y: Number((padding + Math.round((y - padding) / (gridY / 2)) * (gridY / 2)).toFixed(1)),
      };
    };

    const legend = svgElement.querySelector('#legend');
    legend?.addEventListener('pointerdown', (event) => {
      const pointerEvent = event as PointerEvent;
      pointerEvent.preventDefault();
      const start = pointFromEvent(pointerEvent);
      const legendX = Number((legend as HTMLElement).dataset.legendX);
      const legendY = Number((legend as HTMLElement).dataset.legendY);
      if (!Number.isFinite(legendX) || !Number.isFinite(legendY)) return;
      const offset = { x: start.x - legendX, y: start.y - legendY };

      const onMove = (moveEvent: PointerEvent) => {
        const point = pointFromEvent(moveEvent);
        const snapped = snap(point.x - offset.x, point.y - offset.y);
        legend.setAttribute('transform', `translate(${snapped.x}, ${snapped.y})`);
      };
      const onUp = (upEvent: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        const point = pointFromEvent(upEvent);
        const snapped = snap(point.x - offset.x, point.y - offset.y);
        setMapData((current) => {
          if (!current) return current;
          const next = clone(current);
          next.config ??= {};
          next.config.legendX = snapped.x;
          next.config.legendY = snapped.y;
          setStatus(`Legend positioned at (${snapped.x}, ${snapped.y})`);
          void preview(next);
          return next;
        });
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp, { once: true });
    });

    previewRef.current.querySelectorAll('circle[data-station], rect[data-station]').forEach((element) => {
      element.addEventListener('pointerdown', (event) => {
        const pointerEvent = event as PointerEvent;
        pointerEvent.preventDefault();
        const stationName = (element as HTMLElement).dataset.station;
        if (!stationName) return;
        const start = pointFromEvent(pointerEvent);
        const positionX = Number(element.getAttribute('data-position-x'));
        const positionY = Number(element.getAttribute('data-position-y'));
        let cx = positionX;
        let cy = positionY;
        if (!Number.isFinite(cx) || !Number.isFinite(cy)) {
          const circleCx = Number(element.getAttribute('cx'));
          const circleCy = Number(element.getAttribute('cy'));
          if (Number.isFinite(circleCx) && Number.isFinite(circleCy)) {
            cx = circleCx;
            cy = circleCy;
          } else {
            cx = Number(element.getAttribute('x')) + Number(element.getAttribute('width')) / 2;
            cy = Number(element.getAttribute('y')) + Number(element.getAttribute('height')) / 2;
          }
        }
        const offset = { x: start.x - cx, y: start.y - cy };
        let moved = false;

        const markerByName = new Map<string, Element>();
        svgElement.querySelectorAll('[data-station]').forEach((candidate) => {
          const name = (candidate as HTMLElement).dataset.station;
          if (name && !markerByName.has(name)) markerByName.set(name, candidate);
        });
        const neighbors = new Map<string, string>();
        svgElement.querySelectorAll('[data-line-id][data-from][data-to]').forEach((edge) => {
          const from = (edge as HTMLElement).dataset.from;
          const to = (edge as HTMLElement).dataset.to;
          if (from === stationName || to === stationName) {
            const neighbor = from === stationName ? to : from;
            if (neighbor) neighbors.set(neighbor, edge.getAttribute('stroke') || '#1677ff');
          }
        });
        const existingOverlay = svgElement.querySelector('#station-drag-overlay');
        existingOverlay?.remove();
        const overlay = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        overlay.id = 'station-drag-overlay';
        overlay.setAttribute('pointer-events', 'none');
        for (const [neighborName, color] of neighbors) {
          const neighborMarker = markerByName.get(neighborName);
          if (!neighborMarker) continue;
          const neighborX = Number(neighborMarker.getAttribute('data-position-x') ??
            neighborMarker.getAttribute('cx') ??
            neighborMarker.getAttribute('x')) +
            (neighborMarker.tagName.toLowerCase() === 'rect'
              ? Number(neighborMarker.getAttribute('width') || 28) / 2
              : 0);
          const neighborY = Number(neighborMarker.getAttribute('data-position-y') ??
            neighborMarker.getAttribute('cy') ??
            neighborMarker.getAttribute('y')) +
            (neighborMarker.tagName.toLowerCase() === 'rect'
              ? Number(neighborMarker.getAttribute('height') || 14) / 2
              : 0);
          const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          line.setAttribute('x1', String(neighborX));
          line.setAttribute('y1', String(neighborY));
          line.setAttribute('x2', String(cx));
          line.setAttribute('y2', String(cy));
          line.setAttribute('stroke', color);
          line.setAttribute('stroke-width', '4');
          line.setAttribute('stroke-dasharray', '8 7');
          line.setAttribute('stroke-linecap', 'round');
          overlay.appendChild(line);
        }
        const ghost = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        ghost.id = 'station-drag-ghost';
        ghost.setAttribute('cx', String(cx));
        ghost.setAttribute('cy', String(cy));
        ghost.setAttribute('r', '7');
        ghost.setAttribute('fill', '#ffffff');
        ghost.setAttribute('stroke', '#1677ff');
        ghost.setAttribute('stroke-width', '3');
        ghost.setAttribute('stroke-dasharray', '4 3');
        overlay.appendChild(ghost);
        svgElement.appendChild(overlay);

        const onMove = (moveEvent: PointerEvent) => {
          moved = true;
          dummyDragMovedRef.current = true;
          const point = pointFromEvent(moveEvent);
          const unsnapped = snap(point.x - offset.x, point.y - offset.y);
          ghost.setAttribute('cx', String(unsnapped.x));
          ghost.setAttribute('cy', String(unsnapped.y));
          overlay.querySelectorAll('line').forEach((line) => {
            line.setAttribute('x2', String(unsnapped.x));
            line.setAttribute('y2', String(unsnapped.y));
          });
          const marker = element as SVGElement;
          if (marker.tagName.toLowerCase() === 'circle') {
            marker.setAttribute('cx', String(unsnapped.x));
            marker.setAttribute('cy', String(unsnapped.y));
          } else {
            const width = Number(marker.getAttribute('width')) || 28;
            const height = Number(marker.getAttribute('height')) || 14;
            marker.setAttribute('x', String(unsnapped.x - width / 2));
            marker.setAttribute('y', String(unsnapped.y - height / 2));
          }
        };
        const onUp = (upEvent: PointerEvent) => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          overlay.remove();
          if (moved) {
            const point = pointFromEvent(upEvent);
            const snapped = snap(point.x - offset.x, point.y - offset.y);
            setMapData((current) => {
              if (!current) return current;
              const next = clone(current);
              next.stationPositions ??= {};
              next.stationPositions[stationName] = {
                ...next.stationPositions[stationName],
                x: snapped.x,
                y: snapped.y,
              };
              setStatus(`${stationName} positioned at (${snapped.x}, ${snapped.y})`);
              void preview(next);
              return next;
            });
          } else {
            setPopoverBatch('');
            const lineIndex = mapDataRef.current?.lines.findIndex((line) =>
              line.stations.includes(stationName) ||
              line.branches?.some((branch) =>
                branch.from === stationName || branch.stations.includes(stationName),
              ),
            ) ?? -1;
            if (lineIndex >= 0) setActiveLineIndex(lineIndex);
            const rect = previewRef.current!.getBoundingClientRect();
            setPopoverValue(stationName);
            setSvgPopover({
              kind: 'station',
              name: stationName,
              x: upEvent.clientX - rect.left + 12,
              y: upEvent.clientY - rect.top + 12,
            });
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp, { once: true });
      });
    });
    svgElement.querySelectorAll('path[data-line-id]').forEach((element) => {
      element.addEventListener('click', (event) => {
        const lineId = (element as HTMLElement).dataset.lineId;
        const from = (element as HTMLElement).dataset.from;
        const to = (element as HTMLElement).dataset.to;
        if (!lineId || !from || !to) return;
        const lineIndex = mapDataRef.current?.lines.findIndex((line) =>
          line.id === lineId ||
          line.branches?.some((branch) => branch.id === lineId) ||
          (line.stations.includes(from) && line.stations.includes(to)) ||
          line.branches?.some((branch) =>
            branch.stations.includes(from) && branch.stations.includes(to),
          ),
        ) ?? -1;
        if (lineIndex < 0) return;
        const line = mapDataRef.current?.lines[lineIndex];
        if (!line) return;
        setActiveLineIndex(lineIndex);
        const rect = previewRef.current!.getBoundingClientRect();
        const pointerEvent = event as PointerEvent;
        setSvgPopover({
          kind: 'segment',
          name: lineId,
          x: pointerEvent.clientX - rect.left + 12,
          y: pointerEvent.clientY - rect.top + 12,
          from,
          to,
        });
      });
    });
  }, [svg]);

  const vectors = (directionName: CompassDirection) => {
    return {
      N: { dx: 0, dy: -1 }, NE: { dx: 1, dy: -1 },
      E: { dx: 1, dy: 0 }, SE: { dx: 1, dy: 1 },
      S: { dx: 0, dy: 1 }, SW: { dx: -1, dy: 1 },
      W: { dx: -1, dy: 0 }, NW: { dx: -1, dy: -1 },
    }[directionName] ?? { dx: 1, dy: 0 };
  };

  const placeStations = (
    data: TransitMapData,
    lineIndex: number,
    previous: string[],
    additions: string[],
  ) => {
    const line = data.lines[lineIndex];
    let chosen = direction;
    if (!chosen && previous.length >= 2) {
      const a = data.stationPositions?.[previous.at(-2)!];
      const b = data.stationPositions?.[previous.at(-1)!];
      if (a && b) {
        const dx = Math.sign(b.x - a.x);
        const dy = Math.sign(b.y - a.y);
        chosen = dx === 0 && dy < 0 ? 'N' : dx > 0 && dy < 0 ? 'NE' :
          dx > 0 && dy === 0 ? 'E' : dx > 0 && dy > 0 ? 'SE' :
          dx === 0 && dy > 0 ? 'S' : dx < 0 && dy > 0 ? 'SW' :
          dx < 0 && dy === 0 ? 'W' : dx < 0 && dy < 0 ? 'NW' : '';
      }
    }
    if (!chosen) chosen = 'E';
    line.hints ??= {};
    const hintNames = [...previous.slice(-1), ...additions.slice(0, -1)];
    hintNames.forEach((name) => { line.hints![name] = chosen; });

    data.stationPositions ??= {};
    const config = data.config ?? {};
    const gridX = Number(config.gridSizeX) || 85;
    const gridY = Number(config.gridSizeY) || 80;
    const padding = Number(config.padding) || 90;
    const vector = vectors(chosen);
    const baseName = previous.at(-1);
    let base: { x: number; y: number } = baseName
      ? data.stationPositions[baseName] ?? { x: padding + gridX, y: padding + gridY }
      : { x: padding + gridX, y: padding + gridY };
    if (baseName && !data.stationPositions[baseName]) {
      data.stationPositions[baseName] = base;
    }
    const sequence = additions;
    const startIndex = previous.length === 0 ? 1 : 0;
    if (previous.length === 0) {
      data.stationPositions[sequence[0]] = base;
    }
    for (let index = startIndex; index < sequence.length; index += 1) {
      const name = sequence[index];
      const candidate: { x: number; y: number } = {
        x: Number((base.x + vector.dx * gridX).toFixed(1)),
        y: Number((base.y + vector.dy * gridY).toFixed(1)),
      };
      data.stationPositions[name] = candidate;
      base = candidate;
    }
  };

  const addStations = () => {
    const additions = stationBatch
      .split(/[\n,;]/)
      .map((name) => name.trim())
      .filter((name, index, names) =>
        name && names.findIndex((item) => item.toLowerCase() === name.toLowerCase()) === index,
      );
    if (!mapData || additions.length === 0) {
      setStatus('Enter one or more station names');
      return;
    }
    let next = preserveSvgStationPositions(mapData);
    const line = next.lines[activeLineIndex];
    if (!line) return;
    const previous = [...line.stations];
    const unique = additions.filter((name) =>
      !line.stations.some((existing) => existing.toLowerCase() === name.toLowerCase()),
    );
    if (unique.length === 0) {
      setStatus('Those stations have already been added');
      return;
    }
    line.stations.push(...unique);
    placeStations(next, activeLineIndex, previous, unique);
    setMapData(next);
    setStationBatch('');
    void preview(next);
  };

  const addLine = () => {
    if (!mapData) return;
    const next = clone(mapData);
    const index = next.lines.length;
    const palette = ['#1677ff', '#d61a21', '#619e31', '#0095d9', '#ff9800', '#7b61ff'];
    const existingIds = new Set(next.lines.map((line) => line.id));
    let lineNumber = index + 1;
    while (existingIds.has(`line-${lineNumber}`)) lineNumber += 1;
    const firstDummyNumber = (lineNumber - 1) * 2 + 1;
    const config = next.config ?? {};
    const gridX = Number(config.gridSizeX) || 85;
    const gridY = Number(config.gridSizeY) || 80;
    const padding = Number(config.padding) || 90;
    const stepX = config.snapToHalfGrid ? gridX / 2 : gridX;
    const positions = Object.values(next.stationPositions ?? {});
    let centerX = padding + stepX * 3;
    let centerY = padding + gridY;
    if (positions.length > 0) {
      const xs = positions.map((position) => position.x);
      const ys = positions.map((position) => position.y);
      centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
      centerY = (Math.min(...ys) + Math.max(...ys)) / 2;
    }
    centerX = Number((padding + Math.round((centerX - padding) / stepX) * stepX).toFixed(1));
    centerY = Number((padding + Math.round((centerY - padding) / (config.snapToHalfGrid ? gridY / 2 : gridY)) * (config.snapToHalfGrid ? gridY / 2 : gridY)).toFixed(1));
    const firstName = `Dummy ${firstDummyNumber}`;
    const secondName = `Dummy ${firstDummyNumber + 1}`;
    next.stationPositions ??= {};
    next.stationPositions[firstName] = { x: centerX - stepX / 2, y: centerY };
    next.stationPositions[secondName] = { x: centerX + stepX / 2, y: centerY };
    next.lines.push({
      id: `line-${lineNumber}`,
      name: `Route ${lineNumber}`,
      color: palette[index % palette.length],
      stations: [firstName, secondName],
    });
    setMapData(next);
    setActiveLineIndex(index);
    setStatus(`Route ${lineNumber} added - click a station to name it`);
    void preview(next);
  };

  const removeStation = (name: string) => {
    if (!mapData) return;
    const next = clone(mapData);
    next.lines.forEach((line) => {
      line.stations = line.stations.filter((station) => station !== name);
      if (line.hints) delete line.hints[name];
      if (line.branches) {
        line.branches = line.branches
          .filter((branch) => branch.from !== name)
          .map((branch) => ({
            ...branch,
            stations: branch.stations.filter((station) => station !== name),
          }))
          .filter((branch) => branch.stations.length > 0);
        line.branches.forEach((branch) => {
          if (branch.hints) delete branch.hints[name];
        });
      }
    });
    next.interchanges?.forEach((group) => {
      group.stations = group.stations.filter((station) => station !== name);
    });
    next.interchanges = next.interchanges?.filter((group) => group.stations.length >= 2);
    const stillUsed = next.lines.some((line) =>
      line.stations.includes(name) ||
      line.branches?.some((branch) =>
        branch.from === name || branch.stations.includes(name),
      ),
    );
    if (!stillUsed) {
      if (next.stationPositions) delete next.stationPositions[name];
      if (next.stationChineseNames) delete next.stationChineseNames[name];
      if (next.stationLabelAngles) delete next.stationLabelAngles[name];
    }
    setMapData(next);
    void preview(next);
    setStatus(`Removed station ${name}`);
  };

  const removeLine = (index: number) => {
    if (!mapData) return;
    const lineName = mapData.lines[index]?.name ?? `Route ${index + 1}`;
    const next = clone(mapData);
    const removedId = next.lines[index]?.id;
    next.lines.splice(index, 1);
    if (removedId && next.config && Array.isArray(next.config.corridorBaseLineIds)) {
      next.config.corridorBaseLineIds =
        next.config.corridorBaseLineIds.filter((lineId) => lineId !== removedId);
    }
    const nextIndex = next.lines.length === 0 ? 0 : Math.min(index, next.lines.length - 1);
    const updated = next.lines.length ? next : defaultNewMap();
    setMapData(updated);
    setActiveLineIndex(nextIndex);
    setStatus(`Removed route ${lineName}`);
    void preview(updated);
  };

  const requestRemoveStation = (name: string, event: { clientX: number; clientY: number }) => {
    setSvgPopover({
      kind: 'station-delete',
      name,
      x: 0,
      y: 0,
      clientX: event.clientX,
      clientY: event.clientY,
    });
  };

  const requestRemoveLine = (index: number, event: { clientX: number; clientY: number }) => {
    const line = mapData?.lines[index];
    if (!line) return;
    setSvgPopover({
      kind: 'line-delete',
      name: line.id,
      x: 0,
      y: 0,
      clientX: event.clientX,
      clientY: event.clientY,
    });
  };

  const editLine = (index: number) => {
    setActiveLineIndex(index);
  };

  const renameSvgStation = () => {
    if (!svgPopover || svgPopover.kind !== 'station') return;
    const oldName = svgPopover.name;
    const newName = popoverValue.trim();
    if (!newName) {
      setStatus('Station name cannot be empty');
      return;
    }
    setMapData((current) => {
      if (!current) return current;
      const duplicate = current.lines.some((line) =>
        line.stations.some((station) =>
          station !== oldName && station.toLowerCase() === newName.toLowerCase(),
        ) ||
        line.branches?.some((branch) =>
          branch.from !== oldName && branch.from.toLowerCase() === newName.toLowerCase() ||
          branch.stations.some((station) =>
            station !== oldName && station.toLowerCase() === newName.toLowerCase(),
          ),
        ),
      );
      if (duplicate) {
        setStatus(`A station named ${newName} already exists`);
        return current;
      }
      const next = clone(current);
      next.lines.forEach((line) => {
        line.stations = line.stations.map((station) => station === oldName ? newName : station);
        if (line.hints && oldName in line.hints) {
          line.hints[newName] = line.hints[oldName];
          delete line.hints[oldName];
        }
        line.branches?.forEach((branch) => {
          if (branch.from === oldName) branch.from = newName;
          branch.stations = branch.stations.map((station) =>
            station === oldName ? newName : station,
          );
          if (branch.hints && oldName in branch.hints) {
            branch.hints[newName] = branch.hints[oldName];
            delete branch.hints[oldName];
          }
        });
      });
      next.interchanges?.forEach((group) => {
        group.stations = group.stations.map((station) => station === oldName ? newName : station);
      });
      for (const key of ['stationChineseNames', 'stationPositions', 'stationLabelAngles'] as const) {
        const record = next[key];
        if (record && oldName in record) {
          record[newName] = record[oldName];
          delete record[oldName];
        }
      }
      setSvgPopover(null);
      setStatus(`Renamed ${oldName} to ${newName}`);
      void preview(next);
      return next;
    });
  };

  const insertSvgStations = (before: boolean) => {
    if (!svgPopover || svgPopover.kind !== 'station') return;
    const additions = popoverBatch
      .split(/[\n,;]/)
      .map((name) => name.trim())
      .filter((name, index, names) =>
        name && names.findIndex((item) => item.toLowerCase() === name.toLowerCase()) === index,
      );
    if (additions.length === 0) {
      setStatus('Enter one or more station names');
      return;
    }
    if (!mapData) return;
    let next = preserveSvgStationPositions(mapData);
    const lineIndex = next.lines.findIndex((line) =>
      line.stations.includes(svgPopover.name) ||
      line.branches?.some((branch) =>
        branch.from === svgPopover.name || branch.stations.includes(svgPopover.name),
      ),
    );
    const line = next.lines[lineIndex];
    if (!line) return;
    setActiveLineIndex(lineIndex);
    const branch = line.branches?.find((item) =>
      item.from === svgPopover.name || item.stations.includes(svgPopover.name),
    );
    const stations = branch ? branch.stations : line.stations;
    const unique = additions.filter((name) =>
      !line.stations.some((station) => station.toLowerCase() === name.toLowerCase()) &&
      !line.branches?.some((item) =>
        item.from.toLowerCase() === name.toLowerCase() ||
        item.stations.some((station) => station.toLowerCase() === name.toLowerCase()),
      ),
    );
    if (unique.length === 0) {
      setStatus('Those stations have already been added');
      return;
    }
    const config = next.config ?? {};
    const gridX = Number(config.gridSizeX) || 85;
    const gridY = Number(config.gridSizeY) || 80;
    const padding = Number(config.padding) || 90;
    const stepX = config.snapToHalfGrid ? gridX / 2 : gridX;
    const stepY = config.snapToHalfGrid ? gridY / 2 : gridY;
    next.stationPositions ??= {};
    const occupied = new Set(
      Object.values(next.stationPositions).map((position) =>
        `${Math.round(position.x / stepX)},${Math.round(position.y / stepY)}`,
      ),
    );
    let anchorPosition = next.stationPositions[svgPopover.name];
    if (!anchorPosition) {
      let best = { x: padding + stepX, y: padding + stepY };
      let bestDistance = -1;
      for (let y = padding; y <= padding + gridY * 10; y += stepY) {
        for (let x = padding; x <= padding + gridX * 10; x += stepX) {
          const key = `${Math.round(x / stepX)},${Math.round(y / stepY)}`;
          if (occupied.has(key)) continue;
          const distance = Object.values(next.stationPositions).reduce((total, position) =>
            total + Math.hypot(position.x - x, position.y - y), 0);
          if (distance > bestDistance) {
            bestDistance = distance;
            best = { x, y };
          }
        }
      }
      anchorPosition = best;
    }
    next.stationPositions[svgPopover.name] = anchorPosition;
    occupied.add(`${Math.round(anchorPosition.x / stepX)},${Math.round(anchorPosition.y / stepY)}`);

    const foundIndex = stations.indexOf(svgPopover.name);
    const oldIndex = foundIndex >= 0 ? foundIndex : 0;
    const neighborBeforeName = oldIndex > 0 ? stations[oldIndex - 1] : '';
    const neighborAfterName = oldIndex + 1 < stations.length ? stations[oldIndex + 1] : '';
    const directionForHint = (dx: number, dy: number) => {
      if (dx === 0 && dy < 0) return 'N';
      if (dx > 0 && dy < 0) return 'NE';
      if (dx > 0 && dy === 0) return 'E';
      if (dx > 0 && dy > 0) return 'SE';
      if (dx === 0 && dy > 0) return 'S';
      if (dx < 0 && dy > 0) return 'SW';
      if (dx < 0 && dy === 0) return 'W';
      return 'NW';
    };
    const targetHints = branch
      ? (branch.hints ??= {})
      : (line.hints ??= {});
    if (before) {
      stations.splice(oldIndex, 0, ...unique);
      let dx = -1;
      let dy = 0;
      const neighborPosition = neighborBeforeName ? next.stationPositions?.[neighborBeforeName] : undefined;
      if (neighborPosition) {
        dx = Math.sign(anchorPosition.x - neighborPosition.x) || -1;
        dy = Math.sign(anchorPosition.y - neighborPosition.y);
      }
      let base = anchorPosition;
      [...unique].reverse().forEach((name) => {
        if (next.stationPositions?.[name]) {
          targetHints[name] = directionForHint(-dx, -dy);
          return;
        }
        base = { x: base.x - dx * stepX, y: base.y - dy * stepY };
        let candidateKey = `${Math.round(base.x / stepX)},${Math.round(base.y / stepY)}`;
        while (occupied.has(candidateKey)) {
          base = { x: base.x, y: base.y + stepY };
          candidateKey = `${Math.round(base.x / stepX)},${Math.round(base.y / stepY)}`;
        }
        next.stationPositions![name] = base;
        occupied.add(candidateKey);
        targetHints[name] = directionForHint(-dx, -dy);
      });
    } else {
      stations.splice(oldIndex + 1, 0, ...unique);
      let dx = 1;
      let dy = 0;
      const neighborPosition = neighborAfterName ? next.stationPositions?.[neighborAfterName] : undefined;
      if (neighborPosition) {
        dx = Math.sign(neighborPosition.x - anchorPosition.x) || 1;
        dy = Math.sign(neighborPosition.y - anchorPosition.y);
      }
      let base = anchorPosition;
      unique.forEach((name) => {
        if (next.stationPositions?.[name]) {
          targetHints[name] = directionForHint(dx, dy);
          return;
        }
        base = { x: base.x + dx * stepX, y: base.y + dy * stepY };
        let candidateKey = `${Math.round(base.x / stepX)},${Math.round(base.y / stepY)}`;
        while (occupied.has(candidateKey)) {
          base = { x: base.x, y: base.y + stepY };
          candidateKey = `${Math.round(base.x / stepX)},${Math.round(base.y / stepY)}`;
        }
        next.stationPositions![name] = base;
        occupied.add(candidateKey);
        targetHints[name] = directionForHint(dx, dy);
      });
    }

    setPopoverBatch('');
    setSvgPopover(null);
    setMapData(next);
    setStatus(`Added ${unique.length} station${unique.length === 1 ? '' : 's'}`);
    void preview(next);
  };

  const addBranchStations = () => {
    if (!svgPopover || svgPopover.kind !== 'station' || !mapData) return;
    const additions = popoverBatch
      .split(/[\n,;]/)
      .map((name) => name.trim())
      .filter((name, index, names) =>
        name && names.findIndex((item) => item.toLowerCase() === name.toLowerCase()) === index,
      );
    if (additions.length === 0) {
      setStatus('Enter one or more branch station names');
      return;
    }

    let next = preserveSvgStationPositions(mapData);
    const lineIndex = next.lines.findIndex((line) =>
      line.stations.includes(svgPopover.name) ||
      line.branches?.some((branch) =>
        branch.from === svgPopover.name || branch.stations.includes(svgPopover.name),
      ),
    );
    const line = next.lines[lineIndex];
    if (!line) return;

    const unique = additions.filter((name) =>
      !line.stations.includes(name) &&
      !line.branches?.some((branch) =>
        branch.from === name || branch.stations.includes(name),
      ),
    );
    if (unique.length === 0) {
      setStatus('Those stations already exist');
      return;
    }

    line.branches ??= [];
    let branch = line.branches.find((item) =>
      item.from === svgPopover.name ||
      item.stations.includes(svgPopover.name),
    );
    if (!branch) {
      const branchNumber = line.branches.length + 1;
      let branchId = `${line.id}-branch-${branchNumber}`;
      while (next.lines.some((item) => item.id === branchId || item.branches?.some((branchItem) => branchItem.id === branchId))) {
        branchId = `${line.id}-branch-${branchNumber + 1}`;
        break;
      }
      branch = {
        id: branchId,
        name: `${line.name} branch ${branchNumber}`,
        from: svgPopover.name,
        direction: 'SE',
        stations: [],
      };
      line.branches.push(branch);
    }

    const config = next.config ?? {};
    const gridX = Number(config.gridSizeX) || 85;
    const gridY = Number(config.gridSizeY) || 80;
    const padding = Number(config.padding) || 90;
    const stepX = config.snapToHalfGrid ? gridX / 2 : gridX;
    const stepY = config.snapToHalfGrid ? gridY / 2 : gridY;
    next.stationPositions ??= {};
    let base = next.stationPositions[branch.from] ??
      next.stationPositions[svgPopover.name] ??
      { x: padding + stepX, y: padding + stepY };
    const lastBranchStation = branch.stations.at(-1);
    if (lastBranchStation && next.stationPositions[lastBranchStation]) {
      base = next.stationPositions[lastBranchStation];
    }

    unique.forEach((name) => {
      branch!.stations.push(name);
      if (next.stationPositions?.[name]) return;
      base = { x: base.x + stepX, y: base.y + stepY };
      next.stationPositions![name] = { ...base };
    });

    setActiveLineIndex(lineIndex);
    setPopoverBatch('');
    setSvgPopover(null);
    setMapData(next);
    setStatus(`Added ${unique.length} branch station${unique.length === 1 ? '' : 's'}`);
    void preview(next);
  };

  const applySvgLineChanges = () => {
    if (!svgPopover || svgPopover.kind !== 'line') return;
    setMapData((current) => {
      if (!current) return current;
      const next = clone(current);
      const line = next.lines.find((item) => item.id === svgPopover.name);
      if (!line) return current;
      const name = popoverValue.trim();
      if (name) line.name = name;
      line.color = popoverColor;
      setSvgPopover(null);
      setStatus(`Updated ${line.name}`);
      void preview(next);
      return next;
    });
  };

  const removeSvgSelection = () => {
    if (!svgPopover) return;
    if (svgPopover.kind === 'station') {
      setSvgPopover({
        kind: 'station-delete',
        name: svgPopover.name,
        x: svgPopover.x,
        y: svgPopover.y,
        clientX: svgPopover.clientX,
        clientY: svgPopover.clientY,
      });
    } else {
      const index = mapData?.lines.findIndex((line) => line.id === svgPopover.name) ?? -1;
      if (index >= 0) {
        setSvgPopover({
          kind: 'line-delete',
          name: svgPopover.name,
          x: svgPopover.x,
          y: svgPopover.y,
          clientX: svgPopover.clientX,
          clientY: svgPopover.clientY,
        });
      }
    }
  };

  const disconnectSvgSegment = () => {
    if (!svgPopover || svgPopover.kind !== 'segment-delete' || !mapData) return;
    const name = svgPopover.to;
    const from = svgPopover.from;
    if (!name || !from) return;
    const next = clone(mapData);
    const line = next.lines[activeLineIndex];
    if (!line) return;

    const branch = line.branches?.find((item) =>
      item.id === svgPopover.name ||
      (item.stations.includes(from) && item.stations.includes(name)),
    );
    if (branch) {
      branch.stations = branch.stations.filter((station) => station !== name);
      if (branch.hints) delete branch.hints[name];
      if (branch.stations.length === 0 || (branch.stations.length === 1 && branch.stations[0] === branch.from)) {
        line.branches = line.branches?.filter((item) => item !== branch);
      }
    } else {
      line.stations = line.stations.filter((station) => station !== name);
      if (line.hints) delete line.hints[name];
      if (line.branches) {
        line.branches = line.branches
          .map((item) => ({
            ...item,
            stations: item.stations.filter((station) => station !== name),
          }))
          .filter((item) => item.from !== name && item.stations.length > 0);
      }
    }

    const stillUsed = next.lines.some((item) =>
      item.stations.includes(name) ||
      item.branches?.some((item) =>
        item.from === name || item.stations.includes(name),
      ),
    );
    if (!stillUsed) {
      if (next.stationPositions) delete next.stationPositions[name];
      if (next.stationChineseNames) delete next.stationChineseNames[name];
      if (next.stationLabelAngles) delete next.stationLabelAngles[name];
    }
    setSvgPopover(null);
    setMapData(next);
    setStatus(`Disconnected ${from} to ${name}`);
    void preview(next);
  };

  const updateActiveLine = (patch: Partial<TransitLine>) => {
    if (!mapData) return;
    const next = clone(mapData);
    next.lines[activeLineIndex] = { ...next.lines[activeLineIndex], ...patch };
    setMapData(next);
  };

  const uploadJson = async (file: File) => {
    try {
      const uploaded = JSON.parse(await file.text()) as TransitMapData;
      if (!Array.isArray(uploaded.lines) || uploaded.lines.length === 0) {
        throw new Error('JSON must contain a non-empty lines array');
      }
      uploaded.config ??= {};
      uploaded.config.showGrid = true;
      uploaded.config.snapToHalfGrid = true;
      setMapData(uploaded);
      setActiveLineIndex(0);
      const uploadedName = file.name.replace(/[.]json$/i, '').replace(/[-_]+/g, ' ');
      setMapFileName(uploadedName);
      await preview(uploaded);
      setStatus(`Loaded ${file.name} - continue editing`);
    } catch (error) {
      setStatus(error instanceof SyntaxError ? 'Invalid JSON file' :
        error instanceof Error ? error.message : 'Invalid JSON file');
    }
  };

  const downloadJson = () => {
    if (!mapData) return;
    const blob = new Blob([JSON.stringify(mapData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = (mapFileName.trim() || network)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    link.href = url;
    link.download = `${slug || 'transit-map'}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const downloadSvg = async () => {
    if (!mapData) {
      setStatus('Add or load a map before downloading SVG');
      return;
    }
    const exportData = preserveSvgStationPositions(mapData);
    exportData.lines = exportData.lines.filter((line) => line.stations.length >= 2);
    if (exportData.lines.length === 0) {
      setStatus('Add at least two stations before downloading SVG');
      return;
    }
    const renderableStations = new Set(exportData.lines.flatMap((line) => [
      ...line.stations,
      ...(line.branches?.flatMap((branch) =>
        branch.stations[0] === branch.from
          ? branch.stations
          : [branch.from, ...branch.stations],
      ) ?? []),
    ]));
    if (exportData.stationPositions) {
      exportData.stationPositions = Object.fromEntries(
        Object.entries(exportData.stationPositions)
          .filter(([name]) => renderableStations.has(name)),
      );
    }
    exportData.config = { ...exportData.config, showGrid: false };
    setStatus('Generating SVG...');
    try {
      const generatedSvg = generateTransitMapSvg(exportData);
      const blob = new Blob([generatedSvg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const slug = (mapFileName.trim() || network)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      link.href = url;
      link.download = `${slug || 'transit-map'}.svg`;
      link.click();
      URL.revokeObjectURL(url);
      setStatus('SVG downloaded');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'SVG download failed');
    }
  };

  const deleteJson = async () => {
    if (!svgPopover || svgPopover.kind !== 'map-delete') return;
    const name = svgPopover.name;
    setStatus('Deleting...');
    try {
      await deleteNetwork(name);
      const remaining = networks.filter((item) => item.name !== name);
      setNetworks(remaining);
      if (remaining.length > 0) setNetwork(remaining[0].name);
      else setNetwork(CREATE_NEW_MAP);
      setSvgPopover(null);
      setStatus(`Deleted ${name}.json`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not delete map');
    }
  };

  const saveJson = async () => {
    if (!mapData) return;
    const name = network === CREATE_NEW_MAP
      ? mapFileName.trim()
      : (mapFileName.trim() || network).trim();
    if (network === CREATE_NEW_MAP && !name) {
      setStatus('Enter a transit name before saving');
      return;
    }
    setStatus('Saving...');
    try {
      const saved = await saveNetwork(name, mapData, network !== CREATE_NEW_MAP);
      if (network === CREATE_NEW_MAP) clearNewMapDraft();
      setNetworks((current) => {
        const others = current.filter((item) => item.name !== saved.name);
        return [...others, saved].sort((a, b) => a.name.localeCompare(b.name));
      });
      setMapFileName(saved.name);
      if (network === CREATE_NEW_MAP) setNetwork(saved.name);
      setStatus(`Saved as ${saved.name}.json`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save map');
    }
  };

  const resetDraft = () => {
    try {
      clearNewMapDraft();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not reset map draft');
      return;
    }
    autosaveNewMapDraftRef.current = false;
    const next = defaultNewMap();
    setMapData(next);
    setMapFileName('');
    setActiveLineIndex(0);
    void preview(next);
    setStatus('Draft reset');
  };

  const isNew = network === CREATE_NEW_MAP;

  return (
    <main className="layout">
      <header className="top-nav">
        <h3 className="app-title">
          <Route size={22} strokeWidth={1} />
          <span><span className="title-red">T</span>ransit <span className="title-green">M</span>ap <span className="title-blue">E</span>ditor</span>
        </h3>
        <div className="top-nav-controls">
          <label className="sr-only" htmlFor="network">Transit network</label>
          <select id="network" value={network} onChange={(event) => setNetwork(event.target.value)}>
            {networks.map((item) => <option key={item.name} value={item.name}>{item.label}</option>)}
            <option value={CREATE_NEW_MAP}>Create new map</option>
          </select>
          {isNew ? (
            <>
              <input
                id="newMapName"
                className="new-map-name"
                value={mapFileName}
                placeholder="Transit name"
                aria-label="Transit name"
                required
                title="Transit name is required"
                onChange={(event) => setMapFileName(event.target.value)}
              />
              <button type="button" className="secondary" onClick={(event) => {
                setSvgPopover({
                  kind: 'map-reset',
                  name: mapFileName || 'new map',
                  x: 0,
                  y: 0,
                  clientX: event.clientX,
                  clientY: event.clientY,
                });
              }}>
                <RotateCcw size={16} strokeWidth={1} />
                Reset
              </button>
            </>
          ) : (
            <>
              <button type="button" className="secondary" onClick={() => void loadPreset(network)}>
                <RotateCcw size={16} strokeWidth={1} />
                Reset
              </button>
              {!isStaticMode && (
                <button type="button" className="danger" onClick={(event) => {
                  setSvgPopover({
                    kind: 'map-delete',
                    name: network,
                    x: 0,
                    y: 0,
                    clientX: event.clientX,
                    clientY: event.clientY,
                  });
                }}>
                  <Trash2 size={16} strokeWidth={1} />
                  Delete
                </button>
              )}
            </>
          )}
          <label className="upload-button" htmlFor="continueJson">
            <Upload size={16} strokeWidth={1} />
            JSON
          </label>
          <input id="continueJson" className="file-input sr-only" type="file" accept=".json,application/json"
            onChange={(event) => event.target.files?.[0] && void uploadJson(event.target.files[0])} />
          <button type="button" className="secondary" onClick={addLine}>
            <Plus size={16} strokeWidth={1} />
            Route
          </button>
          {!isStaticMode && (
            <button type="button" className="secondary" onClick={() => void saveJson()}>
              <Save size={16} strokeWidth={1} />
              Save
            </button>
          )}
          <div className="zoom-controls" aria-label="Map zoom">
            <button type="button" className="secondary" aria-label="Zoom out"
              disabled={zoom <= 0.5}
              onClick={() => setZoom((current) => Math.max(0.5, Number((current - 0.25).toFixed(2))))}>
              <ZoomOut size={18} strokeWidth={1} />
            </button>
            <button type="button" className="zoom-reset" aria-label="Reset zoom"
              onClick={() => setZoom(1)}>
              <span>{Math.round(zoom * 100)}%</span>
            </button>
            <button type="button" className="secondary" aria-label="Zoom in"
              disabled={zoom >= 3}
              onClick={() => setZoom((current) => Math.min(3, Number((current + 0.25).toFixed(2))))}>
              <ZoomIn size={18} strokeWidth={1} />
            </button>
          </div>
          <div className="download-actions">
            <span title="Download" aria-label="Download">
              <Download size={16} strokeWidth={1} />
            </span>
            <button type="button" className="secondary" onClick={downloadSvg}>SVG</button>
            <button type="button" className="secondary" onClick={downloadJson}>JSON</button>
          </div>
        </div>
        {status && <div className="status" aria-live="polite">{status}</div>}
      </header>
      <section className="preview" aria-label="Map preview">
        <div
          ref={previewRef}
          className="preview-canvas"
          style={{ width: `${zoom * 100}%` }}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        {svgPopover && (
          <FloatingPortal>
            <div ref={refs.setFloating} className="svg-popover" style={floatingStyles}>
              {svgPopover.kind === 'station-delete' || svgPopover.kind === 'line-delete' || svgPopover.kind === 'segment-delete' || svgPopover.kind === 'map-delete' || svgPopover.kind === 'map-reset' ? (
                <>
                  <div className="svg-popover-header">
                    {svgPopover.kind === 'segment-delete' ? (
                      <h3>Disconnect segment?</h3>
                    ) : svgPopover.kind === 'map-delete' ? (
                      <h3>Delete transit map?</h3>
                    ) : svgPopover.kind === 'map-reset' ? (
                      <h3>Reset transit map?</h3>
                    ) : (
                      <span>
                        {svgPopover.kind === 'station-delete'
                          ? `Remove station "${svgPopover.name}"?`
                          : `Remove route "${mapData?.lines.find((line) => line.id === svgPopover.name)?.name ?? svgPopover.name}"?`}
                      </span>
                    )}
                    <button type="button" className="svg-popover-close" aria-label="Close"
                      onClick={() => setSvgPopover(null)}>
                      <X size={18} strokeWidth={1} />
                    </button>
                  </div>
                  {svgPopover.kind === 'segment-delete' && (
                    <section className="svg-popover-group">
                      <span className="svg-popover-group-title">
                        {svgPopover.from} → {svgPopover.to}
                      </span>
                      <p>
                        The next station <strong>{svgPopover.to}</strong> will be disconnected.
                        <br />
                        <strong>NOTE:</strong> If it has no other route, <strong>{svgPopover.to}</strong> will be removed too.
                      </p>
                    </section>
                  )}
                  {svgPopover.kind === 'map-delete' && (
                    <section className="svg-popover-group">
                      <p>
                        Remove <strong>{svgPopover.name}</strong> and its <strong>{svgPopover.name}.json</strong> file?
                      </p>
                    </section>
                  )}
                  {svgPopover.kind === 'map-reset' && (
                    <section className="svg-popover-group">
                      <p>
                        This will reset the whole transit map, including all current routes,
                        stations, positions, settings, and the saved draft. This action
                        cannot be undone.
                      </p>
                    </section>
                  )}
                  <div className="svg-popover-actions svg-popover-actions-confirm">
                    <button type="button" className="danger" onClick={() => {
                      if (svgPopover.kind === 'map-delete') {
                        void deleteJson();
                      } else if (svgPopover.kind === 'map-reset') {
                        resetDraft();
                      } else if (svgPopover.kind === 'station-delete') {
                        removeStation(svgPopover.name);
                      } else if (svgPopover.kind === 'line-delete') {
                        const index = mapData?.lines.findIndex((line) => line.id === svgPopover.name) ?? -1;
                        if (index >= 0) removeLine(index);
                      } else {
                        disconnectSvgSegment();
                      }
                      setSvgPopover(null);
                    }}>
                      {svgPopover.kind === 'segment-delete' ? (
                        <>
                          <Unlink size={16} strokeWidth={1} />
                          Disconnect
                        </>
                      ) : (
                        <>
                          {svgPopover.kind === 'map-reset' ? (
                            <>
                              <RotateCcw size={16} strokeWidth={1} />
                              Reset
                            </>
                          ) : (
                            <>
                              <Trash2 size={16} strokeWidth={1} />
                              Delete
                            </>
                          )}
                        </>
                      )}
                    </button>
                    <button type="button" className="secondary" onClick={() => setSvgPopover(null)}>
                      <X size={16} strokeWidth={1} />
                      Cancel
                    </button>
                  </div>
                </>
              ) : svgPopover.kind === 'station' ? (
                <>
                  <div className="svg-popover-header">
                    <h3>Station</h3>
                    <button type="button" className="svg-popover-close" aria-label="Close"
                      onClick={() => setSvgPopover(null)}>
                      <X size={18} strokeWidth={1} />
                    </button>
                  </div>
                  <section className="svg-popover-group">
                    <div className="station-name-actions">
                      <input id="svgStationName" value={popoverValue}
                        onChange={(event) => setPopoverValue(event.target.value)}
                        aria-label="Station name" />
                      <button type="button" className="primary icon-button" title="Rename" aria-label="Rename"
                        onClick={renameSvgStation}>
                        <Pencil size={17} strokeWidth={1} />
                      </button>
                      <button type="button" className="danger icon-button" title="Delete" aria-label="Delete"
                        onClick={removeSvgSelection}>
                        <Trash2 size={17} strokeWidth={1} />
                      </button>
                    </div>
                  </section>
                  <section className="svg-popover-group">
                    <label htmlFor="svgStationBatch">Add adjacent stations</label>
                    <textarea id="svgStationBatch" rows={2} value={popoverBatch}
                      onChange={(event) => setPopoverBatch(event.target.value)}
                      placeholder="Station A, Station B" />
                    <div className="svg-popover-actions svg-popover-actions-three">
                      <button type="button" className="secondary" onClick={() => insertSvgStations(true)}>
                        <ArrowLeft size={16} strokeWidth={1} />
                        Before
                      </button>
                      <button type="button" className="secondary" onClick={() => insertSvgStations(false)}>
                        <ArrowRight size={16} strokeWidth={1} />
                        After
                      </button>
                      <button type="button" className="secondary" onClick={addBranchStations}>
                        <GitBranch size={16} strokeWidth={1} />
                        Branch
                      </button>
                    </div>
                  </section>
                </>
              ) : svgPopover.kind === 'segment' ? (
                <>
                  <div className="svg-popover-header">
                    <h3>Route</h3>
                    <button type="button" className="svg-popover-close" aria-label="Close"
                      onClick={() => setSvgPopover(null)}>
                      <X size={18} strokeWidth={1} />
                    </button>
                  </div>
                  <section className="svg-popover-group">
                    <span className="svg-popover-group-title">
                      {svgPopover.from} → {svgPopover.to}
                    </span>
                    <div className="svg-popover-actions svg-popover-actions-two">
                      <button type="button" className="danger" onClick={() => {
                        setSvgPopover({
                          ...svgPopover,
                          kind: 'segment-delete',
                        });
                      }}>
                        <Unlink size={16} strokeWidth={1} />
                        Disconnect
                      </button>
                      <button type="button" className="secondary" onClick={() => {
                        const line = mapData?.lines[activeLineIndex];
                        if (!line) return;
                        setPopoverValue(line.name);
                        setPopoverColor(line.color);
                        setSvgPopover({
                          kind: 'line',
                          name: line.id,
                          x: svgPopover.x,
                          y: svgPopover.y,
                          clientX: svgPopover.clientX,
                          clientY: svgPopover.clientY,
                        });
                      }}>
                        <Settings2 size={16} strokeWidth={1} />
                        Route settings
                      </button>
                    </div>
                  </section>
                </>
              ) : (
                <>
                  <div className="svg-popover-header">
                    <h3>Route</h3>
                    <button type="button" className="svg-popover-close" aria-label="Close"
                      onClick={() => setSvgPopover(null)}>
                      <X size={18} strokeWidth={1} />
                    </button>
                  </div>
                  <section className="svg-popover-group">
                    <input id="svgLineName" value={popoverValue}
                      aria-label="Route name"
                      onChange={(event) => setPopoverValue(event.target.value)} />
                    <div className="line-color-options" aria-label="Route color">
                      <input
                        id="svgLineColor"
                        className={`line-color-custom${LINE_COLOR_OPTIONS.every((color) =>
                          color.value !== popoverColor.toLowerCase()) ? ' selected' : ''}`}
                        type="color"
                        value={popoverColor}
                        aria-label="Custom route color"
                        title="Custom color"
                        onChange={(event) => setPopoverColor(event.target.value)}
                      />
                      {LINE_COLOR_OPTIONS.map((color) => (
                        <button
                          key={color.value}
                          type="button"
                          className="line-color-swatch"
                          style={{ backgroundColor: color.value }}
                          aria-label={color.name}
                          title={color.name}
                          aria-pressed={popoverColor.toLowerCase() === color.value}
                          onClick={() => setPopoverColor(color.value)}
                        />
                      ))}
                    </div>
                  </section>
                  <section className="svg-popover-group">
                    <div className="svg-popover-actions svg-popover-actions-two">
                      <button type="button" className="primary" onClick={applySvgLineChanges}>
                        <Check size={16} strokeWidth={1} />
                        Apply
                      </button>
                      <button type="button" className="danger" onClick={removeSvgSelection}>
                        <Trash2 size={16} strokeWidth={1} />
                        Remove
                      </button>
                    </div>
                  </section>
                </>
              )}
            </div>
          </FloatingPortal>
        )}
      </section>
    </main>
  );
};

export default App;
