# Transit Map Editor

A TypeScript/Node.js application for generating and editing transit-map SVGs.
It includes Ottawa O-Train, Hong Kong MTR, and Toronto TTC presets, as well as
support for custom JSON map data.

## Generate a transit map

`generateTransitMapSvg` in `src/transit-map.ts` returns an SVG string without
starting a server or writing a file:

```ts
import { generateTransitMapSvg } from './transit-map.js';

const svg = generateTransitMapSvg({
  lines: [{
    id: 'red',
    name: 'Red line',
    color: '#d61a21',
    stations: ['West', 'Central'],
  }],
  stationChineseNames: { Central: '中央' },
  config: {
    gridSizeX: 85,
    gridSizeY: 80,
    lineWidth: 10,
    cornerRadius: 24,
    stationRadius: 6,
    parallelOffset: 14,
    padding: 90,
    showLabels: true,
  },
});
```

Colours must be hexadecimal. Lines that share a station name share an
interchange. The grid layout is heuristic and may need direction hints for
complex networks.

When routes share consecutive stations, the first declared route remains on the
original station geometry and later routes are drawn in parallel lanes using
`parallelOffset`. Set `config.corridorBaseLineIds` to keep a specific route
straight instead of relying on declaration order.

Each station can have a fixed label angle in `stationPositions` using
`labelAngle: 0`, `labelAngle: 45`, `labelAngle: 90`, or another finite degree
value. `stationLabelAngles` is also accepted as a station-name-to-angle mapping.

To print the built-in sample SVG:

```bash
npm run build
node dist/transit-map.js
```

Save it to a file with:

```bash
node dist/transit-map.js > transit-map.svg
```

## Run the web application

Install dependencies and start the server:

```bash
npm install
npm run start
```

Open `http://localhost:3000/` to use the editor.

Select **Create or continue a map** to build or resume a one-line transit map.
Enter the city or region, line name, and color, then add at least two stations.
Progress is saved automatically in the browser and can be explicitly restored.
You can also upload an existing JSON file in this mode to continue editing its
first line while preserving the rest of the uploaded map data.
Use **Add another line** after completing the active line to create an additional
line. Existing lines remain available in the line list for editing or removal.
Station names can be entered as comma-separated or newline-separated values.
The direction selector applies to the batch and remains selected for subsequent
additions until it is changed. New stations are always placed one grid apart.
Automatic direction continues the direction inferred from the existing station
positions.

- Ottawa O-Train preset: `GET /maps/svg?network=ottawa`
- Hong Kong MTR preset: `GET /maps/svg?network=hk-mtr`
- Toronto TTC preset: `GET /maps/svg?network=toronto-ttc`
- Preset JSON: `GET /maps/data?network=<network>`
- Custom JSON: `POST /maps/svg`

The preset networks are illustrative and are not live network feeds.

## Development

The editor UI is built with React and Vite. Production builds compile the React
app into `public/`, and NestJS serves both the React entry page and `/maps/*`
API routes.

```bash
npm run dev:web      # starts NestJS and React together
npm run start:dev   # development server with file watching
npm run start:prod  # production server
npm run build       # compile the application
npm run test        # unit tests
npm run test:e2e    # end-to-end tests
npm run test:cov    # test coverage
```

## License

MIT. See [LICENSE](LICENSE).
