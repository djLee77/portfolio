import { useState } from 'react';
import type { CSSProperties } from 'react';
import { motion, useMotionValueEvent, useReducedMotion, useTransform } from 'framer-motion';
import type { MotionValue } from 'framer-motion';
import { boardGeometry, boardJobs, clockAt, clockStart, hasStarted } from './planningBoard';
import { toPoints } from './isometric';
import type { BoxFaces } from './isometric';
import './HeroBoard.css';

const geometry = boardGeometry();
// 나타나는 순서: 시작이 이른 일부터 하나씩
const dropRank = new Map([...boardJobs].sort((a, b) => a.start - b.start).map((job, index) => [job, index]));
const startedCount = (clock: number) => boardJobs.filter(job => hasStarted(job, clock)).length;

function Faces({ faces }: { faces: BoxFaces }) {
  return (
    <>
      <polygon className="hb-left" points={toPoints(faces.left)} />
      <polygon className="hb-right" points={toPoints(faces.right)} />
      <polygon className="hb-top" points={toPoints(faces.top)} />
    </>
  );
}

// 첫 화면의 계획판. 블록이 차례로 놓인 뒤, 페이지를 내리는 만큼 시계가 가고 옅던 블록이 채워진다.
// 장식이므로 보조 기술에는 알리지 않는다. 무엇이 어디에 놓이는지는 planningBoard.ts에 있다.
export function HeroBoard({ progress }: { progress: MotionValue<number> }) {
  // 움직임을 줄인 환경에서는 처음 모습 그대로 둔다.
  const reduced = useReducedMotion();
  const [clock, setClock] = useState(clockStart);
  useMotionValueEvent(progress, 'change', value => {
    if (reduced) return;
    const next = clockAt(value);
    // 채워진 블록의 수가 바뀔 때만 다시 그린다.
    setClock(current => (startedCount(next) === startedCount(current) ? current : next));
  });
  const shift = useTransform(progress, value => (reduced ? 0 : (clockAt(value) - clockStart) * geometry.hour));
  const { cursor, shadow, viewBox } = geometry;

  return (
    <svg className="hero-board" aria-hidden="true" viewBox={`0 0 ${viewBox.width} ${viewBox.height}`}>
      <ellipse className="hb-shadow" cx={shadow.cx} cy={shadow.cy} rx={shadow.rx} ry={shadow.ry} />
      <g className="hb-solid hb-floor"><Faces faces={geometry.floor} /></g>
      {geometry.lanes.map((lane, index) => (
        <g key={index}>
          <polygon className="hb-lane" points={toPoints(lane.plate)} />
          {lane.grooves.map(([from, to], at) => <line key={at} className="hb-groove" x1={from.x} y1={from.y} x2={to.x} y2={to.y} />)}
        </g>
      ))}
      {geometry.jobs.map(({ job, faces }) => (
        <g key={`${job.order}-${job.lane}`} className="hero-board__drop" style={{ '--i': dropRank.get(job) ?? 0 } as CSSProperties}>
          <g className={`hero-board__job hb-solid hb-o-${job.order}`} data-started={hasStarted(job, clock)}>
            <Faces faces={faces} />
          </g>
        </g>
      ))}
      <motion.g className="hb-cursor" style={{ x: shift }}>
        <line x1={cursor.from.x} y1={cursor.from.y} x2={cursor.to.x} y2={cursor.to.y} />
        <polygon points={`${cursor.from.x - 6},${cursor.from.y - 9} ${cursor.from.x + 6},${cursor.from.y - 9} ${cursor.from.x},${cursor.from.y}`} />
      </motion.g>
    </svg>
  );
}
