import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { addExpenseRequest, getVendorsRequest } from '@/api/expenses';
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
  const allBranches = useBranchStore((st) => st.selected === 'all');
  const { data: vendors = [], isLoading } = useQuery({ queryKey: ['vendors'], queryFn: getVendorsRequest });
  const [vendor, setVendor] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const value = Number(amount);
    if (!vendor || !(value > 0)) {
      Alert.alert('Add expense', 'Choose a vendor and enter an amount.');
      return;
    }
    setSaving(true);
    try {
      const res = await addExpenseRequest({ description: vendor, amount: value, area: remark });
      Alert.alert('Add expense', res?.message ?? 'Saved');
      if (res?.success) {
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
        <Text style={styles.title}>Add expense</Text>
      </View>
      {allBranches ? <Text style={styles.warn}>Choose one branch first (not All Branches).</Text> : null}
      <Select
        label="Vendor"
        placeholder="Choose a vendor"
        value={vendor}
        options={vendors.map((v) => ({ value: v.name, label: v.name }))}
        onChange={setVendor}
        loading={isLoading}
        emptyMessage="No vendors yet"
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
