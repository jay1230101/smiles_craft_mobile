import { Ionicons } from '@expo/vector-icons';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BranchSwitcher } from '@/components/branch-switcher';
import { Screen } from '@/components/screen';
import { formatDoctorName } from '@/lib/appointments';
import { usePeriods } from '@/hooks/use-periods';
import { useReportData } from '@/hooks/use-report-data';
import { useReportsList } from '@/hooks/use-reports-list';
import { ms, s } from '@/lib/responsive';
import { useBranchStore } from '@/store/branch';
import { colors, spacing, typography } from '@/theme';
import {
  formatPeriodLabel,
  kindFromReportName,
  type IncomeStatementRow,
  type Period,
  type ReportKind,
  type RevenueByClinicianRow,
} from '@/types/reports';

const HEADING_COLOR = '#1A202C';
const SUBTITLE_COLOR = '#64748B';

export default function ReportsScreen() {
  const bottomTabHeight = useBottomTabBarHeight();
  const safeBottomPadding = Math.max(bottomTabHeight, 80) + spacing.xxl;
  const queryClient = useQueryClient();
  const multiBranch = useBranchStore((s) => s.locations.length > 1);
  const router = useRouter();

  // Reports data is also edited on the web (new treatments, expenses, whole new
  // months). The tab stays mounted while the user is elsewhere in the app, so
  // without this the cached numbers only refreshed on a full re-login. Refetch
  // the reports list, periods and data every time the tab regains focus.
  useFocusEffect(
    useCallback(() => {
      queryClient.invalidateQueries({ queryKey: ['reports'] });
    }, [queryClient]),
  );

  const { data: rawReportsList, isLoading: isListLoading } = useReportsList();
  // Cancellations are handled entirely by the patient via WhatsApp now, so the
  // doctor-facing cancellation report was retired from the app. Hide it even
  // if the backend still lists the report.
  const reportsList = useMemo(
    () => (rawReportsList ?? []).filter((r) => kindFromReportName(r.name) !== 'cancellation'),
    [rawReportsList],
  );
  const { data: allPeriods, isLoading: isPeriodsLoading } = usePeriods();
  const [selectedReportId, setSelectedReportId] = useState<number | null>(null);
  const [selectedPeriods, setSelectedPeriods] = useState<Period[]>([]);

  // First load → land on the first available report; later user-driven.
  const activeReportId = selectedReportId ?? reportsList?.[0]?.id ?? null;
  const activeReport = reportsList?.find((r) => r.id === activeReportId) ?? null;
  const activeKind: ReportKind | null = activeReport ? kindFromReportName(activeReport.name) : null;

  const { data: reportData, isLoading: isDataLoading, isError } = useReportData(
    activeReportId,
    selectedPeriods,
  );

  const togglePeriod = (p: Period) => {
    setSelectedPeriods((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  };

  return (
    <Screen
      contentContainerStyle={[styles.container, { paddingBottom: safeBottomPadding }]}
      edges={['top']}>
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text style={styles.title}>Reports</Text>
        </View>
        {multiBranch ? <BranchSwitcher variant="chip" /> : null}
      </View>
      <Pressable onPress={() => router.push('/expenses' as never)} style={styles.expenseBtn}>
        <Ionicons name="wallet-outline" size={s(18)} color={colors.primary[500]} />
        <Text style={styles.expenseText}>Expenses</Text>
      </Pressable>

      {isListLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary[500]} />
        </View>
      ) : !reportsList || reportsList.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.emptyText}>No reports available for this clinic.</Text>
        </View>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipStrip}
            contentContainerStyle={styles.tabsRow}>
            {reportsList.map((r) => {
              const active = r.id === activeReportId;
              return (
                <Pressable
                  key={r.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setSelectedReportId(r.id)}
                  style={({ pressed }) => [
                    styles.tab,
                    active && styles.tabActive,
                    pressed && styles.pressed,
                  ]}>
                  <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                    {prettifyReportName(r.name)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.periodHeader}>
            <Text style={styles.sectionHeading}>Periods</Text>
            {selectedPeriods.length > 0 ? (
              <Pressable hitSlop={8} onPress={() => setSelectedPeriods([])}>
                <Text style={styles.clearText}>Clear</Text>
              </Pressable>
            ) : null}
          </View>

          {isPeriodsLoading ? (
            <ActivityIndicator color={colors.primary[500]} />
          ) : !allPeriods || allPeriods.length === 0 ? (
            <Text style={styles.emptyText}>No periods available.</Text>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipStrip}
              contentContainerStyle={styles.periodRow}>
              {allPeriods.map((p) => {
                const active = selectedPeriods.includes(p);
                return (
                  <Pressable
                    key={p}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => togglePeriod(p)}
                    style={({ pressed }) => [
                      styles.periodChip,
                      active && styles.periodChipActive,
                      pressed && styles.pressed,
                    ]}>
                    <Text style={[styles.periodLabel, active && styles.periodLabelActive]}>
                      {formatPeriodLabel(p)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          <Text style={styles.periodHint}>
            {selectedPeriods.length === 0
              ? 'All periods shown'
              : `${selectedPeriods.length} period${selectedPeriods.length === 1 ? '' : 's'} selected`}
          </Text>

          {isDataLoading ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary[500]} />
            </View>
          ) : isError ? (
            <View style={styles.center}>
              <Text style={styles.errorText}>Couldn’t load report data.</Text>
            </View>
          ) : !reportData || reportData.data.length === 0 ? (
            <View style={styles.center}>
              <Text style={styles.emptyText}>No data for the selected periods.</Text>
            </View>
          ) : (
            <ReportBody kind={activeKind} data={reportData} />
          )}
        </>
      )}
    </Screen>
  );
}

function ReportBody({
  kind,
  data,
}: {
  kind: ReportKind | null;
  data: NonNullable<ReturnType<typeof useReportData>['data']>;
}) {
  if (data.report === 'income_statement') {
    return <IncomeStatementView rows={data.data} />;
  }
  if (data.report === 'revenue_clinician') {
    return <RevenueByClinicianView rows={data.data} />;
  }
  // Defensive: backend returned an unknown report kind. Surface a clear
  // message rather than rendering nothing — easier to triage in the field.
  return (
    <View style={styles.center}>
      <Text style={styles.emptyText}>Unsupported report type{kind ? `: ${kind}` : ''}.</Text>
    </View>
  );
}

function IncomeStatementView({ rows }: { rows: IncomeStatementRow[] }) {
  return (
    <View style={styles.cards}>
      {rows.map((row) => {
        // Client-requested summary — three figures only:
        //   1. Total Net Revenue
        //   2. Total Expenses = every expense category summed (cost of goods +
        //      depreciation + the operating expenses in total_expenses: rent,
        //      salaries, electricity, water …)
        //   3. Net Profit = revenue − total expenses
        // Net profit is derived here (rather than using row.net_profit) so the
        // three numbers reconcile and Total Expenses can include COGS — the
        // backend's net_profit formula leaves COGS out.
        const totalExpenses = row.cogs + row.depreciation + row.total_expenses;
        const netProfit = row.net_revenue - totalExpenses;
        return (
          <View key={row.period} style={styles.card}>
            <Text style={styles.cardPeriod}>{formatPeriodLabel(row.period)}</Text>
            <Row label="Total Net Revenue" value={formatMoney(row.net_revenue)} />
            <Row label="Total Expenses" value={formatMoney(totalExpenses)} />
            <Row label="Net Profit" value={formatMoney(netProfit)} emphasis />
          </View>
        );
      })}
    </View>
  );
}

function RevenueByClinicianView({ rows }: { rows: RevenueByClinicianRow[] }) {
  // One card per period; each clinician expands to the individual charges that
  // make up their figures — mirroring the reworked web report (discount, net
  // revenue, clinic/provider shares + the provider's % and a drill-down), with
  // a period totals row at the bottom.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const grouped = useMemo(() => groupBy(rows, (r) => r.period), [rows]);

  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <View style={styles.cards}>
      {Object.entries(grouped).map(([period, providerRows]) => {
        const totals = {
          gross: sumBy(providerRows, (r) => r.gross_revenue),
          discount: sumBy(providerRows, (r) => r.discount),
          net: sumBy(providerRows, (r) => r.net_revenue),
          clinic: sumBy(providerRows, (r) => r.clinic_share),
          provider: sumBy(providerRows, (r) => r.provider_share),
        };
        return (
          <View key={period} style={styles.card}>
            <View style={styles.cardHeadRow}>
              <Text style={styles.cardPeriod}>{formatPeriodLabel(period)}</Text>
              <Text style={styles.cardTotal}>{formatMoney(totals.net)}</Text>
            </View>

            {providerRows.map((r) => {
              const key = `${period}-${r.provider_id}`;
              const isOpen = expanded.has(key);
              const hasDetails = r.details.length > 0;
              return (
                <View key={key} style={styles.providerRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isOpen }}
                    onPress={() => hasDetails && toggle(key)}
                    style={styles.providerHead}>
                    {/* Some User.name rows carry the "Dr" title and some don't;
                        the shared helper fills it in (no-op when present). The
                        % is the clinician's provider-share rate. */}
                    <Text style={styles.providerName} numberOfLines={1}>
                      {formatDoctorName(r.provider_name) || '—'}
                      {r.provider_share_pct ? ` (${r.provider_share_pct}%)` : ''}
                    </Text>
                    <Text style={styles.providerNet}>{formatMoney(r.net_revenue)}</Text>
                    {hasDetails ? (
                      <Ionicons
                        name={isOpen ? 'chevron-up' : 'chevron-down'}
                        size={ms(16)}
                        color={SUBTITLE_COLOR}
                      />
                    ) : null}
                  </Pressable>

                  <Text style={styles.providerFigures}>
                    Gross {formatMoney(r.gross_revenue)} · Disc {formatMoney(r.discount)} · Clinic{' '}
                    {formatMoney(r.clinic_share)} · Doctor {formatMoney(r.provider_share)}
                  </Text>

                  {isOpen
                    ? r.details.map((d) => (
                        <View key={d.id} style={styles.detailRow}>
                          <Text style={styles.detailTitle} numberOfLines={1}>
                            {formatShortDate(d.visit_date)} · {d.patient_name || '—'}
                          </Text>
                          <Text style={styles.detailProc} numberOfLines={1}>
                            {d.procedure}
                          </Text>
                          <Text style={styles.detailFigures}>
                            Fees {formatMoney(d.fees)} · Disc {formatMoney(d.discount)} · Net{' '}
                            {formatMoney(d.net_revenue)} · Clinic {formatMoney(d.clinic_share)} · Dr{' '}
                            {formatMoney(d.provider_share)}
                          </Text>
                        </View>
                      ))
                    : null}
                </View>
              );
            })}

            <View style={styles.totalsRow}>
              <Text style={styles.totalsLabel}>Totals</Text>
              <Text style={styles.totalsFigures}>
                Gross {formatMoney(totals.gross)} · Disc {formatMoney(totals.discount)} · Net{' '}
                {formatMoney(totals.net)} · Clinic {formatMoney(totals.clinic)} · Doctor{' '}
                {formatMoney(totals.provider)}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Row({ label, value, emphasis = false }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, emphasis && styles.rowLabelEm]}>{label}</Text>
      <Text style={[styles.rowValue, emphasis && styles.rowValueEm]}>{value}</Text>
    </View>
  );
}

function sumBy<T>(items: T[], f: (t: T) => number): number {
  return items.reduce((acc, x) => acc + f(x), 0);
}

function formatShortDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatMoney(n: number): string {
  // Defensive: even after the API-layer normalization, guard against a
  // stray NaN/Infinity slipping through (e.g. a future report shape we
  // haven't mapped yet) — showing $0.00 beats showing $NaN to the client.
  const safe = Number.isFinite(n) ? n : 0;
  return `$${(Math.round(safe * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Backend stores report names in the Reports table verbatim, currently as
// "Income_Statement", "Revenue_By_Clinician", "Cancellation_By_Reason".
// The web app displays them with spaces; do the same on mobile so the tab
// pills read naturally. Also lowercase joining words to feel like a title.
function prettifyReportName(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\bBy\b/g, 'by')
    .trim();
}

function groupBy<T, K extends string | number>(items: T[], keyOf: (t: T) => K): Record<K, T[]> {
  const out = {} as Record<K, T[]>;
  for (const item of items) {
    const k = keyOf(item);
    if (!out[k]) out[k] = [];
    out[k].push(item);
  }
  return out;
}

const styles = StyleSheet.create({
  container: {
    paddingTop: spacing.sm,
    gap: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  expenseBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start' },
  expenseText: { ...typography.label.medium, color: colors.primary[500] },
  headerText: {
    flex: 1,
    gap: spacing.xs,
  },
  title: {
    ...typography.title.large,
    fontFamily: 'Inter_700Bold',
    fontSize: ms(22),
    color: HEADING_COLOR,
  },
  subtitle: {
    ...typography.body.medium,
    color: SUBTITLE_COLOR,
  },
  center: {
    paddingVertical: spacing.xxxl,
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyText: {
    ...typography.body.medium,
    color: SUBTITLE_COLOR,
    textAlign: 'center',
  },
  errorText: {
    ...typography.body.medium,
    color: colors.danger[500],
    textAlign: 'center',
  },
  // Nested inside <Screen>'s vertical ScrollView the horizontal ScrollView
  // otherwise inherits flex-grow and stretches — that made the pill-shaped
  // Pressable children render as huge circles because borderRadius: 999
  // rounds to whichever side is smaller. flexGrow: 0 + alignItems: center
  // pin the strip at its content height so the pills stay pill-shaped.
  chipStrip: {
    flexGrow: 0,
    alignSelf: 'stretch',
  },
  tabsRow: {
    gap: spacing.sm,
    paddingRight: spacing.lg,
    alignItems: 'center',
  },
  tab: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.background.base,
  },
  tabActive: {
    backgroundColor: colors.primary[500],
    borderColor: colors.primary[500],
  },
  tabLabel: {
    ...typography.label.large,
    fontSize: ms(13),
    color: HEADING_COLOR,
  },
  tabLabelActive: {
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.7,
  },
  periodHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionHeading: {
    ...typography.label.large,
    fontFamily: 'Inter_600SemiBold',
    color: HEADING_COLOR,
  },
  clearText: {
    ...typography.label.large,
    color: colors.primary[500],
  },
  periodRow: {
    gap: spacing.sm,
    paddingRight: spacing.lg,
    alignItems: 'center',
  },
  periodChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.primary[500],
    backgroundColor: colors.background.base,
  },
  periodChipActive: {
    backgroundColor: colors.primary[500],
  },
  periodLabel: {
    ...typography.body.small,
    color: colors.primary[500],
  },
  periodLabelActive: {
    color: '#FFFFFF',
  },
  periodHint: {
    ...typography.body.small,
    color: SUBTITLE_COLOR,
  },
  cards: {
    gap: spacing.md,
  },
  card: {
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.background.base,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardHeadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  cardPeriod: {
    ...typography.title.medium,
    fontFamily: 'Inter_700Bold',
    color: HEADING_COLOR,
  },
  cardTotal: {
    ...typography.label.large,
    fontFamily: 'Inter_600SemiBold',
    color: colors.primary[500],
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  rowLabel: {
    ...typography.body.medium,
    color: SUBTITLE_COLOR,
  },
  rowLabelEm: {
    ...typography.label.large,
    fontFamily: 'Inter_600SemiBold',
    color: HEADING_COLOR,
  },
  rowValue: {
    ...typography.body.medium,
    color: HEADING_COLOR,
  },
  rowValueEm: {
    ...typography.title.medium,
    fontFamily: 'Inter_700Bold',
    color: colors.primary[500],
  },
  providerRow: {
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
    gap: spacing.xs,
  },
  providerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  providerName: {
    ...typography.label.large,
    fontFamily: 'Inter_600SemiBold',
    color: HEADING_COLOR,
    flex: 1,
  },
  providerNet: {
    ...typography.label.large,
    fontFamily: 'Inter_600SemiBold',
    color: colors.primary[500],
    marginLeft: 'auto',
  },
  providerFigures: {
    ...typography.body.small,
    fontSize: ms(11),
    color: SUBTITLE_COLOR,
  },
  detailRow: {
    marginTop: spacing.xs,
    paddingLeft: spacing.md,
    borderLeftWidth: 2,
    borderLeftColor: colors.border.subtle,
    gap: 1,
  },
  detailTitle: {
    ...typography.body.small,
    fontFamily: 'Inter_600SemiBold',
    color: HEADING_COLOR,
  },
  detailProc: {
    ...typography.body.small,
    color: SUBTITLE_COLOR,
  },
  detailFigures: {
    ...typography.body.small,
    fontSize: ms(10),
    color: SUBTITLE_COLOR,
  },
  totalsRow: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border.default,
    gap: 2,
  },
  totalsLabel: {
    ...typography.label.large,
    fontFamily: 'Inter_600SemiBold',
    color: HEADING_COLOR,
  },
  totalsFigures: {
    ...typography.body.small,
    fontSize: ms(11),
    color: SUBTITLE_COLOR,
  },
});
