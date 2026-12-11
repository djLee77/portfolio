import { finishedAt, processes, visitsFor } from './materialCheckModel';
import type { DemoWorkpiece } from './materialCheckModel';

export interface Point { x: number; y: number }
export interface MaterialColumn { x: number; y: number; width: number; grid: boolean }
export interface SceneLayout {
  width: number;
  height: number;
  mobile: boolean;
  plantBottom: number;
  machines: Point[][];
  entries: Point[];
  exits: Point[];
  columns: MaterialColumn[];
}

export const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const ease = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
export const lerp = (from: number, to: number, progress: number) => from + (to - from) * progress;

export function createSceneLayout(containerWidth: number): SceneLayout {
  const width = Math.max(240, Math.round(containerWidth));
  const mobile = width < 620;
  const plantBottom = mobile ? 506 : 362;
  const machines = processes.map((_, index) => [0, 1].map(lane => mobile
    ? { x: width * (lane === 0 ? 0.3 : 0.73), y: 170 + index * 120 }
    : { x: width * (0.2 + index * 0.29), y: 170 + lane * 130 }));
  const entries = [0, 1].map(lane => mobile ? { x: machines[0][lane].x, y: 110 } : { x: 22, y: machines[0][lane].y });
  const exits = [0, 1].map(lane => mobile ? { x: machines[2][lane].x, y: 480 } : { x: width - 22, y: machines[2][lane].y });
  const columnWidth = mobile ? width - 8 : (width - 40) / 3;
  const columns = [0, 1, 2].map(index => ({
    x: mobile ? 4 : 8 + index * (columnWidth + 12),
    y: mobile ? 522 + index * 262 : 382,
    width: columnWidth,
    grid: mobile,
  }));
  return { width, mobile, plantBottom, machines, entries, exits, columns, height: columns.at(-1)!.y + (mobile ? 252 : 376) };
}

export function markerPosition(column: MaterialColumn, index: number) {
  return { x: column.x + 10 + (index % 2) * (column.width - 10) / 2, y: column.y + 116 + Math.floor(index / 2) * 39, width: Math.min(96, (column.width - 30) / 2), height: 29 };
}

export function cardPosition(column: MaterialColumn, index: number) {
  return {
    x: column.x + 10 + (column.grid ? (index % 2) * (column.width - 10) / 2 : 0),
    y: column.y + 116 + (column.grid ? Math.floor(index / 2) : index) * 64,
    width: column.grid ? (column.width - 30) / 2 : column.width - 20,
    height: 54,
  };
}

export function positionForJob(job: DemoWorkpiece, time: number, layout: SceneLayout, reducedMotion = false): Point | null {
  if (time < job.releaseAt || time >= finishedAt(job)) return null;
  const route = visitsFor(job);
  const between = (from: Point, to: Point, start: number, end: number): Point => {
    const progress = reducedMotion ? (time < (start + end) / 2 ? 0 : 1) : ease((time - start) / (end - start));
    return { x: lerp(from.x, to.x, progress), y: lerp(from.y, to.y, progress) };
  };
  if (time < route[0].enterAt) return between(layout.entries[job.lane], layout.machines[route[0].processIndex][job.lane], job.releaseAt, route[0].enterAt);
  for (let index = 0; index < route.length; index++) {
    const visit = route[index];
    const station = layout.machines[visit.processIndex][job.lane];
    if (time < visit.exitAt) return station;
    const next = route[index + 1];
    if (next && time < next.enterAt) return between(station, layout.machines[next.processIndex][job.lane], visit.exitAt, next.enterAt);
    if (!next) return between(station, layout.exits[job.lane], visit.exitAt, finishedAt(job));
  }
  return null;
}
