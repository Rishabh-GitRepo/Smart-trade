import { useEffect, useState } from 'react';
import {
  loadDrawings,
  saveDrawings,
  type ChartDrawing,
  type DrawingToolType,
} from '../utils/drawings';

export function useDrawingTools(drawingScope: string) {
  const [drawings, setDrawings] = useState<ChartDrawing[]>(() => loadDrawings(drawingScope));
  const [activeTool, setActiveTool] = useState<DrawingToolType>('cursor');
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [hasPendingAnchor, setHasPendingAnchor] = useState(false);
  const [panZoomEnabled, setPanZoomEnabled] = useState(true);

  useEffect(() => {
    setDrawings(loadDrawings(drawingScope));
    setActiveTool('cursor');
    setSelectedDrawingId(null);
    setHasPendingAnchor(false);
  }, [drawingScope]);

  useEffect(() => {
    saveDrawings(drawingScope, drawings);
  }, [drawingScope, drawings]);

  const addDrawing = (next: ChartDrawing) => {
    setDrawings((prev) => [...prev, next]);
    setSelectedDrawingId(next.id);
    setActiveTool('cursor');
  };

  const updateDrawing = (updated: ChartDrawing) => {
    setDrawings((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
  };

  const deleteDrawing = (id: string) => {
    setDrawings((prev) => prev.filter((d) => d.id !== id));
    setSelectedDrawingId((cur) => (cur === id ? null : cur));
  };

  const undoLast = () => {
    setDrawings((prev) => {
      const removed = prev[prev.length - 1];
      if (removed && removed.id === selectedDrawingId) {
        setSelectedDrawingId(null);
      }
      return prev.slice(0, -1);
    });
  };

  const deleteSelectedOrClear = () => {
    if (selectedDrawingId) {
      deleteDrawing(selectedDrawingId);
      return;
    }
    setDrawings([]);
    setSelectedDrawingId(null);
  };

  return {
    drawings,
    activeTool,
    setActiveTool,
    selectedDrawingId,
    setSelectedDrawingId,
    hasPendingAnchor,
    setHasPendingAnchor,
    panZoomEnabled,
    togglePanZoom: () => setPanZoomEnabled((v) => !v),
    addDrawing,
    updateDrawing,
    deleteDrawing,
    undoLast,
    deleteSelectedOrClear,
  };
}
