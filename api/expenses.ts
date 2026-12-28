import { apiClient } from './client';

export type Vendor = { id: number; name: string };

// same list as the web app (frontend/utils/expenseTypes.js)
export const EXPENSE_TYPES = ['Salaries', 'Rent', 'Electricity', 'Water', 'Municipality', 'Others'];

export async function getVendorsRequest(): Promise<Vendor[]> {
  const { data } = await apiClient.get<Vendor[]>('/get_vendors');
  return Array.isArray(data) ? data : [];
}

// Same body as the web Clinic Expenses page: a list of lines for this month.
export async function addExpenseRequest(line: { description: string; amount: number; area: string }) {
  const now = new Date();
  const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const { data } = await apiClient.post<{ success: boolean; message: string }>('/expenses', [
    { ...line, period },
  ]);
  return data;
}

export type ExpensePeriod = {
  period: string;
  total: number;
  by_expense: { expense: string; total: number; count: number }[];
  items: { id: number; expense: string; amount: number; remark: string | null; date: string | null }[];
};

export async function getExpensePeriodsRequest(): Promise<string[]> {
  const { data } = await apiClient.get<{ periods: string[] }>('/expenses-periods');
  return data?.periods ?? [];
}

// period 'all' or YYYY-MM; expense '' = every category
export async function getExpensesSummaryRequest(period: string, expense: string): Promise<ExpensePeriod[]> {
  const { data } = await apiClient.get<{ data: ExpensePeriod[] }>('/expenses-summary', {
    params: { period, expense: expense || undefined },
  });
  return data?.data ?? [];
}

export async function editExpenseRequest(body: { id: number; expense: string; remark: string; amount: number }) {
  const { data } = await apiClient.post<{ status: string; message: string }>('/edit-expense', body);
  return data;
}

export async function deleteExpenseRequest(id: number) {
  const { data } = await apiClient.post<{ status: string; message: string }>('/delete-expense', { id });
  return data;
}
