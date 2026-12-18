import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { App } from "supertest/types.js";
import { AppModule } from "./../src/app.module.js";

describe("AppController (e2e)", () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it("redirects / to the map selection page", () => {
    return request(app.getHttpServer())
      .get("/")
      .expect("Location", "/maps")
      .expect(302);
  });

  it("lets users select Ottawa and returns its generated SVG", async () => {
    const page = await request(app.getHttpServer())
      .get("/maps")
      .expect("Content-Type", /text\/html/)
      .expect(200);
    expect(page.text).toContain('<option value="ottawa" selected>');
    expect(page.text).toContain('action="/maps/svg"');

    const response = await request(app.getHttpServer())
      .get("/maps/svg?network=ottawa")
      .expect("Content-Type", /image\/svg\+xml/)
      .expect(200);
    const svg =
      response.text ??
      Buffer.from(response.body as Uint8Array).toString("utf8");
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('data-station="South Keys"');
    expect(svg).toContain('data-line-id="line-4"');
  });

  it("lets users select Toronto TTC and returns its generated SVG", async () => {
    const page = await request(app.getHttpServer())
      .get("/maps")
      .expect("Content-Type", /text\/html/)
      .expect(200);
    expect(page.text).toContain(
      '<option value="toronto-ttc">Toronto TTC</option>',
    );

    const response = await request(app.getHttpServer())
      .get("/maps/svg?network=toronto-ttc")
      .expect("Content-Type", /image\/svg\+xml/)
      .expect(200);
    const svg =
      response.text ??
      Buffer.from(response.body as Uint8Array).toString("utf8");
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('data-station="Kennedy"');
    expect(svg).toContain('data-line-id="line-6"');
  });

  it("provides preset map data and editor controls", async () => {
    const page = await request(app.getHttpServer())
      .get("/maps")
      .expect("Content-Type", /text\/html/)
      .expect(200);
    expect(page.text).toContain("Transit map editor");
    expect(page.text).toContain('id="direction"');
    expect(page.text).toContain('id="steps"');
    expect(page.text).toContain('id="jsonFile"');
    expect(page.text).toContain('id="download"');
    expect(page.text).toContain("Custom JSON");
    expect(page.text).toContain("enableDirectDragging");
    expect(page.text).toContain("pointerdown");
    expect(page.text).not.toContain("Show grid hint");
    expect(page.text).not.toContain("Snap to 50% grid");
    expect(page.text).toContain("station.addEventListener('pointermove', onMove)");
    expect(page.text).toContain("if (!moved) selectStation(stationName)");
    expect(page.text).toContain("station-drag-overlay");
    expect(page.text).toContain("stroke-dasharray', '8 7'");
    expect(page.text).toContain("const positionX = Number(element.getAttribute('data-position-x'));");
    expect(page.text).toContain("mapData.config.showGrid = true");
    expect(page.text).toContain("mapData.config.snapToHalfGrid = true");
    expect(page.text).toContain("updateDragOverlay(dragOverlay, unsnapped.x, unsnapped.y)");
    expect(page.text).toContain("const snapped = snapToGrid(");
    expect(page.text).not.toContain("dragRenderTimer");
    expect(page.text).toContain("selectStation");
    expect(page.text).toContain("event.key !== 'Enter'");

    await request(app.getHttpServer())
      .get("/maps/data?network=toronto-ttc")
      .expect("Content-Type", /application\/json/)
      .expect(200)
      .expect(({ body }) => {
        expect(body.lines).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ id: "line-1" }),
            expect.objectContaining({ id: "line-6" }),
          ]),
        );
      });
  });

  it("defaults to Ottawa and rejects an unknown network", async () => {
    await request(app.getHttpServer()).get("/maps/svg").expect(200);
    await request(app.getHttpServer())
      .get("/maps/svg?network=unknown")
      .expect("Content-Type", /application\/json/)
      .expect(404);
  });

  it("renders and validates custom JSON transit map data", async () => {
    const customMap = {
      lines: [
        {
          id: "custom-line",
          name: "Custom Line",
          color: "#123456",
          stations: ["Alpha", "Beta"],
        },
      ],
    };

    const validResponse = await request(app.getHttpServer())
      .post("/maps/svg")
      .send(customMap)
      .expect("Content-Type", /image\/svg\+xml/)
      .expect(200);
    const svg =
      validResponse.text ??
      Buffer.from(validResponse.body as Uint8Array).toString("utf8");
    expect(svg).toContain('data-station="Alpha"');
    expect(svg).toContain('data-station="Beta"');

    await request(app.getHttpServer())
      .post("/maps/svg")
      .send({ lines: [] })
      .expect("Content-Type", /application\/json/)
      .expect(400);
  });

  it("lets users select Hong Kong MTR and returns its generated SVG", async () => {
    const page = await request(app.getHttpServer()).get("/maps").expect(200);
    expect(page.text).toContain(
      '<option value="hk-mtr">Hong Kong MTR</option>',
    );

    const response = await request(app.getHttpServer())
      .get("/maps/svg?network=hk-mtr")
      .expect("Content-Type", /image\/svg\+xml/)
      .expect(200);
    const svg =
      response.text ??
      Buffer.from(response.body as Uint8Array).toString("utf8");
    expect(svg).toContain('data-line-id="eal"');
    expect(svg).toContain('data-station="Lok Ma Chau"');
    expect(svg).toContain('data-station="LOHAS Park"');
    expect(svg).toContain("金鐘");
    expect(svg).not.toContain('data-line-id="ael"');
  });

  afterEach(async () => {
    await app.close();
  });
});
