import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';

import { Button } from '@/components/button';
import { Checkbox } from '@/components/checkbox';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { Select, type SelectOption } from '@/components/select';
import { TextInput } from '@/components/text-input';
import { TimeField } from '@/components/time-field';
import { useClinicSchedule } from '@/hooks/use-clinic-schedule';
import { useCreateAppointment } from '@/hooks/use-create-appointment';
import { useMappedDoctors } from '@/hooks/use-mapped-doctors';
import { useSearchPatients } from '@/hooks/use-search-patients';
import { useSpecialtyFlags, useTerminology } from '@/hooks/use-terminology';
import { formatDoctorName } from '@/lib/appointments';
import { mappedDoctorDisplayName } from '@/types/doctors';
import {
  APPOINTMENT_MAX_DATE,
  APPOINTMENT_MIN_DATE,
  addMinutesToHhMm,
  combineDateAndTime,
  DATE_REGEX,
  ddMmYyyyToIso,
  ensureLeadingPlus,
  formatDobDisplay,
  normalizeDob,
  parseTime,
  TIME_REGEX,
} from '@/lib/appointment-format';
import { ms, s } from '@/lib/responsive';
import { useAuthStore } from '@/store/auth';
import { useBranchStore } from '@/store/branch';
import { useNewAppointmentStore } from '@/store/new-appointment';
import { colors, radius, spacing, typography } from '@/theme';
import type { CreateAppointmentRequest } from '@/types/appointments';
import type { PatientListItem } from '@/types/patients';
import { ROOM_COLORS } from '@/lib/room-colors';

// RFC 4122 v4-style id. Backend stores this as encounter_id and we MUST
// send a fresh one for every new booking — otherwise the /encounter handler
// runs filter_by(encounter_id=None) and matches the first existing booking
// with a NULL encounter_id, taking the UPDATE branch and overwriting it.
function generateEventId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Same day, n weeks later, as YYYY-MM-DD.
function plusWeeks(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + 7 * n);
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const REPEAT_OPTIONS: SelectOption<number>[] = [
  { value: 1, label: 'Do not repeat' },
  ...[2, 3, 4, 5, 6, 8, 10, 12].map((n) => ({ value: n, label: `Weekly, ${n} weeks` })),
];

const HEADING_COLOR = '#1A202C';
const SUBTITLE_COLOR = '#64748B';

const schema = z
  .object({
    date: z.string().trim().regex(DATE_REGEX, 'Use format DD-MM-YYYY'),
    startTime: z.string().trim().regex(TIME_REGEX, 'Use 24h format HH:MM'),
    endTime: z.string().trim().regex(TIME_REGEX, 'Use 24h format HH:MM'),
    doctorId: z.number().int().positive('Pick a doctor'),
    notes: z.string().trim(),
    bookingReminder: z.boolean(),
    room: z.string(),
    color: z.string(),
  })
  .refine(
    (data) => {
      const start = parseTime(data.startTime);
      const end = parseTime(data.endTime);
      if (!start || !end) return true;
      return end > start;
    },
    { message: 'End time must be after start time', path: ['endTime'] },
  );

type FormValues = z.infer<typeof schema>;

export default function AppointmentNewScreen() {
  const router = useRouter();
  const prefill = useNewAppointmentStore((s) => s.prefill);
  const clearPrefill = useNewAppointmentStore((s) => s.clear);
  const createAppointment = useCreateAppointment();
  const { data: allDoctors, isLoading: doctorsLoading, isError: doctorsError } = useMappedDoctors();
  // A non-owner doctor books only for themselves.
  const user = useAuthStore((st) => st.user);
  const ownOnly = user?.role === 'DOCTOR' && !user.is_owner;
  const doctors = ownOnly ? allDoctors?.filter((d) => d.id === user.user_id) : allDoctors;
  const t = useTerminology();
  const useRooms = Boolean(useSpecialtyFlags().data?.use_rooms);

  const [selectedPatient, setSelectedPatient] = useState<PatientListItem | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [successOpen, setSuccessOpen] = useState(false);
  const [repeatWeeks, setRepeatWeeks] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedTerm, setDebouncedTerm] = useState('');
  const [patientError, setPatientError] = useState<string | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setDebouncedTerm(searchTerm), 400);
    return () => clearTimeout(id);
  }, [searchTerm]);

  const { data: searchResults, isFetching: searchLoading } = useSearchPatients(debouncedTerm);

  const defaultValues = useMemo<FormValues>(() => {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    const todayDdMm = `${dd}-${mm}-${yyyy}`;
    const nextHour = (now.getHours() + 1) % 24;
    const nextHourStr = String(nextHour).padStart(2, '0');
    return {
      date: prefill?.date ?? todayDdMm,
      startTime: prefill?.startTime ?? `${nextHourStr}:00`,
      endTime: prefill?.endTime ?? `${String((nextHour + 1) % 24).padStart(2, '0')}:00`,
      doctorId: prefill?.doctorId ?? 0,
      notes: '',
      bookingReminder: false,
      room: '',
      color: '',
    };
  }, [prefill]);

  // Multi-branch: a new appointment must belong to one branch. Under "All
  // Branches" there is no single branch to book into, so we require the user to
  // pick one first (reschedules are fine — they keep the appointment's branch).
  const branchSelected = useBranchStore((st) => st.selected);
  const branchCount = useBranchStore((st) => st.locations.length);
  const mustPickBranch = branchCount > 1 && branchSelected === 'all';

  const { control, handleSubmit, formState, reset, setValue } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: 'onTouched',
  });

  // Changing the start time auto-fills the end by the clinic's slot duration
  // (client request), consistent with the Edit screen.
  const { data: schedule } = useClinicSchedule();
  const slotMinutes = schedule?.slotMinutes ?? 60;

  useEffect(() => {
    reset(defaultValues);
  }, [defaultValues, reset]);

  const doctorOptions: SelectOption<number>[] = useMemo(
    () =>
      (doctors ?? []).map((d) => ({
        value: d.id,
        label: mappedDoctorDisplayName(d),
      })),
    [doctors],
  );

  // The rooms of the selected branch (every row of /getc_mapped carries them).
  const roomOptions: SelectOption<string>[] = (doctors?.[0]?.rooms ?? []).map((r) => ({
    value: r,
    label: r,
  }));

  // The clinician field is a read-only display (not a picker) in two cases:
  //   1. Single-clinician clinic — there's nothing to choose.
  //   2. Booking from a specific doctor's calendar — the prefill carries that
  //      doctor's id, so the clinician is fixed to them. Only the "All Doctors"
  //      view (prefill.doctorId == null) leaves the picker interactive.
  const onlyDoctor = !doctorsLoading && (doctors?.length ?? 0) === 1 ? doctors![0] : null;
  const prefillDoctor = useMemo(
    () =>
      prefill?.doctorId != null
        ? (doctors ?? []).find((d) => d.id === prefill.doctorId) ?? null
        : null,
    [prefill?.doctorId, doctors],
  );
  const lockedDoctorId = onlyDoctor?.id ?? prefill?.doctorId ?? null;
  const lockedDoctorName = onlyDoctor
    ? mappedDoctorDisplayName(onlyDoctor)
    : prefillDoctor
      ? mappedDoctorDisplayName(prefillDoctor)
      : formatDoctorName(prefill?.doctorName);
  const isClinicianLocked = lockedDoctorId != null;

  // Keep the form value in sync with the locked clinician so submit() ships the
  // correct resourceId even though there's no visible picker.
  useEffect(() => {
    if (lockedDoctorId != null) {
      setValue('doctorId', lockedDoctorId, { shouldValidate: true });
    }
  }, [lockedDoctorId, setValue]);

  const goBack = () => {
    clearPrefill();
    setSelectedPatient(null);
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/calendar');
  };

  const goToRegister = () => {
    clearPrefill();
    setSelectedPatient(null);
    router.replace('/patient-register' as never);
  };

  const handleSelectPatient = (p: PatientListItem) => {
    setSelectedPatient(p);
    setPatientError(null);
    setSearchTerm('');
    setDebouncedTerm('');
  };

  const onSubmit = async (values: FormValues) => {
    setServerError(null);

    if (useRooms && !values.room) {
      setServerError('Choose a room');
      return;
    }

    if (mustPickBranch) {
      setServerError(
        'Select a branch before booking. Tap the branch chip at the top of the calendar (or Branch in your Profile) and choose one.',
      );
      return;
    }

    if (!selectedPatient) {
      setPatientError(`Search and select a ${t.noun} first`);
      return;
    }

    const dateIso = ddMmYyyyToIso(values.date);
    if (!dateIso) {
      setServerError('Invalid date.');
      return;
    }
    const startIso = combineDateAndTime(dateIso, values.startTime);
    const endIso = combineDateAndTime(dateIso, values.endTime);
    if (!startIso || !endIso) {
      setServerError('Invalid time.');
      return;
    }

    const doctor = doctorOptions.find((d) => d.value === values.doctorId);
    // The option label is now the clinician's raw name (no forced "Dr"
    // honorific), so send it straight through to match what the web stores.
    const doctorName = doctor ? doctor.label : prefill?.doctorName ?? '';

    const payload: CreateAppointmentRequest = {
      // Fresh UUID per submission so the backend takes the "first time
      // encounter" branch instead of the update branch (which silently
      // overwrites the first row with a NULL encounter_id).
      eventId: generateEventId(),
      name: selectedPatient.name,
      family: selectedPatient.family ?? '',
      dob: normalizeDob(selectedPatient.dob ?? ''),
      // Send phone EXACTLY as the backend stores it — /register-patient
      // prepends a `+`, so /search-patient returns "+9615566787" and the
      // /encounter patient lookup compares against the stored "+9615566787".
      // Stripping the `+` here would cause the lookup to fail and the user
      // gets a misleading "patient not registered" error.
      phone: ensureLeadingPlus(selectedPatient.phone ?? ''),
      date: dateIso,
      start_iso: startIso,
      end_iso: endIso,
      proc: values.notes.trim(),
      resourceId: values.doctorId,
      doctor_name: doctorName,
      booking_reminder: values.bookingReminder,
      room: useRooms ? values.room : undefined,
      color: values.color || undefined,
    };

    try {
      let res = await createAppointment.mutateAsync(payload);
      // the doctor isn't at this location then: ask, as the web does
      if (res.status === 'outside_week') {
        const yes = await new Promise<boolean>((resolve) =>
          Alert.alert('Doctor is not available on that day',
            `${res.message}\nDo you still want to book an appointment?`, [
              { text: 'No', style: 'cancel', onPress: () => resolve(false) },
              { text: 'Yes, book', onPress: () => resolve(true) },
            ], { cancelable: true, onDismiss: () => resolve(false) }));
        if (!yes) return;
        payload.allow_outside_week = true;
        res = await createAppointment.mutateAsync(payload);
      }
      if (res.status === 'success') {
        // Repeat weekly: book the same time on the next weeks, no WhatsApp.
        const skipped: string[] = [];
        for (let i = 1; i < repeatWeeks; i++) {
          const day = plusWeeks(dateIso, i);
          const r = await createAppointment
            .mutateAsync({
              ...payload,
              eventId: generateEventId(),
              date: day,
              start_iso: combineDateAndTime(day, values.startTime) ?? '',
              end_iso: combineDateAndTime(day, values.endTime) ?? '',
              booking_reminder: false,
              // same label as the web on the last visit
              proc: i === repeatWeeks - 1
                ? `${payload.proc} . LAST of ${repeatWeeks} weekly visits`
                : payload.proc,
            })
            .catch(() => null);
          if (r?.status !== 'success') skipped.push(day);
        }
        if (skipped.length) {
          Alert.alert('Some weeks were not booked', skipped.join('\n'));
        }
        setSuccessOpen(true);
      } else if (res.status === 'unavailable') {
        setServerError(
          res.message?.toLowerCase().includes('patient not registered')
            ? `This ${t.noun} is not registered. Open New Registration first.`
            : res.message || 'This time slot is unavailable.',
        );
      } else {
        setServerError(res.message || 'Could not book appointment.');
      }
    } catch (err) {
       
      console.log('[appointment-new] /encounter ERROR:', err);
      const message = err instanceof Error ? err.message : 'Could not book appointment.';
      setServerError(message);
    }
  };

  const fullName = selectedPatient
    ? `${selectedPatient.name} ${selectedPatient.family ?? ''}`.trim()
    : '';
  const showResults = debouncedTerm.trim().length >= 2;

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
          <Text style={styles.title}>New appointment</Text>
          <Text style={styles.subtitle}>
            {fullName || `Search a ${t.noun}, then pick a time`}
          </Text>
        </View>
      </View>

      {mustPickBranch ? (
        <View style={styles.branchBanner}>
          <Ionicons name="business-outline" size={ms(18)} color="#B45309" />
          <Text style={styles.branchBannerText}>
            You&apos;re viewing all branches. Pick a branch (calendar chip or Profile) to book an
            appointment.
          </Text>
        </View>
      ) : null}

      <View style={styles.topActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Register a new ${t.noun}`}
          onPress={goToRegister}
          style={({ pressed }) => [styles.registerLink, pressed && styles.pressed]}>
          <Ionicons name="add-circle-outline" size={ms(18)} color={colors.primary[500]} />
          <Text style={styles.registerLinkText}>New Registration</Text>
        </Pressable>
        <TextInput
          containerStyle={styles.searchInput}
          placeholder={`Search ${t.Noun} ...`}
          value={searchTerm}
          onChangeText={setSearchTerm}
          autoCorrect={false}
          autoCapitalize="none"
        />
      </View>

      {showResults ? (
        <View style={styles.resultsBox}>
          {searchLoading ? (
            <View style={styles.resultsLoading}>
              <ActivityIndicator color={colors.primary[500]} />
            </View>
          ) : (searchResults ?? []).length === 0 ? (
            <Text style={styles.resultsEmpty}>No {t.nouns} matched.</Text>
          ) : (
            // Render ALL matches (the page itself scrolls). The old
            // `.slice(0, 6)` silently dropped the 7th+ match, so a common name
            // (e.g. "Elie") hid patients further down — the backend already
            // returns up to 20 ranked matches.
            (searchResults ?? []).map((p) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={`Use ${p.name} ${p.family ?? ''}`}
                onPress={() => handleSelectPatient(p)}
                style={({ pressed }) => [styles.resultRow, pressed && styles.resultPressed]}>
                <Ionicons name="person-circle-outline" size={ms(22)} color={colors.text.secondary} />
                <View style={styles.resultText}>
                  <Text style={styles.resultName} numberOfLines={1}>
                    {p.name} {p.family ?? ''}
                  </Text>
                  <Text style={styles.resultMeta} numberOfLines={1}>
                    {p.phone || '—'}
                  </Text>
                </View>
              </Pressable>
            ))
          )}
        </View>
      ) : null}

      <View style={styles.divider} />

      {selectedPatient || patientError ? (
        <View style={styles.patientBlock}>
          {selectedPatient ? (
            <>
              <View style={styles.patientHeadRow}>
                <Text style={styles.sectionLabel}>{t.Noun}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Change selected ${t.noun}`}
                  onPress={() => setSelectedPatient(null)}
                  style={({ pressed }) => [styles.swapBadge, pressed && styles.pressed]}>
                  <Ionicons name="swap-horizontal" size={ms(14)} color={colors.primary[500]} />
                  <Text style={styles.swapBadgeText}>Change</Text>
                </Pressable>
              </View>
              <View style={styles.row}>
                <ReadOnlyField label="Name" value={selectedPatient.name} style={styles.flex} />
                <ReadOnlyField
                  label="Family"
                  value={selectedPatient.family || '—'}
                  style={styles.flex}
                />
              </View>
              <ReadOnlyField
                label="Date of birth"
                value={formatDobDisplay(selectedPatient.dob || '') || '—'}
              />
            </>
          ) : null}
          {patientError ? <Text style={styles.fieldError}>{patientError}</Text> : null}
        </View>
      ) : null}

      <View style={styles.formBlock}>
        <Controller
          control={control}
          name="date"
          render={({ field, fieldState }) => (
            <DateField
              label="Date *"
              placeholder="DD-MM-YYYY"
              value={field.value}
              onChange={field.onChange}
              minimumDate={APPOINTMENT_MIN_DATE}
              maximumDate={APPOINTMENT_MAX_DATE}
              error={fieldState.error?.message}
            />
          )}
        />

        <View style={styles.row}>
          <Controller
            control={control}
            name="startTime"
            render={({ field, fieldState }) => (
              <TimeField
                containerStyle={styles.flex}
                label="Start *"
                value={field.value}
                onChange={(v) => {
                  field.onChange(v);
                  const end = addMinutesToHhMm(v, slotMinutes);
                  if (end) setValue('endTime', end, { shouldValidate: true });
                }}
                error={fieldState.error?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="endTime"
            render={({ field, fieldState }) => (
              <TimeField
                containerStyle={styles.flex}
                label="End *"
                value={field.value}
                onChange={field.onChange}
                error={fieldState.error?.message}
              />
            )}
          />
        </View>

        {isClinicianLocked ? (
          <ReadOnlyField
            label={`${t.Pro} *`}
            value={lockedDoctorName || t.Pro}
          />
        ) : (
          <Controller
            control={control}
            name="doctorId"
            render={({ field, fieldState }) => (
              <Select<number>
                label={`${t.Pro} *`}
                placeholder={`Pick a ${t.pro}`}
                value={field.value || null}
                options={doctorOptions}
                onChange={(v) => field.onChange(v)}
                error={fieldState.error?.message}
                loading={doctorsLoading}
                emptyMessage={
                  doctorsError
                    ? `Could not load ${t.pro}s. Please retry.`
                    : `No ${t.pro}s mapped to clinics yet. Open Admin → Map Clinics on the web.`
                }
              />
            )}
          />
        )}

        {useRooms ? (
          <Controller
            control={control}
            name="room"
            render={({ field }) => (
              <Select<string>
                label="Room *"
                placeholder="Pick a room"
                value={field.value || null}
                options={roomOptions}
                onChange={field.onChange}
                emptyMessage="No rooms for this branch. Add them on the web: Admin → Locations."
              />
            )}
          />
        ) : null}

        <Controller
          control={control}
          name="color"
          render={({ field }) => (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {ROOM_COLORS.map((c) => (
                <Pressable
                  key={c}
                  accessibilityLabel={`Colour ${c}`}
                  onPress={() => field.onChange(c)}
                  style={{
                    width: 32, height: 32, borderRadius: 16, backgroundColor: c,
                    borderWidth: 3, borderColor: field.value === c ? '#000' : 'transparent',
                  }}
                />
              ))}
            </View>
          )}
        />

        <Controller
          control={control}
          name="notes"
          render={({ field, fieldState }) => (
            <TextInput
              label="Notes"
              placeholder="Procedure or visit notes"
              autoCapitalize="sentences"
              multiline
              numberOfLines={3}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              maxLength={500}
              error={fieldState.error?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="bookingReminder"
          render={({ field }) => (
            <View style={styles.reminderRow}>
              <Checkbox
                value={field.value}
                onChange={field.onChange}
                label="Send WhatsApp confirmation"
              />
            </View>
          )}
        />

        <Select<number>
          label="Repeat"
          value={repeatWeeks}
          options={REPEAT_OPTIONS}
          onChange={setRepeatWeeks}
        />
      </View>

      {serverError ? <Text style={styles.serverError}>{serverError}</Text> : null}

      <View style={styles.actions}>
        <Button
          label="Cancel"
          variant="secondary"
          onPress={goBack}
          fullWidth={false}
          style={styles.flex}
        />
        <Button
          label="Book appointment"
          loading={formState.isSubmitting || createAppointment.isPending}
          onPress={handleSubmit(onSubmit)}
          fullWidth={false}
          style={styles.flex}
        />
      </View>

      <ConfirmDialog
        visible={successOpen}
        variant="success"
        title="Appointment Booked"
        message={`${fullName || 'The appointment'} is on the calendar. Time and ${t.pro} are saved.`}
        confirmLabel="Done"
        onConfirm={() => {
          setSuccessOpen(false);
          goBack();
        }}
      />
    </Screen>
  );
}

function ReadOnlyField({
  label,
  value,
  style,
}: {
  label: string;
  value: string;
  style?: object;
}) {
  return (
    <View style={[styles.readOnlyField, style]}>
      <Text style={styles.readOnlyLabel}>{label}</Text>
      <View style={styles.readOnlyValueWrap}>
        <Text style={styles.readOnlyValue} numberOfLines={1}>
          {value}
        </Text>
      </View>
    </View>
  );
}

// Date/time & DOB/phone helpers now live in lib/appointment-format.ts.

const styles = StyleSheet.create({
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
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  registerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  registerLinkText: {
    ...typography.label.large,
    color: colors.primary[500],
    fontFamily: 'Inter_600SemiBold',
  },
  searchInput: {
    flex: 1,
  },
  resultsBox: {
    backgroundColor: colors.background.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    paddingVertical: spacing.xs,
  },
  resultsLoading: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  resultsEmpty: {
    ...typography.body.medium,
    color: colors.text.secondary,
    paddingVertical: spacing.md,
    textAlign: 'center',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  resultPressed: {
    opacity: 0.7,
  },
  resultText: {
    flex: 1,
    gap: 2,
  },
  resultName: {
    ...typography.body.large,
    fontFamily: 'Inter_500Medium',
    color: colors.neutral[500],
  },
  resultMeta: {
    ...typography.body.small,
    color: colors.text.secondary,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border.subtle,
    marginVertical: spacing.xs,
  },
  patientBlock: {
    gap: spacing.md,
  },
  patientHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  swapBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: s(6),
    borderRadius: radius.pill,
    backgroundColor: colors.primary[0],
  },
  swapBadgeText: {
    ...typography.body.small,
    color: colors.primary[500],
    fontFamily: 'Inter_600SemiBold',
  },
  formBlock: {
    gap: spacing.lg,
  },
  sectionLabel: {
    ...typography.body.medium,
    fontFamily: 'Inter_600SemiBold',
    color: colors.neutral[500],
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  flex: {
    flex: 1,
  },
  readOnlyField: {
    gap: spacing.xs,
  },
  readOnlyLabel: {
    ...typography.body.medium,
    fontFamily: 'Inter_500Medium',
    color: colors.neutral[500],
  },
  readOnlyValueWrap: {
    paddingHorizontal: spacing.lg,
    paddingVertical: s(14),
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.background.surface,
  },
  readOnlyValue: {
    ...typography.body.large,
    color: colors.neutral[500],
  },
  reminderRow: {
    borderWidth: 2,
    borderColor: colors.primary[500],
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    backgroundColor: colors.primary[0],
  },
  fieldError: {
    ...typography.body.small,
    color: colors.danger[500],
  },
  branchBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: '#FCD34D',
    backgroundColor: '#FFFBEB',
  },
  branchBannerText: {
    flex: 1,
    ...typography.body.small,
    color: '#92400E',
  },
  serverError: {
    ...typography.body.medium,
    color: colors.danger[500],
    textAlign: 'center',
  },
  serverSuccess: {
    ...typography.body.medium,
    color: colors.success[500],
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
});
