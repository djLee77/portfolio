import { useRef } from 'react';
import { useScroll } from 'framer-motion';
import { HeroBoard } from './HeroBoard';
import { heroText } from './heroText';
import './ThinkSection.css';

// 첫 화면: 왼쪽에 인사말, 오른쪽에 스스로 채워지는 계획판.
// 페이지를 내리면 계획판의 시계가 하루의 끝까지 가고(이 섹션을 얼마나 내렸는지를 넘겨준다), 그 아래로 About이 이어진다.
export function ThinkSection() {
  const section = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end start'] });
  const [hello, first, second, me] = heroText.greeting;

  return (
    <section id="think" ref={section} className="intro">
      <div className="intro__text">
        <p className="intro__label">01 — Think</p>
        <h1 className="intro__greeting">
          <span className="intro__hello">{hello}</span>{' '}
          <span className="intro__line">{first}</span>{' '}
          <span className="intro__line">{second}</span>{' '}
          <span className="intro__me">{me}</span>
        </h1>
        <p className="intro__summary">{heroText.summary}</p>
        <ul className="intro__facts">
          {heroText.facts.map(fact => <li key={fact}>{fact}</li>)}
        </ul>
      </div>

      <div className="intro__board">
        <HeroBoard progress={scrollYProgress} />
      </div>

      <div className="intro__scroll">
        <span aria-hidden="true">↓</span>
        SCROLL
      </div>
    </section>
  );
}
