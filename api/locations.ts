import { apiClient } from './client';
import { endpoints } from './endpoints';

import { DEMO_MODE } from '@/lib/mock-appointments';
import type { BranchLocation } from '@/store/branch';

// Demo mode shows two branches so the switcher and branch-scoping UX can be
// exercised without a live multi-branch clinic.
const DEMO_LOCATIONS: BranchLocation[] = [
  { id: 1, name: 'Main Clinic' },
  { id: 2, name: 'Downtown Branch' },
];

export type MyLocationsResult = {
  locations: BranchLocation[];
  defaultId: number | null;
};

type MyLocationsRaw = {
  status?: string;
  data?: { id?: unknown; name?: unknown }[];
  default_id?: unknown;
};

// GET /my-locations — the branches this user may work in, plus the one to start
// on. Shape (backend/views.py my_locations):
//   { status: "success", data: [{ id, name }], default_id }
export async function getMyLocations(): Promise<MyLocationsResult> {
  if (DEMO_MODE) {
    return { locations: DEMO_LOCATIONS, defaultId: 1 };
  }
  const res = await apiClient.get<MyLocationsRaw>(endpoints.locations.mine);
  const rows = Array.isArray(res.data?.data) ? res.data!.data : [];
  const locations: BranchLocation[] = rows
    .filter((r) => typeof r?.id === 'number')
    .map((r) => ({ id: r.id as number, name: String(r.name ?? '').trim() || `Branch ${r.id}` }));
  const defaultId = typeof res.data?.default_id === 'number' ? res.data.default_id : null;
  return { locations, defaultId };
}
