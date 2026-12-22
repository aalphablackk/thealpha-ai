"use client";
import { useEffect, useRef } from "react";
export default function Core({ active }: { active: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext("2d")!;
    const TAU = 2 * Math.PI,
      sin = Math.sin,
      cos = Math.cos;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0,
      last = -1000,
      seed = 3295;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const motes = Array.from({ length: 1380 }, () => [
      rand() * TAU,
      rand(),
      rand(),
      rand(),
    ]);
    const stars = Array.from({ length: 1050 }, () => [
      rand() * TAU,
      rand(),
      rand(),
      rand(),
    ]);
    function arc(
      r: number,
      start: number,
      end: number,
      w: number,
      color: string,
      alpha = 1,
    ) {
      c.globalAlpha = alpha;
      c.beginPath();
      c.arc(0, 0, r, start, end);
      c.strokeStyle = color;
      c.lineWidth = w;
      c.stroke();
    }
    function glow(r: number, colors: [number, string][]) {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
      for (const [at, color] of colors) g.addColorStop(at, color);
      c.globalAlpha = 1;
      c.fillStyle = g;
      c.fillRect(-r, -r, r * 2, r * 2);
    }
    const aqua = "#49deff",
      white = "#c9fcff",
      blue = "#168aff";
    function draw(ms: number) {
      raf = requestAnimationFrame(draw);
      if (
        document.hidden ||
        ms - last < (motion.matches ? 1000 : active ? 30 : 41)
      )
        return;
      last = ms;
      const t = motion.matches ? 0 : ms * 0.001 * (active ? 2 : 1);
      c.setTransform(1.5, 0, 0, 1.5, 540, 540);
      c.clearRect(-360, -360, 720, 720);
      c.globalCompositeOperation = "lighter";
      glow(359, [
        [0, "#004cf577"],
        [0.45, "#006cec42"],
        [0.68, "#0068ef21"],
        [1, "#005dea00"],
      ]);
      for (const [a, b, s, q] of stars) {
        const r = 150 + 195 * b;
        const angle = a + t * 0.054 * (1 - q);
        c.fillStyle = q > 0.8 ? white : aqua;
        c.globalAlpha = (0.4 + 0.35 * sin(t * 1.7 + s * 130)) * (1 - b ** 3);
        c.fillRect(cos(angle) * r, sin(angle) * r, s * 2 + 0.5, s * 2 + 0.5);
      }
      for (const r of [163, 170, 196, 208, 241, 252, 282, 304])
        arc(r, 0, TAU, 1, aqua, r === 252 ? 0.45 : 0.19);
      for (const [r, n, w, spin] of [
        [301, 120, 1.6, 0.019],
        [268, 240, 1.2, -0.03],
        [232, 144, 2.4, 0.045],
        [194, 180, 1, -0.07],
        [162, 100, 2, 0.12],
      ]) {
        c.save();
        c.rotate(t * spin);
        for (let i = 0; i < n; i++) {
          const major = i % 6 === 0;
          const len = r === 232 ? (major ? 19 : 12) : major ? 10 : 4;
          c.fillStyle = major ? white : aqua;
          c.globalAlpha = (major ? 0.88 : 0.46) * (r === 301 ? 0.46 : 1);
          c.fillRect(-w / 2, r - len, w, len);
          c.rotate(TAU / n);
        }
        c.restore();
      }
      for (const [r, n, width, spin, portion, alpha] of [
        [282, 4, 2, -0.04, 0.3, 0.8],
        [253, 3, 4, 0.087, 0.18, 0.86],
        [247, 3, 1.5, 0.087, 0.26, 0.6],
        [205, 5, 2.4, -0.055, 0.56, 0.68],
        [180, 8, 5, 0.14, 0.78, 0.3],
        [176, 8, 1.5, 0.14, 0.78, 0.55],
        [151, 3, 1.6, -0.21, 0.62, 0.92],
      ]) {
        for (let i = 0; i < n; i++) {
          const a = (TAU * i) / n + t * spin + r;
          arc(r, a, a + (TAU * portion) / n, width, aqua, alpha);
          arc(r, a, a + 0.024, width + 1, white, 0.95);
        }
      }
      for (let i = 0; i < 4; i++) {
        c.save();
        c.rotate((i * TAU) / 4);
        c.fillStyle = aqua;
        c.globalAlpha = 0.95;
        c.beginPath();
        c.moveTo(-6, 289);
        c.lineTo(6, 289);
        c.lineTo(0, 279);
        c.fill();
        c.fillRect(-1, 300, 2, 17);
        c.restore();
      }
      for (let i = 0; i < 10; i++) {
        const a = (i * TAU) / 10 - t * 0.04;
        c.save();
        c.rotate(a);
        c.translate(282, 0);
        glow(10, [
          [0, white],
          [0.24, "#10c5ffbc"],
          [1, "#006aff00"],
        ]);
        c.restore();
      }
      c.save();
      c.scale(1, 0.014);
      glow(355, [
        [0, "#c3ffff"],
        [0.44, "#1abdff66"],
        [1, "#046def00"],
      ]);
      c.restore();
      const k = 1 + sin(t * 2.1) * (active ? 0.07 : 0.026);
      c.save();
      c.scale(k, k);
      glow(152, [
        [0, "#00c2ff88"],
        [0.48, "#0036af55"],
        [0.76, "#004ddb62"],
        [0.86, "#008cff60"],
        [0.91, "#007aff33"],
        [1, "#0033ff00"],
      ]);
      // Fine curved strands form a shifting, translucent shell around the light.
      for (let j = 0; j < 68; j++) {
        const p = (j / 68) * TAU;
        c.beginPath();
        for (let i = 0; i <= 200; i++) {
          const u = (i * TAU) / 200;
          const r =
            119 +
            sin(u * 3 + p + t) * 11 +
            cos(u * 5 - p * 3 - t * 0.73) * 6 +
            sin(u * 2 + p * 7 + t * 0.4) * 6;
          const x = r * cos(u),
            y = r * sin(u) * (j % 4 === 0 ? 0.74 : 1);
          const a = p * 0.5 + t * 0.18;
          c.lineTo(x * cos(a) - y * sin(a), x * sin(a) + y * cos(a));
        }
        c.lineWidth = j % 7 ? 0.85 : 1.5;
        c.globalAlpha = j % 7 ? 0.18 : 0.32;
        c.strokeStyle = j % 3 ? blue : aqua;
        c.stroke();
      }
      for (const [a, b, s, q] of motes) {
        const u = a + t * (0.18 + 0.3 * q);
        const r =
          129 * Math.sqrt(1 - b * b) * (1 + 0.048 * sin(4 * u + q * 3 + t));
        c.fillStyle = q > 0.65 ? white : aqua;
        c.globalAlpha = 0.25 + 0.62 * s;
        c.fillRect(r * cos(u), r * sin(u), s * 2 + 0.3, s * 2 + 0.3);
      }
      for (let i = 0; i < 22; i++) {
        let a = t * 0.25 + i * 2.4;
        c.save();
        c.rotate(a);
        c.scale(1, 0.24 + 0.65 * (1 + cos(i * 3 + t * 0.35)) * 0.5);
        arc(100 + sin(a) * 27, 0, TAU, 1, aqua, 0.2);
        c.restore();
      }
      glow(108, [
        [0, "#ffffff"],
        [0.15, "#cbffff"],
        [0.29, "#10cfff"],
        [0.5, "#0081ff99"],
        [1, "#006dff00"],
      ]);
      c.save();
      c.scale(1, 0.06);
      glow(157, [
        [0, white],
        [0.45, "#43cfff85"],
        [1, "#10bbff00"],
      ]);
      c.restore();
      c.restore();
      c.globalAlpha = 1;
    }
    draw(performance.now());
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return <canvas width="1080" height="1080" ref={ref} aria-hidden="true" />;
}
