import { create } from 'zustand';

import { branchStorage } from '@/api/storage';

// A branch (the backend calls it a "location") the logged-in user may work in.
export type BranchLocation = { id: number; name: string };

// What the user is currently viewing: one branch (its id) or every branch they
// have access to ("all"). `null` means "not resolved yet" — before /my-locations
// has answered we send no X-Location-Id header, which the backend reads as "the
// user's only branch" for single-branch clinics (the common case today).
export type BranchSelection = number | 'all';

type BranchState = {
  locations: BranchLocation[];
  selected: BranchSelection | null;
  // True once /my-locations has resolved at least once this session.
  loaded: boolean;
};

type BranchActions = {
  // Restore the last selection from storage before /my-locations resolves, so
  // the very first data fetch after a restart already targets the right branch.
  hydrateSelection: () => Promise<void>;
  // Seed from GET /my-locations. Preserves a still-valid current selection,
  // otherwise falls back to the server's default branch, then the first branch.
  setLocations: (locations: BranchLocation[], defaultId: number | null) => void;
  select: (selection: BranchSelection) => void;
  reset: () => void;
};

function persist(selection: BranchSelection | null) {
  if (selection == null) {
    branchStorage.clear();
  } else {
    branchStorage.set(String(selection));
  }
}

export const useBranchStore = create<BranchState & BranchActions>((set, get) => ({
  locations: [],
  selected: null,
  loaded: false,

  hydrateSelection: async () => {
    // Don't clobber a selection the user already made this session.
    if (get().selected != null) return;
    const raw = await branchStorage.get();
    if (!raw) return;
    set({ selected: raw === 'all' ? 'all' : Number(raw) });
  },

  setLocations: (locations, defaultId) => {
    const ids = locations.map((l) => l.id);
    const current = get().selected;
    let next: BranchSelection | null;
    if (current === 'all' && locations.length > 1) {
      // "All" only makes sense with more than one branch.
      next = 'all';
    } else if (typeof current === 'number' && ids.includes(current)) {
      next = current;
    } else if (defaultId != null && ids.includes(defaultId)) {
      next = defaultId;
    } else {
      next = ids.length > 0 ? ids[0] : null;
    }
    set({ locations, selected: next, loaded: true });
    persist(next);
  },

  select: (selection) => {
    set({ selected: selection });
    persist(selection);
  },

  reset: () => {
    set({ locations: [], selected: null, loaded: false });
    branchStorage.clear();
  },
}));

// Whether the switcher should be shown at all. Single-branch clinics (every
// clinic in production today) have one location and see no new UI.
export function hasMultipleBranches(): boolean {
  return useBranchStore.getState().locations.length > 1;
}

// The value for the X-Location-Id header, read outside React by the axios
// interceptor. `null` => send no header (single-branch default / not resolved).
export function currentLocationHeader(): string | null {
  const { selected, locations } = useBranchStore.getState();
  if (selected == null) return null;
  // With a single branch there is nothing to scope; let the backend default.
  if (locations.length <= 1 && selected !== 'all') return null;
  return selected === 'all' ? 'all' : String(selected);
}
