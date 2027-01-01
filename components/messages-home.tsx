import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { getMassMessages } from '@/api/mass';
import { Button } from '@/components/button';
import { NotificationButton } from '@/components/notification-button';
import { ProfileButton } from '@/components/profile-button';
import { Screen } from '@/components/screen';
import { useClinicInfo } from '@/hooks/use-clinic-info';
import { ms } from '@/lib/responsive';
import { useNotificationsStore } from '@/store/notifications';
import { colors, radius, spacing, typography } from '@/theme';

// Home for messaging-only clinics: message counts + shortcuts.
export function MessagesHome({ canSend, canChats }: { canSend: boolean; canChats: boolean }) {
  const router = useRouter();
  const clinicName = useClinicInfo().data?.clinicName ?? '';
  const hasUnread = useNotificationsStore((s) => s.items.some((n) => !n.read));
  const { data } = useQuery({
    queryKey: ['mass-messages', 1, {}],
    queryFn: () => getMassMessages(1, {}),
    enabled: canSend,
  });
  const c = data?.counts ?? { queued: 0, sent: 0, delivered: 0, read: 0, failed: 0 };

  const all = c.queued + c.sent + c.delivered + c.read + c.failed;
  const delivered = c.delivered + c.read;
  const pct = (n: number, total: number) => (total ? `${Math.round((n * 100) / total)}%` : '0%');

  // Same counts as the web Mass dashboard: read messages were delivered too.
  // % is of all messages, except Read which is % of delivered.
  const tiles = [
    { label: 'Messages', value: all, pct: '', color: colors.neutral[500] },
    { label: 'Delivered', value: delivered, pct: pct(delivered, all), color: colors.success[500] },
    { label: 'Read', value: c.read, pct: pct(c.read, delivered), color: colors.primary[500] },
    { label: 'Waiting', value: c.queued + c.sent, pct: pct(c.queued + c.sent, all), color: colors.warning[500] },
    { label: 'Failed', value: c.failed, pct: pct(c.failed, all), color: colors.danger[500] },
  ];

  return (
    <Screen contentContainerStyle={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>{clinicName}</Text>
        <NotificationButton
          hasUnread={hasUnread}
          onPress={() => router.push('/(tabs)/(home)/notifications' as never)}
        />
        <ProfileButton />
      </View>

      {canSend ? (
        <>
          <View style={styles.grid}>
            {tiles.map((t) => (
              <View key={t.label} style={[styles.tile, t.label === 'Messages' && styles.full]}>
                <View style={styles.valueRow}>
                  <Text style={[styles.value, { color: t.color }]} numberOfLines={1}>{t.value}</Text>
                  {t.pct ? <Text style={styles.pct} numberOfLines={1}>({t.pct})</Text> : null}
                </View>
                <Text style={styles.label}>{t.label}</Text>
              </View>
            ))}
          </View>
          <Button label="Send mass WhatsApp" onPress={() => router.push('/mass-messaging' as never)} />
          <Button
            label="Check Messages Status"
            variant="secondary"
            onPress={() => router.push('/mass-dashboard' as never)}
          />
        </>
      ) : (
        <Text style={styles.label}>Ask your clinic owner for mass messaging access.</Text>
      )}
      {canChats ? (
        <Button
          label="Patient chats"
          variant="secondary"
          onPress={() => router.push('/patient-chats' as never)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { paddingTop: spacing.sm, gap: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...typography.title.large, flex: 1, fontSize: ms(20), color: colors.neutral[500] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tile: {
    width: '45%',
    flexGrow: 1,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.background.surface,
  },
  full: { width: '100%' },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  value: { ...typography.title.large, fontSize: ms(22) },
  label: { ...typography.body.medium, color: colors.text.secondary },
  pct: { ...typography.body.medium, color: colors.text.secondary },
});
