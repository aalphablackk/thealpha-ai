/** Scroll geometry is independent of the browser and can be tested directly. */
const LATEST_THRESHOLD = 48;
export type ScrollGeometry = Pick<HTMLElement,"scrollTop"|"scrollHeight"|"clientHeight">;

export function latestScrollTop(pane: ScrollGeometry) {
  return Math.max(0,pane.scrollHeight-pane.clientHeight);
}
export function isNearLatest(pane: ScrollGeometry) {
  return latestScrollTop(pane)-pane.scrollTop <= LATEST_THRESHOLD;
}
