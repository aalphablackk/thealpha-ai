// Prime Web Audio from a deliberate user interaction, then play independent
// of the assistant's reply mode. Browser audio/device policies still apply.
export function createTimerAlert() {
  let context: AudioContext | null = null;
  return {
    prime() {
      try {
        if (!context && typeof AudioContext !== "undefined") context = new AudioContext();
        if (context?.state === "suspended") void context.resume().catch(() => {});
      } catch { /* The visual alert remains available. */ }
    },
    play(): boolean {
      const audio = context;
      if (!audio || audio.state !== "running") return false;
      try {
        for (let i = 0; i < 3; i++) {
          const start = audio.currentTime + i * 0.25;
          const oscillator = audio.createOscillator();
          const gain = audio.createGain();
          oscillator.frequency.value = i === 1 ? 784 : 660;
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
          oscillator.connect(gain);
          gain.connect(audio.destination);
          oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
          oscillator.start(start);
          oscillator.stop(start + 0.21);
        }
        return true;
      } catch { return false; }
    },
    close() {
      if (context && context.state !== "closed") void context.close().catch(() => {});
      context = null;
    },
  };
}
