import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { careerSummary } from './careerSummary';
import './AboutSection.css';

// 같은 학교에서 받은 두 학위를 최근 순으로 적는다.
const degrees = [
  { date: '2024.02 졸업', degree: '컴퓨터정보공학과 전공심화과정 학사' },
  { date: '2022.02 졸업', degree: '컴퓨터정보공학과 전문학사' },
];

const activities = [
  { date: '2025.12', name: 'GDG Incheon DevFest 2025', text: 'Google Antigravity 신기술 체험 및 사내 20명 도입 주도' },
  { date: '2023-2024', name: '교내 코딩테스트 동아리 창설 및 운영', text: '학우들을 위한 정기적인 알고리즘 스터디 및 문제 풀이 리뷰 세션을 주도하며 동반 성장의 문화를 만들었습니다.' },
  { date: '2022-2024', name: 'Baekjoon Online Judge', text: '알고리즘 문제 꾸준한 풀이 (solved.ac: eowns1111)' },
];

/** 화면에 들어오면 아래에서 올라오며 나타난다. */
const appear = (delay: number) => ({
  initial: { opacity: 0, y: 30 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
  transition: { duration: 0.7, delay },
});

function Heading({ children }: { children: ReactNode }) {
  return (
    <div className="about-heading">
      <h3>{children}</h3>
    </div>
  );
}

export function AboutSection() {
  return (
    <section id="about" style={{ background: 'var(--bg-color)', position: 'relative', padding: '10rem var(--page-gutter)', minHeight: '100vh', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <motion.p
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.6 }}
        style={{ fontSize: '0.95rem', letterSpacing: '0.3em', color: 'var(--accent-ink)', textTransform: 'uppercase', fontWeight: 800, marginBottom: '1.2rem' }}
      >
        02 — About
      </motion.p>
      
      <motion.h2
        initial={{ opacity: 0, y: 30 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.7, delay: 0.1 }}
        style={{ fontSize: 'clamp(3.5rem, 6vw, 5.5rem)', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.04em', lineHeight: 1.15, marginBottom: '6rem', wordBreak: 'keep-all' }}
      >
        About Me
      </motion.h2>

      <div className="about-grid">
        <motion.div {...appear(0.2)}>
          <Heading>Introduction</Heading>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.6rem' }}>
            <p style={{ fontSize: '1.15rem', lineHeight: 1.9, color: 'var(--text-secondary)', wordBreak: 'keep-all' }}>
              세상의 모든 사물을 Object로 모델링하여 코드로 표현할 수 있다는 말에 이끌려 개발을 시작했습니다. 그 말이 마음에 닿았던 이유는 단순한 기술적 흥미 때문이 아니라, 현실의 복잡한 문제를 구조적으로 풀어낼 수 있다는 가능성 때문이었습니다. 지금도 개발을 시작할 때 가장 먼저 고민하는 것은 아키텍처입니다. 머리는 판단하고 손은 실행하듯, 각 구성 요소가 자신의 책임에 집중하는 유기적이고 명확한 구조를 지향합니다.
            </p>
            <p style={{ fontSize: '1.15rem', lineHeight: 1.9, color: 'var(--text-secondary)', wordBreak: 'keep-all' }}>
              일하는 방식에 있어서는 효율을 가장 중요하게 생각합니다. 깊은 사고가 필요한 문제 앞에서 집중력이 흐트러졌다고 느끼면 눈치 보지 않고 정시에 퇴근하고, 반대로 좋은 아이디어가 떠오르는 새벽에는 조용한 사무실을 찾아 혼자 문제를 들여다보며 생각을 정리하기도 했습니다. 주어진 시간을 채우는 것보다, 내가 가장 선명하게 사고할 수 있는 상태에서 일하는 것이 더 나은 결과를 만든다고 믿기 때문입니다.
            </p>
            <p style={{ fontSize: '1.15rem', lineHeight: 1.9, color: 'var(--text-secondary)', wordBreak: 'keep-all' }}>
              가장 보람을 느꼈던 순간은 내가 만든 것이 현장에서 실제로 잘 쓰이고 있을 때입니다. 한국콜마 프로젝트에서 자재 가용성 점검 기능을 개발했을 때, 현업 담당자들의 업무 시간이 절반으로 줄었다는 피드백을 받았습니다. 엔진 수행 시간을 60% 단축했을 때 현업 분들이 보여준 반응은, 어떤 수치나 성과보다도 선명하게 기억에 남아 있습니다.
            </p>
          </div>
        </motion.div>

        <motion.div className="about-side" {...appear(0.3)}>
          {/* 어느 회사에서 무슨 일을 하는지. 문장은 careerSummary.ts에 둔다. */}
          <div className="about-experience">
            <Heading>Experience</Heading>
            <div className="about-card">
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.2rem 0.9rem' }}>
                <p className="about-card__name">{careerSummary.company}</p>
                <span className="about-card__date">{careerSummary.period}</span>
              </div>
              <p style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.6, marginTop: '0.6rem' }}>{careerSummary.summary}</p>
              <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginTop: '1rem', paddingLeft: '1.2rem' }}>
                {careerSummary.points.map((point) => (
                  <li key={point} style={{ fontSize: '1.05rem', lineHeight: 1.65, color: 'var(--text-secondary)' }}>{point}</li>
                ))}
              </ul>
            </div>
          </div>

          <div>
            <Heading>Education</Heading>
            <div className="about-card">
              <p className="about-card__name" style={{ marginBottom: '0.9rem' }}>인하공업전문대학</p>
              {degrees.map(({ date, degree }) => (
                <div key={date} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0.2rem 0.9rem', marginTop: '0.5rem' }}>
                  <span className="about-card__date">{date}</span>
                  <span style={{ fontSize: '1.05rem', color: 'var(--text-secondary)', fontWeight: 500 }}>{degree}</span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>

        <motion.div className="about-activities" {...appear(0.2)}>
          <Heading>Activities</Heading>
          <div className="about-activities__list">
            {activities.map(({ date, name, text }) => (
              <div key={name} className="about-activity">
                <p className="about-activity__date">{date}</p>
                <p className="about-activity__name">{name}</p>
                <p className="about-activity__text">{text}</p>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
