import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import './ParallaxBackground.css';

// 화면 뒤에 고정된 배경. 둥근 덩어리들이 스크롤에 따라 서로 다른 속도로 움직여 깊이감을 만든다.
// 모양과 색은 ParallaxBackground.css에 있고, 여기서는 스크롤에 따른 움직임만 정한다.
export function ParallaxBackground() {
  const { scrollYProgress } = useScroll();
  // 움직임을 줄이도록 설정한 환경에서는 덩어리를 제자리에 둔다.
  const still = useReducedMotion();

  const periwinkleY = useTransform(scrollYProgress, [0, 1], ['0vh', '34vh']);
  const periwinkleRotate = useTransform(scrollYProgress, [0, 1], [0, 28]);
  const peachY = useTransform(scrollYProgress, [0, 1], ['0vh', '-46vh']);
  const peachRotate = useTransform(scrollYProgress, [0, 1], [0, -36]);
  const mintY = useTransform(scrollYProgress, [0, 1], ['0vh', '-70vh']);
  const mintRotate = useTransform(scrollYProgress, [0, 1], [0, 44]);
  const lavenderY = useTransform(scrollYProgress, [0, 1], ['0vh', '-22vh']);
  const lavenderRotate = useTransform(scrollYProgress, [0, 1], [0, -24]);
  const apricotY = useTransform(scrollYProgress, [0, 1], ['0vh', '60vh']);
  const apricotRotate = useTransform(scrollYProgress, [0, 1], [0, 120]);

  const pebbles = [
    { name: 'periwinkle', y: periwinkleY, rotate: periwinkleRotate },
    { name: 'peach', y: peachY, rotate: peachRotate },
    { name: 'mint', y: mintY, rotate: mintRotate },
    { name: 'lavender', y: lavenderY, rotate: lavenderRotate },
    { name: 'apricot', y: apricotY, rotate: apricotRotate },
  ];

  return (
    <div className="backdrop" aria-hidden="true">
      {pebbles.map(({ name, y, rotate }) => (
        <motion.div
          key={name}
          className={`backdrop__drift backdrop__drift--${name}`}
          style={still ? undefined : { y, rotate }}
        >
          <div className="backdrop__pebble" />
        </motion.div>
      ))}
    </div>
  );
}
