// 첫 화면(명함 지갑) 뒤에 깔리는 책상 위의 물건들. 위에서 내려다본 모습이다.
// 그림은 DeskScene.tsx에, 자리와 크기는 DeskScene.css에 있고, 여기서는 무엇이 있는지와 움직임만 정한다.

export interface DeskItem {
  readonly name: 'mat' | 'plant' | 'cup' | 'notebook' | 'pen' | 'notes' | 'keyboard';
  /** 구간을 다 내리는 동안 밀려나는 거리(px). 물건마다 달라서 깊이가 느껴진다. */
  readonly drift: readonly [x: number, y: number];
  /** 얼마나 넓은 화면부터 그리는지. 'always'는 휴대폰에서도, 'medium'은 휴대폰보다 넓으면, 'wide'는 지갑 옆에 자리가 있을 때만 */
  readonly from: 'always' | 'medium' | 'wide';
  /** 넓어도 화면이 낮으면 그리지 않는다. 화분과 컵 사이에 놓이는 물건이라 낮은 화면에서는 자리가 없다. */
  readonly tall?: true;
}

/** 이 폭부터 지갑 양옆에 물건을 둘 자리가 난다. DeskScene.css가 같은 값을 쓴다. */
export const deskWideFrom = 1500;
/** 이 폭까지는 휴대폰 배치다. DeskScene.css가 같은 값을 쓴다. */
export const deskPhoneUpTo = 640;
/** 넓은 화면에서 이 높이부터 오른쪽에 화분, 메모지, 컵을 차례로 놓을 자리가 난다. DeskScene.css가 같은 값을 쓴다. */
export const deskTallFrom = 760;

export const deskItems: readonly DeskItem[] = [
  // 지갑이 놓이는 매트. 지갑과 함께 제자리에 있다.
  { name: 'mat', drift: [0, 0], from: 'wide' },
  // 화분은 상단 메뉴 바로 밑에 있어서 위로는 움직이지 않는다.
  { name: 'plant', drift: [14, 18], from: 'always' },
  { name: 'cup', drift: [26, 12], from: 'always' },
  { name: 'notebook', drift: [-30, -10], from: 'medium' },
  { name: 'pen', drift: [-18, -24], from: 'wide' },
  { name: 'notes', drift: [30, -8], from: 'wide', tall: true },
  { name: 'keyboard', drift: [-22, 30], from: 'medium' },
];
