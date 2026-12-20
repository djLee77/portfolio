import { dayEnd, dayStart } from './workerSelectionModel';

export interface Box { x: number; y: number; width: number; height: number }

export interface WorkerSceneLayout {
  width: number;
  height: number;
  /** 좁은 화면용 배치: 작업 카드는 위아래로 쌓고, 상태는 시간축 위에 적는다. */
  mobile: boolean;
  jobCards: Box[];
  /** 시간축이 그려지는 가로 범위 */
  trackX: number;
  trackWidth: number;
  /** 시각 눈금 글자의 기준선 */
  axisY: number;
  rowTop: number;
  rowHeight: number;
  /** 행 위쪽에서 시간축 막대까지의 거리와 막대 높이 */
  trackOffset: number;
  trackHeight: number;
  /** 행 오른쪽 상태 칸의 시작 위치. 좁은 화면에는 이 칸이 없다. */
  statusX: number | null;
  /** 아래쪽 구간 목록 영역 */
  readoutY: number;
  chipWidth: number;
  chipsPerRow: number;
}

/** 구간 목록에서 칸 사이의 간격 */
export const chipGap = 6;
/** 한 작업자의 구간 목록에 들어갈 수 있는 최대 칸 수(기존 작업 1 + Sub 조각 2) */
const maxChips = 3;

export function createWorkerSceneLayout(containerWidth: number, workerCount: number, jobCount: number): WorkerSceneLayout {
  const width = Math.max(260, Math.round(containerWidth));
  const mobile = width < 620;
  const labelWidth = mobile ? 76 : 150;
  const statusWidth = mobile ? 0 : 148;
  const trackX = labelWidth + (mobile ? 4 : 10);
  // 좁은 화면에서는 마지막 시각 눈금이 장면 밖으로 나가지 않을 만큼만 오른쪽을 비운다.
  const statusGap = 18;
  const trackWidth = width - trackX - (mobile ? 8 : statusWidth + statusGap);
  const cardHeight = 52;
  const cardGap = mobile ? 8 : 12;
  const cardWidth = mobile ? width : (width - cardGap * (jobCount - 1)) / jobCount;
  const jobCards = Array.from({ length: jobCount }, (_, index) => mobile
    ? { x: 0, y: index * (cardHeight + cardGap), width: cardWidth, height: cardHeight }
    : { x: index * (cardWidth + cardGap), y: 0, width: cardWidth, height: cardHeight });
  const cardsBottom = mobile ? jobCount * (cardHeight + cardGap) - cardGap : cardHeight;
  const axisY = cardsBottom + 30;
  const rowTop = axisY + 10;
  const rowHeight = mobile ? 60 : 54;
  const chipWidth = 88;
  const chipsPerRow = Math.max(1, Math.floor((width + chipGap) / (chipWidth + chipGap)));
  const readoutY = rowTop + workerCount * rowHeight + 10;
  return {
    width, mobile, jobCards, trackX, trackWidth, axisY, rowTop, rowHeight,
    trackOffset: mobile ? 22 : 12,
    trackHeight: 30,
    statusX: mobile ? null : trackX + trackWidth + statusGap,
    readoutY,
    chipWidth,
    chipsPerRow,
    // 칸이 한 줄에 다 못 들어가면 줄을 늘린다.
    height: readoutY + 24 + Math.ceil(maxChips / chipsPerRow) * 28 + 4,
  };
}

/** 시각(시 단위)을 장면의 가로 좌표로 바꾼다. */
export function hourToX(layout: WorkerSceneLayout, hour: number): number {
  return layout.trackX + ((hour - dayStart) / (dayEnd - dayStart)) * layout.trackWidth;
}

export function rowY(layout: WorkerSceneLayout, index: number): number {
  return layout.rowTop + index * layout.rowHeight;
}
