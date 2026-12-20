// 페이지의 섹션과, 지금 어느 섹션을 보고 있는지 판단하는 로직. 화면과 무관한 순수 함수만 둔다.
export interface SiteSection {
  /** 섹션 요소의 id. 주소 끝에 #id를 붙이면 그 섹션으로 간다. */
  readonly id: string;
  readonly label: string;
}

export interface SectionTop {
  readonly id: string;
  /** 문서 맨 위에서 섹션 위쪽까지의 거리(px) */
  readonly top: number;
}

/** 위에서 아래로 놓인 순서. 첫 항목이 첫 화면이다. */
export const siteSections: readonly SiteSection[] = [
  { id: 'think', label: 'Think' },
  { id: 'about', label: 'About' },
  { id: 'build', label: 'Build' },
  { id: 'write', label: 'Write' },
  { id: 'connect', label: 'Connect' },
];

/** 바에 링크로 보이는 섹션. 첫 화면으로 돌아가는 일은 왼쪽의 이름이 맡는다. */
export const navSections: readonly SiteSection[] = siteSections.slice(1);

// 화면 위에서 이만큼 내려온 지점을 기준선으로 삼는다. 섹션 위쪽이 이 선을 지나면 그 섹션을 보고 있다고 본다.
const readingLine = 0.35;

/** 지금 보고 있는 섹션의 id. 잰 섹션이 없으면 null이다. */
export function pickActiveSection(tops: readonly SectionTop[], scrollY: number, viewportHeight: number, pageHeight: number): string | null {
  if (tops.length === 0) return null;
  const ordered = [...tops].sort((left, right) => left.top - right.top);
  // 마지막 섹션이 짧으면 끝까지 내려도 기준선에 닿지 않는다. 바닥에 닿았으면 마지막 섹션으로 본다.
  if (scrollY > 0 && scrollY + viewportHeight >= pageHeight - 2) return ordered[ordered.length - 1].id;
  const line = scrollY + viewportHeight * readingLine;
  let current = ordered[0];
  for (const section of ordered) if (section.top <= line) current = section;
  return current.id;
}

/** 주소의 # 뒷부분이 가리키는 요소의 id. 비어 있거나 풀 수 없으면 null이다. */
export function hashTargetId(hash: string): string | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/** 페이지가 열렸을 때의 상황 */
export interface ArrivalInput {
  /** 새로고침이나 뒤로 가기로 다시 열린 경우 */
  readonly revisiting: boolean;
  /** 지금의 스크롤 위치 */
  readonly scrollY: number;
  /** 이 주소를 떠날 때 기억해 둔 스크롤 위치. 없으면 null */
  readonly savedY: number | null;
  /** 주소의 #이 가리키는 요소가 있는지 */
  readonly hasTarget: boolean;
}

export type ArrivalPlan = { readonly kind: 'stay' } | { readonly kind: 'target' } | { readonly kind: 'restore'; readonly top: number };

/** 페이지가 열렸을 때 어디에서 시작할지 정한다. */
export function planArrival({ revisiting, scrollY, savedY, hasTarget }: ArrivalInput): ArrivalPlan {
  const byAddress: ArrivalPlan = hasTarget ? { kind: 'target' } : { kind: 'stay' };
  if (!revisiting) return byAddress;
  // 브라우저가 보던 위치를 이미 되살렸다.
  if (scrollY > 1) return { kind: 'stay' };
  // 되살리지 못하고 맨 위에 있다. 떠날 때 기억해 둔 위치가 있으면 그리로 간다(그때도 맨 위였다면 그대로 둔다).
  if (savedY !== null) return savedY > 1 ? { kind: 'restore', top: savedY } : { kind: 'stay' };
  return byAddress;
}

/** 저장해 둔 스크롤 위치를 읽는다. 없거나 숫자가 아니면 null이다. */
export function parseSavedScroll(value: string | null): number | null {
  if (value === null || value.trim() === '') return null;
  const top = Number(value);
  return Number.isFinite(top) && top >= 0 ? top : null;
}
