import { motion } from 'framer-motion';
import { MaterialCheckDemo } from './MaterialCheckDemo';
import { WorkerSelectionDemo } from './WorkerSelectionDemo';
import { projects } from './buildProjects';
import './BuildSection.css';

// 프로젝트를 위에서 아래로 읽는 목록이다. 스크롤에 묶인 전환이나 카드 안쪽 스크롤 없이 내용이 모두 펼쳐져 있다.
// 데모가 있는 항목은 글 아래에 데모를 그대로 펼쳐 두고, 화면에 들어오면 재생한다.
export function BuildSection() {
  return (
    <section style={{ background: 'var(--bg-color)', position: 'relative' }}>
      <div style={{ padding: '7rem 6vw 5rem' }}>
        <p style={{ fontSize: '0.95rem', letterSpacing: '0.3em', color: 'var(--accent)', textTransform: 'uppercase', fontWeight: 800, marginBottom: '1.2rem' }}>
          03 — Build
        </p>
        <h2 style={{ fontSize: 'clamp(4.5rem, 8vw, 7.5rem)', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.045em', lineHeight: 1.05 }}>
          Things I've<br />Built.
        </h2>
      </div>

      <div className="build-list">
        {projects.map((project) => (
          <motion.article
            key={project.num}
            className="build-item"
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
                {project.detail === 'workerSelection' ? <WorkerSelectionDemo /> : <MaterialCheckDemo />}
              </div>
            )}
          </motion.article>
        ))}
      </div>
    </section>
  );
}
