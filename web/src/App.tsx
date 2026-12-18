import { useEffect, useRef, useState } from 'react';
import type { TransitMapData, TransitLine } from './types';

const progressKey = 'transit-map-editor:new-map-progress';
const directions = ['', 'N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const clone = <T,>(value: T): T => {
  return JSON.parse(JSON.stringify(value));
};

const defaultNewMap = (): TransitMapData => {
  return {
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
    lines: [{ id: 'line-1', name: 'Line 1', color: '#1677ff', stations: [] }],
  };
};

const App = () => {
  const [network, setNetwork] = useState('ottawa');
  const [mapData, setMapData] = useState<TransitMapData | null>(null);
  const [svg, setSvg] = useState('');
  const [status, setStatus] = useState('Loading...');
  const [regionName, setRegionName] = useState('');
  const [activeLineIndex, setActiveLineIndex] = useState(0);
  const [stationBatch, setStationBatch] = useState('');
  const [direction, setDirection] = useState('');
  const [labelAngle, setLabelAngle] = useState('');
  const [selectedStation, setSelectedStation] = useState('');
  const previewRef = useRef<HTMLDivElement>(null);
  const mapDataRef = useRef(mapData);
  mapDataRef.current = mapData;

  const activeLine = mapData?.lines[activeLineIndex] ?? null;

  const preview = async (data: TransitMapData) => {
    setStatus('Generating preview...');
    try {
      const response = await fetch('/maps/svg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!response.ok) throw new Error('The map could not be generated');
      setSvg(await response.text());
      setStatus('Preview updated');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Preview failed');
    }
  };

  const loadPreset = async (name: string) => {
    setStatus('Loading...');
    const response = await fetch(`/maps/data?network=${encodeURIComponent(name)}`);
    if (!response.ok) {
      setStatus('Could not load network');
      return;
    }
    const data = await response.json() as TransitMapData;
    data.config ??= {};
    data.config.showGrid = true;
    data.config.snapToHalfGrid = true;
    setMapData(data);
    setActiveLineIndex(0);
    setSelectedStation(data.lines[0]?.stations[0] ?? '');
    await preview(data);
  };

  useEffect(() => {
    void loadPreset('ottawa');
  }, []);

  useEffect(() => {
    if (network === 'new') {
      setMapData(defaultNewMap());
      setActiveLineIndex(0);
      setDirection('');
      setStationBatch('');
      setSelectedStation('');
      setSvg('');
      return;
    }
    if (network !== 'ottawa' && network !== 'hk-mtr' && network !== 'toronto-ttc') return;
    void loadPreset(network);
  }, [network]);

  useEffect(() => {
    if (!svg || !previewRef.current) return;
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
            setSelectedStation(stationName);
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp, { once: true });
      });
    });
  }, [svg]);

  const saveProgress = () => {
    if (!mapData) return;
    localStorage.setItem(progressKey, JSON.stringify({
      regionName,
      activeLineIndex,
      mapData,
      direction,
    }));
    setStatus('Progress saved in this browser');
  };

  const restoreProgress = () => {
    const saved = localStorage.getItem(progressKey);
    if (!saved) {
      setStatus('No saved progress found');
      return;
    }
    try {
      const progress = JSON.parse(saved);
      setRegionName(progress.regionName ?? '');
      setActiveLineIndex(progress.activeLineIndex ?? 0);
      setDirection(progress.direction ?? '');
      setMapData(progress.mapData);
      void preview(progress.mapData);
      setStatus('Saved progress restored');
    } catch {
      setStatus('Saved progress is invalid');
    }
  };

  const vectors = (directionName: string) => {
    return {
      N: { dx: 0, dy: -1 }, NE: { dx: 1, dy: -1 },
      E: { dx: 1, dy: 0 }, SE: { dx: 1, dy: 1 },
      S: { dx: 0, dy: 1 }, SW: { dx: -1, dy: 1 },
      W: { dx: -1, dy: 0 }, NW: { dx: -1, dy: -1 },
    }[directionName as 'N'] ?? { dx: 1, dy: 0 };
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
    const next = clone(mapData);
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
    const active = mapData.lines[activeLineIndex];
    if (!active || active.stations.length < 2) {
      setStatus('Add at least two stations before adding another line');
      return;
    }
    const next = clone(mapData);
    const index = next.lines.length;
    const palette = ['#1677ff', '#d61a21', '#619e31', '#0095d9', '#ff9800', '#7b61ff'];
    next.lines.push({
      id: `line-${index + 1}`,
      name: `Line ${index + 1}`,
      color: palette[index % palette.length],
      stations: [],
    });
    setMapData(next);
    setActiveLineIndex(index);
    setSelectedStation('');
  };

  const removeStation = (name: string) => {
    if (!mapData) return;
    const next = clone(mapData);
    const line = next.lines[activeLineIndex];
    line.stations = line.stations.filter((station) => station !== name);
    if (line.hints) delete line.hints[name];
    if (next.stationPositions) delete next.stationPositions[name];
    setMapData(next);
    void preview(next);
  };

  const removeLine = (index: number) => {
    if (!mapData) return;
    const next = clone(mapData);
    next.lines.splice(index, 1);
    const nextIndex = next.lines.length === 0 ? 0 : Math.min(index, next.lines.length - 1);
    setMapData(next.lines.length ? next : defaultNewMap());
    setActiveLineIndex(nextIndex);
  };

  const editLine = (index: number) => {
    setActiveLineIndex(index);
    setSelectedStation(mapData?.lines[index].stations[0] ?? '');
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
      setRegionName(file.name.replace(/[.]json$/i, '').replace(/[-_]+/g, ' '));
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
    const slug = regionName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    link.href = url;
    link.download = `${slug || 'transit-map'}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const downloadPreset = () => {
    if (!mapData) return;
    const blob = new Blob([JSON.stringify(mapData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${network}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const isNew = network === 'new';

  return (
    <main className="layout">
      <aside className="panel">
        <h1>Transit map editor</h1>
        <label htmlFor="network">Transit network</label>
        <select id="network" value={network} onChange={(event) => setNetwork(event.target.value)}>
          <option value="ottawa">Ottawa O-Train</option>
          <option value="hk-mtr">Hong Kong MTR</option>
          <option value="toronto-ttc">Toronto TTC</option>
          <option value="new">Create or continue a map</option>
        </select>

        {isNew ? (
          <div>
            <label htmlFor="continueJson">Continue from uploaded JSON</label>
            <input id="continueJson" className="file-input" type="file" accept=".json,application/json"
              onChange={(event) => event.target.files?.[0] && void uploadJson(event.target.files[0])} />
            <label htmlFor="regionName">City / region name</label>
            <input id="regionName" value={regionName} onChange={(event) => setRegionName(event.target.value)} />

            {activeLine && (
              <>
                <label htmlFor="lineName">Line name</label>
                <input id="lineName" value={activeLine.name}
                  onChange={(event) => updateActiveLine({ name: event.target.value })} />
                <label htmlFor="lineColor">Line color</label>
                <input id="lineColor" type="color" value={activeLine.color}
                  onChange={(event) => updateActiveLine({ color: event.target.value })} />
              </>
            )}

            <label>Lines</label>
            <ul className="items">
              {mapData?.lines.map((line, index) => (
                <li key={line.id} className={index === activeLineIndex ? 'active' : ''}>
                  <span>{line.name} ({line.stations.length} stations)</span>
                  <button type="button" onClick={() => editLine(index)}>Edit</button>
                  <button type="button" className="danger" onClick={() => removeLine(index)}>Remove</button>
                </li>
              ))}
            </ul>
            <button type="button" className="secondary wide" onClick={addLine}>Add another line</button>

            <label htmlFor="stationBatch">Add stations (comma or newline separated)</label>
            <div className="station-entry">
              <textarea id="stationBatch" rows={2} value={stationBatch}
                onChange={(event) => setStationBatch(event.target.value)}
                placeholder="Station A, Station B, Station C" />
              <button type="button" className="secondary" onClick={addStations}>Add</button>
            </div>
            <label htmlFor="direction">Direction for added stations</label>
            <select id="direction" value={direction} onChange={(event) => setDirection(event.target.value)}>
              {directions.map((value) => (
                <option key={value} value={value}>{value || 'Automatic'}{value ? ` (${value})` : ''}</option>
              ))}
            </select>

            {activeLine && (
              <ul className="items stations">
                {activeLine.stations.map((station) => (
                  <li key={station}>
                    <span>{station}</span>
                    <button type="button" className="danger" onClick={() => removeStation(station)}>Remove</button>
                  </li>
                ))}
              </ul>
            )}

            <div className="actions">
              <button type="button" className="primary" onClick={() => mapData && void preview(mapData)}>Preview map</button>
              <button type="button" className="secondary" onClick={downloadJson}>Download JSON</button>
              <button type="button" className="secondary" onClick={saveProgress}>Save progress</button>
              <button type="button" className="secondary" onClick={restoreProgress}>Continue saved progress</button>
              <button type="button" className="secondary wide" onClick={() => {
                localStorage.removeItem(progressKey);
                setRegionName('');
                setActiveLineIndex(0);
                setDirection('');
                setStationBatch('');
                setMapData(defaultNewMap());
                setSvg('');
                setStatus('New map reset');
              }}>Reset new map</button>
            </div>
          </div>
        ) : (
          <div>
            {mapData && (
              <>
                <label htmlFor="presetLine">Line</label>
                <select id="presetLine" value={mapData.lines[activeLineIndex]?.id ?? ''}
                  onChange={(event) => {
                    const index = mapData.lines.findIndex((line) => line.id === event.target.value);
                    setActiveLineIndex(index);
                    setSelectedStation(mapData.lines[index]?.stations[0] ?? '');
                  }}>
                  {mapData.lines.map((line) => <option key={line.id} value={line.id}>{line.name}</option>)}
                </select>
                <label htmlFor="presetStation">Station</label>
                <select id="presetStation" value={selectedStation}
                  onChange={(event) => setSelectedStation(event.target.value)}>
                  {activeLine?.stations.map((station) => <option key={station} value={station}>{station}</option>)}
                </select>
                <label htmlFor="labelAngle">Station name position</label>
                <input id="labelAngle" type="number" value={labelAngle}
                  onChange={(event) => setLabelAngle(event.target.value)}
                  placeholder="Automatic (degrees)" />
                <div className="actions">
                  <button type="button" className="primary" onClick={() => {
                    if (!mapData) return;
                    const next = clone(mapData);
                    const angle = labelAngle.trim() === '' ? null : Number(labelAngle);
                    next.stationLabelAngles ??= {};
                    if (angle !== null && Number.isFinite(angle)) {
                      next.stationLabelAngles[selectedStation] = angle;
                    } else {
                      delete next.stationLabelAngles[selectedStation];
                    }
                    setMapData(next);
                    void preview(next);
                  }}>Apply & preview</button>
                  <button type="button" className="secondary" onClick={() => void loadPreset(network)}>Reset network</button>
                  <button type="button" className="secondary wide" onClick={downloadPreset}>Download JSON</button>
                </div>
              </>
            )}
          </div>
        )}
        <div className="status" aria-live="polite">{status}</div>
      </aside>
      <section className="preview" aria-label="Map preview">
        <div ref={previewRef} dangerouslySetInnerHTML={{ __html: svg }} />
      </section>
    </main>
  );
};

export default App;
