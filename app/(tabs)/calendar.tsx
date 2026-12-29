import { Ionicons } from '@expo/vector-icons';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, type AlertButton, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';

import { AppointmentPopover } from '@/components/appointment-popover';
import { BranchSwitcher } from '@/components/branch-switcher';
import { DoctorPicker } from '@/components/doctor-picker';
import { DraggableDayTimeline } from '@/components/draggable-day-timeline';
import { Screen } from '@/components/screen';
import { type AppointmentStatus } from '@/components/status-pill';
import { WeekTimeGrid } from '@/components/week-time-grid';
import { useAllEvents } from '@/hooks/use-appointments';
import { useClinicSchedule } from '@/hooks/use-clinic-schedule';
import { useMappedDoctors } from '@/hooks/use-mapped-doctors';
import { useSpecialtyFlags } from '@/hooks/use-terminology';
import { useUpdateAppointment } from '@/hooks/use-update-appointment';
import {
  deriveStatus,
  eventMatchesDoctor,
  eventsForDate,
  formatEventTime,
  todayYMD,
} from '@/lib/appointments';
import { DEMO_MODE, getMockCalendarEvents } from '@/lib/mock-appointments';
import { ms, s } from '@/lib/responsive';
import { useAuthStore } from '@/store/auth';
import { useBranchStore } from '@/store/branch';
import { useCalendarZoomStore } from '@/store/calendar-zoom';
import { useDoctorFilterStore } from '@/store/doctor-filter';
import { useEditEventStore } from '@/store/edit-event';
import { useNewAppointmentStore } from '@/store/new-appointment';
import { colors, radius, spacing, typography } from '@/theme';
import type { BackendEvent, UpdateAppointmentRequest } from '@/types/appointments';
import type { Doctor, MappedDoctor } from '@/types/doctors';

type CalendarView = 'Day' | 'Week' | 'Month';
const VIEWS: CalendarView[] = ['Day', 'Week', 'Month'];

const DAY_START_HOUR = 8;
const DAY_END_HOUR = 20;

export default function CalendarScreen() {
  const router = useRouter();
  const setNewAppointmentPrefill = useNewAppointmentStore((s) => s.setPrefill);
  const setEditEvent = useEditEventStore((s) => s.setEvent);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [view, setView] = useState<CalendarView>('Day');
  const { zoomIn, zoomOut } = useCalendarZoomStore();
  // When the user drills from Week into Day to book, remember to send them back
  // to Week once they return from the booking screen (client request). Cleared
  // if they change the view themselves in the meantime.
  const returnToWeekRef = useRef(false);
  const [activeEvent, setActiveEvent] = useState<BackendEvent | null>(null);
  const selectedDoctorId = useDoctorFilterStore((s) => s.selectedDoctorId);
  const setSelectedDoctorId = useDoctorFilterStore((s) => s.setSelectedDoctorId);
  const multiBranch = useBranchStore((s) => s.locations.length > 1);
  const branchSelected = useBranchStore((s) => s.selected);
  const branchList = useBranchStore((s) => s.locations);
  const bottomTabHeight = useBottomTabBarHeight();
  const safeBottomPadding = Math.max(bottomTabHeight, 80) + spacing.xxl;

  // Tapping a cancelled (red) appointment books a new one at the same time.
  const handleSelectEvent = (event: BackendEvent) => {
    if (deriveStatus(event) !== 'cancelled') return setActiveEvent(event);
    const d = new Date(event.start);
    openNewAppointment(d.getHours() + d.getMinutes() / 60, d);
  };
  const { data: liveEvents, refetch: refetchEvents } = useAllEvents();
  const { data: mappedDoctors } = useMappedDoctors();
  const { data: schedule, refetch: refetchSchedule } = useClinicSchedule();
  const slotMinutes = schedule?.slotMinutes ?? 60;
  const dayStartHour = schedule?.startHour ?? DAY_START_HOUR;
  const dayEndHour = schedule?.endHour ?? DAY_END_HOUR;
  const user = useAuthStore((s) => s.user);
  const updateAppointment = useUpdateAppointment();

  // Read `view` and `refetch` through refs so the focus effect below can stay
  // on a stable (empty-deps) callback. If `view` were a dependency of the
  // focus effect, switching Week→Day *in-screen* (tapping a day drills into
  // Day view) would re-run the effect right away while the screen is still
  // focused — and the return-to-week check would fire on that same switch,
  // bouncing the user straight back to Week before they could book. That
  // showed up as the Week view "shaking" and refusing to let you take an
  // appointment. The return-to-week must only happen when the calendar
  // regains focus after the booking screen is dismissed.
  const viewRef = useRef(view);
  viewRef.current = view;
  const refetchEventsRef = useRef(refetchEvents);
  refetchEventsRef.current = refetchEvents;
  // Also refetch the clinic schedule on focus so a day-window change made on the
  // web (Admin → Clinic → Clinic schedule) shows up when the user reopens the
  // calendar, instead of waiting for the query's stale time or an app restart.
  const refetchScheduleRef = useRef(refetchSchedule);
  refetchScheduleRef.current = refetchSchedule;

  // Socket events keep the calendar live for anything done through the app, but
  // they can't cover everything: a booking removed directly in the database
  // emits nothing, and any event sent while the socket was down is simply lost.
  // This tab never unmounts, so without a focus refetch those cases persisted
  // until the user signed out and back in. Same pattern as the billing and
  // reports tabs.
  useFocusEffect(
    useCallback(() => {
      refetchEventsRef.current();
      refetchScheduleRef.current();
      // Coming back from the booking screen after drilling in from Week —
      // return to the Week view the user started on. Guarded on an actual
      // focus (empty-deps callback), so it never fires on the in-screen
      // Week→Day switch itself.
      if (returnToWeekRef.current && viewRef.current === 'Day') {
        returnToWeekRef.current = false;
        setView('Week');
      }
    }, []),
  );

  // DoctorPicker still expects a Doctor shape. MappedDoctor has a single
  // `name` field (the full display name) — fit it into Doctor by putting
  // the full name in `name` and leaving `family` blank. The picker shows the
  // name verbatim (no forced "Dr" honorific).
  const doctors: Doctor[] = useMemo(
    () => (mappedDoctors ?? []).map((d) => ({ id: d.id, name: d.name, family: '' })),
    [mappedDoctors],
  );

  // dateOverride lets a Week-view empty-slot tap book straight onto the tapped
  // day without first switching selectedDate (which is async) — one tap to book.
  const openNewAppointment = (hourFloatOverride?: number, dateOverride?: Date) => {
    const baseDate = dateOverride ?? selectedDate;
    const doctor: MappedDoctor | null =
      selectedDoctorId != null
        ? (mappedDoctors ?? []).find((d) => d.id === selectedDoctorId) ?? null
        : null;
    const now = new Date();
    const hourFloat = hourFloatOverride ?? now.getHours();
    // Snap to the clinic's configured slot grid so the prefilled times match
    // the calendar grid the user just tapped (e.g. 30-min slots → 09:30, 10:00).
    const startMin = Math.floor((hourFloat * 60) / slotMinutes) * slotMinutes;
    const endMin = startMin + slotMinutes;
    const dd = String(baseDate.getDate()).padStart(2, '0');
    const mm = String(baseDate.getMonth() + 1).padStart(2, '0');
    const yyyy = baseDate.getFullYear();
    const toHhMm = (m: number) =>
      `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    setNewAppointmentPrefill({
      date: `${dd}-${mm}-${yyyy}`,
      startTime: toHhMm(startMin),
      endTime: toHhMm(endMin),
      doctorId: doctor?.id ?? null,
      doctorName: doctor?.name ?? null,
    });
    router.push('/appointment-new' as never);
  };

  // Non-owner doctors only ever see their own appointments (backend enforced).
  // The picker is irrelevant for them, so it's hidden and no client-side filter
  // is applied. Everyone else (owner doctors, assistants, admins) gets the
  // picker with "All Doctors" as the default. Rooms specialties: no picker (like the web).
  const useRooms = Boolean(useSpecialtyFlags().data?.use_rooms);
  const showDoctorPicker = !useRooms && !(user?.role === 'DOCTOR' && !user.is_owner);

  // "All Doctors" is active only when the picker is relevant, no single doctor
  // is selected, and the clinic actually has more than one doctor. In that mode
  // the Day/Week cards surface the doctor's name so it's clear who each
  // appointment belongs to.
  const isAllDoctorsView =
    useRooms || (showDoctorPicker && selectedDoctorId === null && doctors.length > 1);

  const allEvents = useMemo<BackendEvent[]>(() => {
    if (DEMO_MODE) return getMockCalendarEvents();
    const list = liveEvents ?? [];
    if (branchSelected !== 'all') return list;
    // "All Branches": add the branch name so each card shows where it is.
    return list.map((e) => {
      const branch = branchList.find((b) => b.id === e.location_id)?.name;
      return branch ? { ...e, extendedProps: { ...e.extendedProps, branch } } : e;
    });
  }, [liveEvents, branchSelected, branchList]);

  const events = useMemo<BackendEvent[]>(() => {
    if (!showDoctorPicker || selectedDoctorId === null) return allEvents;
    return allEvents.filter((e) => eventMatchesDoctor(e, selectedDoctorId));
  }, [allEvents, selectedDoctorId, showDoctorPicker]);

  // Drag-and-drop reschedule from the Day timeline. The new start comes from
  // the timeline component (already snapped to 15-min). We keep the duration
  // identical to the original, ask the user to confirm (drag-drop on a small
  // screen is easy to trigger by accident), then fire the same /encounter
  // update mutation the Edit / Reschedule modal uses.
  const handleReschedule = (event: BackendEvent, newStart: Date) => {
    if (useRooms && !event.extendedProps?.room) {
      Alert.alert('Choose a room first', 'This appointment has no room. Open it, tap Edit / Reschedule and pick a room.');
      return;
    }
    const originalStart = new Date(event.start);
    const originalEnd = new Date(event.end);
    if (isNaN(originalStart.getTime()) || isNaN(originalEnd.getTime())) return;
    const durationMs = originalEnd.getTime() - originalStart.getTime();
    const newEnd = new Date(newStart.getTime() + durationMs);
    // A Week-view drag can move the appointment to another day, so surface the
    // new date in the confirm when the day changes (Day-view drags never do).
    const sameDay =
      originalStart.getFullYear() === newStart.getFullYear() &&
      originalStart.getMonth() === newStart.getMonth() &&
      originalStart.getDate() === newStart.getDate();
    const newTimeRange = `${formatEventTime(newStart.toISOString())} - ${formatEventTime(newEnd.toISOString())}`;
    const prettyOld = `${formatEventTime(event.start)} - ${formatEventTime(event.end)}`;
    const prettyNew = sameDay
      ? newTimeRange
      : `${newStart.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}, ${newTimeRange}`;

    // Move the appointment to the new slot. The patient WhatsApp is sent only
    // when the user explicitly opts in (sendWhatsApp=true); the reschedule
    // itself happens regardless. This matches the web reschedule and the
    // Edit / New screens, where "Send WhatsApp" is off unless chosen.
    const doReschedule = async (sendWhatsApp: boolean) => {
      const dateIso = isoDate(newStart);
      const payload: UpdateAppointmentRequest = {
        eventId: event.id,
        name: event.name ?? '',
        family: event.family ?? '',
        dob: normalizeDob(event.dob ?? ''),
        phone: ensureLeadingPlus(event.phone ?? ''),
        date: dateIso,
        start_iso: toTzAwareIso(newStart),
        end_iso: toTzAwareIso(newEnd),
        proc: event.extendedProps?.procedure ?? '',
        resourceId: Number(event.resourceId),
        doctor_name: event.doctor ?? '',
        room: event.extendedProps?.room,
        color: event.extendedProps?.color,
        booking_reminder: sendWhatsApp,
      };
      try {
        const res = await updateAppointment.mutateAsync(payload);
        if (res.status !== 'success') {
          Alert.alert('Could not reschedule', res.message || 'Try again.');
        }
      } catch (err) {
        Alert.alert(
          'Could not reschedule',
          err instanceof Error ? err.message : 'Try again.',
        );
      }
    };

    // Drag-drop on a small screen is easy to trigger by accident, so confirm
    // the move. The same prompt asks whether to notify the patient by WhatsApp,
    // so nothing is sent automatically: only "Reschedule & WhatsApp" sends it;
    // "Reschedule only", "Cancel", or dismissing sends nothing.
    const cancelBtn = { text: 'Cancel', style: 'cancel' as const };
    const rescheduleOnlyBtn = {
      text: 'Reschedule only',
      onPress: () => doReschedule(false),
    };
    const rescheduleWhatsAppBtn = {
      text: 'Reschedule & WhatsApp',
      onPress: () => doReschedule(true),
    };
    // Keep "Reschedule only" above "Reschedule & WhatsApp" on both platforms
    // (client request). iOS renders Alert buttons top-to-bottom in array order
    // (cancel pinned to the bottom); Android maps the LAST array entry to the
    // "positive" button, which Material stacks on TOP — so the two orders are
    // mirror images and each needs its own arrangement.
    // Rooms clinics: open Edit / Reschedule at the new time to also change room or clinician.
    const changeBtn = {
      text: 'Change room / clinician',
      onPress: () => {
        setEditEvent({ ...event, start: newStart.toISOString(), end: newEnd.toISOString() });
        router.push('/appointment-edit' as never);
      },
    };
    const android = Platform.OS === 'android';
    let buttons: AlertButton[] = android
      ? [cancelBtn, rescheduleWhatsAppBtn, rescheduleOnlyBtn]
      : [cancelBtn, rescheduleOnlyBtn, rescheduleWhatsAppBtn];
    // Android shows at most 3 buttons: drop Cancel there (tap outside still cancels).
    if (useRooms) buttons = android ? [changeBtn, ...buttons.slice(1)] : [...buttons, changeBtn];
    Alert.alert(
      'Reschedule appointment',
      `Move from ${prettyOld} to ${prettyNew}?`,
      buttons,
      { cancelable: true },
    );
  };

  const ymd = useMemo(() => todayYMD(selectedDate), [selectedDate]);
  const dayEvents = useMemo(() => eventsForDate(events, ymd), [events, ymd]);

  const goPrev = () => {
    setSelectedDate((d) => {
      const next = new Date(d);
      if (view === 'Day') next.setDate(next.getDate() - 1);
      else if (view === 'Week') next.setDate(next.getDate() - 7);
      else next.setMonth(next.getMonth() - 1);
      return next;
    });
  };
  const goNext = () => {
    setSelectedDate((d) => {
      const next = new Date(d);
      if (view === 'Day') next.setDate(next.getDate() + 1);
      else if (view === 'Week') next.setDate(next.getDate() + 7);
      else next.setMonth(next.getMonth() + 1);
      return next;
    });
  };

  // Day-view header uses the full weekday prefix ("Wed, June 30, 2026") per
  // client feedback so the current day of the week is always visible. Week
  // and Month views stay on the shorter format since the weekday isn't the
  // primary anchor there.
  const dateLabel =
    view === 'Day'
      ? selectedDate.toLocaleDateString('en-US', {
          weekday: 'short',
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : selectedDate.toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        });

  const isOnToday = useMemo(() => {
    const now = new Date();
    return (
      selectedDate.getFullYear() === now.getFullYear() &&
      selectedDate.getMonth() === now.getMonth() &&
      selectedDate.getDate() === now.getDate()
    );
  }, [selectedDate]);

  const jumpToToday = () => {
    setSelectedDate(new Date());
  };

  // Horizontal swipe → advance the calendar by one unit in the active view
  // (day / month). activeOffsetX only fires the gesture once the finger has
  // moved ≥ 20dp horizontally, and failOffsetY bails as soon as vertical
  // movement dominates — that keeps vertical scroll on the day timeline and
  // the long-press drag on event cards working normally. Disabled in Week
  // view, where a horizontal drag scrolls the day columns instead (weeks are
  // changed with the chevrons).
  const SWIPE_TRIGGER = 60;
  const swipeGesture = Gesture.Pan()
    .enabled(view !== 'Week')
    .activeOffsetX([-20, 20])
    .failOffsetY([-15, 15])
    .onEnd((e) => {
      if (e.translationX <= -SWIPE_TRIGGER) {
        runOnJS(goNext)();
      } else if (e.translationX >= SWIPE_TRIGGER) {
        runOnJS(goPrev)();
      }
    });

  return (
    <View style={styles.root}>
      <Screen
        contentContainerStyle={[styles.container, { paddingBottom: safeBottomPadding }]}
        edges={['top']}>
        {/* Date nav owns its own row so the full label (weekday, month, day AND
            year) is never clipped. The branch chip moved down to the Today-chip
            row (right-aligned) — on Day view its long label used to overlap the
            branch chip and hide the year. */}
        <View style={styles.dateNav}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={view === 'Week' ? 'Previous week' : view === 'Month' ? 'Previous month' : 'Previous day'}
            onPress={goPrev}
            hitSlop={12}
            style={({ pressed }) => [styles.chevron, pressed && styles.pressed]}>
            <Ionicons name="chevron-back" size={s(20)} color={colors.neutral[500]} />
          </Pressable>
          <Text style={[styles.dateText, styles.dateShrink, isOnToday && styles.dateTextToday]}
            numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{dateLabel}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={view === 'Week' ? 'Next week' : view === 'Month' ? 'Next month' : 'Next day'}
            onPress={goNext}
            hitSlop={12}
            style={({ pressed }) => [styles.chevron, pressed && styles.pressed]}>
            <Ionicons name="chevron-forward" size={s(20)} color={colors.neutral[500]} />
          </Pressable>
          {/* search all appointments, past and future */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Search appointments"
            onPress={() => router.push('/appointments-search' as never)}
            hitSlop={12}
            style={({ pressed }) => [styles.searchBtn, pressed && styles.pressed]}>
            <Ionicons name="search" size={s(20)} color={colors.neutral[500]} />
          </Pressable>
        </View>

      {multiBranch || !isOnToday || view !== 'Month' ? (
        <View style={styles.subRow}>
          {/* zoom the Day / Week grid */}
          <View style={[styles.subRowSide, styles.zoomRow]}>
            {view !== 'Month' ? (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" onPress={zoomOut} hitSlop={8}
                  style={({ pressed }) => [styles.chevron, pressed && styles.pressed]}>
                  <Ionicons name="remove-circle-outline" size={s(22)} color={colors.neutral[500]} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" onPress={zoomIn} hitSlop={8}
                  style={({ pressed }) => [styles.chevron, pressed && styles.pressed]}>
                  <Ionicons name="add-circle-outline" size={s(22)} color={colors.neutral[500]} />
                </Pressable>
              </>
            ) : null}
          </View>
          {!isOnToday ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Jump to today"
              onPress={jumpToToday}
              style={({ pressed }) => [styles.todayChip, pressed && styles.pressed]}>
              <Ionicons name="today-outline" size={ms(14)} color={colors.primary[500]} />
              <Text style={styles.todayChipLabel}>Today</Text>
            </Pressable>
          ) : null}
          <View style={[styles.subRowSide, styles.subRowRight]}>
            {multiBranch ? <BranchSwitcher variant="chip" /> : null}
          </View>
        </View>
      ) : null}

      {showDoctorPicker && doctors && doctors.length > 0 ? (
        <DoctorPicker
          doctors={doctors}
          selectedDoctorId={selectedDoctorId}
          onSelect={setSelectedDoctorId}
        />
      ) : null}

      <View style={styles.tabBar}>
        {VIEWS.map((v) => {
          const active = view === v;
          return (
            <Pressable
              key={v}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                returnToWeekRef.current = false;
                setView(v);
              }}
              style={[styles.tab, active && styles.tabActive]}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{v}</Text>
            </Pressable>
          );
        })}
      </View>

      <GestureDetector gesture={swipeGesture}>
        <View>
          {view === 'Day' ? (
        <DraggableDayTimeline
          events={dayEvents}
          selectedDate={selectedDate}
          dayStartHour={dayStartHour}
          dayEndHour={dayEndHour}
          slotMinutes={slotMinutes}
          allDoctorsView={isAllDoctorsView}
          onSelectEvent={handleSelectEvent}
          onSelectEmpty={openNewAppointment}
          onReschedule={handleReschedule}
        />
      ) : view === 'Week' ? (
        <WeekTimeGrid
          events={events}
          selectedDate={selectedDate}
          dayStartHour={dayStartHour}
          dayEndHour={dayEndHour}
          slotMinutes={slotMinutes}
          onSelectEvent={handleSelectEvent}
          onOpenDay={(date) => {
            returnToWeekRef.current = true;
            setSelectedDate(date);
            setView('Day');
          }}
          // Tap an empty slot → book straight onto that day + time (one tap).
          onBookSlot={(date, hourFloat) => openNewAppointment(hourFloat, date)}
          // Long-press + drag an event → confirm + reschedule (across days too).
          onReschedule={handleReschedule}
        />
      ) : (
        <MonthView
          events={events}
          selectedDate={selectedDate}
          onSelectDate={(date) => {
            // Match the web flow: tapping a date in Month view drops the
            // user into the Day view for that date so they can see (and
            // act on) the appointments. Tapping an empty date lands them
            // on Day view ready to book.
            setSelectedDate(date);
            setView('Day');
          }}
          onAddAppointment={(date) => {
            setSelectedDate(date);
            openNewAppointment(dayStartHour);
          }}
        />
      )}
        </View>
      </GestureDetector>

      </Screen>

      <AppointmentPopover event={activeEvent} onClose={() => setActiveEvent(null)} />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Book new appointment"
        onPress={() => openNewAppointment()}
        style={({ pressed }) => [
          styles.fab,
          { bottom: bottomTabHeight + spacing.lg },
          pressed && styles.pressed,
        ]}>
        <Ionicons name="add" size={ms(28)} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

// DayView removed — replaced by the continuous DraggableDayTimeline.
// Drag-and-drop reschedule requires a continuous y-axis; the previous
// hour-bucketed layout couldn't support it.

const WEEKDAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const STATUS_ORDER: AppointmentStatus[] = ['confirmed', 'unconfirmed', 'cancelled'];

function MonthView({
  events,
  selectedDate,
  onSelectDate,
  onAddAppointment,
}: {
  events: BackendEvent[];
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  onAddAppointment: (date: Date) => void;
}) {
  const grid = useMemo(() => buildMonthGrid(selectedDate), [selectedDate]);
  const eventsByYMD = useMemo(() => groupEventsByYMD(events), [events]);
  const selectedYMD = todayYMD(selectedDate);

  return (
    <View style={styles.monthCard}>
      <View style={styles.monthHeaderRow}>
        {WEEKDAY_INITIALS.map((d, i) => (
          <Text key={`${d}-${i}`} style={styles.monthHeaderText}>
            {d}
          </Text>
        ))}
      </View>

      <View style={styles.monthGrid}>
        {grid.map((week, wi) => (
          <View key={wi} style={styles.monthRow}>
            {week.map((date, di) => {
              if (!date) {
                return <View key={di} style={styles.monthCell} />;
              }
              const ymd = todayYMD(date);
              const isSelected = ymd === selectedYMD;
              const statuses = uniqueStatusesFor(eventsByYMD.get(ymd) ?? []);
              const hasEvents = (eventsByYMD.get(ymd) ?? []).length > 0;
              return (
                <Pressable
                  key={di}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={
                    hasEvents
                      ? `Open appointments on ${date.toDateString()}`
                      : `Open ${date.toDateString()} to book`
                  }
                  // Always switch to Day view on tap so the user can see
                  // existing cards (tap → Actions popover) or empty slots
                  // (tap → new appointment). Mirrors the web flow where
                  // clicking any date drops you into a slot-level view.
                  onPress={() => onSelectDate(date)}
                  style={({ pressed }) => [styles.monthCell, pressed && styles.pressed]}>
                  <View style={[styles.monthDateWrap, isSelected && styles.monthDateSelected]}>
                    <Text
                      style={[
                        styles.monthDateText,
                        isSelected && styles.monthDateTextSelected,
                      ]}>
                      {date.getDate()}
                    </Text>
                  </View>
                  {statuses.length > 0 ? (
                    <View style={styles.monthDots}>
                      {statuses.map((status) => (
                        <View
                          key={status}
                          style={[
                            styles.monthDot,
                            { backgroundColor: statusPalette(status).dot },
                          ]}
                        />
                      ))}
                    </View>
                  ) : (
                    <View style={styles.monthDotsPlaceholder} />
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

function buildMonthGrid(date: Date): (Date | null)[][] {
  const year = date.getFullYear();
  const month = date.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = firstOfMonth.getDay();
  const offset = firstWeekday === 0 ? 6 : firstWeekday - 1;

  const cells: (Date | null)[] = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

function groupEventsByYMD(events: BackendEvent[]): Map<string, BackendEvent[]> {
  const map = new Map<string, BackendEvent[]>();
  for (const e of events) {
    const key = e.visit_date;
    if (!key) continue;
    const list = map.get(key) ?? [];
    list.push(e);
    map.set(key, list);
  }
  return map;
}

function uniqueStatusesFor(events: BackendEvent[]): AppointmentStatus[] {
  const present = new Set<AppointmentStatus>();
  for (const e of events) present.add(deriveStatus(e));
  return STATUS_ORDER.filter((s) => present.has(s));
}

// Calendar cards are colour-coded by DOCTOR so multi-doctor schedules are
// easy to scan at a glance. We mirror the web app's exact hash function
// (`colorForDoctor` in pages/Calendar/Calendar.jsx) so a given doctor's
// colour stays identical across web and mobile. The card background is the
// same colour at 12% opacity to keep the text readable.
function statusPalette(status: AppointmentStatus): { border: string; bg: string; dot: string } {
  switch (status) {
    case 'confirmed':
      return { border: colors.success[500], bg: colors.success[0], dot: colors.success[500] };
    case 'cancelled':
      return { border: colors.danger[500], bg: colors.danger[10], dot: colors.danger[500] };
    case 'unconfirmed':
    default:
      // Same warning[500] the timeline uses so Day view and Week/Month cards
      // render an identical yellow for unconfirmed status.
      return { border: colors.warning[500], bg: colors.warning[10], dot: colors.warning[500] };
  }
}

// Reschedule helpers. Backend stores DOB as "DD-Month-YYYY" so re-sending
// it untouched would fail the patient lookup in /encounter; normalize back
// to YYYY-MM-DD. Phone numbers are stored with a leading "+" so /encounter
// matches against "+961…" exactly. start_iso / end_iso must be tz-aware so
// the backend doesn't lose the local-time intent across timezone boundaries.
function normalizeDob(dob: string): string {
  if (!dob) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dob)) return dob;
  const parts = dob.split('-');
  if (parts.length !== 3) return dob;
  const [dd, monthName, yyyy] = parts;
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const idx = months.findIndex((m) => m.toLowerCase() === monthName.toLowerCase());
  if (idx < 0) return dob;
  return `${yyyy}-${String(idx + 1).padStart(2, '0')}-${dd.padStart(2, '0')}`;
}

function ensureLeadingPlus(phone: string): string {
  const trimmed = (phone ?? '').trim();
  if (!trimmed) return '';
  return trimmed.startsWith('+') ? trimmed : `+${trimmed}`;
}

function isoDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function toTzAwareIso(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const oh = String(Math.floor(Math.abs(offsetMin) / 60)).padStart(2, '0');
  const om = String(Math.abs(offsetMin) % 60).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:00${sign}${oh}:${om}`;
}

const styles = StyleSheet.create({
  // Outer wrapper so the floating "+" FAB can be a sibling of the
  // scrollable Screen instead of a child of its inner ScrollView. Without
  // this the FAB scrolled with the timeline and disappeared off-screen.
  root: {
    flex: 1,
  },
  container: {
    paddingTop: spacing.sm,
    gap: spacing.lg,
  },
  // Row beneath the date nav: Today chip centered, branch chip right-aligned.
  // Keeps the branch switcher off the date row (where it hid the year) while
  // lining it up with the Today button, per client feedback.
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: s(30),
  },
  subRowSide: {
    flex: 1,
  },
  subRowRight: {
    alignItems: 'flex-end',
  },
  dateNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    paddingHorizontal: s(32),
  },
  chevron: {
    padding: spacing.xs,
  },
  searchBtn: { position: 'absolute', right: 0, padding: spacing.xs },
  dateShrink: { flexShrink: 1 },
  zoomRow: { flexDirection: 'row' },
  pressed: {
    opacity: 0.6,
  },
  dateText: {
    ...typography.title.medium,
    fontFamily: 'Inter_600SemiBold',
    color: colors.neutral[500],
    textAlign: 'center',
  },
  // Tints the header date when the user is viewing today, so the "you are
  // on today" state is legible even without the separate Today chip.
  dateTextToday: {
    color: colors.primary[500],
  },
  // Compact chip beneath the date-nav row; only rendered when the user has
  // navigated off today. Tapping it jumps back to the current date in the
  // active view (Day/Week/Month).
  todayChip: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primary[500],
    backgroundColor: colors.primary[0],
  },
  todayChipLabel: {
    ...typography.label.large,
    fontFamily: 'Inter_600SemiBold',
    fontSize: ms(12),
    color: colors.primary[500],
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.background.surface,
    borderRadius: radius.pill,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: colors.background.base,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
    elevation: 1,
  },
  tabText: {
    ...typography.label.medium,
    color: colors.text.secondary,
  },
  tabTextActive: {
    color: colors.neutral[500],
    fontFamily: 'Inter_600SemiBold',
  },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    width: s(56),
    height: s(56),
    borderRadius: s(28),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary[500],
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  placeholder: {
    paddingVertical: spacing.huge,
    alignItems: 'center',
  },
  placeholderText: {
    ...typography.body.large,
    color: colors.text.secondary,
  },
  monthCard: {
    borderWidth: 1,
    borderColor: colors.border.subtle,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.background.base,
  },
  monthHeaderRow: {
    flexDirection: 'row',
    backgroundColor: '#EFF5FC',
    paddingVertical: spacing.sm,
  },
  monthHeaderText: {
    flex: 1,
    textAlign: 'center',
    fontFamily: 'Inter_500Medium',
    fontSize: ms(13),
    color: colors.text.secondary,
  },
  monthGrid: {
    paddingVertical: spacing.sm,
  },
  monthRow: {
    flexDirection: 'row',
  },
  monthCell: {
    flex: 1,
    minHeight: s(56),
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs,
  },
  monthDateWrap: {
    width: s(32),
    height: s(32),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  monthDateSelected: {
    backgroundColor: colors.primary[500],
  },
  monthDateText: {
    fontFamily: 'Inter_500Medium',
    fontSize: ms(15),
    color: colors.neutral[500],
  },
  monthDateTextSelected: {
    color: colors.text.inverse,
    fontFamily: 'Inter_600SemiBold',
  },
  monthDots: {
    flexDirection: 'row',
    gap: 3,
    marginTop: 4,
    height: s(6),
  },
  monthDotsPlaceholder: {
    height: s(6),
    marginTop: 4,
  },
  monthDot: {
    width: s(6),
    height: s(6),
    borderRadius: radius.pill,
  },
});
