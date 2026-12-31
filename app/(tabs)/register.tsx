import { Ionicons } from '@expo/vector-icons';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { PatientCard } from '@/components/patient-card';
import { Screen } from '@/components/screen';
import { useAuthorizedPages } from '@/hooks/use-authorized-pages';
import { useDeletePatient } from '@/hooks/use-delete-patient';
import { usePatients } from '@/hooks/use-patients';
import { useSpecialtyFlags, useTerminology } from '@/hooks/use-terminology';
import { ms, s } from '@/lib/responsive';
import type { Terminology } from '@/lib/terminology';
import { useEditPatientStore } from '@/store/edit-patient';
import { colors, spacing, typography } from '@/theme';
import type { PatientListItem } from '@/types/patients';

const ICON_CIRCLE_BG = '#EFF6FF';
const HEADING_COLOR = '#1A202C';
const PARAGRAPH_COLOR = '#64748B';

export default function RegisterScreen() {
  const router = useRouter();
  const t = useTerminology();
  const { can } = useAuthorizedPages();
  const massAllowed = (useSpecialtyFlags().data?.mass_allowed ?? false) && can('whatsapp_mass');
  const bottomTabHeight = useBottomTabBarHeight();
  const safeBottomPadding = Math.max(bottomTabHeight, 80) + spacing.xxl;
  const [query, setQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  // Debounce the search box so each keystroke doesn't fire a server request.
  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(query.trim()), 350);
    return () => clearTimeout(id);
  }, [query]);

  const {
    data,
    isLoading,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = usePatients(debouncedSearch);
  const setEditPatient = useEditPatientStore((s) => s.setPatient);
  const deletePatient = useDeletePatient();
  const [pendingDelete, setPendingDelete] = useState<PatientListItem | null>(null);

  // The server paginates and searches; flatten the loaded pages into one list.
  const patients = useMemo(() => data?.pages.flatMap((p) => p.patients) ?? [], [data]);
  const total = data?.pages[0]?.total ?? 0;

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const openForm = () => {
    router.push('/patient-register' as never);
  };

  // Stable callback so the memoized PatientCard rows don't re-render when the
  // search box or an unrelated row changes.
  const openEdit = useCallback(
    (patient: PatientListItem) => {
      setEditPatient(patient);
      router.push('/patient-edit' as never);
    },
    [router, setEditPatient],
  );

  const keyExtractor = useCallback((p: PatientListItem) => String(p.id), []);
  const renderItem = useCallback(
    ({ item }: { item: PatientListItem }) => (
      <PatientCard patient={item} onEdit={openEdit} onDelete={setPendingDelete} />
    ),
    [openEdit],
  );

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const label = `${pendingDelete.name} ${pendingDelete.family ?? ''}`.trim();
    try {
      const result = await deletePatient.mutateAsync({ id: pendingDelete.id });
      setPendingDelete(null);
      // The backend blocks deleting a patient who still has linked records
      // (appointments, treatments, reminders, documents) — it returns ok:false
      // rather than removing anything, so tell the user why nothing happened.
      if (!result.ok) {
        Alert.alert(
          `Unable to delete ${t.noun}`,
          result.message ||
            `${label || `This ${t.noun}`} has linked records and can’t be deleted.`,
        );
      }
    } catch (err) {
      setPendingDelete(null);
      Alert.alert(
        `Unable to delete ${t.noun}`,
        err instanceof Error ? err.message : 'Please try again.',
      );
    }
  };

  if (isLoading) {
    return (
      <Screen
        contentContainerStyle={[styles.loadingContainer, { paddingBottom: safeBottomPadding }]}
        edges={['top']}>
        <ActivityIndicator color={colors.primary[500]} />
      </Screen>
    );
  }

  if (isError) {
    return (
      <Screen
        contentContainerStyle={[styles.loadingContainer, { paddingBottom: safeBottomPadding }]}
        edges={['top']}>
        <Text style={styles.errorText}>Couldn’t load {t.nouns}.</Text>
        <Pressable onPress={() => refetch()}>
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      </Screen>
    );
  }

  // Only the "no patients yet" empty state for a genuinely empty clinic — a
  // search that matched nothing is handled by the list's empty component.
  if (!debouncedSearch && total === 0 && patients.length === 0) {
    return <EmptyState onAdd={openForm} safeBottomPadding={safeBottomPadding} terms={t} />;
  }

  return (
    <Screen scrollable={false} contentContainerStyle={styles.listContainer} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.push('/(tabs)/(home)' as never)}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}>
          <Ionicons name="chevron-back" size={ms(20)} color={HEADING_COLOR} />
        </Pressable>

        <View style={styles.headerText}>
          <Text style={styles.title}>Registration</Text>
          <Text style={styles.subtitle}>{formatTotal(total)} Registered</Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Register new ${t.noun}`}
          onPress={openForm}
          style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}>
          <Ionicons name="add" size={ms(24)} color="#FFFFFF" />
        </Pressable>
      </View>

      {massAllowed ? (
        <View style={styles.massRow}>
          <Pressable
            onPress={() => router.push('/mass-messaging' as never)}
            style={({ pressed }) => [styles.massLink, pressed && styles.pressed]}>
            <Ionicons name="logo-whatsapp" size={ms(16)} color={colors.primary[500]} />
            <Text style={styles.massText}>Mass WhatsApp</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/mass-dashboard' as never)}
            style={({ pressed }) => [styles.massLink, pressed && styles.pressed]}>
            <Ionicons name="stats-chart" size={ms(16)} color={colors.primary[500]} />
            <Text style={styles.massText}>Message status</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={ms(18)} color={PARAGRAPH_COLOR} />
        <TextInput
          placeholder="Search..."
          placeholderTextColor={PARAGRAPH_COLOR}
          value={query}
          onChangeText={setQuery}
          style={styles.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {query ? (
          <Pressable accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={ms(18)} color={PARAGRAPH_COLOR} />
          </Pressable>
        ) : null}
      </View>

      {/* Virtualized + paginated: the server returns 50 patients per page and
          searches server-side; more pages load as the user scrolls. Only the
          visible rows mount. */}
      <FlatList
        data={patients}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        style={styles.flex}
        contentContainerStyle={[styles.listContent, { paddingBottom: safeBottomPadding }]}
        ItemSeparatorComponent={RowSeparator}
        ListEmptyComponent={
          <Text style={styles.noResults}>
            {debouncedSearch ? `No ${t.nouns} match “${debouncedSearch}”.` : `No ${t.nouns}.`}
          </Text>
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <View style={styles.footerLoader}>
              <ActivityIndicator color={colors.primary[500]} />
            </View>
          ) : null
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
      />

      <ConfirmDialog
        visible={pendingDelete !== null}
        variant="danger"
        title={`Delete ${t.Noun}`}
        message="Are you sure you want to continue? This action cannot be undone."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        loading={deletePatient.isPending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
    </Screen>
  );
}

function EmptyState({
  onAdd,
  safeBottomPadding,
  terms,
}: {
  onAdd: () => void;
  safeBottomPadding: number;
  terms: Terminology;
}) {
  return (
    <Screen
      contentContainerStyle={[styles.emptyContainer, { paddingBottom: safeBottomPadding }]}
      edges={['top']}>
      <View style={styles.emptyState}>
        <View style={styles.iconBlock}>
          <View style={styles.iconCircle}>
            <Ionicons name="people-outline" size={ms(48)} color={colors.primary[500]} />
          </View>
          <Text style={styles.heading}>{`No ${terms.Nouns} Yet`}</Text>
          <Text style={styles.paragraph}>
            {`Start building your ${terms.noun} database by registering your first ${terms.noun}. Add their details to get started.`}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Register first ${terms.noun}`}
          onPress={onAdd}
          style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}>
          <Ionicons name="person-add-outline" size={ms(20)} color="#FFFFFF" />
          <Text style={styles.ctaLabel}>{`Register First ${terms.Noun}`}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

function RowSeparator() {
  return <View style={styles.rowSeparator} />;
}

function formatTotal(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

const styles = StyleSheet.create({
  loadingContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.md,
  },
  errorText: {
    ...typography.body.large,
    color: colors.danger[500],
    textAlign: 'center',
  },
  retryText: {
    ...typography.label.large,
    color: colors.primary[500],
  },
  listContainer: {
    paddingTop: spacing.sm,
    gap: spacing.lg,
    // Cancel Screen's default bottom padding: the FlatList fills to the bottom
    // and its own contentContainerStyle handles tab-bar clearance.
    paddingBottom: 0,
  },
  flex: {
    flex: 1,
  },
  listContent: {
    flexGrow: 1,
  },
  rowSeparator: {
    height: spacing.md,
  },
  footerLoader: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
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
    fontSize: ms(22),
    lineHeight: ms(28),
    color: HEADING_COLOR,
  },
  subtitle: {
    ...typography.body.medium,
    fontFamily: 'Inter_400Regular',
    fontSize: ms(14),
    lineHeight: ms(20),
    color: PARAGRAPH_COLOR,
  },
  addBtn: {
    width: s(40),
    height: s(40),
    borderRadius: s(10),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary[500],
  },
  massRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  massLink: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  massText: {
    ...typography.label.medium,
    color: colors.primary[500],
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: s(48),
    paddingHorizontal: spacing.lg,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.background.base,
  },
  searchInput: {
    flex: 1,
    ...typography.body.medium,
    color: HEADING_COLOR,
  },
  noResults: {
    ...typography.body.medium,
    color: PARAGRAPH_COLOR,
    textAlign: 'center',
    paddingVertical: spacing.xl,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingTop: spacing.sm,
  },
  emptyState: {
    alignItems: 'center',
    gap: s(32),
  },
  iconBlock: {
    alignItems: 'center',
    gap: s(16),
  },
  iconCircle: {
    width: s(96),
    height: s(96),
    borderRadius: s(48),
    backgroundColor: ICON_CIRCLE_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    ...typography.title.medium,
    fontFamily: 'Inter_600SemiBold',
    fontSize: ms(20),
    lineHeight: ms(28),
    color: HEADING_COLOR,
    textAlign: 'center',
  },
  paragraph: {
    ...typography.body.medium,
    fontFamily: 'Inter_400Regular',
    fontSize: ms(14),
    lineHeight: ms(20),
    color: PARAGRAPH_COLOR,
    textAlign: 'center',
    maxWidth: s(320),
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(8),
    alignSelf: 'stretch',
    height: s(56),
    borderRadius: s(59),
    backgroundColor: colors.primary[500],
    paddingHorizontal: s(16),
  },
  ctaPressed: {
    opacity: 0.85,
  },
  ctaLabel: {
    ...typography.label.large,
    fontFamily: 'Inter_500Medium',
    fontSize: ms(16),
    lineHeight: ms(24),
    color: '#FFFFFF',
  },
});
