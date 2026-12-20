import { useEffect, useState } from 'react';
import { navSections, pickActiveSection, siteSections } from './siteSections';
import './SiteNav.css';

// 화면 위에 고정된 섹션 이동 바.
// 첫 화면에서는 링크만 투명하게 보이고, 내려가면 배경과 이름(맨 위로 가는 링크)이 나타난다.
export function SiteNav() {
  const [active, setActive] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const tops = siteSections.flatMap(section => {
        const element = document.getElementById(section.id);
        return element ? [{ id: section.id, top: element.getBoundingClientRect().top + window.scrollY }] : [];
      });
      setActive(pickActiveSection(tops, window.scrollY, window.innerHeight, document.documentElement.scrollHeight));
      setScrolled(window.scrollY > 24);
    };
    // 스크롤 이벤트는 한 프레임에 여러 번 올 수 있으므로 프레임당 한 번만 잰다.
    const request = () => { if (!frame) frame = requestAnimationFrame(measure); };
    request();
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', request);
      window.removeEventListener('resize', request);
    };
  }, []);

  return (
    <nav className="site-nav" aria-label="섹션 이동" data-scrolled={scrolled}>
      <a className="site-nav__brand" href={`#${siteSections[0].id}`}>Daejun Lee</a>
      <ul className="site-nav__links">
        {navSections.map(section => (
          <li key={section.id}>
            <a className="site-nav__link" href={`#${section.id}`} aria-current={active === section.id ? 'location' : undefined}>
              {section.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
