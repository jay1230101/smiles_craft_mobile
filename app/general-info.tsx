import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { getAnswers, getQuestions, saveAnswers, type GeneralAnswer } from '@/api/general-info';
import { Screen } from '@/components/screen';
import { ms, s } from '@/lib/responsive';
import { colors, radius, spacing, typography } from '@/theme';

type Input = Record<number, { answer: 'yes' | 'no' | null; remark: string }>;

export default function GeneralInfoScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ patientId?: string; patientName?: string }>();
  const patientId = Number(params.patientId ?? 0);

  const questions = useQuery({ queryKey: ['general-info-questions'], queryFn: getQuestions });
  const saved = useQuery({
    queryKey: ['general-info', patientId],
    queryFn: () => getAnswers(patientId),
    enabled: patientId > 0,
  });
  const [input, setInput] = useState<Input>({});

  useEffect(() => {
    const next: Input = {};
    saved.data?.answers.forEach((a) => (next[a.id] = { answer: a.answer, remark: a.remark ?? '' }));
    setInput(next);
  }, [saved.data]);

  const save = useMutation({
    mutationFn: () => {
      const answers: GeneralAnswer[] = (questions.data ?? []).map((q) => ({
        id: q.id,
        answer: input[q.id]?.answer ?? null,
        remark: input[q.id]?.remark ?? '',
      }));
      return saveAnswers(patientId, answers);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['general-info', patientId] });
      Alert.alert('Saved', 'General info saved.');
    },
    onError: () => Alert.alert('Error', 'Could not save. Please try again.'),
  });

  const set = (id: number, patch: Partial<Input[number]>) =>
    setInput((p) => ({ ...p, [id]: { ...(p[id] ?? { answer: null, remark: '' }), ...patch } }));

  const list = questions.data ?? [];
  const answered = list.filter((q) => input[q.id]?.answer).length;

  return (
    <Screen contentContainerStyle={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Pressable accessibilityLabel="Back" onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={ms(20)} color={colors.text.primary} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>General Info</Text>
          <Text style={styles.subtitle} numberOfLines={1}>{params.patientName ?? ''}</Text>
        </View>
      </View>

      {questions.isLoading || saved.isLoading ? (
        <ActivityIndicator />
      ) : list.length === 0 ? (
        <Text style={styles.subtitle}>No questions set up for your specialty.</Text>
      ) : (
        <>
          <Text style={styles.subtitle}>{`${answered} of ${list.length} questions answered`}</Text>
          {list.map((q) => (
            <View key={q.id} style={styles.card}>
              <Text style={styles.question}>{q.indicator}</Text>
              {q.indicator_ar ? <Text style={styles.arabic}>{q.indicator_ar}</Text> : null}
              <View style={styles.row}>
                {(['yes', 'no'] as const).map((v) => (
                  <Pressable
                    key={v}
                    onPress={() => set(q.id, { answer: input[q.id]?.answer === v ? null : v })}
                    style={[styles.pill, input[q.id]?.answer === v && styles.pillOn]}>
                    <Text style={[styles.pillText, input[q.id]?.answer === v && styles.pillTextOn]}>
                      {v === 'yes' ? 'Yes' : 'No'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={input[q.id]?.remark ?? ''}
                onChangeText={(remark) => set(q.id, { remark })}
                placeholder="Remark"
                maxLength={255}
                multiline
                style={styles.remark}
              />
            </View>
          ))}
          <Pressable
            onPress={() => save.mutate()}
            disabled={save.isPending}
            style={[styles.saveBtn, save.isPending && { opacity: 0.6 }]}>
            <Text style={styles.saveText}>{save.isPending ? 'Saving…' : 'Save'}</Text>
          </Pressable>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { paddingTop: spacing.sm, gap: spacing.md, paddingBottom: spacing.xxxl },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  backBtn: {
    width: s(40), height: s(40), borderRadius: s(10), alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.border.default,
  },
  title: { ...typography.title.large, color: colors.text.primary },
  subtitle: { ...typography.body.medium, color: colors.text.secondary },
  card: { borderWidth: 1, borderColor: colors.border.default, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  question: { ...typography.label.medium, color: colors.text.primary },
  arabic: { ...typography.body.medium, color: colors.text.secondary, textAlign: 'right', writingDirection: 'rtl' },
  row: { flexDirection: 'row', gap: spacing.sm },
  pill: { paddingVertical: spacing.xs, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border.default },
  pillOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  pillText: { color: colors.text.primary },
  pillTextOn: { color: '#fff' },
  remark: { borderWidth: 1, borderColor: colors.border.default, borderRadius: radius.sm, paddingHorizontal: spacing.sm, minHeight: s(38), textAlignVertical: 'top' },
  saveBtn: { backgroundColor: colors.brand, borderRadius: radius.md, padding: spacing.md, alignItems: 'center' },
  saveText: { color: '#fff', fontWeight: '600' },
});
