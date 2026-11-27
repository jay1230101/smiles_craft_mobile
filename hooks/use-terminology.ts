import { useQuery } from '@tanstack/react-query';

import { DEFAULT_SPECIALTY_FLAGS, getSpecialtiesRequest } from '@/api/specialties';
import { DEMO_MODE } from '@/lib/mock-appointments';
import { makeTerminology, type Terminology } from '@/lib/terminology';

// Cached specialty flags for the logged-in user's clinic. Long stale time: a
// clinic's specialty rarely changes within a session. The global
// invalidateQueries() on a branch switch refetches this too, harmlessly.
export function useSpecialtyFlags() {
  return useQuery({
    queryKey: ['specialties', 'flags'],
    queryFn: async () => {
      if (DEMO_MODE) return DEFAULT_SPECIALTY_FLAGS;
      return getSpecialtiesRequest();
    },
    staleTime: 10 * 60 * 1000,
  });
}

// Patient/Client wording for the current clinic. Defaults to clinical
// ("Patient"/"Clinician") while loading or when no specialty is configured,
// so a clinical clinic never flickers and nothing breaks on error.
export function useTerminology(): Terminology {
  const { data } = useSpecialtyFlags();
  return makeTerminology(Boolean(data?.show_trainer));
}
