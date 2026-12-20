import type { CSSProperties, ReactNode } from 'react';
import { deskItems } from './deskItems';
import type { DeskItem } from './deskItems';
import './DeskScene.css';

// 키보드의 자판. 줄마다 조금씩 어긋나게 놓는다.
const keyRows = [0, 10, 18, 4];
const keys = keyRows.flatMap((offset, row) =>
  Array.from({ length: row === 3 ? 9 : 13 }, (_, column) => {
    // 맨 아랫줄 가운데는 긴 스페이스 바다.
    const space = row === 3 && column === 4;
    const x = 20 + offset + (row === 3 && column > 4 ? column * 38 + 152 : column * 38);
    return { x, y: 18 + row * 42, width: space ? 184 : 30, accent: (row === 0 && column === 0) || (row === 2 && column === 12) };
  }),
);

// 화분의 잎. 한가운데에서 바깥으로 아홉 장이 돌아가며 난다.
const leaves = Array.from({ length: 9 }, (_, index) => ({ turn: index * 40, tone: index % 3 }));

const drawings: Record<DeskItem['name'], ReactNode> = {
  mat: null,
  plant: (
    <svg viewBox="0 0 200 200">
      <circle className="desk-art__pot" cx="100" cy="100" r="44" />
      {leaves.map(leaf => (
        <ellipse key={leaf.turn} className={`desk-art__leaf desk-art__leaf--${leaf.tone}`} cx="100" cy="52" rx="19" ry="48" transform={`rotate(${leaf.turn} 100 100)`} />
      ))}
      <circle className="desk-art__leaf desk-art__leaf--1" cx="100" cy="100" r="13" />
    </svg>
  ),
  cup: (
    <svg viewBox="0 0 160 140">
      <circle className="desk-art__saucer" cx="70" cy="70" r="62" />
      <rect className="desk-art__cup" x="100" y="59" width="46" height="22" rx="11" />
      <circle className="desk-art__cup" cx="70" cy="70" r="41" />
      <circle className="desk-art__coffee" cx="70" cy="70" r="32" />
      <path className="desk-art__shine" d="M 50 62 A 22 22 0 0 1 74 48" />
    </svg>
  ),
  notebook: (
    <svg viewBox="0 0 180 240">
      <rect className="desk-art__cover" x="6" y="6" width="168" height="228" rx="14" />
      <rect className="desk-art__spine" x="6" y="6" width="30" height="228" rx="14" />
      <rect className="desk-art__band" x="134" y="6" width="10" height="228" />
      <rect className="desk-art__plate" x="56" y="42" width="66" height="26" rx="6" />
    </svg>
  ),
  pen: (
    <svg viewBox="0 0 24 220">
      <polygon className="desk-art__tip" points="6,26 18,26 12,4" />
      <rect className="desk-art__barrel" x="4" y="24" width="16" height="150" rx="6" />
      <rect className="desk-art__cap" x="4" y="150" width="16" height="64" rx="8" />
      <rect className="desk-art__clip" x="14" y="156" width="4" height="40" rx="2" />
    </svg>
  ),
  notes: (
    <svg viewBox="0 0 200 190">
      <rect className="desk-art__note desk-art__note--back" x="62" y="16" width="118" height="118" rx="8" transform="rotate(8 121 75)" />
      <g transform="rotate(-6 78 112)">
        <rect className="desk-art__note" x="16" y="50" width="124" height="124" rx="8" />
        {/* 메모지에 그린 작은 일정표 */}
        <rect className="desk-art__bar desk-art__bar--1" x="36" y="84" width="52" height="12" rx="6" />
        <rect className="desk-art__bar desk-art__bar--2" x="58" y="106" width="62" height="12" rx="6" />
        <rect className="desk-art__bar desk-art__bar--3" x="36" y="128" width="36" height="12" rx="6" />
      </g>
    </svg>
  ),
  keyboard: (
    <svg viewBox="0 0 548 196">
      <rect className="desk-art__board" x="2" y="2" width="544" height="192" rx="22" />
      {keys.map((key, index) => (
        <g key={index}>
          <rect className="desk-art__key-side" x={key.x} y={key.y + 4} width={key.width} height="30" rx="7" />
          <rect className={key.accent ? 'desk-art__key desk-art__key--accent' : 'desk-art__key'} x={key.x} y={key.y} width={key.width} height="30" rx="7" />
        </g>
      ))}
    </svg>
  ),
};

// 첫 화면의 지갑 뒤에 깔리는 책상. 위에서 내려다본 모습이고, 물건은 가장자리에 일부만 보이게 놓인다.
// 장식이므로 보조 기술에는 알리지 않는다. 무엇이 놓이는지는 deskItems.ts에, 자리와 색은 DeskScene.css에 있다.
export function DeskScene() {
  return (
    <div className="desk" aria-hidden="true">
      {deskItems.map(item => (
        <div
          key={item.name}
          className={`desk__item desk__item--${item.name}`}
          style={{ '--dx': `${item.drift[0]}px`, '--dy': `${item.drift[1]}px` } as CSSProperties}
        >
          {drawings[item.name]}
        </div>
      ))}
    </div>
  );
}
