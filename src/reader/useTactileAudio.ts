import { useCallback, useRef } from 'react';

export type TactileCueKind = 'line' | 'paragraph' | 'page' | 'anchor';

/**
 * Pure Web Audio API tactile micro-tick synthesizer.
 * Zero network requests, zero audio asset files.
 * Default OFF; gracefully no-ops when Web Audio is unavailable.
 */
export function useTactileAudio(enabled: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  const noiseBufferRef = useRef<AudioBuffer | null>(null);

  const ensureContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    const ctx = ctxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    if (!noiseBufferRef.current) {
      const length = Math.floor(ctx.sampleRate * 0.024);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        // Exponentially decaying soft white noise burst
        const env = Math.exp(-i / (ctx.sampleRate * 0.0022));
        data[i] = (Math.random() * 2 - 1) * env;
      }
      noiseBufferRef.current = buffer;
    }
    return ctx;
  }, []);

  const playTick = useCallback(
    (kind: TactileCueKind) => {
      if (!enabled) return;
      try {
        const ctx = ensureContext();
        const buffer = noiseBufferRef.current;
        if (!ctx || !buffer) return;

        const now = ctx.currentTime;
        const source = ctx.createBufferSource();
        source.buffer = buffer;

        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        if (kind === 'line') {
          // Ultra-soft 3ms crisp paper detent
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(1950, now);
          filter.Q.setValueAtTime(2.6, now);
          gain.gain.setValueAtTime(0.055, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.012);
        } else if (kind === 'paragraph') {
          // Slightly warmer, deeper breath-mark thock
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(680, now);
          gain.gain.setValueAtTime(0.09, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.024);
        } else if (kind === 'page') {
          // Soft double-paper turn whisper
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(980, now);
          filter.Q.setValueAtTime(1.1, now);
          gain.gain.setValueAtTime(0.085, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
        } else {
          // Clean subtle rubber-band snap back for anchors
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(1320, now);
          filter.Q.setValueAtTime(3.2, now);
          gain.gain.setValueAtTime(0.065, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
        }

        source.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        source.start(now);
      } catch {
        // Ignore audio playback errors (e.g., strict autoplay policy)
      }
    },
    [enabled, ensureContext],
  );

  return { playTick };
}
