# Transit Map Editor

A TypeScript/Node.js editor for creating, editing, and exporting transit maps.
It includes Ottawa O-Train, Hong Kong MTR, Toronto Subways, and saved custom-map
presets.

![Transit Map Editor showing the Ottawa O-Train map](screen-ottawa.jpg)

Demo: https://hkwkchan.github.io/transit-map-editor/

## Features

- Create a new map or continue editing an uploaded JSON map
- Choose a transit map name and prevent accidental replacement of existing maps
- Add, rename, move, and remove stations
- Add adjacent stations or branches
- Add, rename, recolor, and remove lines
- Disconnect routes with a confirmation that identifies the next station
- Delete entire transit maps with confirmation
- Preview and download SVG or JSON
- Use predefined Tailwind 600-tone colors or a custom color picker
- Drag stations and the legend on the map
- Preserve Chinese station labels and station label angles

## Run the web application

Install dependencies and start the complete development environment:

```bash
npm install
npm run dev:web
```

Open `http://localhost:3000/`.

For a production build:

```bash
npm run build
npm run start:prod
```

The default React build uses the Node.js/NestJS endpoints for preset loading and
server-side map persistence. SVG previews and downloads are generated in the
browser with the same generator used by the Node.js API.

## Build a static frontend

Build the standalone browser application:

```bash
npm run build:static
```

Deploy the contents of `dist-static/` to any static host. The bundled presets,
React editor, and SVG generator do not require a Node.js server at runtime.
Static mode supports uploading and editing JSON, creating maps, and downloading
JSON or SVG. Because a static host cannot update files in `data/`, the
server-backed Save and Delete controls are intentionally hidden in this mode.

The existing `npm run build` command remains unchanged and still produces the
NestJS application plus its Node-hosted React frontend.

## Create and edit maps

Select **Create new map** to start from a two-station route. Enter a transit name
before saving. Saved maps appear in the transit map selector. Saving an existing
map updates that file; saving a newly named map is rejected if the filename
already exists.

Use **Upload JSON** to continue editing a map from a local JSON file, including
while another preset is selected. Use **Add line** to add another route. Use the
station, route, and line popovers to rename stations, add nearby stations or
branches, change line settings, disconnect routes, or remove stations and lines.

Use **Delete** in the top navigation to remove the active transit map. The action
requires confirmation and is available only with the Node.js application.

## License

MIT. See [LICENSE](LICENSE).
