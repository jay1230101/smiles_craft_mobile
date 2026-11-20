import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { queryClient } from '@/lib/query-client';
import { ms, s } from '@/lib/responsive';
import { useBranchStore, type BranchSelection } from '@/store/branch';
import { colors, spacing, typography } from '@/theme';

const ALL_LABEL = 'All Branches';
const ACCENT = colors.primary[500];
const ACCENT_SOFT = '#EFF6FF';
const TEXT_PRIMARY = '#1A202C';
const TEXT_SECONDARY = '#64748B';

function labelFor(selected: BranchSelection | null, locations: { id: number; name: string }[]): string {
  if (selected === 'all') return ALL_LABEL;
  if (typeof selected === 'number') {
    return locations.find((l) => l.id === selected)?.name ?? ALL_LABEL;
  }
  return locations[0]?.name ?? ALL_LABEL;
}

/**
 * Branch (location) switcher. Rendered in two places:
 *  - `variant="row"` in the Profile screen, under the user's initials (the
 *    mobile equivalent of the web's vertical nav bar selector).
 *  - `variant="chip"` as a compact pill in the Calendar header for quick
 *    switching while booking.
 *
 * Returns null for single-branch clinics, so nothing changes for them.
 * Switching invalidates the query cache so every screen refetches scoped to the
 * newly selected branch (the X-Location-Id header picks up the new value).
 */
export function BranchSwitcher({ variant }: { variant: 'row' | 'chip' }) {
  const locations = useBranchStore((st) => st.locations);
  const selected = useBranchStore((st) => st.selected);
  const select = useBranchStore((st) => st.select);
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();

  if (locations.length <= 1) return null;

  const current = labelFor(selected, locations);

  const choose = (selection: BranchSelection) => {
    setOpen(false);
    if (selection === selected) return;
    select(selection);
    // Refetch everything against the new branch. Cheaper than enumerating every
    // location-scoped query, and correct for screens added later.
    queryClient.invalidateQueries();
  };

  const options: { key: string; label: string; value: BranchSelection }[] = [
    ...locations.map((l) => ({ key: String(l.id), label: l.name, value: l.id as BranchSelection })),
    { key: 'all', label: ALL_LABEL, value: 'all' as BranchSelection },
  ];

  const isSelected = (value: BranchSelection) =>
    value === selected || (selected == null && value === locations[0]?.id);

  return (
    <>
      {variant === 'chip' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Branch: ${current}. Tap to switch`}
          onPress={() => setOpen(true)}
          style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
          <Ionicons name="business" size={ms(13)} color={ACCENT} />
          <Text style={styles.chipText} numberOfLines={1}>
            {current}
          </Text>
          <Ionicons name="chevron-down" size={ms(13)} color={ACCENT} />
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Branch: ${current}. Tap to switch`}
          onPress={() => setOpen(true)}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
          <View style={styles.rowIconWrap}>
            <Ionicons name="business-outline" size={ms(18)} color={ACCENT} />
          </View>
          <View style={styles.rowText}>
            <Text style={styles.rowLabel}>Branch</Text>
            <Text style={styles.rowValue} numberOfLines={1}>
              {current}
            </Text>
          </View>
          <Ionicons name="swap-horizontal" size={ms(18)} color={TEXT_SECONDARY} />
        </Pressable>
      )}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable
            style={[
              styles.sheet,
              // Clear the Android gesture/nav bar so the last option (All
              // Branches) isn't hidden behind it. useSafeAreaInsets can report
              // 0 inside an RN Modal on some Android stacks, so floor it.
              { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.lg },
            ]}
            onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Switch branch</Text>
            <Text style={styles.sheetHint}>
              Pick a branch to work in, or view all branches together.
            </Text>
            {/* Scrolls if a clinic ever has many branches, and keeps the sheet
                within the screen so every option stays reachable. */}
            <ScrollView
              style={styles.optionsScroll}
              contentContainerStyle={styles.optionsContent}
              showsVerticalScrollIndicator={false}
              bounces={false}>
              {options.map((opt) => {
                const active = isSelected(opt.value);
                return (
                  <Pressable
                    key={opt.key}
                    accessibilityRole="button"
                    onPress={() => choose(opt.value)}
                    style={({ pressed }) => [
                      styles.option,
                      active && styles.optionActive,
                      pressed && styles.pressed,
                    ]}>
                    <Ionicons
                      name={opt.value === 'all' ? 'grid-outline' : 'business-outline'}
                      size={ms(18)}
                      color={active ? ACCENT : TEXT_SECONDARY}
                    />
                    <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>
                      {opt.label}
                    </Text>
                    {active ? (
                      <Ionicons name="checkmark-circle" size={ms(20)} color={ACCENT} />
                    ) : (
                      <View style={styles.optionCheckSpacer} />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  // chip (calendar header)
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    maxWidth: s(170),
    paddingHorizontal: spacing.sm,
    paddingVertical: s(6),
    borderRadius: 999,
    backgroundColor: ACCENT_SOFT,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  chipText: {
    ...typography.label.small,
    fontFamily: 'Inter_600SemiBold',
    fontSize: ms(12),
    color: ACCENT,
    flexShrink: 1,
  },
  // row (profile)
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.background.base,
  },
  rowPressed: { backgroundColor: ACCENT_SOFT },
  rowIconWrap: { width: s(28), alignItems: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { ...typography.body.small, color: TEXT_SECONDARY },
  rowValue: {
    ...typography.body.medium,
    fontFamily: 'Inter_600SemiBold',
    color: TEXT_PRIMARY,
  },
  // sheet
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.background.base,
    borderTopLeftRadius: s(22),
    borderTopRightRadius: s(22),
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    // paddingBottom is applied inline (safe-area aware).
    gap: spacing.xs,
    // Never let the sheet grow past the screen; the option list scrolls.
    maxHeight: '80%',
  },
  optionsScroll: {
    alignSelf: 'stretch',
  },
  optionsContent: {
    gap: spacing.xs,
    paddingTop: spacing.xs,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: s(40),
    height: s(4),
    borderRadius: 999,
    backgroundColor: colors.border.default,
    marginBottom: spacing.sm,
  },
  sheetTitle: {
    ...typography.title.large,
    fontFamily: 'Inter_700Bold',
    fontSize: ms(18),
    color: TEXT_PRIMARY,
  },
  sheetHint: {
    ...typography.body.small,
    color: TEXT_SECONDARY,
    marginBottom: spacing.sm,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.background.base,
  },
  optionActive: {
    borderColor: ACCENT,
    backgroundColor: ACCENT_SOFT,
  },
  optionLabel: {
    flex: 1,
    ...typography.body.medium,
    fontFamily: 'Inter_600SemiBold',
    color: TEXT_PRIMARY,
  },
  optionLabelActive: { color: ACCENT },
  optionCheckSpacer: { width: ms(20) },
});
