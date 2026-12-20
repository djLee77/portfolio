import { useEffect } from 'react';
import { hashTargetId, parseSavedScroll, planArrival } from './siteSections';

// 떠날 때의 스크롤 위치를 주소별로 기억해 둔다. 탭을 닫으면 사라진다.
const storageKey = () => `scroll-position:${window.location.href}`;

function readSavedScroll(): number | null {
  try {
    return parseSavedScroll(window.sessionStorage.getItem(storageKey()));
  } catch {
    return null;
  }
}

function saveScroll() {
  try {
    window.sessionStorage.setItem(storageKey(), String(Math.round(window.scrollY)));
  } catch {
    // 저장할 수 없는 환경에서는 브라우저가 되살려 주는 위치에만 기댄다.
  }
}

/**
 * 페이지가 열렸을 때 시작 위치를 맞춘다.
 * - 주소 끝에 #이 붙어 들어오면(예: …/#hanwha-engine-assembly) 그 자리에서 시작한다.
 *   브라우저는 화면이 그려지기 전에 대상을 찾다 말기 때문에, 다 그려진 뒤에 직접 옮긴다.
 * - 새로고침에서는 보던 위치로 돌아간다. 브라우저가 되살리면 그대로 두고, 못 했을 때만 기억해 둔 위치로 옮긴다.
 * 자식들의 준비가 끝난 뒤에 실행되도록 최상위 컴포넌트에서 한 번만 부른다.
 */
export function useStartPosition(): void {
  useEffect(() => {
    const id = hashTargetId(window.location.hash);
    const target = id ? document.getElementById(id) : null;
    const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const revisiting = Boolean(entry) && entry.type !== 'navigate';
    const savedY = revisiting ? readSavedScroll() : null;
    let cancelled = false;
    let moved = false;
    const onMove = () => { moved = true; };
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    events.forEach(name => window.addEventListener(name, onMove, { passive: true, once: true }));
    window.addEventListener('pagehide', saveScroll);

    const arrive = () => {
      if (cancelled || moved) return;
      const plan = planArrival({ revisiting, scrollY: window.scrollY, savedY, hasTarget: target !== null });
      if (plan.kind === 'stay') return;
      const go = () => {
        if (plan.kind === 'restore') window.scrollTo({ top: plan.top, behavior: 'instant' });
        else target?.scrollIntoView({ behavior: 'instant', block: 'start' });
      };
      go();
      const landedAt = window.scrollY;
      // 글꼴이 늦게 도착하면 줄바꿈이 달라져 위치가 밀린다. 그사이 화면이 움직이지 않았다면 한 번 더 맞춘다.
      document.fonts.ready.then(() => { if (!cancelled && !moved && Math.abs(window.scrollY - landedAt) < 2) go(); });
    };
    // 다시 열린 경우에는 브라우저가 위치를 되살릴 기회를 먼저 준다. 그 시도는 페이지를 다 읽었을 때 끝난다.
    const afterLoad = () => requestAnimationFrame(arrive);
    if (!revisiting) arrive();
    else if (document.readyState === 'complete') afterLoad();
    else window.addEventListener('load', afterLoad, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener('load', afterLoad);
      window.removeEventListener('pagehide', saveScroll);
      events.forEach(name => window.removeEventListener(name, onMove));
    };
  }, []);
}
