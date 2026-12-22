import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { searchEventsRequest } from '@/api/appointments';
import { BackButton } from '@/components/back-button';
import { Screen } from '@/components/screen';
import { SearchInput } from '@/components/search-input';
import { formatDoctorName, formatEventTime } from '@/lib/appointments';
import { useEditEventStore } from '@/store/edit-event';
import { colors, radius, spacing, typography } from '@/theme';
import type { BackendEvent } from '@/types/appointments';

// Search all appointments (past and future), like the web calendar search box.
export default function AppointmentsSearchScreen() {
  const router = useRouter();
  const setEditEvent = useEditEventStore((s) => s.setEvent);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');

  // wait until the user stops typing
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const { data = [], isFetching } = useQuery({
    queryKey: ['appointments-search', q],
    queryFn: () => searchEventsRequest(q),
    enabled: q.length > 0,
  });

  const open = (e: BackendEvent) => {
    if (e.extendedProps?.masked) return;
    setEditEvent(e);
    router.push('/appointment-edit' as never);
  };

  return (
    <Screen contentContainerStyle={styles.container} edges={['top']}>
      <View style={styles.header}>
        <BackButton />
        <Text style={styles.title}>Search appointments</Text>
      </View>
      <SearchInput placeholder="Name, family name or phone" value={text} onChangeText={setText} autoFocus />
      {isFetching ? <ActivityIndicator color={colors.primary[500]} /> : null}
      {q && !isFetching && data.length === 0 ? <Text style={styles.empty}>No appointments found</Text> : null}
      {data.map((e) => (
        <Pressable key={String(e.id)} onPress={() => open(e)} style={styles.row}>
          <Text style={styles.date}>
            {e.visit_date} · {formatEventTime(e.start)}
            {e.extendedProps?.isAppointmentCancelled ? ' · Cancelled' : ''}
          </Text>
          <Text style={styles.name}>{`${e.name ?? ''} ${e.family ?? ''}`.trim()}</Text>
          <Text style={styles.doctor}>{formatDoctorName(e.doctor)}</Text>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...typography.title.medium, color: colors.text.primary },
  empty: { ...typography.body.medium, color: colors.text.secondary, textAlign: 'center' },
  row: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    borderRadius: radius.md,
    gap: 2,
  },
  date: { ...typography.label.medium, color: colors.primary[500] },
  name: { ...typography.body.large, color: colors.text.primary },
  doctor: { ...typography.body.small, color: colors.text.secondary },
});
