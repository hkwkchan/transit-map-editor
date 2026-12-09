import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Post,
  Query,
} from "@nestjs/common";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateTransitMapSvg, type TransitMapData } from "./transit-map.js";

@Controller("maps")
export class MapsController {
  private readPreset(filename: string): TransitMapData {
    const presetDirectory = dirname(fileURLToPath(import.meta.url));
    const json = readFileSync(join(presetDirectory, filename), "utf8");
    return JSON.parse(json) as TransitMapData;
  }

  private getTransitMapData(network: string): TransitMapData {
    switch (network) {
      case "ottawa":
        return this.readPreset("ottawa-o-train-transit-map.json");
      case "hk-mtr":
        return this.readPreset("hk-mtr-transit-map.json");
      case "toronto-ttc":
        return this.readPreset("toronto-ttc-transit-map.json");
      default:
        throw new NotFoundException("Unknown transit network");
    }
  }

  @Get()
  @Header("Content-Type", "text/html; charset=utf-8")
  selectionPage(): string {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Generate a transit map</title>
  <style>
    :root { color-scheme: light; font-family: Inter, Arial, sans-serif; }
    body { margin: 0; background: #f5f7fa; color: #222; }
    .layout { display: grid; grid-template-columns: 280px minmax(0, 1fr); min-height: 100vh; }
    .panel { background: white; border-right: 1px solid #dfe3e8; padding: 20px; box-sizing: border-box; }
    h1 { font-size: 20px; margin: 0 0 16px; }
    label { display: block; font-size: 13px; font-weight: 700; margin: 14px 0 5px; }
    select, input { width: 100%; box-sizing: border-box; border: 1px solid #bbc3cc; border-radius: 6px; padding: 8px; background: white; }
    .check-row { display: flex; align-items: center; gap: 8px; margin-top: 14px; font-size: 13px; font-weight: 700; }
    .check-row input { width: auto; margin: 0; }
    .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 16px; }
    .actions button { width: 100%; }
    .actions-wide { grid-column: 1 / -1; }
    .file-input { padding: 5px; }
    button { border: 0; border-radius: 6px; padding: 9px 10px; font-weight: 700; cursor: pointer; }
    .primary { background: #1677ff; color: white; }
    .secondary { background: #e9edf2; color: #222; }
    .preview { min-width: 0; min-height: 100vh; overflow: auto; background: white; }
    #svgPreview { width: 100%; min-height: 100vh; }
    #svgPreview svg { display: block; width: 100%; height: auto; min-height: 100vh; }
    [data-station] { cursor: grab; }
    text[data-station] { user-select: none; -webkit-user-select: none; pointer-events: none; cursor: default; }
    [data-station]:active { cursor: grabbing; }
    [data-dragging="true"] { filter: drop-shadow(0 3px 3px rgba(0, 0, 0, 0.28)); }
    [data-selected="true"] { filter: drop-shadow(0 0 4px #1677ff); stroke: #1677ff; }
    .status { min-height: 18px; margin-top: 10px; color: #667085; font-size: 12px; }
  </style>
</head>
<body>
  <form action="/maps/svg" method="get" hidden>
    <input name="network" value="ottawa">
  </form>
  <main class="layout">
    <aside class="panel">
      <h1>Transit map editor</h1>
      <label for="network">Transit network</label>
      <select id="network" name="network">
        <option value="ottawa" selected>Ottawa O-Train</option>
        <option value="hk-mtr">Hong Kong MTR</option>
        <option value="toronto-ttc">Toronto TTC</option>
        <option value="custom">Custom JSON</option>
      </select>

      <label for="jsonFile">Upload transit map JSON</label>
      <input id="jsonFile" class="file-input" type="file" accept=".json,application/json">

      <label for="line">Line</label>
      <select id="line"></select>

      <label for="station">Station</label>
      <select id="station"></select>

      <label for="labelAngle">Station name position</label>
      <input id="labelAngle" type="number" step="1" placeholder="Automatic (degrees)">

      <label for="direction">Direction hint</label>
      <select id="direction">
        <option value="">No hint</option>
        <option value="N">North</option>
        <option value="NE">North-east</option>
        <option value="E">East</option>
        <option value="SE">South-east</option>
        <option value="S">South</option>
        <option value="SW">South-west</option>
        <option value="W">West</option>
        <option value="NW">North-west</option>
      </select>

      <label for="steps">Grid steps</label>
      <input id="steps" type="number" min="1" max="6" value="1">

      <div class="actions">
        <button id="apply" class="primary" type="button">Apply & preview</button>
        <button id="reset" class="secondary" type="button">Reset network</button>
        <button id="download" class="secondary actions-wide" type="button">Download JSON</button>
      </div>
      <div id="status" class="status" aria-live="polite"></div>
    </aside>
    <section class="preview" aria-label="Map preview">
      <div id="svgPreview"></div>
    </section>
  </main>
  <script>
    const networkSelect = document.getElementById('network');
    const lineSelect = document.getElementById('line');
    const stationSelect = document.getElementById('station');
    const labelAngleSelect = document.getElementById('labelAngle');
    const directionSelect = document.getElementById('direction');
    const stepsInput = document.getElementById('steps');
    const jsonFileInput = document.getElementById('jsonFile');
    const downloadButton = document.getElementById('download');
    const preview = document.getElementById('svgPreview');
    const status = document.getElementById('status');
    let mapData = null;
    let originalData = null;
    let previewTimer = null;
    let previewRequest = 0;

    const clone = (value) => JSON.parse(JSON.stringify(value));

    function enableGridAndHalfSnap() {
      if (!mapData) return;
      mapData.config ??= {};
      mapData.config.showGrid = true;
      mapData.config.snapToHalfGrid = true;
    }

    function snapToGrid(x, y) {
      if (!mapData) return { x, y };
      const configuredGridSizeX = Number(mapData.config?.gridSizeX);
      const configuredGridSizeY = Number(mapData.config?.gridSizeY);
      const configuredPadding = Number(mapData.config?.padding);
      const gridSizeX =
        Number.isFinite(configuredGridSizeX) && configuredGridSizeX > 0
          ? configuredGridSizeX
          : 85;
      const gridSizeY =
        Number.isFinite(configuredGridSizeY) && configuredGridSizeY > 0
          ? configuredGridSizeY
          : 80;
      const padding =
        Number.isFinite(configuredPadding) && configuredPadding >= 0
          ? configuredPadding
          : 90;
      const snapUnitX = gridSizeX / 2;
      const snapUnitY = gridSizeY / 2;
      return {
        x: Number((padding + Math.round((x - padding) / snapUnitX) * snapUnitX).toFixed(1)),
        y: Number((padding + Math.round((y - padding) / snapUnitY) * snapUnitY).toFixed(1)),
      };
    }

    async function loadNetwork() {
      const network = networkSelect.value;
      if (network === 'custom') {
        status.textContent = 'Choose a JSON file';
        return;
      }
      status.textContent = 'Loading...';
      const response = await fetch('/maps/data?network=' + encodeURIComponent(network));
      if (!response.ok) throw new Error('Could not load network');
      mapData = await response.json();
      originalData = clone(mapData);
      enableGridAndHalfSnap();
      populateLines();
      await previewMap();
    }

    function populateLines() {
      if (!mapData || !Array.isArray(mapData.lines) || mapData.lines.length === 0) {
        throw new Error('JSON must contain a non-empty lines array');
      }
      lineSelect.innerHTML = '';
      mapData.lines.forEach((line) => {
        const option = document.createElement('option');
        option.value = line.id;
        option.textContent = line.name;
        lineSelect.appendChild(option);
      });
      populateStations();
    }

    function populateStations() {
      const line = mapData.lines.find((item) => item.id === lineSelect.value);
      stationSelect.innerHTML = '';
      if (!line || !Array.isArray(line.stations)) return;
      line.stations.forEach((name) => {
        const option = document.createElement('option');
        option.value = name;
        option.textContent = name;
        stationSelect.appendChild(option);
      });
      loadLabelAngle();
      loadHint();
    }

    function loadLabelAngle() {
      const stationName = stationSelect.value;
      const positionAngle = mapData?.stationPositions?.[stationName]?.labelAngle;
      const sharedAngle = mapData?.stationLabelAngles?.[stationName];
      const angle = positionAngle ?? sharedAngle;
      labelAngleSelect.value = Number.isFinite(angle) ? String(angle) : '';
    }

    function loadHint() {
      const line = mapData.lines.find((item) => item.id === lineSelect.value);
      const hint = line?.hints?.[stationSelect.value];
      if (typeof hint === 'string') {
        directionSelect.value = hint;
        stepsInput.value = '1';
      } else if (hint && typeof hint === 'object') {
        directionSelect.value = hint.dir;
        stepsInput.value = String(hint.steps ?? 1);
      } else {
        directionSelect.value = '';
        stepsInput.value = '1';
      }
    }

    function selectStation(stationName) {
      if (!mapData || !stationName) return;

      let line = mapData.lines.find((item) =>
        item.id === lineSelect.value &&
        Array.isArray(item.stations) &&
        item.stations.includes(stationName)
      );
      if (!line) {
        line = mapData.lines.find((item) =>
          Array.isArray(item.stations) && item.stations.includes(stationName)
        );
      }
      if (!line) return;

      lineSelect.value = line.id;
      populateStations();
      stationSelect.value = stationName;
      loadLabelAngle();
      loadHint();

      preview.querySelectorAll('[data-station]').forEach((element) => {
        element.dataset.selected =
          element.dataset.station === stationName ? 'true' : 'false';
      });
      status.textContent = 'Editing ' + stationName + ' — choose a direction and grid steps';
      directionSelect.focus();
    }

    async function previewMap() {
      enableGridAndHalfSnap();
      const requestId = ++previewRequest;
      status.textContent = 'Generating preview...';
      const response = await fetch('/maps/svg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mapData),
      });
      if (requestId !== previewRequest) return;
      if (!response.ok) {
        status.textContent = 'The map could not be generated';
        return;
      }
      preview.innerHTML = await response.text();
      enableDirectDragging();
      status.textContent = 'Preview updated';
    }

    function svgPoint(svg, event) {
      const point = svg.createSVGPoint();
      point.x = event.clientX;
      point.y = event.clientY;
      return point.matrixTransform(svg.getScreenCTM().inverse());
    }

    function enableDirectDragging() {
      const svg = preview.querySelector('svg');
      if (!svg) return;

      if (preview.dataset.dragEnabled !== 'true') {
        preview.dataset.dragEnabled = 'true';
      }

      const stationCenter = (element, svgElement) => {
        const positionX = Number(element.getAttribute('data-position-x'));
        const positionY = Number(element.getAttribute('data-position-y'));
        if (Number.isFinite(positionX) && Number.isFinite(positionY)) {
          return { x: positionX, y: positionY };
        }
        const cx = Number(element.getAttribute('cx'));
        const cy = Number(element.getAttribute('cy'));
        if (Number.isFinite(cx) && Number.isFinite(cy)) {
          return { x: cx, y: cy };
        }
        const x = Number(element.getAttribute('x'));
        const y = Number(element.getAttribute('y'));
        const width = Number(element.getAttribute('width'));
        const height = Number(element.getAttribute('height'));
        if (Number.isFinite(x) && Number.isFinite(y)) {
          return {
            x: x + (Number.isFinite(width) ? width / 2 : 0),
            y: y + (Number.isFinite(height) ? height / 2 : 0),
          };
        }
        return svgPoint(svgElement, { clientX: 0, clientY: 0 });
      };

      const createDragOverlay = (stationName) => {
        const existing = svg.querySelector('#station-drag-overlay');
        existing?.remove();

        const markerByName = new Map();
        svg.querySelectorAll('[data-station]').forEach((element) => {
          if (element.dataset.station && !markerByName.has(element.dataset.station)) {
            markerByName.set(element.dataset.station, element);
          }
        });

        const neighbors = new Map();
        svg.querySelectorAll('[data-line-id][data-from][data-to]').forEach((edge) => {
          const from = edge.dataset.from;
          const to = edge.dataset.to;
          if (from === stationName || to === stationName) {
            const neighborName = from === stationName ? to : from;
            if (neighborName && !neighbors.has(neighborName)) {
              neighbors.set(neighborName, edge.getAttribute('stroke') || '#1677ff');
            }
          }
        });

        const overlay = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        overlay.id = 'station-drag-overlay';
        overlay.setAttribute('pointer-events', 'none');

        for (const [neighborName, color] of neighbors) {
          const neighborMarker = markerByName.get(neighborName);
          if (!neighborMarker) continue;
          const neighbor = stationCenter(neighborMarker, svg);
          const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          line.dataset.dragNeighbor = neighborName;
          line.dataset.fromX = String(neighbor.x);
          line.dataset.fromY = String(neighbor.y);
          line.setAttribute('x1', String(neighbor.x));
          line.setAttribute('y1', String(neighbor.y));
          line.setAttribute('x2', String(neighbor.x));
          line.setAttribute('y2', String(neighbor.y));
          line.setAttribute('stroke', color);
          line.setAttribute('stroke-width', '4');
          line.setAttribute('stroke-dasharray', '8 7');
          line.setAttribute('stroke-linecap', 'round');
          overlay.appendChild(line);
        }

        const center = stationCenter(
          markerByName.get(stationName) || station,
          svg,
        );
        const ghost = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        ghost.id = 'station-drag-ghost';
        ghost.setAttribute('cx', String(center.x));
        ghost.setAttribute('cy', String(center.y));
        ghost.setAttribute('r', '7');
        ghost.setAttribute('fill', '#ffffff');
        ghost.setAttribute('stroke', '#1677ff');
        ghost.setAttribute('stroke-width', '3');
        ghost.setAttribute('stroke-dasharray', '4 3');
        overlay.appendChild(ghost);
        svg.appendChild(overlay);
        return overlay;
      };

      const updateDragOverlay = (overlay, x, y) => {
        const ghost = overlay.querySelector('#station-drag-ghost');
        ghost?.setAttribute('cx', String(x));
        ghost?.setAttribute('cy', String(y));
        overlay.querySelectorAll('line').forEach((line) => {
          line.setAttribute('x2', String(x));
          line.setAttribute('y2', String(y));
        });
      };

      svg.querySelectorAll('circle[data-station], rect[data-station]').forEach((station) => {
        station.addEventListener('pointerdown', (event) => {
          event.preventDefault();
          station.setPointerCapture?.(event.pointerId);
          const point = svgPoint(svg, event);
          const center = stationCenter(station, svg);
          const offset = { x: point.x - center.x, y: point.y - center.y };
          station.dataset.dragging = 'true';
          const stationName = station.dataset.station;
          let moved = false;
          const dragOverlay = createDragOverlay(stationName);

          const onMove = (moveEvent) => {
            moved = true;
            const next = svgPoint(preview.querySelector('svg') ?? svg, moveEvent);
            const unsnapped = {
              x: Math.max(0, next.x - offset.x),
              y: Math.max(0, next.y - offset.y),
            };
            updateDragOverlay(dragOverlay, unsnapped.x, unsnapped.y);
          };

          const onUp = (upEvent) => {
            station.removeEventListener('pointermove', onMove);
            station.removeEventListener('pointerup', onUp);
            station.removeEventListener('pointercancel', onUp);
            if (station.hasPointerCapture?.(upEvent.pointerId)) {
              station.releasePointerCapture(upEvent.pointerId);
            }
            dragOverlay.remove();
            station.dataset.dragging = 'false';
            if (moved) {
              const next = svgPoint(preview.querySelector('svg') ?? svg, upEvent);
              const snapped = snapToGrid(
                Math.max(0, next.x - offset.x),
                Math.max(0, next.y - offset.y),
              );
              mapData.stationPositions ??= {};
              mapData.stationPositions[stationName] = {
                ...mapData.stationPositions[stationName],
                x: snapped.x,
                y: snapped.y,
              };
            }
            const position = mapData.stationPositions?.[stationName];
            if (position) {
              status.textContent = stationName + ' positioned at (' +
                position.x + ', ' + position.y + ')';
            }
            if (!moved) selectStation(stationName);
            previewMap();
          };

          station.addEventListener('pointermove', onMove);
          station.addEventListener('pointerup', onUp);
          station.addEventListener('pointercancel', onUp);
        });

        station.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          selectStation(station.dataset.station);
        });
      });
    }

    function applyCurrentHint() {
      const line = mapData.lines.find((item) => item.id === lineSelect.value);
      if (!line) return;
      line.hints ??= {};
      const direction = directionSelect.value;
      if (!direction) {
        delete line.hints[stationSelect.value];
      } else {
        const steps = Math.max(1, Math.min(6, Number.parseInt(stepsInput.value, 10) || 1));
        stepsInput.value = String(steps);
        line.hints[stationSelect.value] = steps === 1
          ? direction
          : { dir: direction, steps };
      }
    }

    function applyCurrentLabelAngle() {
      const stationName = stationSelect.value;
      if (!stationName) return;

      mapData.stationLabelAngles ??= {};
      const enteredAngle = labelAngleSelect.value.trim();
      const angle = enteredAngle === ''
        ? null
        : Number(enteredAngle);

      if (angle !== null && Number.isFinite(angle)) {
        mapData.stationLabelAngles[stationName] = angle;
        if (mapData.stationPositions?.[stationName]) {
          mapData.stationPositions[stationName].labelAngle = angle;
        }
      } else {
        delete mapData.stationLabelAngles[stationName];
        if (mapData.stationPositions?.[stationName]) {
          delete mapData.stationPositions[stationName].labelAngle;
        }
        if (Object.keys(mapData.stationLabelAngles).length === 0) {
          delete mapData.stationLabelAngles;
        }
      }
    }

    function queuePreview() {
      applyCurrentHint();
      applyCurrentLabelAngle();
      clearTimeout(previewTimer);
      previewTimer = setTimeout(previewMap, 120);
    }

    document.getElementById('apply').addEventListener('click', () => {
      applyCurrentHint();
      applyCurrentLabelAngle();
      previewMap();
    });

    document.getElementById('reset').addEventListener('click', () => {
      mapData = clone(originalData);
      enableGridAndHalfSnap();
      populateLines();
      previewMap();
      status.textContent = 'Network reset';
    });

    jsonFileInput.addEventListener('change', async () => {
      const file = jsonFileInput.files?.[0];
      if (!file) return;
      if (!file.name.toLowerCase().endsWith('.json') && file.type !== 'application/json') {
        status.textContent = 'Please choose a JSON file';
        jsonFileInput.value = '';
        return;
      }
      try {
        const uploaded = JSON.parse(await file.text());
        if (!uploaded || !Array.isArray(uploaded.lines) || uploaded.lines.length === 0) {
          throw new Error('JSON must contain a non-empty lines array');
        }
        networkSelect.value = 'custom';
        mapData = uploaded;
        originalData = clone(mapData);
        enableGridAndHalfSnap();
        populateLines();
        await previewMap();
        status.textContent = 'Loaded ' + file.name;
      } catch (error) {
        status.textContent = error instanceof SyntaxError
          ? 'Invalid JSON file'
          : error.message;
      } finally {
        jsonFileInput.value = '';
      }
    });

    downloadButton.addEventListener('click', () => {
      if (!mapData) return;
      const json = JSON.stringify(mapData, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = networkSelect.value === 'custom'
        ? 'custom-transit-map.json'
        : networkSelect.value + '-transit-map.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    });

    networkSelect.addEventListener('change', () => loadNetwork().catch((error) => {
      status.textContent = error.message;
    }));
    lineSelect.addEventListener('change', populateStations);
    stationSelect.addEventListener('change', () => {
      loadLabelAngle();
      loadHint();
    });
    directionSelect.addEventListener('change', queuePreview);
    labelAngleSelect.addEventListener('change', queuePreview);
    stepsInput.addEventListener('change', queuePreview);
    loadNetwork().catch((error) => { status.textContent = error.message; });
  </script>
</body>
</html>`;
  }

  @Get("data")
  @Header("Content-Type", "application/json; charset=utf-8")
  getMapData(@Query("network") network = "ottawa"): TransitMapData {
    return this.getTransitMapData(network);
  }

  @Get("svg")
  @Header("Content-Type", "image/svg+xml; charset=utf-8")
  generateSvg(@Query("network") network = "ottawa"): string {
    return generateTransitMapSvg(this.getTransitMapData(network));
  }

  @Post("svg")
  @HttpCode(200)
  @Header("Content-Type", "image/svg+xml; charset=utf-8")
  generateSvgFromJson(@Body() data: TransitMapData): string {
    try {
      return generateTransitMapSvg(data);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : "Invalid transit map data",
      );
    }
  }
}
