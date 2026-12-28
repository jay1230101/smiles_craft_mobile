import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ms, s } from '@/lib/responsive';
import { colors, radius, spacing, typography } from '@/theme';

export type SelectOption<T extends string | number> = {
  value: T;
  label: string;
};

type Props<T extends string | number> = {
  label?: string;
  placeholder?: string;
  value: T | null;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  error?: string | null;
  helperText?: string;
  disabled?: boolean;
  loading?: boolean;
  emptyMessage?: string;
  containerStyle?: StyleProp<ViewStyle>;
  searchable?: boolean;
};

export function Select<T extends string | number>({
  label,
  placeholder = 'Select…',
  value,
  options,
  onChange,
  error,
  helperText,
  disabled,
  loading,
  emptyMessage = 'No options available',
  containerStyle,
  searchable,
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const insets = useSafeAreaInsets();
  const showError = !!error;
  const selected = options.find((o) => o.value === value);

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.field,
          showError && styles.fieldError,
          disabled && styles.fieldDisabled,
          pressed && !disabled && styles.fieldPressed,
        ]}>
        <Text style={[styles.value, !selected && styles.placeholder]} numberOfLines={1}>
          {selected ? selected.label : placeholder}
        </Text>
        <Ionicons name="chevron-down" size={s(18)} color={colors.text.secondary} />
      </Pressable>
      {showError ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}

      <Modal
        transparent
        visible={open}
        animationType="fade"
        onRequestClose={close}
        statusBarTranslucent
        presentationStyle="overFullScreen">
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.backdrop} onPress={close}>
            <Pressable
              style={[styles.sheet, { paddingBottom: spacing.xxl + insets.bottom }]}
              onPress={() => {}}>
              {label ? <Text style={styles.sheetTitle}>{label}</Text> : null}
              {searchable ? (
                <TextInput
                  style={styles.search}
                  placeholder="Search…"
                  value={query}
                  onChangeText={setQuery}
                  autoCorrect={false}
                />
              ) : null}
              {loading ? (
                <View style={styles.sheetEmpty}>
                  <ActivityIndicator color={colors.primary[500]} />
                  <Text style={styles.sheetEmptyText}>Loading…</Text>
                </View>
              ) : options.length === 0 ? (
                <View style={styles.sheetEmpty}>
                  <Text style={styles.sheetEmptyText}>{emptyMessage}</Text>
                </View>
              ) : (
                <ScrollView
                  style={styles.sheetList}
                  contentContainerStyle={styles.sheetListContent}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}>
                  {shown.length === 0 ? <Text style={styles.sheetEmptyText}>No match</Text> : null}
                  {shown.map((opt) => {
                    const isSelected = opt.value === value;
                    return (
                      <Pressable
                        key={String(opt.value)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        onPress={() => {
                          onChange(opt.value);
                          close();
                        }}
                        style={({ pressed }) => [
                          styles.option,
                          isSelected && styles.optionSelected,
                          pressed && styles.optionPressed,
                        ]}>
                        <Text
                          style={[
                            styles.optionLabel,
                            isSelected && styles.optionLabelSelected,
                          ]}
                          numberOfLines={1}>
                          {opt.label}
                        </Text>
                        {isSelected ? (
                          <Ionicons name="checkmark" size={s(20)} color={colors.primary[500]} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs,
  },
  label: {
    ...typography.body.medium,
    fontFamily: 'Inter_500Medium',
    color: colors.neutral[500],
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border.default,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: s(14),
    backgroundColor: colors.background.base,
    gap: spacing.sm,
  },
  fieldPressed: {
    opacity: 0.7,
  },
  fieldError: {
    borderColor: colors.danger[500],
  },
  fieldDisabled: {
    backgroundColor: colors.background.surface,
    opacity: 0.6,
  },
  value: {
    ...typography.body.large,
    color: colors.neutral[500],
    flex: 1,
  },
  placeholder: {
    color: colors.text.secondary,
  },
  errorText: {
    ...typography.body.small,
    color: colors.danger[500],
  },
  helperText: {
    ...typography.body.small,
    color: colors.text.secondary,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.background.base,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxl,
    paddingHorizontal: spacing.lg,
    maxHeight: '70%',
  },
  sheetTitle: {
    ...typography.title.medium,
    fontFamily: 'Inter_600SemiBold',
    color: colors.neutral[500],
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.md,
  },
  search: {
    borderWidth: 1,
    borderColor: colors.border.default,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: s(10),
    marginBottom: spacing.sm,
  },
  sheetList: {
    flexGrow: 0,
  },
  sheetListContent: {
    gap: spacing.xs,
    paddingBottom: spacing.sm,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: s(14),
    borderRadius: radius.md,
    backgroundColor: colors.background.base,
  },
  optionSelected: {
    backgroundColor: colors.primary[0],
  },
  optionPressed: {
    opacity: 0.7,
  },
  optionLabel: {
    ...typography.body.large,
    color: colors.neutral[500],
    fontSize: ms(15),
    flex: 1,
  },
  optionLabelSelected: {
    fontFamily: 'Inter_600SemiBold',
    color: colors.primary[500],
  },
  sheetEmpty: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  sheetEmptyText: {
    ...typography.body.medium,
    color: colors.text.secondary,
  },
});
