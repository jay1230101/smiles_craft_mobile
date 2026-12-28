import { apiClient } from './client';
import { endpoints } from './endpoints';

export type GeneralQuestion = { id: number; indicator: string; indicator_ar?: string };
export type GeneralAnswer = { id: number; answer: 'yes' | 'no' | null; remark: string };

export async function getQuestions(): Promise<GeneralQuestion[]> {
  const { data } = await apiClient.get(endpoints.generalInfo.questions);
  return Array.isArray(data) ? data : [];
}

export async function getAnswers(patientId: number) {
  const { data } = await apiClient.get(`${endpoints.generalInfo.answers}/${patientId}`);
  return { answers: (data?.data ?? []) as GeneralAnswer[], updatedAt: data?.updated_at as string | null };
}

export async function saveAnswers(patientId: number, answers: GeneralAnswer[]) {
  const { data } = await apiClient.post(endpoints.generalInfo.save, { patient_id: patientId, answers });
  return data;
}
