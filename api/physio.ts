import { apiClient } from './client';
import { endpoints } from './endpoints';

export type EstheticProduct = {
  id: number;
  name: string;
  price: number;
  kind: string;
};

export type PackageSession = {
  id: number;
  number: number;
  date: string;
  provider: string;
  note: string | null;
  booking_id: number | null;
  cancelled: boolean;
};

export type PhysioPackage = {
  id: number;
  procedure: string;
  total_sessions: number;
  used: number;
  left: number;
  status: string;
  created_at: string;
  currency: string;
  net_price: number;
  amount_paid: number;
  remaining_balance: number;
  sessions: PackageSession[];
};

export type PackagesResponse = {
  status: string;
  is_physio: boolean;
  data: PhysioPackage[];
};

// kind = 'retail' lists the products for a "Product sale".
export async function getEsthetics(kind?: string): Promise<EstheticProduct[]> {
  const { data } = await apiClient.get<EstheticProduct[]>(endpoints.esthetics, {
    params: kind ? { kind } : undefined,
  });
  return Array.isArray(data) ? data.map((p) => ({ ...p, price: Number(p.price || 0) })) : [];
}

export async function getPackages(
  patientId: number,
  active?: boolean,
  doctorId?: number,
): Promise<PackagesResponse> {
  const { data } = await apiClient.get<PackagesResponse>(
    `${endpoints.physio.packages}/${patientId}`,
    { params: { active: active ? 1 : undefined, doctor_id: doctorId } },
  );
  return data;
}

export async function recordPackageSession(body: {
  package_id: number;
  booking_id?: number;
  note?: string;
}) {
  const { data } = await apiClient.post(endpoints.physio.use, body);
  return data;
}

export async function undoPackageSession(packageId: number) {
  const { data } = await apiClient.post(endpoints.physio.undo, { package_id: packageId });
  return data;
}
