// Auto-follow-up scheduler. No microphone starts on load or after cancellation.
export function createCallLifecycle(
  onListen: () => void,
  onChange: (active: boolean) => void,
  delay = 350,
) {
  let active = false,
    paused = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function cancelTimer() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }
  function next(wait = delay) {
    cancelTimer();
    if (!active || paused) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (active && !paused) onListen();
    }, wait);
  }
  function start(schedule = true) {
    if (active) return;
    active = true;
    paused = false;
    onChange(true);
    if (schedule) next(0);
  }
  function end() {
    cancelTimer();
    if (active) {
      active = false;
      paused = false;
      onChange(false);
    }
  }
  function pause() {
    if (active) {
      paused = true;
      cancelTimer();
    }
  }
  function resume(schedule = true) {
    if (active && paused) {
      paused = false;
      if (schedule) next();
    }
  }
  return {
    start,
    end,
    next,
    pause,
    resume,
    cancelTimer,
    isActive: () => active,
  };
}
