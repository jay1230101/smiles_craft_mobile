import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { emailMassReport, getMassMessages, type MassFilters, type MassRow } from '@/api/mass';
import { getSocket } from '@/api/socket';
import { BackButton } from '@/components/back-button';
import { Button } from '@/components/button';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { SearchInput } from '@/components/search-input';
import { Select } from '@/components/select';
import { useSpecialtyFlags } from '@/hooks/use-terminology';
import { ms } from '@/lib/responsive';
import { colors, radius, spacing, typography } from '@/theme';

const PAGE_SIZE = 25;
const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'queued', label: 'Queued' },
  { value: 'sent', label: 'Sent' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'read', label: 'Read' },
  { value: 'failed', label: 'Failed' },
];
const REPLY_OPTIONS = [
  { value: '', label: 'All replies' },
  { value: 'confirm', label: 'Confirmed' },
  { value: 'cancel', label: 'Not attending' },
  { value: 'chat', label: 'Wrote in chat' },
  { value: 'none', label: 'No reply' },
];
// same words as the backend reply filter
const CANCEL = ['cancel', 'not', "can't", "won't", 'إلغاء'];
const CONFIRM = ['confirm', 'yes', 'attend', 'نعم', 'تأكيد'];
const has = (text: string, words: string[]) => words.some((w) => text.includes(w));
const PILL: Record<string, string> = {
  queued: colors.neutral[300],
  sent: colors.primary[500],
  delivered: colors.success[500],
  read: colors.success[600],
  failed: colors.danger[500],
};
const COLS = [
  { label: 'Patient', width: 140 },
  { label: 'Phone', width: 120 },
  { label: 'Policy type', width: 100 },
  { label: 'Template', width: 140 },
  { label: 'Status', width: 90 },
  { label: 'Delivered', width: 130 },
  { label: 'Reply', width: 130 },
];

// DD-MM-YYYY (DateField) -> YYYY-MM-DD (backend)
const toIso = (d: string) => (d ? d.split('-').reverse().join('-') : undefined);
const pct = (n: number, total: number) => (total ? `${Math.round((n * 100) / total)}%` : '');
const time = (v: string | null) => (v ? new Date(v).toLocaleString() : '-');

// Mass WhatsApp status, same as the web Mass dashboard.
export default function MassDashboardScreen() {
  const flags = useSpecialtyFlags();
  const allowed = Boolean(flags.data?.mass_allowed);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [reply, setReply] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  // wait 300 ms after typing before searching
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchText.trim()), 300);
    return () => clearTimeout(t);
  }, [searchText]);

  // any filter change goes back to page 1
  useEffect(() => setPage(1), [search, status, reply, from, to]);

  const filters: MassFilters = {
    search: search || undefined,
    status: status || undefined,
    reply: reply || undefined,
    date_from: toIso(from),
    date_to: toIso(to),
  };
  const query = useQuery({
    queryKey: ['mass-messages', page, filters],
    queryFn: () => getMassMessages(page, filters),
    enabled: allowed,
    placeholderData: keepPreviousData,
  });

  // reload when a delivery status changes
  const { refetch } = query;
  useEffect(() => {
    const socket = getSocket();
    const reload = () => refetch();
    socket?.on('massMessageStatus', reload);
    return () => {
      socket?.off('massMessageStatus', reload);
    };
  }, [refetch]);

  const emailReport = async () => {
    try {
      const res = await emailMassReport(filters);
      Alert.alert('Email report', res.message);
    } catch (e: any) {
      Alert.alert('Email report', e?.response?.data?.message ?? 'Something went wrong');
    }
  };

  const header = (
    <View style={styles.header}>
      <BackButton />
      <Text style={styles.title}>Check Messages Status</Text>
    </View>
  );

  if (!flags.isLoading && !allowed) {
    return (
      <Screen contentContainerStyle={styles.container} edges={['top']}>
        {header}
        <Text style={styles.muted}>Mass WhatsApp is not enabled for this clinic.</Text>
      </Screen>
    );
  }

  const rows = query.data?.rows ?? [];
  const total = query.data?.total ?? 0;
  const c = query.data?.counts ?? { queued: 0, sent: 0, delivered: 0, read: 0, failed: 0 };
  const all = c.queued + c.sent + c.delivered + c.read + c.failed;
  const delivered = c.delivered + c.read;
  const hasFilters = !!(search || status || reply || from || to);
  const first = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const last = Math.min(page * PAGE_SIZE, total);

  return (
    <Screen contentContainerStyle={styles.container} edges={['top']}>
      {header}

      <View style={styles.filters}>
        <DateField label="Sent from" value={from} onChange={setFrom} startDate={new Date()} containerStyle={styles.flex} />
        <DateField label="Sent to" value={to} onChange={setTo} startDate={new Date()} containerStyle={styles.flex} />
      </View>
      <View style={styles.filters}>
        <View style={styles.flex}>
          <SearchInput placeholder="Search..." value={searchText} onChangeText={setSearchText} />
        </View>
        <View style={styles.flex}>
          <Select placeholder="All statuses" value={status} options={STATUS_OPTIONS} onChange={setStatus} />
        </View>
      </View>
      <Select placeholder="All replies" value={reply} options={REPLY_OPTIONS} onChange={setReply} />

      <View style={styles.cards}>
        <Card label="Messages" value={all} />
        <Card label="Delivered" value={delivered} note={pct(delivered, all)} />
        <Card label="Read" value={c.read} note={pct(c.read, delivered)} />
        <Card label="Waiting" value={c.queued + c.sent} note={pct(c.queued + c.sent, all)} />
        <Card label="Failed" value={c.failed} note={pct(c.failed, all)} />
      </View>
      <Button label="Email report" variant="secondary" onPress={emailReport} />

      {query.isLoading ? <ActivityIndicator /> : null}

      {!query.isLoading && rows.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.label}>{hasFilters ? 'No messages match' : 'No mass WhatsApp sent yet'}</Text>
          <Text style={styles.muted}>
            {hasFilters
              ? 'Change the search or the filters.'
              : 'Messages sent from Registration will appear here with their delivery status.'}
          </Text>
        </View>
      ) : null}

      {rows.length > 0 ? (
        <ScrollView horizontal>
          <View>
            <View style={[styles.tr, styles.th]}>
              {COLS.map((c) => (
                <Text key={c.label} style={[styles.label, { width: c.width }]}>{c.label}</Text>
              ))}
            </View>
            {rows.map((row) => <Row key={row.id} row={row} />)}
          </View>
        </ScrollView>
      ) : null}

      {total > 0 ? (
        <View style={styles.pager}>
          <Button label="Previous" variant="secondary" fullWidth={false} disabled={page <= 1} onPress={() => setPage(page - 1)} />
          <Text style={styles.muted}>{`${first}-${last} of ${total}`}</Text>
          <Button label="Next" variant="secondary" fullWidth={false} disabled={last >= total} onPress={() => setPage(page + 1)} />
        </View>
      ) : null}
    </Screen>
  );
}

function Card({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <View style={styles.card}>
      <Text style={styles.small} numberOfLines={1}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

function Row({ row }: { row: MassRow }) {
  const cells = [row.patient_name, row.phone, row.policy_type, row.template_name];
  return (
    <View style={styles.tr}>
      {cells.map((text, i) => (
        <Text key={i} style={{ width: COLS[i].width }}>{text ?? '-'}</Text>
      ))}
      <View style={{ width: COLS[4].width }}>
        <Text style={[styles.pill, styles.self, { backgroundColor: PILL[row.status] ?? colors.neutral[300] }]}>
          {row.status}
        </Text>
      </View>
      <Text style={{ width: COLS[5].width }}>{time(row.delivered_at)}</Text>
      <View style={{ width: COLS[6].width }}>
        <Reply text={row.reply} />
      </View>
    </View>
  );
}

// Reply: green = confirmed, red = not attending, grey = other, chat = link to chats
function Reply({ text }: { text?: string | null }) {
  const router = useRouter();
  if (!text) return <Text style={styles.muted}>—</Text>;
  if (text === 'chat') {
    return (
      <Pressable onPress={() => router.push('/patient-chats' as never)}>
        <Text style={styles.link}>💬 Wrote in chat</Text>
      </Pressable>
    );
  }
  const t = text.toLowerCase();
  const cancel = has(t, CANCEL) || t.trim() === 'no';
  const color = cancel ? colors.danger[500] : has(t, CONFIRM) ? colors.success[500] : colors.neutral[300];
  return <Text style={[styles.pill, styles.self, { backgroundColor: color }]}>{text}</Text>;
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...typography.title.medium, color: colors.text.primary, flex: 1 },
  label: { ...typography.label.medium, color: colors.text.primary },
  muted: { color: colors.text.secondary },
  value: { ...typography.title.medium, color: colors.text.primary },
  flex: { flex: 1 },
  small: { fontSize: ms(10), color: colors.text.secondary },
  note: { fontSize: ms(11), fontWeight: '700', color: colors.primary[500] },
  filters: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  cards: { flexDirection: 'row', gap: spacing.xs },
  card: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border.default,
    borderRadius: radius.md,
    padding: spacing.xs,
  },
  empty: { alignItems: 'center', padding: spacing.xl, gap: spacing.xs },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderColor: colors.border.default,
  },
  th: { backgroundColor: colors.neutral[10] },
  pill: {
    color: colors.text.inverse,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  link: { color: colors.primary[500] },
  self: { alignSelf: 'flex-start' },
  error: { color: colors.danger[500] },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
