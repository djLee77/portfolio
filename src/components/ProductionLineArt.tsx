import type { CSSProperties } from 'react';
import { createProductionLineArt } from './productionLineShapes';
import type { ArtSolid } from './productionLineShapes';
import './ProductionLineArt.css';

const art = createProductionLineArt();
// 작업물이 한 번에 움직이는 거리. ProductionLineArt.css의 움직임이 이 값을 쓴다.
const stepStyle = { '--step-x': `${art.step.x}px`, '--step-y': `${art.step.y}px` } as CSSProperties;

function Solid({ shape, className }: { shape: ArtSolid; className: string }) {
  return (
    <g className={`production-line__solid ${className}`}>
      <polygon className="production-line__left" points={shape.left} />
      <polygon className="production-line__right" points={shape.right} />
      <polygon className="production-line__top" points={shape.top} />
    </g>
  );
}

// Build 섹션 제목 옆의 장식 그림: 설비 앞의 벨트를 따라 작업물이 흐르는 작은 생산 라인.
// 뜻을 전하는 그림이 아니므로 보조 기술에는 알리지 않는다.
export function ProductionLineArt() {
  const lastPiece = art.pieces.length - 1;
  return (
    <svg className="production-line" viewBox={`0 0 ${art.width} ${art.height}`} style={stepStyle} aria-hidden="true">
      <Solid shape={art.floor} className="production-line__floor" />
      {art.machines.map((machine, index) => (
        <g key={index}>
          <polygon className="production-line__shadow" points={machine.shadow} />
          <Solid shape={machine.body} className="production-line__machine" />
          <Solid shape={machine.cap} className="production-line__cap" />
        </g>
      ))}
      <Solid shape={art.belt} className="production-line__belt" />
      {art.pieces.map((piece, index) => (
        <g
          key={index}
          className={`production-line__piece${index === 0 ? ' production-line__piece--entering' : ''}${index === lastPiece ? ' production-line__piece--leaving' : ''}`}
        >
          <Solid shape={piece.solid} className={`production-line__work--${piece.tone}`} />
        </g>
      ))}
      {art.workers.map((worker, index) => (
        <g key={index}>
          <polygon className="production-line__shadow" points={worker.shadow} />
          <Solid shape={worker.body} className="production-line__worker" />
          <circle className="production-line__head" cx={worker.head.cx} cy={worker.head.cy} r={worker.head.r} />
        </g>
      ))}
    </svg>
  );
}
