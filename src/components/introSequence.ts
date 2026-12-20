// 첫 화면의 연출을 정하는 순수 함수. 지갑에서 명함이 나오고, 더 내리면 명함이 뒤집혀 뒷면이 보인다.
// 화면 코드(ThinkSection.tsx)는 이 구간을 얼마나 내렸는지(0~1)를 넘기고, 여기서 정한 자세대로 그리기만 한다.

/** 구간의 높이를 화면 몇 장으로 할지. 그중 한 장은 화면에 붙어 있는 무대이므로, 실제로 내리는 거리는 여기서 1을 뺀 만큼이다. */
export const introScreens = 3.4;

/** 상단 바의 About 링크가 도착하는 자리. 명함이 다 나와 앞면을 읽을 수 있는 때다. */
export const aboutAt = 0.5;

/** 연출 없이 지갑, 앞면, 뒷면을 차례로 놓는 조건: 움직임을 줄이도록 설정했거나 화면이 아주 낮을 때.
 *  ThinkSection.css의 @media 조건과 글자 그대로 같아야 하며, 테스트가 확인한다. */
export const flatLayoutQuery = '(prefers-reduced-motion: reduce), (max-height: 520px)';

// 명함이 지갑에서 나오는 구간과 뒤집히는 구간. 그 사이와 뒤에는 읽을 시간을 둔다.
const riseFrom = 0.05;
const riseTo = 0.38;
const flipFrom = 0.62;
const flipTo = 0.8;

export interface IntroPose {
  /** 명함이 지갑에서 나온 정도. 0이면 지갑 안, 1이면 다 나왔다. */
  readonly rise: number;
  /** 명함이 뒤집힌 정도. 0이면 앞면, 1이면 뒷면이다. */
  readonly flip: number;
  /** 지금 보이는 면 */
  readonly side: 'front' | 'back';
  /** 화면 귀퉁이에 적을 섹션 이름 */
  readonly label: 'think' | 'about';
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
// 처음과 끝에서 천천히 움직인다.
const ease = (value: number) => value * value * (3 - 2 * value);
const tidy = (value: number) => Math.round(value * 10000) / 10000;

export function poseAt(progress: number): IntroPose {
  const at = clamp(progress);
  const rise = tidy(ease(clamp((at - riseFrom) / (riseTo - riseFrom))));
  // 뒤집히는 구간은 나오는 구간이 끝난 뒤에 있다(테스트가 확인한다).
  const flip = tidy(ease(clamp((at - flipFrom) / (flipTo - flipFrom))));
  return { rise, flip, side: flip < 0.5 ? 'front' : 'back', label: rise < 0.5 ? 'think' : 'about' };
}
