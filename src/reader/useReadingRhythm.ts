import { useEffect, useMemo, useRef, useState } from 'react';
import type { HeatSpot } from '../types/reader.ts';

const MAX_DWELL_SAMPLES = 16;
const MIN_VALID_DWELL_MS = 220;
const MAX_VALID_DWELL_MS = 30_000;
const MAX_HEAT_SPOTS = 24;

export function estimateExpectedDwellMs(
  wordCount: number,
  rollingLinesPerMin: number | null,
  fallbackWpm = 240,
): number {
  const safeWords = Math.max(2, wordCount);
  if (rollingLinesPerMin && rollingLinesPerMin > 0) {
    // Blend measured line cadence gently with word-count scaling
    const baseMs = 60_000 / rollingLinesPerMin;
    const wordFactor = Math.min(1.85, Math.max(0.55, safeWords / 11));
    return Math.round(Math.min(15_000, Math.max(900, baseMs * wordFactor)));
  }
  return Math.round(Math.min(12_000, Math.max(900, (safeWords / fallbackWpm) * 60_000)));
}

export function estimateMinutesLeft(
  pageNumber: number,
  pageCount: number,
  lineIndex: number,
  linesOnPage: number,
  rollingLinesPerMin: number | null,
  avgLinesPerPage = 34,
): { minutesLeft: number | null; progressRatio: number } {
  const safePages = Math.max(1, pageCount);
  const safeLines = Math.max(1, linesOnPage);
  const pageFraction = Math.min(1, Math.max(0, (lineIndex + 1) / safeLines));
  const progressRatio = Math.min(
    1,
    Math.max(0, (pageNumber - 1 + pageFraction) / safePages),
  );

  if (!rollingLinesPerMin || rollingLinesPerMin <= 0.5) {
    return { minutesLeft: null, progressRatio };
  }

  const remainingLinesOnPage = Math.max(0, safeLines - (lineIndex + 1));
  const remainingFullPages = Math.max(0, safePages - pageNumber);
  const estimatedLinesRemaining =
    remainingLinesOnPage + remainingFullPages * Math.max(10, avgLinesPerPage);

  return {
    minutesLeft: Math.max(0.5, Math.round((estimatedLinesRemaining / rollingLinesPerMin) * 2) / 2),
    progressRatio,
  };
}

export interface ReadingRhythmInput {
  enabled: boolean;
  documentKey: string | null;
  pageNumber: number;
  pageCount: number;
  lineIndex: number;
  linesOnPage: number;
  activeLineText: string;
  driftGuardEnabled: boolean;
  fallbackWpm: number;
}

export interface ReadingRhythmState {
  isDrifting: boolean;
  estimatedMinutesLeft: number | null;
  progressRatio: number;
  rollingLinesPerMin: number | null;
  heatSpots: HeatSpot[];
  isRapidStepping: boolean;
  stepToken: number;
}

/**
 * Tracks real reading cadence, passive Drift Guard idle state, ETA ribbon
 * calculations, and subtle reading heat-spots (lines lingered on or revisited).
 */
export function useReadingRhythm(input: ReadingRhythmInput): ReadingRhythmState {
  const {
    enabled,
    documentKey,
    pageNumber,
    pageCount,
    lineIndex,
    linesOnPage,
    activeLineText,
    driftGuardEnabled,
    fallbackWpm,
  } = input;

  const [isDrifting, setIsDrifting] = useState(false);
  const [rollingLinesPerMin, setRollingLinesPerMin] = useState<number | null>(null);
  const [heatSpots, setHeatSpots] = useState<HeatSpot[]>([]);
  const [stepToken, setStepToken] = useState(0);
  const [isRapidStepping, setIsRapidStepping] = useState(false);

  const samplesRef = useRef<number[]>([]);
  const lineCountsRef = useRef<number[]>([]);
  const lastEnteredAtRef = useRef<number>(Date.now());
  const prevPosRef = useRef<{ page: number; line: number; text: string; ratio: number } | null>(null);
  const visitCountsRef = useRef<Map<string, number>>(new Map());
  const heatMapRef = useRef<Map<string, HeatSpot>>(new Map());

  // Reset telemetry when switching documents
  useEffect(() => {
    samplesRef.current = [];
    lineCountsRef.current = [];
    visitCountsRef.current = new Map();
    heatMapRef.current = new Map();
    prevPosRef.current = null;
    lastEnteredAtRef.current = Date.now();
    setRollingLinesPerMin(null);
    setHeatSpots([]);
    setIsDrifting(false);
    setIsRapidStepping(false);
  }, [documentKey]);

  const currentProgressRatio = useMemo(() => {
    const safePages = Math.max(1, pageCount);
    const safeLines = Math.max(1, linesOnPage);
    const pageFraction = Math.min(1, Math.max(0, (lineIndex + 1) / safeLines));
    return Math.min(1, Math.max(0, (pageNumber - 1 + pageFraction) / safePages));
  }, [pageNumber, pageCount, lineIndex, linesOnPage]);

  const expectedDwellMs = useMemo(() => {
    const wc = activeLineText.split(/\s+/).filter(Boolean).length;
    return estimateExpectedDwellMs(wc, rollingLinesPerMin, fallbackWpm);
  }, [activeLineText, rollingLinesPerMin, fallbackWpm]);

  // Update dwell samples, rapid-step flag, revisit counts, and heat spots on line change
  useEffect(() => {
    if (!enabled) return;
    const now = Date.now();
    const prev = prevPosRef.current;

    if (prev && (prev.page !== pageNumber || prev.line !== lineIndex)) {
      const dwellMs = now - lastEnteredAtRef.current;
      const rapid = dwellMs < 155;
      setIsRapidStepping(rapid);
      setStepToken((t) => t + 1);

      if (dwellMs >= MIN_VALID_DWELL_MS && dwellMs <= MAX_VALID_DWELL_MS) {
        samplesRef.current.push(dwellMs);
        if (samplesRef.current.length > MAX_DWELL_SAMPLES) {
          samplesRef.current.shift();
        }
        const avgDwell =
          samplesRef.current.reduce((a, b) => a + b, 0) / samplesRef.current.length;
        if (avgDwell > 0) {
          setRollingLinesPerMin(Math.round((60_000 / avgDwell) * 10) / 10);
        }
      }

      if (linesOnPage > 4) {
        lineCountsRef.current.push(linesOnPage);
        if (lineCountsRef.current.length > 8) lineCountsRef.current.shift();
      }

      // Record heat spot when user lingered > 2.2x expected dwell on previous line
      const prevKey = `${prev.page}:${prev.line}`;
      const visits = visitCountsRef.current.get(prevKey) ?? 1;
      const lingerScore = dwellMs > Math.max(5500, expectedDwellMs * 2.2) && dwellMs < 90_000 ? 1 : 0;
      const revisitScore = visits >= 2 ? 1 : 0;

      if ((lingerScore > 0 || revisitScore > 0) && prev.text.trim().length > 8) {
        const existing = heatMapRef.current.get(prevKey);
        heatMapRef.current.set(prevKey, {
          key: prevKey,
          pageNumber: prev.page,
          lineIndex: prev.line,
          progressRatio: prev.ratio,
          text: prev.text.slice(0, 72),
          score: (existing?.score ?? 0) + lingerScore + revisitScore,
        });
        const sorted = [...heatMapRef.current.values()]
          .sort((a, b) => b.score - a.score)
          .slice(0, MAX_HEAT_SPOTS);
        setHeatSpots(sorted);
      }
    }

    const curKey = `${pageNumber}:${lineIndex}`;
    visitCountsRef.current.set(curKey, (visitCountsRef.current.get(curKey) ?? 0) + 1);
    prevPosRef.current = {
      page: pageNumber,
      line: lineIndex,
      text: activeLineText,
      ratio: currentProgressRatio,
    };
    lastEnteredAtRef.current = now;
    setIsDrifting(false);
  }, [
    enabled,
    pageNumber,
    lineIndex,
    linesOnPage,
    activeLineText,
    currentProgressRatio,
    expectedDwellMs,
  ]);

  // Passive Drift Guard timer (gentle breathing cue after > 2.5x expected dwell)
  useEffect(() => {
    if (!enabled || !driftGuardEnabled) {
      setIsDrifting(false);
      return;
    }

    const driftThresholdMs = Math.max(4200, Math.min(22_000, expectedDwellMs * 2.5));
    let timer = window.setTimeout(() => {
      if (!document.hidden) setIsDrifting(true);
    }, driftThresholdMs);

    const resetIdle = () => {
      setIsDrifting(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!document.hidden) setIsDrifting(true);
      }, driftThresholdMs);
    };

    window.addEventListener('pointerdown', resetIdle, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', resetIdle);
    };
  }, [enabled, driftGuardEnabled, pageNumber, lineIndex, expectedDwellMs]);

  const avgLinesPerPage = useMemo(() => {
    const arr = lineCountsRef.current;
    if (arr.length === 0) return 34;
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }, [linesOnPage, pageNumber]);

  const { minutesLeft, progressRatio } = useMemo(
    () =>
      estimateMinutesLeft(
        pageNumber,
        pageCount,
        lineIndex,
        linesOnPage,
        rollingLinesPerMin,
        avgLinesPerPage,
      ),
    [pageNumber, pageCount, lineIndex, linesOnPage, rollingLinesPerMin, avgLinesPerPage],
  );

  return {
    isDrifting,
    estimatedMinutesLeft: minutesLeft,
    progressRatio,
    rollingLinesPerMin,
    heatSpots,
    isRapidStepping,
    stepToken,
  };
}
