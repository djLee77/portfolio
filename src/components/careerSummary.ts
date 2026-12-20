// About 섹션의 경력 요약. 문장은 본인이 확정한 자기소개에서 가져온 것이므로 임의로 고치지 않는다.
export interface CareerSummary {
  readonly company: string;
  readonly period: string;
  /** 어떤 일을 하는 사람인지 한 줄 */
  readonly summary: string;
  /** 맡아 온 일 */
  readonly points: readonly string[];
}

export const careerSummary: CareerSummary = {
  company: 'VMS Solutions',
  period: '2024.07 — 현재',
  summary: '생산 계획(APS) 솔루션 회사에서 제조 고객사의 스케줄링 시스템을 만드는 엔지니어',
  points: [
    '현업 인터뷰로 요구 사항을 정의하는 일부터 시뮬레이션 엔진의 설계·구현·검증, 고객사 환경 구축까지 담당',
    '설비, 자재, 작업자 제약처럼 현장마다 다른 규칙을 엔진의 로직으로 옮기는 일',
    '폐쇄망에 형상 관리와 패키지 저장소를 구성하고, 흩어져 있던 저장소와 배포 절차를 하나의 기준으로 정리',
  ],
};
