import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useTerminology } from '@/hooks/use-terminology';
import { deriveStatus, eventsForDate, formatEventTime, todayYMD } from '@/lib/appointments';
import { ms, s, screenWidth } from '@/lib/responsive';
import { colors, radius, spacing, typography } from '@/theme';
import type { BackendEvent } from '@/types/appointments';

// Google-Calendar-style week view: one shared vertical time axis (a fixed left
// gutter) with seven day columns that scroll horizontally, so each column stays
// wide enough to read on a phone instead of being squeezed to fit all seven on
// screen. Events are positioned by start time and sized by duration, and are
// color-coded by status exactly like the Day timeline. Tapping an event opens
// its popover; tapping a day header or an empty column drills into the Day view
// for that date (where booking and drag-to-reschedule live).

const HOUR_HEIGHT = s(52);
const GUTTER_W = s(46);
const HEADER_H = s(48);
const MIN_SLOT_PX = s(30);
// Aim for roughly three readable day columns on screen; the rest scroll in.
const COL_W = Math.max(s(112), Math.floor((screenWidth - GUTTER_W) / 3.2));

type Props = {
  events: BackendEvent[];
  selectedDate: Date;
  dayStartHour: number;
  dayEndHour: number;
  slotMinutes: number;
  onSelectEvent: (event: BackendEvent) => void;
  // Drill into the Day view for a given date (day-header tap / empty-area tap).
  onOpenDay: (date: Date) => void;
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
}: Props) {
  const safeSlot = slotMinutes > 0 ? slotMinutes : 60;
  const slotPx = Math.max(MIN_SLOT_PX, (HOUR_HEIGHT * safeSlot) / 60);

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
                onOpenDay={onOpenDay}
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
  onOpenDay,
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
  onOpenDay: (date: Date) => void;
}) {
  const geometries = useMemo(
    () => computeDayGeometries(events, dayStartHour, slotPx, safeSlot),
    [events, dayStartHour, slotPx, safeSlot],
  );
  const t = useTerminology();

  return (
    <View style={[styles.column, { width: COL_W, height: gridHeight }, isToday && styles.columnToday]}>
      {/* Background tap → drill into this day. Sits behind the event cards so
          an event tap still wins. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={`Open ${date.toDateString()}`}
        onPress={() => onOpenDay(date)}
      />
      {slots.map((m, i) => (
        <View
          key={m}
          pointerEvents="none"
          style={[styles.hourLine, { top: i * slotPx }, m % 60 !== 0 && styles.hourLineMinor]}
        />
      ))}
      {geometries.map((g) => {
        const palette = paletteForStatus(deriveStatus(g.event));
        const colSlot = 100 / g.columns;
        const widthPct = colSlot - 2;
        const leftPct = g.column * colSlot;
        const fullName = `${(g.event.name ?? '').trim()} ${(g.event.family ?? '').trim()}`.trim();
        return (
          <Pressable
            key={String(g.event.extendedProps?.mainId ?? g.event.id)}
            accessibilityRole="button"
            accessibilityLabel={`Open appointment for ${fullName || t.noun}`}
            onPress={() => onSelectEvent(g.event)}
            style={[
              styles.eventCard,
              {
                top: g.top,
                height: g.height,
                left: `${leftPct}%`,
                width: `${widthPct}%`,
                backgroundColor: palette.bg,
                borderLeftColor: palette.border,
              },
            ]}>
            <Text style={styles.eventName} numberOfLines={g.height >= s(34) ? 2 : 1}>
              {fullName || 'Unknown'}
            </Text>
            {g.height >= s(42) ? (
              <Text style={styles.eventTime} numberOfLines={1}>
                {formatEventTime(g.event.start)}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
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
  eventCard: {
    position: 'absolute',
    borderLeftWidth: 3,
    borderRadius: radius.md,
    paddingVertical: 2,
    paddingHorizontal: spacing.xs,
    overflow: 'hidden',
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
