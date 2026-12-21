// 첫 화면에 적는 글. 본인이 정한 문장이므로 임의로 고치지 않는다. 연락처와 자격증은 적지 않는다.
import { careerSummary } from './careerSummary';

export interface HeroText {
  /** 인사말. 한 문장을 줄마다 나눠 적는다. */
  readonly greeting: readonly string[];
  /** 어떤 일을 하는 사람인지 한 줄 */
  readonly summary: string;
  /** 인사말 아래의 짧은 꼬리표: 소속과 주로 쓰는 기술 */
  readonly facts: readonly string[];
}

export const heroText: HeroText = {
  greeting: ['안녕하세요,', '아이디어를 코드로,', '코드를 경험으로 바꾸는', '풀스택 개발자 이대준입니다.'],
  summary: careerSummary.summary,
  facts: [`${careerSummary.company} · ${careerSummary.period}`, 'TypeScript · React', 'C# · Java Spring'],
};
