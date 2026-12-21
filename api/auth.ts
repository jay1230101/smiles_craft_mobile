import type { LoginRequest, LoginResponse, Role } from '@/types/auth';
import { apiClient, ApiError } from './client';
import { endpoints } from './endpoints';

type ServerLoginResponse = {
  status: 'success' | 'invalid' | 'error';
  message?: string;
  token?: string;
  userid?: number;
  role?: Role;
  role_id?: number;
  user?: string;
  clinic_id?: number;
  is_owner?: boolean;
  specialty?: string;
};

export async function loginRequest(payload: LoginRequest): Promise<LoginResponse> {
  const { data } = await apiClient.post<ServerLoginResponse>(endpoints.auth.login, payload);

  if (data.status !== 'success' || !data.token || typeof data.userid !== 'number') {
    throw new ApiError({
      status: 200,
      message: data.message ?? 'Login failed. Please try again.',
    });
  }

  return {
    token: data.token,
    user: {
      user_id: data.userid,
      user_name: data.user ?? '',
      role: String(data.role ?? 'ASSISTANT').toUpperCase() as Role,
      clinic_id: data.clinic_id ?? 0,
      is_owner: ['true', '1'].includes(String(data.is_owner)),
      specialty: data.specialty,
      email: payload.email,
    },
  };
}

type ServerPassTokenResponse = {
  status: 'success' | 'error';
  message?: string;
  email?: string;
};

export async function forgotPasswordRequest(email: string): Promise<{ message: string }> {
  const { data } = await apiClient.post<ServerPassTokenResponse>(
    endpoints.auth.forgotPassword,
    { email },
  );
  if (data?.status !== 'success') {
    throw new ApiError({
      status: 200,
      message: data?.message ?? 'Could not send reset email. Please try again.',
    });
  }
  return { message: data.message ?? 'Reset email sent. Check your inbox.' };
}
