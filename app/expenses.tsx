import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { getExpensePeriodsRequest, getExpensesSummaryRequest, getVendorsRequest } from '@/api/expenses';
import { BackButton } from '@/components/back-button';
import { Screen } from '@/components/screen';
import { Select } from '@/components/select';
import { useBranchStore } from '@/store/branch';
import { colors, spacing, typography } from '@/theme';

const money = (n: number) => `$${(Number.isFinite(n) ? n : 0).toFixed(2)}`;

// View clinic expenses by period and category (read only). "+ Add" opens expense-new.
export default function ExpensesScreen() {
  const router = useRouter();
  const branch = useBranchStore((st) => st.selected);
  const [period, setPeriod] = useState('all');
  const [category, setCategory] = useState('');

  const periods = useQuery({ queryKey: ['expense-periods', branch], queryFn: getExpensePeriodsRequest });
  const vendors = useQuery({ queryKey: ['vendors'], queryFn: getVendorsRequest });
  const summary = useQuery({
    queryKey: ['expenses-summary', branch, period, category],
    queryFn: () => getExpensesSummaryRequest(period, category),
  });

  const periodOptions = [{ value: 'all', label: 'All periods' }, ...(periods.data ?? []).map((p) => ({ value: p, label: p }))];
  const categoryOptions = [{ value: '', label: 'All categories' }, ...(vendors.data ?? []).map((v) => ({ value: v.name, label: v.name }))];
  const total = (summary.data ?? []).reduce((sum, p) => sum + p.total, 0);

  return (
    <Screen contentContainerStyle={styles.container} edges={['top']}>
      <View style={styles.header}>
        <BackButton />
        <Text style={styles.title}>Expenses</Text>
        <Pressable onPress={() => router.push('/expense-new' as never)} style={styles.addBtn}>
          <Text style={styles.addText}>+ Add</Text>
        </Pressable>
      </View>
      <Select label="Period" value={period} options={periodOptions} onChange={(v) => setPeriod(v ?? 'all')} loading={periods.isLoading} />
      <Select label="Category" value={category} options={categoryOptions} onChange={(v) => setCategory(v ?? '')} loading={vendors.isLoading} />

      {summary.isLoading ? (
        <ActivityIndicator color={colors.primary[500]} />
      ) : summary.isError ? (
        <Text style={styles.muted}>Could not load expenses.</Text>
      ) : !summary.data?.length ? (
        <Text style={styles.muted}>No expenses found.</Text>
      ) : (
        <>
          <Text style={styles.total}>Total: {money(total)}</Text>
          {summary.data.map((p) => (
            <View key={p.period} style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.cardTitle}>{p.period}</Text>
                <Text style={styles.cardTitle}>{money(p.total)}</Text>
              </View>
              {p.by_expense.map((c) => (
                <View key={c.expense} style={styles.row}>
                  <Text style={styles.text}>{c.expense} ({c.count})</Text>
                  <Text style={styles.text}>{money(c.total)}</Text>
                </View>
              ))}
              <Text style={styles.subTitle}>Lines</Text>
              {p.items.map((i) => (
                <View key={i.id} style={styles.row}>
                  <Text style={styles.muted}>
                    {i.date?.slice(0, 10)} · {i.expense}{i.remark ? ` · ${i.remark}` : ''}
                  </Text>
                  <Text style={styles.muted}>{money(i.amount)}</Text>
                </View>
              ))}
            </View>
          ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...typography.title.medium, color: colors.text.primary, flex: 1 },
  addBtn: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  addText: { ...typography.label.medium, color: colors.primary[500] },
  total: { ...typography.title.small, color: colors.text.primary },
  card: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, padding: spacing.md, gap: spacing.xs },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  cardTitle: { ...typography.label.medium, color: colors.text.primary },
  subTitle: { ...typography.label.small, color: colors.text.secondary, marginTop: spacing.xs },
  text: { ...typography.body.medium, color: colors.text.primary, flexShrink: 1 },
  muted: { ...typography.body.small, color: colors.text.secondary, flexShrink: 1 },
});
