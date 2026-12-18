export type Hint = string | { dir: string; steps?: number };

export interface TransitLine {
  id: string;
  name: string;
  color: string;
  stations: string[];
  hints?: Record<string, Hint>;
}

export interface TransitMapData {
  lines: TransitLine[];
  stationChineseNames?: Record<string, string>;
  stationPositions?: Record<string, { x: number; y: number; labelAngle?: number }>;
  stationLabelAngles?: Record<string, number>;
  interchanges?: Array<{ stations: string[]; style?: 'capsule' | 'connector' }>;
  config?: Record<string, unknown>;
}
