import { apiClient } from './client';

// Mass WhatsApp: same routes as the web Registration page and Mass dashboard.

export type MassUpload = { id: number; label: string; uploaded_at: string | null; member_count: number };
export type MassTemplate = { id: string; name: string };
export type MassApproval = {
  id: number;
  status: 'pending' | 'approved' | 'rejected' | 'expired' | 'used';
  template_id: string;
  template_name: string | null;
  member_ids: number[];
  member_count: number;
  approvals_needed: number;
  approved_count: number;
  decisions: { name: string; decision: string | null }[];
};
export type MassRow = {
  id: number;
  patient_name: string | null;
  phone: string | null;
  template_name: string | null;
  batch_id: string | null;
  upload_label: string | null;
  sent_values: { outstanding_amount?: string; payment_due_date?: string } | null;
  reply: string | null;
  policy_type?: string | null;
  status: string;
  error: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
};
export type MassCounts = { queued: number; sent: number; delivered: number; read: number; failed: number };
export type MassFilters = {
  search?: string;
  status?: string;
  reply?: string;
  date_from?: string;
  date_to?: string;
};
type PickedFile = { uri: string; name: string; mimeType?: string };

export async function uploadMassExcel(file: PickedFile) {
  const form = new FormData();
  form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  const { data } = await apiClient.post('/upload-patients-excel', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data as { status: string; message: string; upload?: { id: number } };
}

// Members of one upload (first 100), from the same list the web Registration page uses.
export type UploadMember = { id: number; name: string; family: string | null; phone: string | null };
export async function getUploadMembers(uploadId: number) {
  const { data } = await apiClient.get('/registeredPatients', { params: { upload_id: uploadId, per_page: 20 } });
  return { members: (data?.patients ?? []) as UploadMember[], total: (data?.total ?? 0) as number };
}

export async function getUploads(): Promise<MassUpload[]> {
  const { data } = await apiClient.get('/member-uploads');
  return data?.data ?? [];
}

export async function getUploadIds(uploadId: number, templateId: string) {
  const { data } = await apiClient.get(`/member-uploads/${uploadId}/ids`, { params: { template_id: templateId } });
  return data as { ids: number[]; total: number; already_sent: number };
}

// When WhatsApp is not set up, `message` is a text, not a list.
export async function getActiveTemplates(): Promise<MassTemplate[]> {
  const { data } = await apiClient.get('/getActiveTemplates');
  return Array.isArray(data?.message) ? data.message.map((t: MassTemplate) => ({ id: String(t.id), name: t.name })) : [];
}

export async function requestApproval(selectedIds: number[], templateId: string) {
  const { data } = await apiClient.post('/mass-approval-request', { selectedIds, templateId });
  return data as { status: string; message: string; data?: MassApproval };
}

// The owners who get the approval request (names only are shown).
export async function getMassApprovers(): Promise<string[]> {
  const { data } = await apiClient.get('/mass-approvers');
  return (data?.approvers ?? []).map((a: { name: string }) => a.name);
}

export async function getApprovalStatus(): Promise<MassApproval | null> {
  const { data } = await apiClient.get('/mass-approval-status');
  return data?.data ?? null;
}

export async function sendMass(approval: MassApproval, uploadId: number) {
  const { data } = await apiClient.post('/send-mass-whats', {
    selectedIds: approval.member_ids,
    templateId: approval.template_id,
    approvalId: approval.id,
    uploadId,
  });
  return data as { status: string; message: string };
}

export async function getMassMessages(page: number, filters: MassFilters) {
  const { data } = await apiClient.get('/mass-messages', { params: { page, page_size: 25, ...filters } });
  return data as { rows: MassRow[]; total: number; counts: MassCounts };
}

export async function emailMassReport(filters: MassFilters) {
  const { data } = await apiClient.post('/mass-messages/email-report', null, { params: filters });
  return data as { status: string; message: string };
}
