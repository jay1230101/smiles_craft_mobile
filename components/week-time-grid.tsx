import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { useTerminology } from '@/hooks/use-terminology';
import { deriveStatus, eventsForDate, formatEventTime, todayYMD } from '@/lib/appointments';
import { ms, s, screenWidth } from '@/lib/responsive';
import { useCalendarZoomStore } from '@/store/calendar-zoom';
import { colors, radius, spacing, typography } from '@/theme';
import type { BackendEvent } from '@/types/appointments';

// Google-Calendar-style week view: one shared vertical time axis (a fixed left
// gutter) with seven day columns that scroll horizontally, so each column stays
// wide enough to read on a phone instead of being squeezed to fit all seven on
// screen. Events are positioned by start time and sized by duration, and are
// color-coded by status exactly like the Day timeline.
//
// Interactions (client feedback 2026-11-27):
//  - Tap an event      → open its popover.
//  - Long-press + drag → reschedule: vertical moves the time, horizontal moves
//    the appointment to another day's column (snaps to the column). On drop the
//    same confirm-and-reschedule flow the Day timeline uses fires.
//  - Tap an empty slot → open the booking screen directly for that day + time
//    (one tap instead of drilling into Day view first).
//  - Tap a day header  → drill into the Day view for that date (to review it).

const HOUR_HEIGHT = s(52);
const GUTTER_W = s(46);
const HEADER_H = s(48);
const MIN_SLOT_PX = s(30);
// Aim for roughly three readable day columns on screen; the rest scroll in.
const COL_W = Math.max(s(112), Math.floor((screenWidth - GUTTER_W) / 3.2));
// Hold duration before an event card enters drag mode. Matches the Day
// timeline so the press-and-hold-to-drag gesture feels identical across views.
const LONG_PRESS_MS = 250;

type Props = {
  events: BackendEvent[];
  selectedDate: Date;
  dayStartHour: number;
  dayEndHour: number;
  slotMinutes: number;
  onSelectEvent: (event: BackendEvent) => void;
  // Drill into the Day view for a given date (day-header tap).
  onOpenDay: (date: Date) => void;
  // Open the booking screen directly for a tapped empty slot. hourFloat is the
  // slot start expressed as hours-since-midnight (8.0, 8.5, …).
  onBookSlot: (date: Date, hourFloat: number) => void;
  // Confirm + reschedule after a drag-drop. newStart carries both the new day
  // and the new time, so a cross-day move is just a different date here.
  onReschedule: (event: BackendEvent, newStart: Date) => void;
};

type DayGeometry = {
  event: BackendEvent;
  top: number;
  height: number;
  // Side-by-side lane layout for events that share a moment (column index /
  // total parallel columns), same approach as the Day timeline.
  column: number;
  columns: number;
};

export function WeekTimeGrid({
  events,
  selectedDate,
  dayStartHour,
  dayEndHour,
  slotMinutes,
  onSelectEvent,
  onOpenDay,
  onBookSlot,
  onReschedule,
}: Props) {
  const safeSlot = slotMinutes > 0 ? slotMinutes : 60;
  const zoom = useCalendarZoomStore((st) => st.zoom);
  const slotPx = Math.max(MIN_SLOT_PX, (HOUR_HEIGHT * safeSlot) / 60) * zoom;

  const slots = useMemo(() => {
    const start = dayStartHour * 60;
    const end = dayEndHour * 60;
    const arr: number[] = [];
    for (let m = start; m < end; m += safeSlot) arr.push(m);
    return arr;
  }, [dayStartHour, dayEndHour, safeSlot]);

  const gridHeight = slots.length * slotPx;

  const weekDates = useMemo(() => {
    const start = startOfWeekMonday(selectedDate);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [selectedDate]);

  const todayYmd = todayYMD(new Date());
  const selectedYmd = todayYMD(selectedDate);

  return (
    <View style={styles.row}>
      {/* Fixed time gutter — stays put while the day columns scroll sideways. */}
      <View style={{ width: GUTTER_W }}>
        <View style={{ height: HEADER_H }} />
        <View style={{ height: gridHeight }}>
          {slots.map((m, i) => (
            <Text
              key={m}
              style={[
                styles.hourLabel,
                m % 60 !== 0 && styles.hourLabelMinor,
                { top: i * slotPx - s(6) },
              ]}>
              {formatHour(m)}
            </Text>
          ))}
        </View>
      </View>

      {/* Headers and body live in ONE horizontal scroll so a day's header is
          always aligned above its column, with no scroll-sync bookkeeping. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          <View style={[styles.headerRow, { height: HEADER_H }]}>
            {weekDates.map((d) => {
              const ymd = todayYMD(d);
              const isToday = ymd === todayYmd;
              const isSelected = ymd === selectedYmd;
              return (
                <Pressable
                  key={ymd}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${d.toDateString()}`}
                  onPress={() => onOpenDay(d)}
                  style={[styles.dayHeader, { width: COL_W }, isToday && styles.dayHeaderToday]}>
                  <Text style={[styles.dayHeaderWeekday, isToday && styles.dayHeaderTodayText]}>
                    {d.toLocaleDateString('en-US', { weekday: 'short' })}
                  </Text>
                  <Text
                    style={[
                      styles.dayHeaderDate,
                      isToday && styles.dayHeaderTodayText,
                      !isToday && isSelected && styles.dayHeaderSelectedText,
                    ]}>
                    {d.getDate()}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.body, { height: gridHeight }]}>
            {weekDates.map((d) => (
              <DayColumn
                key={todayYMD(d)}
                date={d}
                isToday={todayYMD(d) === todayYmd}
                events={eventsForDate(events, todayYMD(d))}
                slots={slots}
                slotPx={slotPx}
                gridHeight={gridHeight}
                dayStartHour={dayStartHour}
                safeSlot={safeSlot}
                onSelectEvent={onSelectEvent}
                onBookSlot={onBookSlot}
                onReschedule={onReschedule}
              />
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function DayColumn({
  date,
  isToday,
  events,
  slots,
  slotPx,
  gridHeight,
  dayStartHour,
  safeSlot,
  onSelectEvent,
  onBookSlot,
  onReschedule,
}: {
  date: Date;
  isToday: boolean;
  events: BackendEvent[];
  slots: number[];
  slotPx: number;
  gridHeight: number;
  dayStartHour: number;
  safeSlot: number;
  onSelectEvent: (event: BackendEvent) => void;
  onBookSlot: (date: Date, hourFloat: number) => void;
  onReschedule: (event: BackendEvent, newStart: Date) => void;
}) {
  const geometries = useMemo(
    () => computeDayGeometries(events, dayStartHour, slotPx, safeSlot),
    [events, dayStartHour, slotPx, safeSlot],
  );
  const t = useTerminology();

  return (
    <View style={[styles.column, { width: COL_W, height: gridHeight }, isToday && styles.columnToday]}>
      {/* Background tap → book directly at the tapped slot on this day. Sits
          behind the event cards so an event tap/drag still wins. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={`Book an appointment on ${date.toDateString()}`}
        onPress={(e) => {
          const y = e.nativeEvent.locationY;
          const minutesFromStart = (y / slotPx) * safeSlot;
          const snapped = Math.max(0, Math.floor(minutesFromStart / safeSlot) * safeSlot);
          const hourFloat = (dayStartHour * 60 + snapped) / 60;
          onBookSlot(date, hourFloat);
        }}
      />
      {slots.map((m, i) => (
        <View
          key={m}
          pointerEvents="none"
          style={[styles.hourLine, { top: i * slotPx }, m % 60 !== 0 && styles.hourLineMinor]}
        />
      ))}
      {geometries.map((g) => (
        <WeekEventCard
          key={String(g.event.extendedProps?.mainId ?? g.event.id)}
          geometry={g}
          date={date}
          gridHeight={gridHeight}
          slotPx={slotPx}
          dayStartHour={dayStartHour}
          safeSlot={safeSlot}
          noun={t.noun}
          onTap={() => onSelectEvent(g.event)}
          onReschedule={onReschedule}
        />
      ))}
    </View>
  );
}

function WeekEventCard({
  geometry,
  date,
  gridHeight,
  slotPx,
  dayStartHour,
  safeSlot,
  noun,
  onTap,
  onReschedule,
}: {
  geometry: DayGeometry;
  date: Date;
  gridHeight: number;
  slotPx: number;
  dayStartHour: number;
  safeSlot: number;
  noun: string;
  onTap: () => void;
  onReschedule: (event: BackendEvent, newStart: Date) => void;
}) {
  const { event, top, height, column, columns } = geometry;
  const colSlot = 100 / columns;
  const widthPct = colSlot - 2;
  const leftPct = column * colSlot;
  const pxPerMinute = slotPx / safeSlot;
  const isCancelled = deriveStatus(event) === 'cancelled';

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const isDragging = useSharedValue(0);

  // Worklet-safe: translate the finger offset into a new day + snapped time,
  // clamp inside the week window and the day's hours, and bail if the card was
  // dropped back where it started. The new day comes from how many column
  // widths the finger travelled horizontally; the new time from the vertical
  // offset snapped to the clinic's slot grid.
  const finishDrag = (dx: number, dy: number) => {
    const rawTop = top + dy;
    const clampedTop = Math.max(0, Math.min(rawTop, gridHeight - height));
    const minutesFromDayStart = clampedTop / pxPerMinute;
    const snapped = Math.round(minutesFromDayStart / safeSlot) * safeSlot;
    const totalMins = dayStartHour * 60 + snapped;

    const weekStart = startOfWeekMonday(date);
    const currentIndex = Math.round((date.getTime() - weekStart.getTime()) / 86400000);
    const deltaCols = Math.round(dx / COL_W);
    const newIndex = Math.max(0, Math.min(6, currentIndex + deltaCols));
    const newDate = addDays(weekStart, newIndex);

    const newStart = new Date(newDate);
    newStart.setHours(Math.floor(totalMins / 60), totalMins % 60, 0, 0);

    const orig = new Date(event.start);
    if (!isNaN(orig.getTime()) && newStart.getTime() === orig.getTime()) return;
    onReschedule(event, newStart);
  };

  const panGesture = Gesture.Pan()
    .enabled(!isCancelled && !event.extendedProps?.masked)
    .activateAfterLongPress(LONG_PRESS_MS)
    .shouldCancelWhenOutside(false)
    .onStart(() => {
      isDragging.value = 1;
    })
    .onUpdate((e) => {
      translateX.value = e.translationX;
      translateY.value = e.translationY;
    })
    .onEnd((e) => {
      runOnJS(finishDrag)(e.translationX, e.translationY);
      translateX.value = withSpring(0, { damping: 18, stiffness: 220 });
      translateY.value = withSpring(0, { damping: 18, stiffness: 220 });
      isDragging.value = 0;
    })
    .onFinalize(() => {
      // Defensive: reset if onEnd didn't fire (gesture cancelled).
      translateX.value = withSpring(0, { damping: 18, stiffness: 220 });
      translateY.value = withSpring(0, { damping: 18, stiffness: 220 });
      isDragging.value = 0;
    });

  const tapGesture = Gesture.Tap()
    .maxDuration(LONG_PRESS_MS - 20)
    .onEnd(() => {
      runOnJS(onTap)();
    });

  const composed = Gesture.Exclusive(panGesture, tapGesture);

  const animStyle = useAnimatedStyle(() => {
    const dragging = isDragging.value === 1;
    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { scale: withSpring(dragging ? 1.05 : 1, { damping: 18, stiffness: 240 }) },
      ],
      shadowOpacity: withSpring(dragging ? 0.3 : 0, { damping: 18 }),
      elevation: dragging ? 16 : 0,
      zIndex: dragging ? 1000 : 1,
    };
  });

  const c = deriveStatus(event) === 'confirmed' ? null : event.extendedProps?.color; // confirmed = green
  const cancelled = deriveStatus(event) === 'cancelled';
  const grey = { border: colors.danger[500], bg: colors.neutral[200], dot: colors.danger[500] };
  const palette = cancelled ? grey : c ? { border: c, bg: c, dot: c } : paletteForStatus(deriveStatus(event));
  const ink = c || cancelled ? { color: '#FFFFFF' } : null; // white text
  const fullName = `${(event.name ?? '').trim()} ${(event.family ?? '').trim()}`.trim();

  return (
    <GestureDetector gesture={composed}>
      <Animated.View
        accessibilityRole="button"
        accessibilityLabel={`Open appointment for ${fullName || noun}`}
        style={[
          styles.eventCard,
          {
            top,
            height,
            left: `${leftPct}%`,
            width: `${widthPct}%`,
            backgroundColor: palette.bg,
            borderLeftColor: palette.border,
          },
          // last of a weekly series: orange border, same as the web
          event.extendedProps?.procedure?.includes('LAST of') && styles.lastVisit,
          animStyle,
        ]}>
        <Text style={[styles.eventName, ink]} numberOfLines={height >= s(34) ? 2 : 1}>
          {[event.extendedProps?.branch, event.extendedProps?.room, fullName].filter(Boolean).join(' . ') || 'Unknown'}
        </Text>
        {height >= s(42) ? (
          <Text style={[styles.eventTime, ink]} numberOfLines={1}>
            {cancelled ? `Cancelled by ${event.extendedProps?.cancelledBy || 'clinic'}` : formatEventTime(event.start)}
          </Text>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

// Position + side-by-side lane assignment for one day's events. Identical
// geometry to the Day timeline (minutes → pixels, greedy lane packing over
// overlapping clusters) so the two views read consistently.
function computeDayGeometries(
  events: BackendEvent[],
  dayStartHour: number,
  slotPx: number,
  safeSlot: number,
): DayGeometry[] {
  type Base = { event: BackendEvent; top: number; height: number; startMin: number; endMin: number };
  const pxPerMinute = slotPx / safeSlot;
  const bases: Base[] = [];
  for (const event of events) {
    const start = new Date(event.start);
    const end = new Date(event.end);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) continue;
    const startMin = start.getHours() * 60 + start.getMinutes();
    const endMin = end.getHours() * 60 + end.getMinutes();
    const top = (startMin - dayStartHour * 60) * pxPerMinute;
    const duration = Math.max(safeSlot, endMin - startMin);
    const height = Math.max(s(20), duration * pxPerMinute - 1);
    bases.push({ event, top, height, startMin, endMin });
  }

  bases.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const out: DayGeometry[] = [];
  let cluster: Base[] = [];
  let clusterEnd = -1;

  const flush = () => {
    if (!cluster.length) return;
    const lanes: number[] = [];
    const cols = new Map<Base, number>();
    for (const b of cluster) {
      let placed = -1;
      for (let i = 0; i < lanes.length; i++) {
        if (lanes[i] <= b.startMin) {
          lanes[i] = b.endMin;
          placed = i;
          break;
        }
      }
      if (placed === -1) {
        lanes.push(b.endMin);
        placed = lanes.length - 1;
      }
      cols.set(b, placed);
    }
    const columns = lanes.length;
    for (const b of cluster) {
      out.push({ event: b.event, top: b.top, height: b.height, column: cols.get(b) ?? 0, columns });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const b of bases) {
    if (cluster.length === 0 || b.startMin < clusterEnd) {
      cluster.push(b);
      clusterEnd = Math.max(clusterEnd, b.endMin);
    } else {
      flush();
      cluster.push(b);
      clusterEnd = b.endMin;
    }
  }
  flush();

  return out;
}

// Confirmed = green, Cancelled = red, Unconfirmed = yellow — the same canonical
// status palette the Day timeline and Month dots use.
function paletteForStatus(status: ReturnType<typeof deriveStatus>): {
  border: string;
  bg: string;
  dot: string;
} {
  if (status === 'confirmed') {
    return { border: colors.success[500], bg: colors.success[0], dot: colors.success[500] };
  }
  if (status === 'cancelled') {
    return { border: colors.danger[500], bg: colors.danger[10], dot: colors.danger[500] };
  }
  return { border: colors.warning[500], bg: colors.warning[10], dot: colors.warning[500] };
}

function formatHour(minutesSinceMidnight: number): string {
  const hour = Math.floor(minutesSinceMidnight / 60);
  const minute = minutesSinceMidnight % 60;
  if (minute === 0) {
    const period = hour >= 12 ? 'PM' : 'AM';
    const h12 = hour % 12 || 12;
    return `${h12} ${period}`;
  }
  return `:${String(minute).padStart(2, '0')}`;
}

function startOfWeekMonday(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
  },
  hourLabel: {
    position: 'absolute',
    right: spacing.xs,
    textAlign: 'right',
    ...typography.body.small,
    color: colors.text.secondary,
  },
  hourLabelMinor: {
    fontSize: ms(10),
    opacity: 0.6,
  },
  headerRow: {
    flexDirection: 'row',
  },
  dayHeader: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderLeftWidth: 1,
    borderLeftColor: colors.border.subtle,
  },
  dayHeaderToday: {
    backgroundColor: colors.primary[0],
  },
  dayHeaderWeekday: {
    fontFamily: 'Inter_500Medium',
    fontSize: ms(11),
    color: colors.text.secondary,
  },
  dayHeaderDate: {
    fontFamily: 'Inter_700Bold',
    fontSize: ms(16),
    color: colors.neutral[500],
  },
  dayHeaderTodayText: {
    color: colors.primary[500],
  },
  dayHeaderSelectedText: {
    color: colors.neutral[500],
    textDecorationLine: 'underline',
  },
  body: {
    flexDirection: 'row',
  },
  column: {
    position: 'relative',
    borderLeftWidth: 1,
    borderLeftColor: colors.border.subtle,
  },
  columnToday: {
    backgroundColor: colors.primary[0],
  },
  hourLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: colors.border.subtle,
  },
  hourLineMinor: {
    opacity: 0.4,
  },
  lastVisit: { borderWidth: 3, borderColor: '#ff9800', borderLeftColor: '#ff9800' },
  eventCard: {
    position: 'absolute',
    borderLeftWidth: 3,
    borderRadius: radius.md,
    paddingVertical: 2,
    paddingHorizontal: spacing.xs,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  eventName: {
    ...typography.body.small,
    fontFamily: 'Inter_600SemiBold',
    fontSize: ms(11),
    color: colors.neutral[500],
  },
  eventTime: {
    ...typography.body.small,
    fontSize: ms(10),
    color: colors.text.secondary,
  },
});
