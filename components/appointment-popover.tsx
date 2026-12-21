import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { deriveStatus, formatDoctorName, formatEventTime } from '@/lib/appointments';
import { ms, s } from '@/lib/responsive';
import { useQueryClient } from '@tanstack/react-query';
import { cancelAppointmentRequest } from '@/api/cancellations';
import { useBranchStore } from '@/store/branch';
import { useActiveAppointmentStore } from '@/store/active-appointment';
import { useEditEventStore } from '@/store/edit-event';
import { useNewAppointmentStore } from '@/store/new-appointment';
import { colors, radius, spacing, typography } from '@/theme';
import type { BackendEvent } from '@/types/appointments';

type Props = {
  event: BackendEvent | null;
  onClose: () => void;
};

export function AppointmentPopover({ event, onClose }: Props) {
  const visible = !!event;

  const router = useRouter();
  const setEditEvent = useEditEventStore((s) => s.setEvent);
  const setActiveEvent = useActiveAppointmentStore((s) => s.setEvent);
  const setNewAppointmentPrefill = useNewAppointmentStore((s) => s.setPrefill);
  const locations = useBranchStore((s) => s.locations);
  const queryClient = useQueryClient();
  // true while the sheet shows the cancel reasons instead of the actions
  const [choosingReason, setChoosingReason] = useState(false);
  const close = () => {
    setChoosingReason(false);
    onClose();
  };

  // The bottom sheet bypasses SafeAreaView, so on Android phones with a
  // gesture bar (Samsung S25 in particular) the action row sits flush
  // against the system bar. Add the bottom inset on top of the existing
  // paddingBottom so the buttons float above the gesture pill.
  const insets = useSafeAreaInsets();
  const sheetBottomPadding = insets.bottom + spacing.xxl;

  if (!event) return null;

  // Cancelled appointments never reach this popover — the calendar swallows
  // taps on them (matching the web app).
  const status = deriveStatus(event);

  const fullName = `${(event.name ?? '').trim()} ${(event.family ?? '').trim()}`.trim();
  const medicalHistory = (event.extendedProps?.medical_history ?? '').trim();
  const timeRange = `${formatEventTime(event.start)} - ${formatEventTime(event.end)}`;
  const procedure = event.extendedProps?.procedure ?? '';
  const doctor = formatDoctorName(event.doctor);
  // Another clinician's patient (hidden by the backend): show only the time
  // and "Book another at this time".
  const masked = !!event.extendedProps?.masked;
  const locationName =
    locations.length > 1 ? locations.find((l) => l.id === event.location_id)?.name : undefined;

  const cancelWithReason = (reason: string) => {
    cancelAppointmentRequest({ id: event.extendedProps.mainId, reason })
      .then(() => {
        queryClient.invalidateQueries({ queryKey: ['appointments'], exact: false });
        close();
      })
      .catch(() => Alert.alert('Could not cancel', 'Please try again.'));
  };

  const reasons = ['Patient request', 'Doctor unavailable', 'Rescheduled', 'No-show', 'Other'];

  const bookAnotherHere = () => {
    const start = new Date(event.start);
    const end = new Date(event.end);
    const ymd = (event.visit_date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const ddmmyyyy = ymd ? `${ymd[3]}-${ymd[2]}-${ymd[1]}` : '';
    const hhmm = (d: Date) =>
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    setNewAppointmentPrefill({
      date: ddmmyyyy,
      startTime: isNaN(start.getTime()) ? '09:00' : hhmm(start),
      endTime: isNaN(end.getTime()) ? '10:00' : hhmm(end),
      doctorId: null,
      doctorName: null,
    });
    close();
    router.push('/appointment-new' as never);
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>
              {masked ? 'Booked' : fullName || 'Appointment'}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={close}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}>
              <Ionicons name="close" size={s(22)} color={colors.neutral[500]} />
            </Pressable>
          </View>

          {/* Patient's medical history in red, directly under the name, so
              staff see allergies/conditions at a glance when they open an
              appointment. */}
          {medicalHistory && !masked ? (
            <Text style={styles.medicalHistory} numberOfLines={2}>
              {medicalHistory}
            </Text>
          ) : null}

          <View style={styles.statusRow}>
            <StatusPill status={status} />
          </View>

          {/* The action list can be taller than the sheet's maxHeight (many
              actions + large accessibility fonts + Android gesture inset), so
              make it scrollable — otherwise the last rows clip off-screen with
              no way to reach them. */}
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[styles.scrollContent, { paddingBottom: sheetBottomPadding }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled">
            <View style={styles.detailsBlock}>
              <DetailRow icon="time-outline" label="Time" value={timeRange} />
              {procedure && !masked ? (
                <DetailRow icon="medical-outline" label="Treatment" value={procedure} />
              ) : null}
              {doctor ? (
                <DetailRow icon="person-outline" label="Clinician" value={doctor} />
              ) : null}
              {event.extendedProps?.room ? (
                <DetailRow icon="cube-outline" label="Room" value={event.extendedProps.room} />
              ) : null}
              {locationName ? (
                <DetailRow icon="location-outline" label="Location" value={locationName} />
              ) : null}
            </View>

            {/* WhatsApp delivery status for the two messages the backend sends:
                the booking confirmation and the automatic day-before reminder.
                Mirrors the status the web calendar shows. */}
            {!masked ? <WhatsAppStatusBlock ext={event.extendedProps} /> : null}

            <View style={styles.actionsBlock}>
              {choosingReason ? (
                <>
                  {reasons.map((reason) => (
                    <ActionButton
                      key={reason}
                      icon="close-circle-outline"
                      label={reason}
                      variant="danger"
                      onPress={() => cancelWithReason(reason)}
                    />
                  ))}
                  <ActionButton
                    icon="arrow-back-outline"
                    label="Keep appointment"
                    onPress={() => setChoosingReason(false)}
                  />
                </>
              ) : (
                <>
                  <ActionButton
                    icon="duplicate-outline"
                    label="Book another at this time"
                    helper="Book a second appointment in the same slot"
                    onPress={bookAnotherHere}
                  />
                  {!masked ? (
                    <>
                      <ActionButton
                        icon="add-circle-outline"
                        label="Orders"
                        onPress={() => {
                          setActiveEvent(event);
                          close();
                          router.push('/orders' as never);
                        }}
                      />
                      <ActionButton
                        icon="chatbubbles-outline"
                        label="Schedule Future WhatsApp"
                        onPress={() => {
                          setActiveEvent(event);
                          close();
                          router.push('/schedule-whatsapp' as never);
                        }}
                      />
                      <ActionButton
                        icon="create-outline"
                        label="Edit / Reschedule"
                        onPress={() => {
                          setEditEvent(event);
                          close();
                          router.push('/appointment-edit' as never);
                        }}
                      />
                      <ActionButton
                        icon="library-outline"
                        label="Clinical history"
                        onPress={() => {
                          setActiveEvent(event);
                          close();
                          router.push('/clinical-history' as never);
                        }}
                      />
                      <ActionButton
                        icon="close-circle-outline"
                        label="Cancel appointment"
                        variant="danger"
                        onPress={() => setChoosingReason(true)}
                      />
                    </>
                  ) : null}
                </>
              )}
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.detailRow}>
      <Ionicons name={icon} size={s(18)} color={colors.text.secondary} />
      <View style={styles.detailText}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue} numberOfLines={2}>
          {value}
        </Text>
      </View>
    </View>
  );
}

function ActionButton({
  icon,
  label,
  helper,
  onPress,
  disabled,
  variant = 'neutral',
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  helper?: string;
  onPress?: () => void;
  disabled?: boolean;
  variant?: 'neutral' | 'danger';
}) {
  const tint =
    variant === 'danger' && !disabled ? colors.danger[500] : colors.neutral[500];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionRow,
        pressed && !disabled && styles.actionPressed,
        disabled && styles.actionDisabled,
      ]}>
      <Ionicons name={icon} size={s(22)} color={disabled ? colors.text.secondary : tint} />
      <View style={styles.actionTextBlock}>
        <Text style={[styles.actionLabel, { color: disabled ? colors.text.secondary : tint }]}>
          {label}
        </Text>
        {helper ? <Text style={styles.actionHelper}>{helper}</Text> : null}
      </View>
      {!disabled ? (
        <Ionicons name="chevron-forward" size={s(18)} color={colors.text.secondary} />
      ) : null}
    </Pressable>
  );
}

function WhatsAppStatusBlock({ ext }: { ext: BackendEvent['extendedProps'] }) {
  return (
    <View style={styles.waBlock}>
      <View style={styles.waHeader}>
        <Ionicons name="logo-whatsapp" size={s(16)} color={colors.success[500]} />
        <Text style={styles.waTitle}>WhatsApp</Text>
      </View>
      <WaStatusRow
        label="Booking confirmation"
        sent={ext?.isBookingWhatsappSent}
        status={ext?.bookingApptStatus}
      />
      <WaStatusRow
        label="Appointment reminder"
        sent={ext?.isAppointmentWhatsappSent}
        status={ext?.whatsappApptStatus}
      />
    </View>
  );
}

function WaStatusRow({
  label,
  sent,
  status,
}: {
  label: string;
  sent?: boolean;
  status?: string | null;
}) {
  const style = waStatusStyle(sent, status);
  return (
    <View style={styles.waRow}>
      <Text style={styles.waLabel} numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.waStatusWrap}>
        <Ionicons name={style.icon} size={ms(15)} color={style.color} />
        <Text style={[styles.waStatusText, { color: style.color }]}>{style.label}</Text>
      </View>
    </View>
  );
}

// Map Meta's WhatsApp status strings to a label, colour and icon. Read uses the
// brand blue + double tick; delivered a grey double tick; sent a single tick;
// failed red. When no status string has arrived yet, show Pending (message was
// sent, awaiting a callback) or Not sent.
function waStatusStyle(
  sent?: boolean,
  status?: string | null,
): { label: string; color: string; icon: keyof typeof Ionicons.glyphMap } {
  switch ((status ?? '').toLowerCase()) {
    case 'read':
      return { label: 'Read', color: colors.primary[500], icon: 'checkmark-done' };
    case 'delivered':
      return { label: 'Delivered', color: colors.text.secondary, icon: 'checkmark-done' };
    case 'sent':
      return { label: 'Sent', color: colors.text.secondary, icon: 'checkmark' };
    case 'failed':
      return { label: 'Failed', color: colors.danger[500], icon: 'alert-circle' };
    default:
      return sent
        ? { label: 'Pending', color: colors.text.secondary, icon: 'time-outline' }
        : { label: 'Not sent', color: colors.text.secondary, icon: 'remove-circle-outline' };
  }
}

function StatusPill({ status }: { status: 'confirmed' | 'cancelled' | 'unconfirmed' }) {
  const { bg, color, label } = statusStyle(status);
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text style={[styles.pillText, { color }]}>{label}</Text>
    </View>
  );
}

function statusStyle(status: 'confirmed' | 'cancelled' | 'unconfirmed') {
  switch (status) {
    case 'confirmed':
      return { bg: colors.success[0], color: colors.success[500], label: 'Confirmed' };
    case 'cancelled':
      return { bg: colors.danger[10], color: colors.danger[500], label: 'Cancelled' };
    case 'unconfirmed':
    default:
      return { bg: colors.warning[10], color: colors.warning[500], label: 'Unconfirmed' };
  }
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.background.base,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: spacing.sm,
    // Bottom padding lives on the ScrollView content so the last action can
    // scroll clear of the Android gesture bar; the sheet itself ends flush.
    paddingBottom: 0,
    paddingHorizontal: spacing.xl,
    maxHeight: '90%',
    gap: spacing.md,
  },
  // flexShrink lets the list shrink within the sheet's maxHeight and scroll
  // instead of forcing the sheet past its cap and clipping the tail.
  scroll: {
    flexShrink: 1,
  },
  scrollContent: {
    gap: spacing.md,
  },
  handle: {
    alignSelf: 'center',
    width: s(40),
    height: s(4),
    borderRadius: 999,
    backgroundColor: colors.border.default,
    marginBottom: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  title: {
    ...typography.title.large,
    fontFamily: 'Inter_700Bold',
    color: colors.neutral[500],
    flex: 1,
  },
  medicalHistory: {
    ...typography.body.medium,
    fontFamily: 'Inter_600SemiBold',
    color: colors.danger[500],
    marginTop: -spacing.xs,
  },
  closeBtn: {
    width: s(36),
    height: s(36),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  pressed: {
    opacity: 0.6,
  },
  statusRow: {
    flexDirection: 'row',
  },
  pill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  pillText: {
    ...typography.label.small,
    fontSize: ms(11),
  },
  detailsBlock: {
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  detailText: {
    flex: 1,
    gap: 2,
  },
  detailLabel: {
    ...typography.body.small,
    color: colors.text.secondary,
  },
  detailValue: {
    ...typography.body.large,
    fontFamily: 'Inter_600SemiBold',
    color: colors.neutral[500],
  },
  waBlock: {
    gap: spacing.sm,
    paddingTop: spacing.md,
    marginTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
  },
  waHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  waTitle: {
    ...typography.label.small,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text.secondary,
    fontSize: ms(11),
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  waRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  waLabel: {
    ...typography.body.medium,
    color: colors.text.primary,
    flexShrink: 1,
  },
  waStatusWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  waStatusText: {
    ...typography.label.large,
    fontFamily: 'Inter_600SemiBold',
    fontSize: ms(13),
  },
  actionsBlock: {
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.background.surface,
  },
  actionPressed: {
    opacity: 0.7,
  },
  actionDisabled: {
    opacity: 0.6,
  },
  actionTextBlock: {
    flex: 1,
    gap: 2,
  },
  actionLabel: {
    ...typography.body.large,
    fontFamily: 'Inter_600SemiBold',
  },
  actionHelper: {
    ...typography.body.small,
    color: colors.text.secondary,
  },
});
