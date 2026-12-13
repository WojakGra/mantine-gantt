import { useMemo, useRef, type RefObject } from 'react';

type Mode = 'day' | 'week' | 'month';
interface GanttActions {
  setViewMode(mode: Mode): void;
  search(query: string): boolean;
  toggleFullscreen(): void;
  scrollToToday(): void;
  scrollToDate(date: Date): void;
  scrollToTask(id: string): void;
  zoomIn(): void;
  zoomOut(): void;
  fitToView(): void;
  expandAll(): void;
  collapseAll(): void;
  expandTask(id: string): void;
  collapseTask(id: string): void;
  selectTask(id: string): void;
  clearSelection(): void;
}

export interface GanttController extends GanttActions {
  /** @internal Bound to one mounted chart. */
  subscribe(listener: () => void): () => void;
  snapshot(): string;
  publish(mode: Mode, zoom: boolean): void;
  ref: RefObject<GanttActions | null>;
}

export function useGantt(): GanttController {
  const ref = useRef<GanttActions | null>(null);
  return useMemo<GanttController>(() => {
    const listeners = new Set<() => void>();
    let state = 'day:true';
    return {
      ref,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      snapshot: () => state,
      publish: (mode, zoom) => {
        const next = `${mode}:${zoom}`;
        if (next !== state) {
          state = next;
          listeners.forEach((listener) => listener());
        }
      },
      setViewMode: (mode) => ref.current?.setViewMode(mode),
      search: (query) => ref.current?.search(query) ?? false,
      toggleFullscreen: () => ref.current?.toggleFullscreen(),
      scrollToToday: () => ref.current?.scrollToToday(),
      scrollToDate: (date) => ref.current?.scrollToDate(date),
      scrollToTask: (id) => ref.current?.scrollToTask(id),
      zoomIn: () => ref.current?.zoomIn(),
      zoomOut: () => ref.current?.zoomOut(),
      fitToView: () => ref.current?.fitToView(),
      expandAll: () => ref.current?.expandAll(),
      collapseAll: () => ref.current?.collapseAll(),
      expandTask: (id) => ref.current?.expandTask(id),
      collapseTask: (id) => ref.current?.collapseTask(id),
      selectTask: (id) => ref.current?.selectTask(id),
      clearSelection: () => ref.current?.clearSelection(),
    };
  }, []);
}
