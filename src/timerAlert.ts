// An acknowledged alarm: two oscillators generate a continuous alternating
// tone until the user stops it. No timers are needed to keep audio repeating.
export function createTimerAlert() {
  let context: AudioContext | null = null;
  let active: { tone: OscillatorNode; modulation: OscillatorNode; gain: GainNode; depth: GainNode } | null = null;
  function stop() {
    if (!active) return;
    const nodes = active;
    active = null;
    // Disconnect first to silence immediately, even if stopping a node fails.
    for (const node of [nodes.tone, nodes.modulation, nodes.gain, nodes.depth]) node.disconnect();
    for (const node of [nodes.tone, nodes.modulation]) {
      try { node.stop(); } catch { /* Already stopped. */ }
    }
  }
  return {
    prime() {
      try {
        if (!context && typeof AudioContext !== "undefined") context = new AudioContext();
        if (context?.state === "suspended") void context.resume().catch(() => {});
      } catch { /* The visible alarm remains available. */ }
    },
    play(): boolean {
      if (active) return true;
      const audio = context;
      if (!audio || audio.state !== "running") return false;
      try {
        const tone = audio.createOscillator();
        const modulation = audio.createOscillator();
        const gain = audio.createGain();
        const depth = audio.createGain();
        active = { tone, modulation, gain, depth };
        tone.type = "sine";
        tone.frequency.value = 720;
        modulation.type = "square";
        modulation.frequency.value = 1.8;
        depth.gain.value = 90;
        gain.gain.value = 0.14;
        modulation.connect(depth);
        depth.connect(tone.frequency);
        tone.connect(gain);
        gain.connect(audio.destination);
        tone.start();
        modulation.start();
        return true;
      } catch {
        stop();
        return false;
      }
    },
    stop,
    close() {
      stop();
      if (context && context.state !== "closed") void context.close().catch(() => {});
      context = null;
    },
  };
}
