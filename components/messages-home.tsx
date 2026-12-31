import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { getMassMessages } from '@/api/mass';
import { Button } from '@/components/button';
import { NotificationButton } from '@/components/notification-button';
import { ProfileButton } from '@/components/profile-button';
import { Screen } from '@/components/screen';
import { ms } from '@/lib/responsive';
import { useNotificationsStore } from '@/store/notifications';
import { colors, radius, spacing, typography } from '@/theme';

// Home for messaging-only clinics: message counts + shortcuts.
export function MessagesHome({ canSend }: { canSend: boolean }) {
  const router = useRouter();
  const hasUnread = useNotificationsStore((s) => s.items.some((n) => !n.read));
  const { data } = useQuery({
    queryKey: ['mass-messages', 1, {}],
    queryFn: () => getMassMessages(1, {}),
    enabled: canSend,
  });
  const c = data?.counts ?? { queued: 0, sent: 0, delivered: 0, read: 0, failed: 0 };

  const tiles = [
    { label: 'Delivered', value: c.delivered, color: colors.success[500] },
    { label: 'Read', value: c.read, color: colors.primary[500] },
    { label: 'Waiting', value: c.queued + c.sent, color: colors.warning[500] },
    { label: 'Failed', value: c.failed, color: colors.danger[500] },
  ];

  return (
    <Screen contentContainerStyle={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Messages</Text>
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
              <View key={t.label} style={styles.tile}>
                <Text style={[styles.value, { color: t.color }]}>{t.value}</Text>
                <Text style={styles.label}>{t.label}</Text>
              </View>
            ))}
          </View>
          <Button label="Send mass WhatsApp" onPress={() => router.push('/mass-messaging' as never)} />
          <Button
            label="Message status"
            variant="secondary"
            onPress={() => router.push('/mass-dashboard' as never)}
          />
        </>
      ) : (
        <Text style={styles.label}>Ask your clinic owner for mass messaging access.</Text>
      )}

      <Button
        label="Register a member"
        variant="secondary"
        onPress={() => router.push('/(tabs)/register' as never)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { paddingTop: spacing.sm, gap: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...typography.title.large, flex: 1, fontSize: ms(20), color: colors.neutral[500] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tile: {
    width: '47%',
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.background.surface,
  },
  value: { ...typography.title.large, fontSize: ms(24) },
  label: { ...typography.body.medium, color: colors.text.secondary },
});
