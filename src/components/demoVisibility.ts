/**
 * 데모가 화면에 충분히 들어왔는지 판단한다. 저절로 재생을 시작할 시점을 정하는 데 쓴다.
 * 보통은 요소의 60%가 보일 때이고, 요소가 화면보다 길어 그럴 수 없으면 화면 절반을 채웠을 때다.
 */
export function isWellInView(visibleHeight: number, elementHeight: number, viewportHeight: number): boolean {
  if (elementHeight <= 0 || viewportHeight <= 0) return false;
  return visibleHeight >= Math.min(elementHeight * 0.6, viewportHeight * 0.5);
}
