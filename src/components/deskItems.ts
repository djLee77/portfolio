// 첫 화면(명함 지갑) 뒤에 깔리는 책상 위의 물건들. 위에서 가까이 내려다본 모습이다.
// 물건은 명함과의 실제 크기 비율에 가깝게 그린다. 그래서 대부분 화면보다 크고, 지갑 둘레로 일부만 들어온다.
// 그림은 DeskScene.tsx에, 자리는 DeskScene.css에 있고, 여기서는 무엇이 얼마나 크게 놓이고 어떻게 움직이는지만 정한다.

export interface DeskItem {
  readonly name: 'keyboard' | 'notes' | 'notebook' | 'pen' | 'cup';
  /** 실제 물건의 너비(mm). 펜은 길이, 컵은 손잡이까지, 메모지는 비어져 나온 아랫장까지 */
  readonly real: number;
  /** 화면에 그리는 너비. 명함의 긴 변을 1로 본다. */
  readonly width: number;
  /** 구간을 다 내리는 동안 밀려나는 거리(px). 물건마다 달라서 깊이가 느껴진다. */
  readonly drift: readonly [x: number, y: number];
  /** 지갑 위아래에 놓이는 배치에서 밀려나는 거리. 자리가 달라지므로 방향도 달라진다. */
  readonly driftEnds?: readonly [x: number, y: number];
  /** 'sides': 지갑 양옆에 자리가 있는 화면에서만 그린다. 'both': 지갑 위아래에만 자리가 남는 화면에서도 그린다. */
  readonly where: 'sides' | 'both';
}

/** 명함의 긴 변(mm) */
export const cardLongSide = 90;
/** 실제 비율에서 이만큼 줄여 그린다. 그대로 그리면 화면에 물건의 모서리밖에 들어오지 않는다. */
export const deskScale = 0.8;
/** 화면이 이 비율보다 좁으면(가로:세로) 지갑 양옆이 아니라 위아래에 자리가 남는다. DeskScene.css가 같은 값을 쓴다. */
export const deskEndsRatio = '5/4';

// 그리는 순서대로 적는다. 뒤에 적은 것이 위에 놓인다(펜은 수첩 위에 있다).
export const deskItems: readonly DeskItem[] = [
  // 지갑 아래에 놓일 때는 옆으로만 움직인다. 아래로 가면 낮은 화면에서 화면 밖으로 나간다.
  { name: 'keyboard', real: 296, width: 2.65, drift: [-26, 34], driftEnds: [-18, 0], where: 'both' },
  // 메모지는 섹션 표시 밑에, 컵은 상단 메뉴 밑에 있어서 위로는 움직이지 않는다.
  { name: 'notes', real: 56, width: 0.5, drift: [-18, 10], driftEnds: [14, 8], where: 'both' },
  { name: 'notebook', real: 148, width: 1.3, drift: [28, 38], where: 'sides' },
  { name: 'pen', real: 140, width: 1.24, drift: [40, 30], where: 'sides' },
  { name: 'cup', real: 81, width: 0.72, drift: [22, 8], where: 'sides' },
];

export interface DeskKey {
  readonly legend: string;
  /** 자판 하나를 1로 본 너비 */
  readonly units: number;
  readonly tone?: 'accent' | 'warm' | 'soft';
}

/** 키보드의 가로 길이(자판 수). 줄마다 이만큼을 채운다. */
export const keyboardUnits = 15;

const keys = (legends: string): DeskKey[] => legends.split(' ').map(legend => ({ legend, units: 1 }));

/** 자판 배열. 숫자열부터 맨 아랫줄까지 다섯 줄인 작은 키보드다. */
export const keyboardRows: readonly (readonly DeskKey[])[] = [
  [{ legend: 'esc', units: 1, tone: 'warm' }, ...keys('1 2 3 4 5 6 7 8 9 0 - ='), { legend: 'delete', units: 2 }],
  [{ legend: 'tab', units: 1.5 }, ...keys('Q W E R T Y U I O P [ ]'), { legend: '\\', units: 1.5 }],
  [{ legend: 'caps', units: 1.75 }, ...keys("A S D F G H J K L ; '"), { legend: 'return', units: 2.25, tone: 'accent' }],
  [{ legend: 'shift', units: 2.25 }, ...keys('Z X C V B N M , . /'), { legend: 'shift', units: 2.75 }],
  [
    { legend: 'ctrl', units: 1.25 },
    { legend: 'alt', units: 1.25 },
    { legend: 'cmd', units: 1.25 },
    { legend: '', units: 6.25 },
    { legend: 'cmd', units: 1.25 },
    { legend: 'alt', units: 1.25 },
    { legend: 'fn', units: 1.25, tone: 'soft' },
    { legend: 'ctrl', units: 1.25 },
  ],
];
