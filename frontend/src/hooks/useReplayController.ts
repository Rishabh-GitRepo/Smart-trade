import { useCallback, useEffect, useState } from 'react';
import type { CandleBar, ReplayState } from '../types/engine';

const MIN_VISIBLE_BARS = 5;

export function useReplayController(bars: CandleBar[]) {
  const maxIndex = Math.max(0, bars.length - 1);

  const [replay, setReplay] = useState<ReplayState>({
    cursorIndex: maxIndex,
    isPlaying: false,
    speed: 4,
  });

  // Reset cursor to end whenever a new engine run is loaded.
  useEffect(() => {
    setReplay({
      cursorIndex: Math.max(0, bars.length - 1),
      isPlaying: false,
      speed: 4,
    });
  }, [bars]);

  useEffect(() => {
    if (!replay.isPlaying) return undefined;
    const intervalMs = Math.max(40, Math.round(1000 / replay.speed));

    const timer = window.setInterval(() => {
      setReplay((prev) => {
        if (prev.cursorIndex >= maxIndex) {
          return { ...prev, isPlaying: false };
        }
        return { ...prev, cursorIndex: prev.cursorIndex + 1 };
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [replay.isPlaying, replay.speed, maxIndex]);

  const togglePlay = useCallback(() => {
    setReplay((prev) => {
      if (!prev.isPlaying && prev.cursorIndex >= maxIndex) {
        return { ...prev, cursorIndex: Math.min(MIN_VISIBLE_BARS, maxIndex), isPlaying: true };
      }
      return { ...prev, isPlaying: !prev.isPlaying };
    });
  }, [maxIndex]);

  const pause = useCallback(() => {
    setReplay((prev) => ({ ...prev, isPlaying: false }));
  }, []);

  const stepForward = useCallback(() => {
    setReplay((prev) => ({
      ...prev,
      isPlaying: false,
      cursorIndex: Math.min(maxIndex, prev.cursorIndex + 1),
    }));
  }, [maxIndex]);

  const stepBackward = useCallback(() => {
    setReplay((prev) => ({
      ...prev,
      isPlaying: false,
      cursorIndex: Math.max(0, prev.cursorIndex - 1),
    }));
  }, []);

  const resetToStart = useCallback(() => {
    setReplay((prev) => ({
      ...prev,
      isPlaying: false,
      cursorIndex: Math.min(MIN_VISIBLE_BARS, maxIndex),
    }));
  }, [maxIndex]);

  const jumpToEnd = useCallback(() => {
    setReplay((prev) => ({
      ...prev,
      isPlaying: false,
      cursorIndex: maxIndex,
    }));
  }, [maxIndex]);

  const setCursorIndex = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(maxIndex, idx));
      setReplay((prev) => ({ ...prev, isPlaying: false, cursorIndex: clamped }));
    },
    [maxIndex],
  );

  const jumpToTime = useCallback(
    (unixSeconds: number) => {
      if (bars.length === 0) return;
      const found = bars.findIndex((b) => b.time >= unixSeconds);
      const targetIdx = found === -1 ? maxIndex : found;
      setReplay((prev) => ({ ...prev, isPlaying: false, cursorIndex: targetIdx }));
    },
    [bars, maxIndex],
  );

  const setSpeed = useCallback((speed: number) => {
    setReplay((prev) => ({ ...prev, speed }));
  }, []);

  return {
    replay,
    maxIndex,
    togglePlay,
    pause,
    stepForward,
    stepBackward,
    resetToStart,
    jumpToEnd,
    setCursorIndex,
    jumpToTime,
    setSpeed,
  };
}
