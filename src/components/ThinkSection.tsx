import { useRef, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { motion, useMotionValueEvent, useScroll, useTransform } from 'framer-motion';
import { DeskScene } from './DeskScene';
import { aboutAt, flatLayoutQuery, introScreens, poseAt } from './introSequence';
import { profileCard } from './profileCard';
import './ThinkSection.css';

// 연출 없이 지갑, 앞면, 뒷면을 차례로 놓는 환경인지(움직임 줄이기 설정, 아주 낮은 화면). 스타일도 같은 조건으로 배치를 바꾼다.
function watchFlatLayout(onChange: () => void) {
  const media = window.matchMedia(flatLayoutQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}
const isFlatLayout = () => window.matchMedia(flatLayoutQuery).matches;

// 지갑과 명함에 찍는 표식: 세 면이 보이는 정육면체. 배경의 블록, 데모의 그림과 같은 그리기 방식이다.
function CardMark({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 60 66" aria-hidden="true">
      <polygon className="intro__cube-top" points="30,3 57,18 30,33 3,18" />
      <polygon className="intro__cube-left" points="3,18 30,33 30,63 3,48" />
      <polygon className="intro__cube-right" points="57,18 30,33 30,63 57,48" />
    </svg>
  );
}

// 첫 화면: 인사말이 적힌 명함 지갑. 페이지를 내리면 명함이 지갑에서 나오고(앞면: 인적사항), 더 내리면 뒤집힌다(뒷면: 소개 글).
// 무대는 화면에 붙어 있고, 구간을 얼마나 내렸는지에 따라 자세가 정해진다(introSequence.ts). 모양은 ThinkSection.css가 정한다.
export function ThinkSection() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const flat = useSyncExternalStore(watchFlatLayout, isFlatLayout);
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });
  const rise = useTransform(scrollYProgress, progress => poseAt(progress).rise);
  const flip = useTransform(scrollYProgress, progress => poseAt(progress).flip);
  // 지금 보이는 면과 섹션 이름을 무대에 적어 둔다. 스타일이 이 값을 보고 이름표를 바꾼다.
  useMotionValueEvent(scrollYProgress, 'change', progress => {
    const pose = poseAt(progress);
    if (!stage.current || flat) return;
    stage.current.dataset.side = pose.side;
    stage.current.dataset.label = pose.label;
  });
  const { greeting, front, back } = profileCard;

  return (
    <section id="think" ref={section} className="intro" style={{ '--intro-screens': introScreens } as CSSProperties}>
      {/* 상단 바의 About이 도착하는 자리: 명함이 다 나와 앞면이 보이는 때. 차례로 놓는 배치에서는 명함 자체가 그 자리다. */}
      <div id={flat ? undefined : 'about'} className="intro__mark" style={{ '--about-at': aboutAt } as CSSProperties} />

      <motion.div
        ref={stage}
        className="intro__stage"
        data-side="front"
        data-label="think"
        style={flat ? undefined : ({ '--rise': rise, '--flip': flip, '--drift': scrollYProgress } as unknown as CSSProperties)}
      >
        <DeskScene />

        <p className="intro__label intro__label--think">01 — Think</p>
        <p className="intro__label intro__label--about" aria-hidden="true">02 — About</p>

        <div className="intro__set">
          <div className="intro__wallet-back" aria-hidden="true" />

          {/* 지갑의 앞주머니. 글을 읽는 순서대로 인사말이 명함보다 먼저 온다. 화면에서 무엇이 위에 놓이는지는 스타일이 정한다. */}
          <div className="intro__pocket">
            <div className="intro__leather" aria-hidden="true">
              <CardMark className="intro__stamp" />
            </div>
            <h1 className="intro__greeting">
              <span className="intro__hello">{greeting[0]}</span>{' '}
              <span className="intro__line">{greeting[1]}</span>{' '}
              <span className="intro__line">{greeting[2]}</span>{' '}
              <span className="intro__me">{greeting[3]}</span>
            </h1>
          </div>

          <article id={flat ? 'about' : undefined} className="intro__card" aria-label="명함">
            <div className="intro__face intro__face--front">
              <div className="intro__brand">
                <header className="intro__who">
                  <p className="intro__name">
                    {front.name} <span>{front.latinName}</span>
                  </p>
                  <p className="intro__role">{front.role}</p>
                </header>
                <CardMark className="intro__logo" />
              </div>
              <dl className="intro__rows">
                {front.rows.map(row => (
                  <div key={row.label} className="intro__row">
                    <dt>{row.label}</dt>
                    <dd>
                      {row.lines.map(line => <span key={line}>{line}</span>)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="intro__face intro__face--back">
              {/* 구석에 비치는 큰 표식. 면 밖으로 나가는 부분은 이 틀이 잘라서, 면의 내용 크기에 들어가지 않는다. */}
              <span className="intro__watermark-box" aria-hidden="true">
                <CardMark className="intro__watermark" />
              </span>
              <h2 className="intro__back-title">{back.title}</h2>
              {back.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            </div>
          </article>
        </div>

        <div className="intro__scroll">
          <span aria-hidden="true">↓</span>
          SCROLL
        </div>
      </motion.div>
    </section>
  );
}
