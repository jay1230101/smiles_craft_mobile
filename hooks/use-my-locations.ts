import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { getMyLocations } from '@/api/locations';
import { queryClient } from '@/lib/query-client';
import { useAuthStore } from '@/store/auth';
import { useBranchStore } from '@/store/branch';

// Loads the user's branches once per authenticated session and seeds the branch
// store. Mounted high in the tree (the tabs layout) so the X-Location-Id header
// and the switcher are ready before any screen fetches data. Single-branch
// clinics still call this, get one branch back, and show no switcher.
export function useMyLocations() {
  const status = useAuthStore((s) => s.status);
  const setLocations = useBranchStore((s) => s.setLocations);

  const seededRef = useRef(false);

  const query = useQuery({
    queryKey: ['my-locations'],
    queryFn: getMyLocations,
    enabled: status === 'authenticated',
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (!query.data) return;
    setLocations(query.data.locations, query.data.defaultId);
    if (!seededRef.current) {
      seededRef.current = true;
      // On a fresh multi-branch login the first screens can fetch before the
      // X-Location-Id header is set (null selection → backend 400). Now that the
      // branch is resolved, refetch so those queries retry with the header.
      if (query.data.locations.length > 1) {
        queryClient.invalidateQueries();
      }
    }
  }, [query.data, setLocations]);

  return query;
}
