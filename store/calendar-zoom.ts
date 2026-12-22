import { create } from 'zustand';

// Calendar zoom for the Day and Week grids (the "-" / "+" buttons).
const LEVELS = [0.75, 1, 1.5, 2];

type CalendarZoomState = {
  zoom: number;
  zoomIn: () => void;
  zoomOut: () => void;
};

export const useCalendarZoomStore = create<CalendarZoomState>((set, get) => ({
  zoom: 1,
  zoomIn: () => set({ zoom: LEVELS[Math.min(LEVELS.indexOf(get().zoom) + 1, LEVELS.length - 1)] }),
  zoomOut: () => set({ zoom: LEVELS[Math.max(LEVELS.indexOf(get().zoom) - 1, 0)] }),
}));
