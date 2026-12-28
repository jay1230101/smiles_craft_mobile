import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { getPackages, undoPackageSession, type PhysioPackage } from '@/api/physio';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Screen } from '@/components/screen';
import { useAuthorizedPages } from '@/hooks/use-authorized-pages';
import { useSpecialtyFlags, useTerminology } from '@/hooks/use-terminology';
import { useVisitsHistory } from '@/hooks/use-visits-history';
import { formatDoctorName } from '@/lib/appointments';
import { ms, s } from '@/lib/responsive';
import { useActiveAppointmentStore } from '@/store/active-appointment';
import { colors, radius, spacing, typography } from '@/theme';
import type { VisitsHistoryItem } from '@/types/orders';

const HEADING_COLOR = '#1A202C';
const SUBTITLE_COLOR = '#64748B';

export default function ClinicalHistoryScreen() {
  const router = useRouter();
  const event = useActiveAppointmentStore((s) => s.event);
  const clearEvent = useActiveAppointmentStore((s) => s.clear);
  const t = useTerminology();
  const showPackages = useSpecialtyFlags().data?.show_physio ?? false;
  const [tab, setTab] = useState<'visits' | 'packages'>('visits');

  if (!event) {
    return <Redirect href="/(tabs)/calendar" />;
  }

  const fullName = `${(event.name ?? '').trim()} ${(event.family ?? '').trim()}`.trim();
  const medicalHistory = (event.extendedProps?.medical_history ?? '').trim();

  const goBack = () => {
    clearEvent();
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/calendar');
  };

  return (
    <Screen contentContainerStyle={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={goBack}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}>
          <Ionicons name="chevron-back" size={s(20)} color={HEADING_COLOR} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.title}>Clinical History</Text>
          <Text style={styles.subtitle}>{fullName || t.Noun}</Text>
          {medicalHistory ? (
            <Text style={styles.medicalHistory} numberOfLines={2}>
              {medicalHistory}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.tabs}>
        {(showPackages ? (['visits', 'packages'] as const) : (['visits'] as const)).map((k) => (
          <Pressable
            key={k}
            accessibilityRole="button"
            onPress={() => setTab(k)}
            style={[styles.tabBtn, tab === k && styles.tabOn]}>
            <Text style={[styles.tabText, tab === k && styles.tabTextOn]}>
              {k === 'visits' ? 'Visits' : 'Packages'}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'visits' ? (
        <VisitsTab patientId={event.patientId} />
      ) : (
        <PackagesTab patientId={event.patientId} />
      )}
    </Screen>
  );
}

function VisitsTab({ patientId }: { patientId: number }) {
  const { data, isLoading, isError, error } = useVisitsHistory(patientId);
  const t = useTerminology();

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary[500]} />
      </View>
    );
  }
  if (isError) {
    return (
      <Text style={styles.errorText}>{error instanceof Error ? error.message : 'Could not load visits.'}</Text>
    );
  }
  if (!data || data.length === 0) {
    return <Text style={styles.emptyText}>{`No past visits for this ${t.noun}.`}</Text>;
  }
  return (
    <View style={styles.list}>
      {data.map((v) => (
        <VisitCard key={v.id} visit={v} />
      ))}
    </View>
  );
}

// Physio packages, like the web's PhysioPackages: undo the last session.
function PackagesTab({ patientId }: { patientId: number }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['physio-packages-all', patientId],
    queryFn: () => getPackages(patientId),
  });
  const { pages, can } = useAuthorizedPages();
  const canUndo = pages ? can('physio_package_undo') : false;
  const [undoPkg, setUndoPkg] = useState<PhysioPackage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lastOf = (pkg: PhysioPackage) => pkg.sessions.filter((x) => !x.cancelled).at(-1);
  const last = undoPkg ? lastOf(undoPkg) : undefined;

  const confirmUndo = async () => {
    if (!undoPkg) return;
    setBusy(true);
    setError(null);
    try {
      await undoPackageSession(undoPkg.id);
      await refetch();
    } catch {
      setError('Could not undo the session');
    } finally {
      setBusy(false);
      setUndoPkg(null);
    }
  };

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary[500]} />
      </View>
    );
  }
  if (isError) return <Text style={styles.errorText}>Could not load packages.</Text>;
  const list = data?.data ?? [];
  if (list.length === 0) return <Text style={styles.emptyText}>No packages.</Text>;

  return (
    <View style={styles.list}>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {list.map((pkg) => (
        <View key={pkg.id} style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {pkg.procedure} · Package of {pkg.total_sessions}
            </Text>
            <Text style={styles.cardDate}>{pkg.status}</Text>
          </View>
          <View style={styles.cardRow}>
            <Stat label="Used" value={`${pkg.used} / ${pkg.total_sessions}`} />
            <Stat label="Paid" value={`${pkg.amount_paid} ${pkg.currency}`} />
            <Stat label="Remaining" value={`${pkg.remaining_balance} ${pkg.currency}`} />
          </View>
          {pkg.sessions.map((x) => (
            <Text key={x.id} style={styles.cardMeta}>
              #{x.number} {x.date} {formatDoctorName(x.provider)}
              {x.cancelled ? <Text style={styles.undone}> Undone</Text> : null}
            </Text>
          ))}
          {canUndo && pkg.used > 0 ? (
            <Pressable accessibilityRole="button" onPress={() => setUndoPkg(pkg)}>
              <Text style={styles.undoText}>Undo last session</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      <ConfirmDialog
        visible={!!undoPkg}
        variant="danger"
        title="Undo last session"
        message={
          undoPkg && last
            ? `Session ${last.number} of ${undoPkg.total_sessions} (${last.date}) will be undone.`
            : ''
        }
        cancelLabel="Cancel"
        confirmLabel="Undo session"
        loading={busy}
        onCancel={() => setUndoPkg(null)}
        onConfirm={confirmUndo}
      />
    </View>
  );
}

function VisitCard({ visit }: { visit: VisitsHistoryItem }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {visit.procedure}
        </Text>
        <Text style={styles.cardDate}>{visit.visitDate}</Text>
      </View>
      <Text style={styles.cardMeta}>
        {visit.toothNumber || 'No tooth'} · {formatDoctorName(visit.doctorName) || '—'}
      </Text>
      <View style={styles.cardRow}>
        <Stat label="Fees" value={String(visit.fees)} />
        <Stat label="Discount" value={String(visit.discount)} />
        <Stat label="Paid" value={String(visit.amountPaid)} />
        <Stat label="Balance" value={String(visit.remainingBalance)} />
      </View>
      {visit.visit_notes ? (
        <Text style={styles.cardNotes} numberOfLines={3}>
          {visit.visit_notes}
        </Text>
      ) : null}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  tabBtn: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.background.surface,
  },
  tabOn: {
    backgroundColor: colors.primary[500],
  },
  tabText: {
    ...typography.label.medium,
    color: colors.neutral[500],
  },
  tabTextOn: {
    color: colors.text.inverse,
  },
  undone: {
    color: colors.danger[500],
  },
  undoText: {
    ...typography.label.medium,
    color: colors.danger[500],
    marginTop: spacing.xs,
  },
  container: {
    paddingTop: spacing.sm,
    gap: spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  backBtn: {
    width: s(40),
    height: s(40),
    borderRadius: s(10),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border.default,
    backgroundColor: colors.background.base,
  },
  pressed: {
    opacity: 0.6,
  },
  headerText: {
    flex: 1,
    gap: spacing.xs,
  },
  title: {
    ...typography.title.large,
    fontFamily: 'Inter_700Bold',
    color: HEADING_COLOR,
    fontSize: ms(22),
    lineHeight: ms(28),
  },
  subtitle: {
    ...typography.body.large,
    fontFamily: 'Inter_400Regular',
    color: SUBTITLE_COLOR,
    fontSize: ms(14),
    lineHeight: ms(20),
  },
  medicalHistory: {
    ...typography.body.medium,
    fontFamily: 'Inter_600SemiBold',
    color: colors.danger[500],
    fontSize: ms(13),
    marginTop: 2,
  },
  center: {
    paddingVertical: spacing.xxl,
    alignItems: 'center',
  },
  emptyText: {
    ...typography.body.medium,
    color: colors.text.secondary,
    paddingVertical: spacing.xxl,
    textAlign: 'center',
  },
  errorText: {
    ...typography.body.medium,
    color: colors.danger[500],
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
  list: {
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.background.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  cardTitle: {
    ...typography.body.large,
    fontFamily: 'Inter_600SemiBold',
    color: colors.neutral[500],
    flex: 1,
  },
  cardDate: {
    ...typography.body.small,
    color: colors.text.secondary,
  },
  cardMeta: {
    ...typography.body.small,
    color: colors.text.secondary,
  },
  cardRow: {
    flexDirection: 'row',
    gap: spacing.md,
    flexWrap: 'wrap',
    marginTop: spacing.xs,
  },
  cardNotes: {
    ...typography.body.medium,
    color: colors.neutral[500],
    marginTop: spacing.xs,
    fontStyle: 'italic',
  },
  stat: {
    minWidth: s(60),
    gap: 2,
  },
  statLabel: {
    ...typography.body.small,
    color: colors.text.secondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  statValue: {
    ...typography.body.large,
    fontFamily: 'Inter_600SemiBold',
    color: colors.neutral[500],
  },
});
