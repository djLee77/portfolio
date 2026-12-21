// Build 섹션에 나열하는 프로젝트. 최근 것이 위로 오며, 화면의 번호(num)는 이 순서를 따른다.
export interface BuildProject {
  /** 항목의 주소(#id). 공유된 링크에 쓰이므로 순서나 제목이 바뀌어도 그대로 둔다. */
  readonly id: string;
  readonly num: string;
  readonly company: string;
  /** 끝난 프로젝트는 'YYYY.MM — YYYY.MM', 진행 중이면 '진행 중' */
  readonly period: string;
  readonly title: string;
  /** 바로가기 목록에 쓰는 짧은 이름 */
  readonly shortTitle: string;
  readonly role: string;
  readonly overview: string;
  readonly tech: readonly string[];
  readonly achievements: readonly string[];
  /** 항목 아래에 붙는 데모. 번호와 따로 두어 순서가 바뀌어도 어긋나지 않게 한다. */
  readonly detail?: 'workerSelection' | 'materialDemo' | 'bottleneck';
}

export const projects: readonly BuildProject[] = [
  {
    id: 'sk-materials-aps',
    num: '01',
    company: 'VMS Solutions',
    period: '진행 중',
    title: 'SK 머티리얼즈 APS 구축',
    shortTitle: 'SK 머티리얼즈',
    role: '웹 개발',
    overview: 'SK 머티리얼즈의 생산계획(APS) 시스템 구축에서 웹 개발을 담당. 계획 결과를 분석하는 화면과 조회 API를 개발.',
    tech: ['TypeScript', 'React', 'Vite', 'Tailwind CSS', 'TanStack Query', 'Zustand', 'Java', 'Spring Boot', 'JPA', 'QueryDSL', 'SQL Server'],
    achievements: [
      '결과 분석 화면: 시나리오 비교 대시보드, 납기 준수(RTF) 상세, 간트·공정 그래프, 설비 가동 현황, 대기 분석, 재공 추이, 지연·미계획 원인 분석',
      '우선순위 규칙 화면: 프리셋별 인자의 비교 순서·가중치·정렬 방향을 끌어서 편집하고 다음 엔진 실행부터 적용',
      '조회 성능 개선: 최대 6분까지 걸리던 설비 가동률 조회를 단순 조회와 애플리케이션 집계로 바꾸고, 조회별 실행 시간 제한을 두어 API 전체가 멈추는 문제를 방지',
    ],
  },
  {
    id: 'lt-metal-jsr-engine',
    num: '02',
    company: 'VMS Solutions',
    period: '진행 중',
    title: 'LT메탈·JSR APS 엔진 유지보수',
    shortTitle: 'LT메탈·JSR',
    role: '시뮬레이션 엔진 유지보수',
    overview: 'LT메탈과 JSR에서 운영 중인 APS 시스템의 엔진 유지보수를 담당. 유지보수를 하면서 형상 관리와 배포 절차의 기준을 정립.',
    tech: ['C#', '.NET', 'Git'],
    achievements: [
      '고객 검수 중인 버전과 다음 개발분이 섞이지 않도록 브랜치 전략을 다시 세워 형상 관리 기준 정립',
      '브랜치 흐름에 맞춘 배포 프로세스 정립',
      '고객사별로 흩어져 있던 엔진 저장소를 이력을 보존한 채 하나의 저장소로 병합. 엔진 코드와 지식이 한곳에 모이면서 AI 도구가 참조할 수 있는 범위가 넓어져 활용도를 높임',
    ],
  },
  {
    id: 'hanwha-parts-poc',
    num: '03',
    detail: 'bottleneck',
    company: 'VMS Solutions',
    period: '2026.09 — 2026.10',
    title: '한화에어로스페이스 부품조립 SF계획시스템 PoC',
    shortTitle: '한화 부품조립 PoC',
    role: '요구사항 수집 · 데이터 분석 · 설계 · 구현',
    overview: '부품조립 SF계획시스템 PoC를 1인으로 수행해 프로젝트를 수주. 설비별 생산순서계획을 만드는 시뮬레이션 엔진과, 그 결과를 분석하는 화면·조회 API를 설계·구현.',
    tech: ['C#', '.NET', 'linq2db', 'TypeScript', 'React', 'Vite', 'Tailwind CSS', 'TanStack Query', 'Zustand', 'Java', 'Spring Boot', 'JPA', 'QueryDSL'],
    achievements: [
      '스케줄링 엔진: 납기에서 공정별 목표를 역산하는 페깅과 설비 단위 시뮬레이션으로 생산순서계획 산출. 설비별 우선순위 규칙 조합(EDD, CR, SPT, FIFO), 근무 캘린더, 작업자 공수 제약 반영',
      '설비 병목 시각화: 설비별 대기 시간과 큐 깊이 추이, 공정별 병목, 설비·일자별 가동률, 디스패치 판정 이력을 추적하는 화면',
      '지연 사유 분석: 지연·미계획 주문을 1차 원인(투입 시점에 이미 납기 불가, 능력 부족, 우선순위 등)으로 분류하고, 지연 시간을 필요 시간·설비별 대기·캘린더로 나눠 보여 주는 워터폴 차트',
      '시나리오 비교 대시보드(RTF, Pegging, 가동률), 설비별 우선순위 규칙 설정, 작업자 공수 부하, 재공(WIP) 추이 화면',
    ],
  },
  {
    id: 'hanwha-engine-assembly',
    num: '04',
    detail: 'workerSelection',
    company: 'VMS Solutions',
    period: '2025.06 — 2025.12',
    title: '한화에어로스페이스 엔진조립 SF계획시스템',
    shortTitle: '한화 엔진조립',
    role: '시뮬레이션 엔진 개발 · 웹 개발 · 환경 구축',
    overview: '항공기 엔진 조립 공정의 생산계획 자동화 시스템 신규 구축. 폐쇄망 환경에서 프론트엔드 개발, 시뮬레이션 엔진 설계·구현·검증, CI/CD 인프라 구축을 전담.',
    tech: ['C#', 'TypeScript', 'React.js', 'Cytoscape.js', 'MariaDB', 'Gitea', 'Nexus', 'CI/CD'],
    achievements: [
      '작업자 숙련도·피로도·근무 스케줄(휴무/식사/휴식)·Main/Sub 유형을 반영한 배치 최적화 알고리즘 설계 및 구현',
      '여러가지 규칙(설비 제약 · 자재 제약 · 작업자 제약 · 작업 우선순위)을 반영한 스케줄링 엔진',
      'Cytoscape.js를 활용한 BOP 공정 흐름 인터랙티브 시각화 — 그래프 기반 공정 시각화 화면',
      '폐쇄망 환경에서의 Gitea · Nexus 기반 형상관리 및 외부망 없이 배포·공유 환경 자체 구성',
    ],
  },
  {
    id: 'kolmar-aps',
    num: '05',
    detail: 'materialDemo',
    company: 'VMS Solutions',
    period: '2024.10 — 2025.05',
    title: '한국콜마 APS 엔진 고도화',
    shortTitle: '한국콜마',
    role: '시뮬레이션 엔진 반자동화 기능 · 자재가용성 점검 기능 개발',
    overview: '화장품 제조사 한국콜마의 APS 엔진 고도화 프로젝트. Agile/Sprint 기반으로 시뮬레이션 엔진 설계·구현·검증을 담당하며, 현업 인터뷰를 통해 요구사항 정의 및 검증 프로세스를 직접 수행.',
    tech: ['C#', '도메인 모델링', '최적화'],
    achievements: [
      '사용자 확정 계획 반영 로직 구현으로 스케줄링 반자동화',
      '자재가용성 점검 기능 개발로 제조 계획 준수율 99% 이상 달성',
      '자료구조를 활용한 엔진 실행시간 최적화 → 엔진 실행 시간 60% 단축',
      '현업 인터뷰를 통한 요구사항 정의 및 검증 프로세스 직접 수행',
    ],
  },
];
