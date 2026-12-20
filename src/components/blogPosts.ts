// Write 섹션에 내거는 블로그 글. 최근 것이 위로 온다.
export interface BlogPost {
  readonly id: number;
  readonly title: string;
  /** 화면에 보이는 날짜 (YYYY.MM.DD) */
  readonly date: string;
  /** <time> 요소에 넣는 날짜 (YYYY-MM-DD) */
  readonly isoDate: string;
  readonly url: string;
}

export const blogUrl = 'https://dnd0707.tistory.com';

const post = (id: number, isoDate: string, title: string): BlogPost => ({
  id, title, isoDate, date: isoDate.replaceAll('-', '.'), url: `${blogUrl}/${id}`,
});

export const featuredPosts: readonly BlogPost[] = [
  post(95, '2026-12-16', '고객 검수가 끝나기 전에 다음 개발이 끝났다: Git 브랜치를 다시 나눈 이유'),
  post(94, '2026-12-10', '느린 조회 화면 개선 기록: 6분짜리 조회와 100초짜리 렌더링 고치기'),
  post(90, '2026-11-09', '흩어져 있던 고객사 엔진 모델들을 이력을 지키며 하나의 모노레포로 합치기'),
  post(88, '2026-11-05', '폐쇄망에 서비스를 설치하며 배운 것들'),
];
