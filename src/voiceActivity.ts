// Experimental local energy detector. It never records or transcribes audio.
// Echo cancellation + a headset reduce playback false triggers.
export function createVoiceActivityDetector({
  holdMs = 150,
  minRms = 0.025,
  warmupMs = 120,
} = {}) {
  let first: number | null = null,
    hot: number | null = null,
    ambient = 0.004,
    fired = false;
  return (rms: number, at: number) => {
    if (fired || !Number.isFinite(rms) || !Number.isFinite(at)) return false;
    first ??= at;
    const threshold = Math.max(minRms, ambient * 3.2);
    if (at - first < warmupMs) {
      if (rms < threshold) ambient = ambient * 0.9 + rms * 0.1;
      return false;
    }
    if (rms >= threshold) {
      hot ??= at;
      if (at - hot >= holdMs) {
        fired = true;
        return true;
      }
    } else {
      hot = null;
      ambient = ambient * 0.95 + rms * 0.05;
    }
    return false;
  };
}
export async function listenForInterruption(
  signal: AbortSignal,
  onVoice: () => void,
) {
  if (signal.aborted) return;
  if (
    !navigator.mediaDevices?.getUserMedia ||
    typeof AudioContext === "undefined"
  )
    throw Error("Hands-free interruption is unavailable on this browser.");
  // Only call this within an opted-in, visible call and while answering.
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    },
    video: false,
  });
  let audio: AudioContext | undefined;
  let interval: ReturnType<typeof setInterval> | undefined;
  let done = false;
  function close() {
    if (done) return;
    done = true;
    if (interval !== undefined) clearInterval(interval);
    for (const track of stream.getTracks()) track.stop();
    if (audio && audio.state !== "closed") void audio.close().catch(() => {});
    signal.removeEventListener("abort", close);
  }
  if (signal.aborted) {
    close();
    return;
  }
  signal.addEventListener("abort", close, { once: true });
  try {
    // Do not run a detector against unchecked speaker echo.
    if (stream.getAudioTracks()[0]?.getSettings().echoCancellation !== true)
      throw Error(
        "Echo cancellation is unavailable. Use Interrupt and speak manually.",
      );
    audio = new AudioContext();
    if (audio.state === "suspended") await audio.resume();
    if (signal.aborted || done) {
      close();
      return;
    }
    const source = audio.createMediaStreamSource(stream);
    const analyser = audio.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser); // Deliberately NOT connected to audio.destination.
    const samples = new Float32Array(analyser.fftSize);
    const detect = createVoiceActivityDetector();
    interval = setInterval(() => {
      if (signal.aborted || done) return;
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(
        samples.reduce((sum, v) => sum + v * v, 0) / samples.length,
      );
      if (detect(rms, performance.now())) {
        close(); // Release VAD track BEFORE reopening speech recognition.
        onVoice();
      }
    }, 30);
  } catch (err) {
    close();
    throw err;
  }
}
