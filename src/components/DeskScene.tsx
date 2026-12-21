import type { CSSProperties, ReactNode } from 'react';
import { deskItems, keyboardRows } from './deskItems';
import type { DeskItem } from './deskItems';
import './DeskScene.css';

// 자판의 자리. 자판 하나가 100이고, 판의 둘레로 30씩 여백이 있다.
const keyboardKeys = keyboardRows.flatMap((row, rowIndex) => {
  const starts = row.map((_, index) => row.slice(0, index).reduce((sum, key) => sum + key.units, 0));
  return row.map((key, index) => ({
    id: `${rowIndex}-${index}`,
    x: 30 + starts[index] * 100,
    y: 30 + rowIndex * 100,
    width: key.units * 100 - 10,
    legend: key.legend,
    tone: key.tone ?? 'plain',
    // 글자 하나짜리는 크게, 낱말(esc, shift...)은 작게 적는다.
    word: key.legend.length > 1,
  }));
});

const drawings: Record<DeskItem['name'], ReactNode> = {
  keyboard: (
    <svg viewBox="0 0 1560 560">
      <defs>
        <linearGradient id="desk-key-plain" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#f0f3ff" />
        </linearGradient>
        <linearGradient id="desk-key-accent" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d6ddfb" />
          <stop offset="1" stopColor="#bfcaf7" />
        </linearGradient>
        <linearGradient id="desk-key-warm" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe0d6" />
          <stop offset="1" stopColor="#ffcdbd" />
        </linearGradient>
        <linearGradient id="desk-key-soft" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#efe9ff" />
          <stop offset="1" stopColor="#e0d7fb" />
        </linearGradient>
      </defs>
      <rect className="desk-art__board" x="0" y="0" width="1560" height="560" rx="46" />
      <rect className="desk-art__plate" x="18" y="18" width="1524" height="524" rx="30" />
      {keyboardKeys.map(key => (
        <g key={key.id}>
          <rect className="desk-art__key-side" x={key.x + 5} y="0" width={key.width} height="84" rx="16" transform={`translate(0 ${key.y + 10})`} />
          <rect x={key.x + 5} y={key.y + 2} width={key.width} height="80" rx="15" fill={`url(#desk-key-${key.tone})`} />
          <text className={key.word ? 'desk-art__legend desk-art__legend--word' : 'desk-art__legend'} x={key.x + 21} y={key.y + (key.word ? 62 : 50)}>
            {key.legend}
          </text>
        </g>
      ))}
    </svg>
  ),
  notes: (
    <svg viewBox="0 0 220 220">
      <defs>
        <linearGradient id="desk-note" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff6bf" />
          <stop offset="1" stopColor="#ffe88c" />
        </linearGradient>
      </defs>
      {/* 밑에 깔린 분홍 메모지 */}
      <rect className="desk-art__note-under" x="26" y="20" width="184" height="184" rx="6" transform="rotate(8 118 112)" />
      {/* 묶음의 두께 */}
      <rect className="desk-art__note-edge" x="14" y="18" width="188" height="188" rx="6" />
      <rect x="10" y="12" width="188" height="188" rx="6" fill="url(#desk-note)" />
      {/* 접착면 */}
      <rect className="desk-art__note-glue" x="10" y="12" width="188" height="30" rx="6" />
      {/* 메모지에 그린 작은 일정표 */}
      <line className="desk-art__note-rule" x1="34" y1="68" x2="174" y2="68" />
      <rect className="desk-art__bar desk-art__bar--1" x="34" y="84" width="76" height="15" rx="7.5" />
      <rect className="desk-art__bar desk-art__bar--2" x="72" y="108" width="92" height="15" rx="7.5" />
      <rect className="desk-art__bar desk-art__bar--3" x="34" y="132" width="52" height="15" rx="7.5" />
      <rect className="desk-art__bar desk-art__bar--4" x="98" y="156" width="66" height="15" rx="7.5" />
      {/* 말려 올라간 귀퉁이 */}
      <path className="desk-art__note-curl" d="M 198 164 L 198 194 Q 198 200 192 200 L 162 200 Z" />
    </svg>
  ),
  notebook: (
    <svg viewBox="0 0 300 424">
      <defs>
        <linearGradient id="desk-cover" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe9c9" />
          <stop offset="1" stopColor="#fbd6a2" />
        </linearGradient>
      </defs>
      {/* 속지의 가장자리 */}
      <rect className="desk-art__pages" x="6" y="5" width="294" height="419" rx="12" />
      <rect x="0" y="0" width="296" height="418" rx="12" fill="url(#desk-cover)" />
      <rect className="desk-art__spine" x="0" y="0" width="30" height="418" rx="12" />
      <line className="desk-art__spine-stitch" x1="38" y1="14" x2="38" y2="404" />
      <rect className="desk-art__band" x="244" y="0" width="14" height="418" />
      <rect className="desk-art__plate-label" x="58" y="44" width="132" height="58" rx="8" />
      <line className="desk-art__plate-line" x1="74" y1="66" x2="174" y2="66" />
      <line className="desk-art__plate-line" x1="74" y1="82" x2="142" y2="82" />
    </svg>
  ),
  pen: (
    <svg viewBox="0 0 620 44">
      {/* 촉이 왼쪽을 향한다. */}
      <polygon className="desk-art__nib" points="0,22 52,9 52,35" />
      <polygon className="desk-art__nib-point" points="0,22 16,18 16,26" />
      <rect className="desk-art__grip" x="50" y="5" width="104" height="34" rx="6" />
      <rect className="desk-art__barrel" x="150" y="3" width="396" height="38" rx="8" />
      <rect className="desk-art__barrel-shine" x="160" y="9" width="376" height="7" rx="3.5" />
      <rect className="desk-art__ring" x="150" y="3" width="10" height="38" />
      <rect className="desk-art__cap" x="540" y="3" width="76" height="38" rx="12" />
      <rect className="desk-art__clip" x="404" y="0" width="170" height="9" rx="4.5" />
    </svg>
  ),
  cup: (
    <svg viewBox="0 0 240 200">
      <defs>
        <radialGradient id="desk-coffee" cx="0.42" cy="0.38" r="0.7">
          <stop offset="0" stopColor="#dbbb9f" />
          <stop offset="1" stopColor="#be9676" />
        </radialGradient>
        <radialGradient id="desk-cup" cx="0.4" cy="0.35" r="0.75">
          <stop offset="0.7" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e6eaf9" />
        </radialGradient>
      </defs>
      {/* 손잡이는 지갑 쪽 아래를 향한다. */}
      <rect className="desk-art__handle" x="12" y="125" width="64" height="34" rx="17" transform="rotate(-25 44 142)" />
      <circle cx="140" cy="100" r="99" fill="url(#desk-cup)" />
      <circle className="desk-art__cup-inside" cx="140" cy="100" r="86" />
      <circle cx="140" cy="100" r="79" fill="url(#desk-coffee)" />
      {/* 우유로 그린 무늬 */}
      <path className="desk-art__foam" d="M 140 146 C 104 118 106 80 126 76 C 134 74 140 80 140 87 C 140 80 146 74 154 76 C 174 80 176 118 140 146 Z" />
      <path className="desk-art__foam-line" d="M 122 62 Q 140 50 158 62" />
      <path className="desk-art__shine" d="M 70 84 A 74 74 0 0 1 114 32" />
    </svg>
  ),
};

// 첫 화면의 지갑 뒤에 깔리는 책상. 위에서 가까이 내려다본 모습이고, 물건은 지갑 둘레로 일부만 화면에 들어온다.
// 장식이므로 보조 기술에는 알리지 않는다. 무엇이 얼마나 크게 놓이는지는 deskItems.ts에, 자리와 색은 DeskScene.css에 있다.
export function DeskScene() {
  return (
    <div className="desk" aria-hidden="true">
      {deskItems.map(item => (
        <div
          key={item.name}
          className={`desk__item desk__item--${item.name}`}
          style={{
            '--dx': `${item.drift[0]}px`,
            '--dy': `${item.drift[1]}px`,
            '--ex': `${(item.driftEnds ?? item.drift)[0]}px`,
            '--ey': `${(item.driftEnds ?? item.drift)[1]}px`,
          } as CSSProperties}
        >
          {drawings[item.name]}
        </div>
      ))}
    </div>
  );
}
