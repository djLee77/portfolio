// 첫 화면의 지갑과 명함에 적는 글. 지갑에는 인사말을, 명함 앞면에는 인적사항을, 뒷면에는 소개 글을 적는다.
// 본인이 정한 내용이므로 임의로 고치지 않는다. 자격증과 연락처는 넣지 않기로 했다.
import { careerSummary } from './careerSummary';

export interface CardRow {
  readonly label: string;
  readonly lines: readonly string[];
}

export interface ProfileCard {
  /** 지갑에 적는 인사말. 한 문장을 줄마다 나눠 적는다. */
  readonly greeting: readonly string[];
  readonly front: {
    readonly name: string;
    readonly latinName: string;
    readonly role: string;
    readonly rows: readonly CardRow[];
  };
  /** 뒷면: 소개 글을 명함 크기에 들어가도록 줄인 것 */
  readonly back: {
    readonly title: string;
    readonly paragraphs: readonly string[];
  };
}

export const profileCard: ProfileCard = {
  greeting: ['안녕하세요,', '아이디어를 코드로,', '코드를 경험으로 바꾸는', '풀스택 개발자 이대준입니다.'],
  front: {
    name: '이대준',
    latinName: 'Daejun Lee',
    role: '풀스택 개발자',
    rows: [
      { label: '소속', lines: [`${careerSummary.company} · ${careerSummary.period}`, careerSummary.summary] },
      { label: '학력', lines: ['인하공업전문대학 컴퓨터정보공학과', '2024.02 전공심화과정 학사 · 2022.02 전문학사'] },
      { label: '활동', lines: ['2025.12 GDG Incheon DevFest 2025', '2023–2024 교내 코딩테스트 동아리 창설 및 운영', '2022–2024 Baekjoon Online Judge'] },
      { label: '기술', lines: ['TypeScript · React · Zustand · Tailwind CSS · Node.js · Java Spring · C# · MS SQL · CI/CD Pipeline'] },
    ],
  },
  back: {
    title: 'Introduction',
    paragraphs: [
      '세상의 모든 사물을 Object로 모델링하여 코드로 표현할 수 있다는 말에 이끌려 개발을 시작했습니다. 지금도 개발을 시작할 때 가장 먼저 고민하는 것은 아키텍처입니다.',
      '주어진 시간을 채우는 것보다, 내가 가장 선명하게 사고할 수 있는 상태에서 일하는 것이 더 나은 결과를 만든다고 믿습니다.',
      '가장 보람을 느꼈던 순간은 내가 만든 것이 현장에서 실제로 잘 쓰이고 있을 때입니다.',
    ],
  },
};
