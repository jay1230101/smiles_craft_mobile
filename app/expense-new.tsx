import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { EXPENSE_TYPES, addExpenseRequest, editExpenseRequest, getVendorsRequest } from '@/api/expenses';
import { BackButton } from '@/components/back-button';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { Select } from '@/components/select';
import { TextInput } from '@/components/text-input';
import { useBranchStore } from '@/store/branch';
import { colors, spacing, typography } from '@/theme';

// Add one clinic expense for this month, like the web Clinic Expenses page.
export default function ExpenseNewScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  // with an id this screen edits that expense
  const p = useLocalSearchParams<{ id?: string; expense?: string; amount?: string; remark?: string }>();
  const editId = p.id ? Number(p.id) : null;
  // editing works under All Branches too, adding does not
  const allBranches = useBranchStore((st) => st.selected === 'all') && !editId;
  const { data: vendors = [], isLoading } = useQuery({ queryKey: ['vendors'], queryFn: getVendorsRequest });
  const [vendor, setVendor] = useState<string | null>(p.expense ?? null);
  const [amount, setAmount] = useState(p.amount ?? '');
  const [remark, setRemark] = useState(p.remark ?? '');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const value = Number(amount);
    if (!vendor || !(value > 0)) {
      Alert.alert('Add expense', 'Choose an expense or vendor and enter an amount.');
      return;
    }
    setSaving(true);
    try {
      let res: { message?: string; ok: boolean };
      if (editId) {
        const r = await editExpenseRequest({ id: editId, expense: vendor, remark, amount: value });
        res = { message: r?.message, ok: r?.status === 'success' };
      } else {
        const r = await addExpenseRequest({ description: vendor, amount: value, area: remark });
        res = { message: r?.message, ok: !!r?.success };
      }
      Alert.alert(editId ? 'Edit expense' : 'Add expense', res.message ?? 'Saved');
      if (res.ok) {
        queryClient.invalidateQueries({ queryKey: ['expenses-summary'] });
        queryClient.invalidateQueries({ queryKey: ['expense-periods'] });
        router.back();
      }
    } catch {
      Alert.alert('Add expense', 'Could not save the expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen contentContainerStyle={styles.container} edges={['top']}>
      <View style={styles.header}>
        <BackButton />
        <Text style={styles.title}>{editId ? 'Edit expense' : 'Add expense'}</Text>
      </View>
      {allBranches ? <Text style={styles.warn}>Choose one branch first (not All Branches).</Text> : null}
      <Select
        label="Expense / vendor"
        placeholder="Choose an expense or vendor"
        value={vendor}
        options={[...EXPENSE_TYPES, ...vendors.map((v) => v.name)].map((n) => ({ value: n, label: n }))}
        onChange={setVendor}
        loading={isLoading}
      />
      <TextInput label="Amount" keyboardType="numeric" value={amount} onChangeText={setAmount} />
      <TextInput label="Remark" value={remark} onChangeText={setRemark} />
      <Button label="Save" onPress={save} loading={saving} disabled={allBranches} fullWidth />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...typography.title.medium, color: colors.text.primary },
  warn: { ...typography.body.medium, color: colors.danger[500] },
});
