// Local sound-energy detection only: no recording, transcription or upload.
export function createVoiceActivityDetector({
  holdMs = 80,
  minRms = 0.006,
  warmupMs = 50,
  onLevel,
}: {
  holdMs?: number;
  minRms?: number;
  warmupMs?: number;
  onLevel?: (rms: number, threshold: number) => void;
} = {}) {
  let first: number | null = null;
  let hot: number | null = null;
  let ambient = 0.0015;
  let fired = false;
  return (rms: number, at: number) => {
    if (fired || !Number.isFinite(rms) || !Number.isFinite(at)) return false;
    first ??= at;
    const threshold = Math.max(minRms, ambient * 2.6);
    onLevel?.(rms, threshold);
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

async function acquireEchoSafeStream(signal: AbortSignal) {
  if (signal.aborted) return null;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: false,
  });
  const stop = () => stream.getTracks().forEach((track) => track.stop());
  if (signal.aborted) {
    stop();
    return null;
  }
  if (stream.getAudioTracks()[0]?.getSettings().echoCancellation !== true) {
    stop();
    throw Error("Browser did not confirm echo cancellation.");
  }
  return stream;
}

/**
 * One AudioContext for an explicit call. Preflight checks permission and echo
 * safe capture, then releases the track. Each answer uses a fresh short-lived
 * capture; audio is never routed to audio.destination.
 */
export function createInterruptionSession() {
  if (
    !navigator.mediaDevices?.getUserMedia ||
    typeof AudioContext === "undefined"
  )
    throw Error(
      "Hands-free microphone detection is unavailable in this browser.",
    );
  const audio = new AudioContext();
  function ensureAudioRunning() {
    if (audio.state === "running") return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(Error("Browser audio setup was blocked.")),
        1200,
      );
      void audio.resume().then(
        () => {
          clearTimeout(timeout);
          resolve();
        },
        (error) => {
          clearTimeout(timeout);
          reject(error);
        },
      );
    });
  }
  const ready = ensureAudioRunning();
  // The click initiating call setup can unlock the AudioContext immediately.
  void ready.catch(() => {});
  let closed = false;
  let capture: AbortController | null = null;

  async function prepare(signal: AbortSignal) {
    await ready;
    if (signal.aborted || closed) return;
    const stream = await acquireEchoSafeStream(signal);
    stream?.getTracks().forEach((track) => track.stop());
  }
  async function listen(
    signal: AbortSignal,
    onVoice: () => void,
    onLevel?: (rms: number, threshold: number) => void,
  ) {
    await ready;
    if (closed || signal.aborted) return;
    await ensureAudioRunning();
    if (closed || signal.aborted) return;
    // No concurrent detectors within one call.
    capture?.abort();
    const local = new AbortController();
    capture = local;
    let stream: MediaStream | null = null;
    let source: MediaStreamAudioSourceNode | undefined;
    let analyser: AnalyserNode | undefined;
    let interval: ReturnType<typeof setInterval> | undefined;
    let done = false;
    function release() {
      if (done) return;
      done = true;
      if (interval !== undefined) clearInterval(interval);
      source?.disconnect?.();
      analyser?.disconnect?.();
      stream?.getTracks().forEach((track) => track.stop());
      if (capture === local) capture = null;
      signal.removeEventListener("abort", cancel);
    }
    function cancel() {
      local.abort();
      release();
    }
    signal.addEventListener("abort", cancel, { once: true });
    local.signal.addEventListener("abort", release, { once: true });
    try {
      stream = await acquireEchoSafeStream(local.signal);
      if (!stream || done || closed || signal.aborted) {
        stream?.getTracks().forEach((track) => track.stop());
        release();
        return;
      }
      source = audio.createMediaStreamSource(stream);
      analyser = audio.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const detect = createVoiceActivityDetector({ onLevel });
      interval = setInterval(() => {
        if (done || signal.aborted || !analyser) return;
        analyser.getFloatTimeDomainData(samples);
        const rms = Math.sqrt(
          samples.reduce((sum, v) => sum + v * v, 0) / samples.length,
        );
        if (detect(rms, performance.now())) {
          release(); // Release the detector's microphone before speech recognition.
          onVoice();
        }
      }, 25);
    } catch (error) {
      release();
      throw error;
    }
  }
  function close() {
    if (closed) return;
    closed = true;
    capture?.abort();
    capture = null;
    if (audio.state !== "closed") void audio.close().catch(() => {});
  }
  return { prepare, listen, close };
}

/** Single-response adapter retained for standalone checks and consumers. */
export async function listenForInterruption(
  signal: AbortSignal,
  onVoice: () => void,
) {
  if (signal.aborted) return;
  const session = createInterruptionSession();
  const close = () => {
    signal.removeEventListener("abort", close);
    session.close();
  };
  signal.addEventListener("abort", close, { once: true });
  try {
    await session.listen(signal, () => {
      close();
      onVoice();
    });
  } catch (error) {
    close();
    throw error;
  }
}
