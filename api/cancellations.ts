import { apiClient } from './client';
import { endpoints } from './endpoints';
import type { CancelApptRequest, CancelApptResponse } from '@/types/cancellations';

export async function cancelAppointmentRequest(
  payload: CancelApptRequest,
): Promise<CancelApptResponse> {
  const { data } = await apiClient.post<CancelApptResponse>(
    endpoints.appointments.cancel,
    payload,
  );
  return data;
}
