import { motion } from 'framer-motion';
import { BottleneckDemo } from './BottleneckDemo';
import { MaterialCheckDemo } from './MaterialCheckDemo';
import { ProductionLineArt } from './ProductionLineArt';
import { WorkerSelectionDemo } from './WorkerSelectionDemo';
import { projects } from './buildProjects';
import './BuildSection.css';

// 프로젝트를 위에서 아래로 읽는 목록이다. 스크롤에 묶인 전환이나 카드 안쪽 스크롤 없이 내용이 모두 펼쳐져 있다.
// 데모가 있는 항목은 글 아래에 데모를 그대로 펼쳐 두고, 재생 버튼을 누르면 움직인다.
// 항목마다 주소(#id)가 있어 상단 바로가기나 바깥 링크에서 바로 올 수 있다.
export function BuildSection() {
  return (
    <section id="build" style={{ background: 'var(--bg-color)', position: 'relative' }}>
      <div className="build-head">
        <div>
          <p style={{ fontSize: '0.95rem', letterSpacing: '0.3em', color: 'var(--accent-ink)', textTransform: 'uppercase', fontWeight: 800, marginBottom: '1.2rem' }}>
            03 — Build
          </p>
          <h2 style={{ fontSize: 'clamp(4.5rem, 8vw, 7.5rem)', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.045em', lineHeight: 1.05 }}>
            Things I've<br />Built.
          </h2>
        </div>

        {/* 제목 옆의 장식 그림. 좁은 화면에서는 제목 아래로 내려간다. */}
        <div className="build-head__art">
          <ProductionLineArt />
        </div>

        {/* 목록이 길어서, 어떤 프로젝트가 있는지 먼저 보여 주고 바로 갈 수 있게 한다. */}
        <nav className="build-head__index" aria-label="프로젝트 바로가기">
          <ol className="build-index">
            {projects.map((project) => (
              <li key={project.id}>
                <a href={`#${project.id}`}>
                  <span className="build-index__num">{project.num}</span>
                  {project.shortTitle}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </div>

      <div className="build-list">
        {projects.map((project) => (
          <article key={project.id} id={project.id} className="build-item">
            {/* 등장 효과는 안쪽에서만 움직인다. 주소의 도착 지점인 article 자체가 밀려 있으면 도착 위치가 어긋난다. */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.1 }}
              transition={{ duration: 0.6 }}
            >
              <div className="build-item__main">
                <div className="build-item__meta">
                  <p className="build-item__num">{project.num}</p>
                  <p className="build-item__period">{project.period}</p>
                  <p className="build-item__company">{project.company}</p>
                  <p className="build-item__role">{project.role}</p>
                  <ul className="build-item__tech">
                    {project.tech.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </div>

                <div className="build-item__body">
                  <h3 className="build-item__title">{project.title}</h3>
                  <p className="build-item__overview">{project.overview}</p>
                  <ul className="build-item__achievements">
                    {project.achievements.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {project.detail && (
                <div className="build-item__demo">
                  {project.detail === 'workerSelection' ? <WorkerSelectionDemo /> : project.detail === 'bottleneck' ? <BottleneckDemo /> : <MaterialCheckDemo />}
                </div>
              )}
            </motion.div>
          </article>
        ))}
      </div>
    </section>
  );
}
