export interface VideoProduceParams {
  audioBlob: Blob;
  title: string;
  workId: string;
  channelLabel: string;
  bpm: number;
  grooveLabel: string;
  coverUrl?: string;
  cueLine?: string;
  signal?: AbortSignal;
  onProgress?: (elapsedSec: number, totalSec: number) => void;
}

export interface VideoProduceResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  durationSec: number;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

async function loadSafeImage(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    if (!url.startsWith('data:') && !url.startsWith('blob:') && !url.startsWith('/')) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawBauhausCoverFallback(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
): void {
  ctx.fillStyle = '#111110';
  ctx.fillRect(x, y, size, size);

  ctx.fillStyle = '#E13B22';
  ctx.fillRect(x + 24, y + 24, size * 0.42, size * 0.42);

  ctx.fillStyle = '#D98218';
  ctx.fillRect(x + size * 0.52, y + 24, size * 0.41, size * 0.22);

  ctx.fillStyle = '#F4F4F0';
  ctx.fillRect(x + 24, y + size * 0.72, size - 48, 22);

  ctx.strokeStyle = '#F4F4F0';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(x + size * 0.68, y + size * 0.54, size * 0.16, 0, Math.PI * 2);
  ctx.stroke();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

export async function renderWorkVideo(
  params: VideoProduceParams
): Promise<VideoProduceResult> {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined') {
    throw new Error('Browser unterstützt lokale Video-Aufnahme (Canvas + MediaRecorder) nicht.');
  }
  if (!params.audioBlob || params.audioBlob.size === 0) {
    throw new Error('Kein Audio-Master vorhanden. Zuerst Jam aufnehmen.');
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API im Browser nicht verfügbar.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx2d = canvas.getContext('2d');
  if (!ctx2d || typeof canvas.captureStream !== 'function') {
    throw new Error('Canvas-Video-Stream wird von diesem Browser nicht unterstützt.');
  }

  const coverImg = await loadSafeImage(params.coverUrl);
  const audioCtx = new AudioCtx();
  let source: AudioBufferSourceNode | null = null;
  let rafId = 0;
  let progressTimer: number | null = null;
  let combinedStream: MediaStream | null = null;

  try {
    await audioCtx.resume();
    const arrayBuffer = await params.audioBlob.arrayBuffer();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    const totalSec = Math.max(1, audioBuffer.duration);

    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;
    const freqData = new Uint8Array(analyser.frequencyBinCount);

    const audioDest = audioCtx.createMediaStreamDestination();
    source = audioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(analyser);
    analyser.connect(audioDest);

    const canvasStream = canvas.captureStream(30);
    combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...audioDest.stream.getAudioTracks(),
    ]);

    const candidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    const mimeType =
      candidates.find(
        (mime) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)
      ) ?? 'video/webm';

    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: 2_200_000,
    });

    recorder.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    const startTime = performance.now();

    const drawFrame = () => {
      analyser.getByteFrequencyData(freqData);
      const elapsedSec = Math.min(totalSec, (performance.now() - startTime) / 1000);
      const progress = Math.min(1, elapsedSec / totalSec);

      // Background
      ctx2d.fillStyle = '#0A0A0A';
      ctx2d.fillRect(0, 0, 1280, 720);

      // Subtle architectural grid lines
      ctx2d.strokeStyle = '#1C1C1A';
      ctx2d.lineWidth = 1;
      for (let gx = 80; gx < 1280; gx += 160) {
        ctx2d.beginPath();
        ctx2d.moveTo(gx, 0);
        ctx2d.lineTo(gx, 720);
        ctx2d.stroke();
      }
      ctx2d.beginPath();
      ctx2d.moveTo(0, 88);
      ctx2d.lineTo(1280, 88);
      ctx2d.moveTo(0, 624);
      ctx2d.lineTo(1280, 624);
      ctx2d.stroke();

      // Header bar
      ctx2d.fillStyle = '#E13B22';
      ctx2d.fillRect(48, 30, 16, 28);
      ctx2d.fillStyle = '#F4F4F0';
      ctx2d.font = 'bold 22px "IBM Plex Mono", monospace';
      ctx2d.fillText('HerrQünstla STUDIO · A VIDEO', 78, 52);

      ctx2d.fillStyle = '#A8A8A0';
      ctx2d.font = '18px "IBM Plex Mono", monospace';
      ctx2d.textAlign = 'right';
      ctx2d.fillText(
        `${params.bpm} BPM · ${params.grooveLabel.toUpperCase()} · ${params.workId.slice(0, 18)}`,
        1232,
        52
      );
      ctx2d.textAlign = 'left';

      // Left cover artwork frame
      const coverX = 48;
      const coverY = 128;
      const coverSize = 440;
      ctx2d.strokeStyle = '#2C2C2A';
      ctx2d.lineWidth = 2;
      ctx2d.strokeRect(coverX - 2, coverY - 2, coverSize + 4, coverSize + 4);

      if (coverImg) {
        try {
          ctx2d.drawImage(coverImg, coverX, coverY, coverSize, coverSize);
        } catch {
          drawBauhausCoverFallback(ctx2d, coverX, coverY, coverSize);
        }
      } else {
        drawBauhausCoverFallback(ctx2d, coverX, coverY, coverSize);
      }

      // Right info & live spectrum panel
      const rightX = 532;
      const rightW = 700;

      ctx2d.fillStyle = '#D98218';
      ctx2d.font = 'bold 16px "IBM Plex Mono", monospace';
      ctx2d.fillText(params.channelLabel.toUpperCase(), rightX, 152);

      ctx2d.fillStyle = '#F4F4F0';
      ctx2d.font = 'bold 38px "IBM Plex Mono", monospace';
      const titleLines = wrapTextLines(ctx2d, params.title || 'HerrQünstla Jam', rightW, 2);
      titleLines.forEach((line, idx) => {
        ctx2d.fillText(line, rightX, 204 + idx * 46);
      });

      // Cue / lyric block
      if (params.cueLine) {
        ctx2d.fillStyle = '#A8A8A0';
        ctx2d.font = '20px "IBM Plex Mono", monospace';
        const cueLines = wrapTextLines(ctx2d, params.cueLine, rightW, 2);
        cueLines.forEach((line, idx) => {
          ctx2d.fillText(line, rightX, 314 + idx * 30);
        });
      }

      // 32-bar real-time FFT spectrum
      const barCount = 32;
      const specY = 568;
      const specMaxH = 164;
      const gap = 6;
      const barW = Math.floor((rightW - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        const binIdx = Math.min(freqData.length - 1, Math.floor((i / barCount) * (freqData.length * 0.72)));
        const norm = freqData[binIdx] / 255;
        const barH = Math.max(6, Math.round(norm * specMaxH));
        const bx = rightX + i * (barW + gap);
        ctx2d.fillStyle = i < 7 ? '#F4F4F0' : i < 20 ? '#D98218' : '#E13B22';
        ctx2d.fillRect(bx, specY - barH, barW, barH);
      }

      // Bottom progress bar + timecode
      ctx2d.fillStyle = '#1E1E1C';
      ctx2d.fillRect(48, 654, 1020, 12);
      ctx2d.fillStyle = '#E13B22';
      ctx2d.fillRect(48, 654, Math.round(1020 * progress), 12);

      ctx2d.fillStyle = '#F4F4F0';
      ctx2d.font = 'bold 20px "IBM Plex Mono", monospace';
      ctx2d.textAlign = 'right';
      ctx2d.fillText(`${formatClock(elapsedSec)} / ${formatClock(totalSec)}`, 1232, 667);
      ctx2d.textAlign = 'left';

      rafId = window.requestAnimationFrame(drawFrame);
    };

    const blob = await new Promise<Blob>((resolve, reject) => {
      let settled = false;
      const finishError = (err: Error) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      const onAbort = () => {
        try {
          source?.stop();
        } catch {
          // Ignore
        }
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          // Ignore
        }
        finishError(new Error('Video-Render abgebrochen.'));
      };

      if (params.signal?.aborted) {
        onAbort();
        return;
      }
      params.signal?.addEventListener('abort', onAbort, { once: true });

      recorder.onerror = () => {
        finishError(new Error('MediaRecorder-Fehler beim Video-Export.'));
      };

      recorder.onstop = () => {
        params.signal?.removeEventListener('abort', onAbort);
        if (settled) return;
        settled = true;
        resolve(new Blob(chunks, { type: mimeType }));
      };

      source!.onended = () => {
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // Ignore
          }
        }
      };

      recorder.start(250);
      drawFrame();
      progressTimer = window.setInterval(() => {
        const elapsed = Math.min(totalSec, (performance.now() - startTime) / 1000);
        params.onProgress?.(elapsed, totalSec);
      }, 250);
      source!.start(0);
    });

    const slug =
      params.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32) || 'herrquenstla-video';

    return {
      blob,
      filename: `${slug}-${params.workId.slice(0, 14)}.webm`,
      mimeType,
      durationSec: Math.round(totalSec),
    };
  } finally {
    if (rafId) window.cancelAnimationFrame(rafId);
    if (progressTimer !== null) window.clearInterval(progressTimer);
    if (source) {
      try {
        source.disconnect();
      } catch {
        // Ignore
      }
    }
    if (combinedStream) {
      combinedStream.getTracks().forEach((t) => t.stop());
    }
    try {
      await audioCtx.close();
    } catch {
      // Ignore
    }
  }
}
