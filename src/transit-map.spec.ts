import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { generateTransitMapSvg, type TransitMapData } from "./transit-map.js";

const readPreset = (filename: string): TransitMapData => {
  return JSON.parse(
    readFileSync(join(process.cwd(), "data", filename), "utf8"),
  ) as TransitMapData;
};

const sampleData = (): TransitMapData => {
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
    },
    stationChineseNames: { Central: "中央" },
    lines: [
      {
        id: "red",
        name: "Red line",
        color: "#d61a21",
        stations: ["West", "Central", "East"],
      },
      {
        id: "blue",
        name: "Blue line",
        color: "#0095d9",
        stations: ["Central", "Airport"],
        parallelWith: {
          station: "Central",
          targetLineId: "red",
          offsetDir: { dx: -1, dy: 0 },
        },
      },
    ],
  };
};

describe("generateTransitMapSvg", () => {
  it("renders lines, translated labels, and a parallel interchange without mutating input", () => {
    const data = sampleData();
    const original = structuredClone(data);
    const svg = generateTransitMapSvg(data);

    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('data-position-x="');
    expect(svg).toContain(
      'data-line-id="red" data-from="West" data-to="Central"',
    );
    expect(svg).toContain('<rect data-station="Central"');
    expect(svg).toContain("中央");
    expect(svg).not.toContain("undefined");
    expect(svg).toMatch(
      /<text data-station="[^"]+"[^>]*pointer-events="none"[^>]*style="user-select:none;-webkit-user-select:none"/,
    );
    expect(data).toEqual(original);
    expect(generateTransitMapSvg(data)).toBe(svg);
  });

  it("renders stations at explicit x/y positions", () => {
    const data = sampleData();
    data.config!.showGrid = false;
    data.config!.snapToHalfGrid = false;
    data.stationPositions = {
      Central: { x: 420, y: 260 },
    };

    const svg = generateTransitMapSvg(data);

    expect(svg).not.toContain('<pattern id="hint-grid"');
    expect(svg).not.toContain('fill="url(#hint-grid)"');
    expect(svg).toContain('<rect data-station="Central"');
    expect(svg).toContain('x="420" y="284"');
    expect(svg).toContain('data-from="Central"');
    expect(svg).toContain('d="M ');
  });

  it("clips the viewBox while preserving explicit station positions", () => {
    const data = sampleData();
    data.stationPositions = {
      Central: { x: 420, y: 260 },
      West: { x: 50, y: 180 },
    };

    const svg = generateTransitMapSvg(data);

    expect(svg).toContain('data-station="Central"');
    expect(svg).toContain('<circle data-station="West"');
    expect(svg).toContain('cx="50" cy="180"');
    expect(svg).toMatch(
      /<rect x="-?\d+(?:\.\d+)?" y="-?\d+(?:\.\d+)?" width="\d+(?:\.\d+)?" height="\d+(?:\.\d+)?" fill="url\(#hint-grid\)" \/>/,
    );
  });

  it("expands the viewBox around stations moved outside the positive bounds", () => {
    const data = sampleData();
    data.stationPositions = {
      Central: { x: -85, y: -80 },
      West: { x: 1700, y: 1200 },
    };

    const svg = generateTransitMapSvg(data);

    expect(svg).toMatch(
      /viewBox="-175 -170 1965 1460"/,
    );
    expect(svg).toContain('data-position-x="-85" data-position-y="-80"');
    expect(svg).toContain('cx="1700" cy="1200"');
  });

  it("aligns legends with the leftmost and rightmost dragged stations", () => {
    const leftAligned = sampleData();
    leftAligned.config!.legend = "bottom-left";
    leftAligned.stationPositions = {
      West: { x: 300, y: 260 },
      Central: { x: 500, y: 260 },
      East: { x: 700, y: 260 },
      Airport: { x: 400, y: 260 },
    };
    const leftSvg = generateTransitMapSvg(leftAligned);
    expect(leftSvg).toContain('viewBox="210 170 580 180"');
    expect(leftSvg).toContain('<g id="legend" transform="translate(300,');

    const rightAligned = sampleData();
    rightAligned.config!.legend = "bottom-right";
    rightAligned.stationPositions = {
      West: { x: 300, y: 260 },
      Central: { x: 500, y: 260 },
      East: { x: 700, y: 260 },
      Airport: { x: 400, y: 260 },
    };
    expect(generateTransitMapSvg(rightAligned)).toContain(
      '<g id="legend" transform="translate(480,',
    );
  });

  it("rotates crowded horizontal station labels when needed", () => {
    const data = sampleData();
    data.stationPositions = {
      West: { x: 300, y: 260 },
      Central: { x: 320, y: 260 },
      East: { x: 340, y: 260 },
    };
    const svg = generateTransitMapSvg(data);
    expect(svg).toMatch(/transform="rotate\([+-]?45 /);
  });

  it("uses a configured station label angle", () => {
    const data = sampleData();
    data.stationPositions = {
      Central: { x: 420, y: 260, labelAngle: -45 },
      West: { x: 300, y: 260, labelAngle: 45 },
      East: { x: 540, y: 260, labelAngle: 90 },
      Airport: { x: 600, y: 260, labelAngle: 0 },
    };

    const svg = generateTransitMapSvg(data);
    expect(svg).toMatch(
      /<text data-station="Central"[^>]*transform="rotate\(-45 /,
    );
    expect(svg).toMatch(
      /<text data-station="West"[^>]*transform="rotate\(45 /,
    );
    expect(svg).toMatch(
      /<text data-station="East"[^>]*transform="rotate\(90 /,
    );
    expect(svg).toMatch(
      /<text data-station="Airport"[^>]*transform="rotate\(0 /,
    );
  });

  it("escapes names and can hide labels", () => {
    const data = sampleData();
    data.lines[0].stations[0] = "West & <North>";
    data.config!.showLabels = false;
    const svg = generateTransitMapSvg(data);
    expect(svg).toContain("West &amp; &lt;North&gt;");
    expect(svg).not.toContain('<g id="labels"');
  });

  it("rejects invalid colors, directions, and parallel station references", () => {
    const data = sampleData();
    data.lines[0].color = '" onload="alert(1)';
    expect(() => generateTransitMapSvg(data)).toThrow("hexadecimal color");
    data.lines[0].color = "#fff";
    data.lines[0].hints = { West: { dx: 0, dy: 0 } };
    expect(() => generateTransitMapSvg(data)).toThrow("octilinear");
    delete data.lines[0].hints;
    data.lines[1].parallelWith!.station = "Missing";
    expect(() => generateTransitMapSvg(data)).toThrow(
      "Invalid parallel station",
    );
  });

  it("places disconnected lines without overlapping their first stations", () => {
    const data = sampleData();
    data.lines[1].stations = ["North", "South"];
    delete data.lines[1].parallelWith;
    const svg = generateTransitMapSvg(data);
    const first = svg.match(
      /data-station="West"[^>]*cx="([^"]+)" cy="([^"]+)"/,
    );
    const second = svg.match(
      /data-station="North"[^>]*cx="([^"]+)" cy="([^"]+)"/,
    );
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(first?.slice(1)).not.toEqual(second?.slice(1));
  });

  it("supports optional config, compass directions, branches, shared corridors, and interchanges", () => {
    const svg = generateTransitMapSvg({
      interchanges: [{ stations: ["Central", "Harbour"] }],
      lines: [
        {
          id: "main",
          name: "Main Line",
          color: "#d61a21",
          direction: "E",
          hints: {
            Central: { dir: "NE", steps: 2 },
          },
          stations: ["West", "Central", "East"],
          branches: [
            {
              from: "Central",
              direction: "S",
              stations: ["South"],
            },
          ],
        },
        {
          id: "express",
          name: "Express Line",
          color: "#0075c2",
          stations: ["West", "Central", "Harbour"],
        },
      ],
    });

    expect(svg).toContain('<rect data-station="West"');
    expect(svg).toContain('<rect data-station="Central"');
    expect(svg).toContain('data-line-id="main-branch-1"');
    expect(svg).toContain('<g id="interchange-links">');
    // Only 2 top-level lines in the legend (branch does not duplicate)
    expect(
      svg.match(/<g id="legend"[\s\S]*?<\/g>/)?.[0].match(/<line /g)?.length,
    ).toBe(2);
  });

  it("keeps the first line straight while stacking later shared corridor lines", () => {
    const svg = generateTransitMapSvg({
      config: { parallelOffset: 20 },
      stationPositions: {
        A: { x: 100, y: 100 },
        B: { x: 200, y: 100 },
        C: { x: 300, y: 100 },
        D: { x: 400, y: 100 },
        E: { x: 200, y: 200 },
        F: { x: 300, y: 200 },
      },
      lines: [
        {
          id: "main",
          name: "Main",
          color: "#0075c2",
          stations: ["A", "B", "C", "D"],
        },
        {
          id: "parallel",
          name: "Parallel",
          color: "#7d499d",
          stations: ["E", "B", "C", "F"],
        },
      ],
    });

    expect(svg).toMatch(
      /d="M 200 100 L 300 100"[^>]*data-line-id="main" data-from="B" data-to="C"/,
    );
    expect(svg).toMatch(
      /d="M 224 120 L 276 120[^"]*"[^>]*data-line-id="parallel" data-from="B" data-to="C"/,
    );
  });

  it("keeps a configured corridor base line straight regardless of declaration order", () => {
    const svg = generateTransitMapSvg({
      config: {
        parallelOffset: 20,
        corridorBaseLineIds: ["red"],
      },
      stationPositions: {
        A: { x: 100, y: 100 },
        B: { x: 200, y: 100 },
        C: { x: 200, y: 200 },
        D: { x: 300, y: 100 },
        E: { x: 300, y: 200 },
      },
      lines: [
        {
          id: "green",
          name: "Green",
          color: "#00ab4e",
          stations: ["A", "B", "C", "E"],
        },
        {
          id: "red",
          name: "Red",
          color: "#e2231a",
          stations: ["D", "B", "C"],
        },
      ],
    });

    expect(svg).toMatch(
      /d="M 200 124 L 200 200"[^>]*data-line-id="red" data-from="B" data-to="C"/,
    );
    expect(svg).toMatch(
      /d="M 180 124 L 180 176[^"]*"[^>]*data-line-id="green" data-from="B" data-to="C"/,
    );
  });

  it("preserves straight Tsuen Wan, Kwun Tong, and Tseung Kwan O sections", () => {
    const svg = generateTransitMapSvg(
      readPreset("HK MTR.json"),
    );

    expect(svg).toContain(
      'd="M 90 610 L 175 610" stroke="#e2231a"',
    );
    expect(svg).toContain(
      'd="M 1171 1064 L 1110 1064" stroke="#7d499d"',
    );
    expect(svg).toContain(
      'd="M 727.5 674 L 727.5 730" stroke="#e2231a"',
    );
    expect(svg).toContain(
      'd="M 741.5 672.1 L 741.5 730" stroke="#00ab4e"',
    );
    expect(svg).toMatch(
      /<g id="legend" transform="translate\([^,]+, 170\)"/,
    );
  });

  it("avoids overlapping station labels with NE lines and renders Ottawa O-Train cleanly", () => {
    const neSvg = generateTransitMapSvg({
      lines: [
        {
          id: "diag",
          name: "Diagonal",
          color: "#0075c2",
          direction: "NE",
          stations: ["Start", "Mid", "End"],
        },
      ],
    });
    expect(neSvg).toMatch(
      /<text data-station="Start"[^>]*text-anchor="middle"/,
    );
    expect(neSvg).toMatch(/<text data-station="Mid"[^>]*text-anchor="middle"/);

    const ottawaSvg = generateTransitMapSvg(
      readPreset("Ottawa O-Train.json"),
    );
    expect(ottawaSvg).toContain('data-station="Bayview"');
    expect(ottawaSvg).toContain('data-station="South Keys"');

    const ttcSvg = generateTransitMapSvg(
      readPreset("Toronto Subways.json"),
    );
    expect(ttcSvg).toContain('data-station="Vaughan Metropolitan Centre"');
    expect(ttcSvg).toContain('data-station="Kennedy"');
    expect(ttcSvg).toContain('data-line-id="line-5"');
    expect(ttcSvg).toContain(
      'd="M 1764 1082 L 1764 1020" stroke="#f7d600"',
    );
    expect(ttcSvg).toContain(
      'd="M 1722 1082 L 1764 1082" stroke="#009c4e"',
    );
    expect(ttcSvg).toContain(
      'd="M 1702 772 L 1764 772" stroke="#f99f1b"',
    );
    expect(ttcSvg).toContain('font-size="13"');
  });
});
