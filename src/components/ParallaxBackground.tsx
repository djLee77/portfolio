import { useEffect } from 'react';
import { motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import type { MotionValue } from 'framer-motion';
import { backdropPose, createBackdropBlocks } from './backdropBlocks';
import type { BackdropBlock } from './backdropBlocks';
import './ParallaxBackground.css';

const blocks = createBackdropBlocks();

// 블록 하나. 바깥 요소는 스크롤에 따라 움직이고, 안쪽 요소는 제자리에서 천천히 떠다닌다(ParallaxBackground.css).
function Block({ block, travel, still }: { block: BackdropBlock; travel: MotionValue<number>; still: boolean }) {
  const y = useTransform(travel, [0, 1], ['0vh', `${block.travel}vh`]);
  const disc = block.disc;
  return (
    <motion.div className={`backdrop__drift backdrop__drift--${block.name}`} style={still ? undefined : { y }}>
      <div className="backdrop__float" style={{ animationDelay: `${block.delay}s` }}>
        <svg className="backdrop__block" viewBox={`0 0 ${block.width} ${block.height}`}>
          {block.solids.map((solid, index) => (
            <g key={index} className={`backdrop__solid backdrop__tone--${solid.tone}`}>
              <polygon className="backdrop__left" points={solid.left} />
              <polygon className="backdrop__right" points={solid.right} />
              <polygon className="backdrop__top" points={solid.top} />
            </g>
          ))}
          {disc && (
            <g className={`backdrop__tone--${disc.tone}`}>
              <defs>
                <linearGradient id={`backdrop-side-${block.name}`} x1="0" x2="1" y1="0" y2="0">
                  <stop offset="0" className="backdrop__stop-left" />
                  <stop offset="1" className="backdrop__stop-right" />
                </linearGradient>
              </defs>
              {/* 옆면: 윗면의 양 끝에서 내려와 아래쪽 반타원으로 닫힌다. */}
              <path
                fill={`url(#backdrop-side-${block.name})`}
                d={`M ${disc.cx - disc.rx},${disc.cy} L ${disc.cx - disc.rx},${disc.cy + disc.height} A ${disc.rx} ${disc.ry} 0 0 0 ${disc.cx + disc.rx},${disc.cy + disc.height} L ${disc.cx + disc.rx},${disc.cy} Z`}
              />
              <ellipse className="backdrop__top" cx={disc.cx} cy={disc.cy} rx={disc.rx} ry={disc.ry} />
            </g>
          )}
        </svg>
      </div>
    </motion.div>
  );
}

// 화면 뒤에 고정된 배경. 입체 블록들이 Build 섹션과 함께 나타나, 스크롤에 따라 서로 다른 속도로 움직인다.
// 블록의 모양과 나타나는 때는 backdropBlocks.ts에, 자리와 색은 ParallaxBackground.css에 있다.
export function ParallaxBackground() {
  // 움직임을 줄이도록 설정한 환경에서는 블록을 제자리에 둔다. 나타나는 것은 그대로다.
  const still = Boolean(useReducedMotion());
  const shown = useMotionValue(0);
  const travel = useMotionValue(0);

  useEffect(() => {
    const update = () => {
      const build = document.getElementById('build');
      const pose = backdropPose({
        scrollY: window.scrollY,
        buildTop: build ? build.getBoundingClientRect().top + window.scrollY : null,
        viewportHeight: window.innerHeight,
        pageHeight: document.documentElement.scrollHeight,
      });
      shown.set(pose.shown);
      travel.set(pose.travel);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [shown, travel]);

  return (
    <div className="backdrop" aria-hidden="true">
      <motion.div className="backdrop__blocks" style={{ opacity: shown }}>
        {blocks.map(block => <Block key={block.name} block={block} travel={travel} still={still} />)}
      </motion.div>
    </div>
  );
}
