import { useEffect, useRef } from "react";

interface AudioWaveformBarProps {
  stream: MediaStream | null;
  tone?: "dark" | "light";
  className?: string;
}

const BAR_WIDTH = 3;
const BAR_GAP = 3;
const BAR_STEP = BAR_WIDTH + BAR_GAP;
const SAMPLE_INTERVAL_MS = 55;
const MIN_BAR_HEIGHT = 3;

function drawRoundedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.fill();
}

export function AudioWaveformBar({
  stream,
  tone = "dark",
  className = "h-8 w-full",
}: AudioWaveformBarProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let cssWidth = Math.max(1, canvas.clientWidth);
    let cssHeight = Math.max(1, canvas.clientHeight);
    let barCount = Math.max(8, Math.floor((cssWidth + BAR_GAP) / BAR_STEP));
    let samples: number[] = Array.from({ length: barCount }, () => 0);

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cssWidth = Math.max(1, canvas.clientWidth);
      cssHeight = Math.max(1, canvas.clientHeight);
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const nextCount = Math.max(8, Math.floor((cssWidth + BAR_GAP) / BAR_STEP));
      if (nextCount !== barCount) {
        if (nextCount > samples.length) {
          const pad = Array.from({ length: nextCount - samples.length }, () => 0);
          samples = [...pad, ...samples];
        } else {
          samples = samples.slice(samples.length - nextCount);
        }
        barCount = nextCount;
      }
    };

    const renderFrame = () => {
      ctx.clearRect(0, 0, cssWidth, cssHeight);
      const maxBarHeight = Math.max(MIN_BAR_HEIGHT + 2, cssHeight - 4);
      const totalWidth = barCount * BAR_STEP - BAR_GAP;
      const startX = Math.max(0, (cssWidth - totalWidth) / 2);
      const centerY = cssHeight / 2;
      const activeRgb = tone === "dark" ? "125, 211, 252" : "22, 116, 184";
      const idleRgb = tone === "dark" ? "186, 230, 253" : "148, 163, 184";
      const fadeEdges = Math.min(6, Math.floor(barCount / 6));

      for (let i = 0; i < barCount; i++) {
        const amp = samples[i] ?? 0;
        const barH = MIN_BAR_HEIGHT + amp * (maxBarHeight - MIN_BAR_HEIGHT);
        const x = startX + i * BAR_STEP;
        const y = centerY - barH / 2;
        const edgeFade = i < fadeEdges ? 0.32 + (i / Math.max(1, fadeEdges)) * 0.68 : 1;
        const baseAlpha = amp > 0.04 ? Math.min(1, 0.78 + amp * 0.22) : 0.48;
        ctx.fillStyle =
          amp > 0.04
            ? `rgba(${activeRgb}, ${(baseAlpha * edgeFade).toFixed(3)})`
            : `rgba(${idleRgb}, ${(baseAlpha * edgeFade).toFixed(3)})`;
        drawRoundedBar(ctx, x, y, BAR_WIDTH, barH, BAR_WIDTH / 2);
      }
    };

    syncSize();
    renderFrame();

    const observer = new ResizeObserver(() => {
      syncSize();
      renderFrame();
    });
    observer.observe(canvas);

    if (!stream || prefersReduced) {
      return () => {
        observer.disconnect();
      };
    }

    let audioCtx: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let analyser: AnalyserNode | null = null;
    let dataArray: Uint8Array<ArrayBuffer> | null = null;
    let peakSinceSample = 0;
    let lastSampleAt = performance.now();
    let rafId: number | null = null;

    try {
      const AudioCtxCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxCtor) {
        audioCtx = new AudioCtxCtor();
        if (audioCtx.state === "suspended") {
          void audioCtx.resume().catch(() => {});
        }
        source = audioCtx.createMediaStreamSource(stream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.6;
        source.connect(analyser);
        dataArray = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      }
    } catch {
      // Fallback: tetap tampilkan titik tenang jika Web Audio dibatasi browser.
    }

    const tick = (now: number) => {
      if (analyser && dataArray) {
        analyser.getByteTimeDomainData(dataArray);
        let sumSq = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const centered = ((dataArray[i] ?? 128) - 128) / 128;
          sumSq += centered * centered;
        }
        const rms = Math.sqrt(sumSq / dataArray.length);
        const normalized = rms < 0.01 ? 0 : Math.min(1, Math.pow(rms * 3.8, 0.72));
        if (normalized > peakSinceSample) peakSinceSample = normalized;
      }

      if (now - lastSampleAt >= SAMPLE_INTERVAL_MS) {
        lastSampleAt = now;
        samples.push(peakSinceSample);
        if (samples.length > barCount) {
          samples.splice(0, samples.length - barCount);
        }
        peakSinceSample = 0;
        renderFrame();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      if (source) {
        try {
          source.disconnect();
        } catch {
          // ignore disconnect race
        }
      }
      if (audioCtx && audioCtx.state !== "closed") {
        void audioCtx.close().catch(() => {});
      }
    };
  }, [stream, tone]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label="Gelombang suara mikrofon saat merekam"
      className={className}
    />
  );
}
