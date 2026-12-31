export const isMobileDevice = () =>
  /Android|iPhone|iPad|iPod|Mobile/i.test(globalThis.navigator?.userAgent);
