import { apiClient } from './client';
import { endpoints } from './endpoints';

// GET /getSpecialties returns the merged specialty flags for the logged-in
// user (their own clinician specialty, or all the company's for a user without
// one — assistant, reception, owner). We consume `show_trainer`: true for
// non-clinical specialties (e.g. "performance & wellness"), which flips the
// app's "Patient" wording to "Client" (and "Clinician" to "Trainer"),
// mirroring the web booking dialog's `isTrainer ? "Client" : "Patient"`.
export type SpecialtyFlags = {
  id: number | null;
  ids: number[];
  specialty: string;
  show_trainer: boolean;
  show_quadrant: boolean;
  show_gen_info: boolean;
  show_message_only: boolean;
  show_physio: boolean;
  show_general_info_page: boolean;
  use_rooms: boolean;
  mass_allowed: boolean;
};

// The endpoint 404s ("Specialty not found") when no specialty is configured.
// We treat that — and any network error — as the clinical default so the
// wording helper always resolves to "Patient" rather than breaking a screen.
export const DEFAULT_SPECIALTY_FLAGS: SpecialtyFlags = {
  id: null,
  ids: [],
  specialty: '',
  show_trainer: false,
  show_quadrant: false,
  show_gen_info: false,
  show_message_only: false,
  show_physio: false,
  show_general_info_page: false,
  use_rooms: false,
  mass_allowed: false,
};

export async function getSpecialtiesRequest(): Promise<SpecialtyFlags> {
  console.log('[specialties] GET', endpoints.specialties.flags);
  try {
    const { data } = await apiClient.get<Partial<SpecialtyFlags>>(endpoints.specialties.flags);
    console.log('[specialties] response', data);
    return {
      ...DEFAULT_SPECIALTY_FLAGS,
      ...data,
      show_trainer: Boolean(data?.show_trainer),
      use_rooms: Boolean(data?.use_rooms),
      mass_allowed: Boolean(data?.mass_allowed),
    };
  } catch (err) {
    console.log('[specialties] ERROR (defaulting to clinical)', err);
    return DEFAULT_SPECIALTY_FLAGS;
  }
}
