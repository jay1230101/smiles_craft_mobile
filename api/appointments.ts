import { toNumber } from '@/lib/num';
import { apiClient } from './client';
import { endpoints } from './endpoints';
import type {
  BackendEvent,
  CreateAppointmentRequest,
  CreateAppointmentResponse,
  DeleteAppointmentRequest,
  DeleteAppointmentResponse,
  GetAllEventsResponse,
  UpdateAppointmentRequest,
  UpdateAppointmentResponse,
} from '@/types/appointments';

export async function getAllEventsRequest(): Promise<BackendEvent[]> {
  const { data } = await apiClient.get<GetAllEventsResponse>(endpoints.calendar.list);
  const rows = Array.isArray(data?.data) ? data.data : [];
  // /getAllEvents returns resourceId (doctor_id) as a STRING even though the
  // type declares it a number, and every consumer — the doctor filter, the
  // edit/orders payloads, the "book another" prefill — treats it as a number.
  // Coerce once here so the declared type is honest and no screen has to
  // defensively Number() it.
  return rows.map((e) => ({ ...e, resourceId: toNumber(e.resourceId) }));
}

// Search all appointments (past and future) by name, family name or phone.
export async function searchEventsRequest(q: string): Promise<BackendEvent[]> {
  const { data } = await apiClient.get<GetAllEventsResponse>(endpoints.calendar.list, {
    params: { q },
  });
  const rows = Array.isArray(data?.data) ? data.data : [];
  return rows.map((e) => ({ ...e, resourceId: toNumber(e.resourceId) }));
}

export async function updateAppointmentRequest(
  payload: UpdateAppointmentRequest,
): Promise<UpdateAppointmentResponse> {
  const { data } = await apiClient.post<UpdateAppointmentResponse>(
    endpoints.appointments.encounter,
    payload,
  );
  return data;
}

export async function deleteAppointmentRequest(
  payload: DeleteAppointmentRequest,
): Promise<DeleteAppointmentResponse> {
  const { data } = await apiClient.post<DeleteAppointmentResponse>(
    endpoints.appointments.encounter,
    payload,
  );
  return data;
}

// New booking — same /encounter endpoint, no eventId so the backend takes
// the create path. Patient must already exist (backend looks up
// PatientRegistrationInfo by name+family+dob+phone, returns 'unavailable'
// if not found).
export async function createAppointmentRequest(
  payload: CreateAppointmentRequest,
): Promise<CreateAppointmentResponse> {
  const { data } = await apiClient.post<CreateAppointmentResponse>(
    endpoints.appointments.encounter,
    payload,
  );
  return data;
}
