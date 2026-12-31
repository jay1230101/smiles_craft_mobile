import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { emailMassReport, getMassMessages, type MassFilters, type MassRow } from '@/api/mass';
import { getSocket } from '@/api/socket';
import { BackButton } from '@/components/back-button';
import { Button } from '@/components/button';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { SearchInput } from '@/components/search-input';
import { Select } from '@/components/select';
import { useSpecialtyFlags } from '@/hooks/use-terminology';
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
const PILL: Record<string, string> = {
  queued: colors.neutral[300],
  sent: colors.primary[500],
  delivered: colors.success[500],
  read: colors.success[600],
  failed: colors.danger[500],
};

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
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  // wait 300 ms after typing before searching
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchText.trim()), 300);
    return () => clearTimeout(t);
  }, [searchText]);

  // any filter change goes back to page 1
  useEffect(() => setPage(1), [search, status, from, to]);

  const filters: MassFilters = {
    search: search || undefined,
    status: status || undefined,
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
      <Text style={styles.title}>Message status</Text>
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
  const hasFilters = !!(search || status || from || to);
  const first = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const last = Math.min(page * PAGE_SIZE, total);

  return (
    <Screen contentContainerStyle={styles.container} edges={['top']}>
      {header}

      <View style={styles.cards}>
        <Card label="Messages" value={all} />
        <Card label="Delivered" value={delivered} note={pct(delivered, all)} />
        <Card label="Read" value={c.read} note={pct(c.read, all)} />
        <Card label="Waiting" value={c.queued + c.sent} />
        <Card label="Failed" value={c.failed} note={pct(c.failed, all)} />
      </View>

      <SearchInput placeholder="Patient, phone, template or batch ID" value={searchText} onChangeText={setSearchText} />
      <Select label="Status" placeholder="All statuses" value={status} options={STATUS_OPTIONS} onChange={setStatus} />
      <View style={styles.dates}>
        <DateField label="Sent from" value={from} onChange={setFrom} startDate={new Date()} containerStyle={styles.flex} />
        <DateField label="Sent to" value={to} onChange={setTo} startDate={new Date()} containerStyle={styles.flex} />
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

      {rows.map((row) => (
        <Row key={row.id} row={row} onBatch={(id) => setSearchText(id)} />
      ))}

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
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
      {note ? <Text style={styles.muted}>{note}</Text> : null}
    </View>
  );
}

function Row({ row, onBatch }: { row: MassRow; onBatch: (id: string) => void }) {
  const v = row.sent_values;
  return (
    <View style={styles.row}>
      <View style={styles.rowTop}>
        <Text style={[styles.label, styles.flex]}>{row.patient_name ?? '-'}</Text>
        <Text style={[styles.pill, { backgroundColor: PILL[row.status] ?? colors.neutral[300] }]}>{row.status}</Text>
      </View>
      <Text style={styles.muted}>{row.phone ?? '-'}</Text>
      <Text>{row.template_name ?? '-'}</Text>
      {row.upload_label ? <Text style={styles.muted}>List: {row.upload_label}</Text> : null}
      {v?.outstanding_amount ? <Text style={styles.muted}>Amount: {v.outstanding_amount}</Text> : null}
      {v?.payment_due_date ? <Text style={styles.muted}>Payment due: {v.payment_due_date}</Text> : null}
      {row.batch_id ? (
        <Pressable onPress={() => onBatch(row.batch_id!)}>
          <Text style={styles.link}>Batch {row.batch_id.slice(0, 8)}</Text>
        </Pressable>
      ) : null}
      {row.status === 'failed' && row.error ? <Text style={styles.error}>{row.error}</Text> : null}
      <Text style={styles.muted}>Sent: {time(row.sent_at)}</Text>
      <Text style={styles.muted}>Delivered: {time(row.delivered_at)}</Text>
      <Text style={styles.muted}>Read: {time(row.read_at)}</Text>
      {row.reply ? <Text>Reply: {row.reply}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...typography.title.medium, color: colors.text.primary, flex: 1 },
  label: { ...typography.label.medium, color: colors.text.primary },
  muted: { color: colors.text.secondary },
  value: { ...typography.title.medium, color: colors.text.primary },
  flex: { flex: 1 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: {
    minWidth: '30%',
    flexGrow: 1,
    borderWidth: 1,
    borderColor: colors.border.default,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  dates: { flexDirection: 'row', gap: spacing.sm },
  empty: { alignItems: 'center', padding: spacing.xl, gap: spacing.xs },
  row: { borderWidth: 1, borderColor: colors.border.default, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pill: {
    color: colors.text.inverse,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  link: { color: colors.primary[500] },
  error: { color: colors.danger[500] },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
