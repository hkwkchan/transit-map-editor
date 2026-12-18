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
  Res,
} from "@nestjs/common";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Response } from "express";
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
  selectionPage(@Res() response: Response): void {
    response.sendFile(join(process.cwd(), "public", "index.html"));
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
