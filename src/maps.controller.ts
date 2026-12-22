import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import type { Response } from "express";
import {
  generateTransitMapSvg,
  placeInsertedStations,
  type TransitMapData,
} from "./transit-map.js";

@Controller("maps")
export class MapsController {
  private readonly dataDirectory = join(process.cwd(), "data");

  constructor() {
    mkdirSync(this.dataDirectory, { recursive: true });
  }

  private readPreset(network: string): TransitMapData {
    const filename = this.resolveFilename(network);
    try {
      return JSON.parse(readFileSync(join(this.dataDirectory, filename), "utf8")) as TransitMapData;
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        throw new NotFoundException("Unknown transit network");
      }
      throw error;
    }
  }

  private getTransitMapData(network: string): TransitMapData {
    return this.readPreset(network);
  }

  private resolveFilename(network: string): string {
    if (!/^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(network)) {
      throw new NotFoundException("Unknown transit network");
    }
    return `${network}.json`;
  }

  private formatNetworkLabel(name: string): string {
    return name;
  }

  @Get()
  selectionPage(@Res() response: Response): void {
    response.sendFile(join(process.cwd(), "public", "index.html"));
  }

  @Get("data")
  @Header("Content-Type", "application/json; charset=utf-8")
  getMapData(@Query("network") network = "ottawa"): TransitMapData {
    return this.getTransitMapData(network);
  }

  @Get("networks")
  @Header("Content-Type", "application/json; charset=utf-8")
  getNetworks(): Array<{ name: string; label: string }> {
    return readdirSync(this.dataDirectory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map((entry) => basename(entry.name, ".json"))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => {
        return { name, label: this.formatNetworkLabel(name) };
      });
  }

  @Post("data")
  @HttpCode(200)
  @Header("Content-Type", "application/json; charset=utf-8")
  saveMapData(
    @Query("name") name: string,
    @Query("overwrite") overwrite = "true",
    @Body() data: TransitMapData,
  ): { name: string; label: string } {
    if (!name) throw new BadRequestException("A map file name is required");
    const transitName = name.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(transitName)) {
      throw new BadRequestException("A valid map file name is required");
    }
    const filename = join(this.dataDirectory, `${transitName}.json`);
    if (overwrite !== "true" && existsSync(filename)) {
      throw new ConflictException(`A map named "${transitName}" already exists`);
    }
    try {
      generateTransitMapSvg(data);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : "Invalid transit map data",
      );
    }
    writeFileSync(filename, JSON.stringify(data, null, 2), "utf8");
    return { name: transitName, label: transitName };
  }

  @Delete("data")
  @HttpCode(200)
  deleteMapData(@Query("name") name: string): { name: string } {
    if (!name) throw new BadRequestException("A map file name is required");
    const transitName = name.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(transitName)) {
      throw new BadRequestException("A valid map file name is required");
    }
    const filename = join(this.dataDirectory, `${transitName}.json`);
    if (!existsSync(filename)) {
      throw new NotFoundException(`Map "${transitName}" was not found`);
    }
    unlinkSync(filename);
    return { name: transitName };
  }

  @Post("place-stations")
  @HttpCode(200)
  @Header("Content-Type", "application/json; charset=utf-8")
  placeStations(
    @Body() body: {
      data: TransitMapData;
      lineId: string;
      anchor: string;
      names: string[];
      after: boolean;
    },
  ): TransitMapData {
    if (!body?.data || !body.lineId || !body.anchor || !Array.isArray(body.names)) {
      throw new BadRequestException("Invalid station insertion request");
    }
    placeInsertedStations(
      body.data,
      body.lineId,
      body.anchor,
      body.names,
      body.after,
    );
    return body.data;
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
