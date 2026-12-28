import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { memo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type View as RNView,
} from 'react-native';

import { useAuthorizedPages } from '@/hooks/use-authorized-pages';
import { useSpecialtyFlags } from '@/hooks/use-terminology';
import { ms, s, screenWidth } from '@/lib/responsive';
import { useActiveAppointmentStore } from '@/store/active-appointment';
import { colors, spacing, typography } from '@/theme';
import type { BackendEvent } from '@/types/appointments';
import type { PatientListItem } from '@/types/patients';

type Anchor = { top: number; right: number };

const HEADING_COLOR = '#1A202C';
const SUBTITLE_COLOR = '#64748B';
const AVATAR_BG = '#EFF6FF';
const ALLERGY_RED = '#DC2626';

type Props = {
  patient: PatientListItem;
  onEdit?: (p: PatientListItem) => void;
  onDelete?: (p: PatientListItem) => void;
};

// Memoized: the Register screen renders this for a large patient list, so a
// row must not re-render when an unrelated row's state (or the search box)
// changes. Relies on stable `onEdit`/`onDelete` callbacks from the parent.
function PatientCardBase({ patient, onEdit, onDelete }: Props) {
  const router = useRouter();
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const triggerRef = useRef<RNView>(null);
  // Patient Files maps to the web's "documentation" page permission; hide the
  // menu item when the role isn't granted it.
  const { can } = useAuthorizedPages();
  const canFiles = can('documentation');
  const showGeneralInfo = useSpecialtyFlags().data?.show_general_info_page ?? false;
  const canGeneralInfo = showGeneralInfo && can('general_info');
  const setActiveEvent = useActiveAppointmentStore((s) => s.setEvent);

  const initials = getInitials(patient.name, patient.family);
  const age = ageFromDob(patient.dob);

  // Anchor the popover to the 3-dots button's screen position so it sits
  // directly under the trigger instead of centered on the screen.
  const openMenu = () => {
    triggerRef.current?.measureInWindow((x, y, w, h) => {
      const top = y + h + s(6);
      const right = Math.max(s(12), screenWidth - (x + w));
      setAnchor({ top, right });
    });
  };

  const closeMenu = () => setAnchor(null);

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>

        <View style={styles.body}>
          <View style={styles.titleRow}>
            <View style={styles.nameBlock}>
              <Text style={styles.name} numberOfLines={1}>
                {patient.name}
              </Text>
              {patient.family ? (
                <Text style={styles.family} numberOfLines={1}>
                  {patient.family}
                </Text>
              ) : null}
            </View>

            <View ref={triggerRef} collapsable={false}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="More actions"
                hitSlop={10}
                onPress={openMenu}
                style={({ pressed }) => [styles.menuBtn, pressed && styles.pressed]}>
                <Ionicons name="ellipsis-vertical" size={ms(18)} color={SUBTITLE_COLOR} />
              </Pressable>
            </View>
          </View>

          <View style={styles.detailsGrid}>
            <DetailCell label="Age" value={age ? `${age} Years` : '—'} />
            <DetailCell label="Gender" value={patient.gender || '—'} />
            <DetailCell label="Phone" value={patient.phone || '—'} />
          </View>

          {patient.allergy ? (
            <Text style={styles.allergy} numberOfLines={2}>
              Medical History: {patient.allergy}
            </Text>
          ) : null}
        </View>
      </View>

      <Modal
        visible={anchor !== null}
        transparent
        animationType="fade"
        onRequestClose={closeMenu}
        statusBarTranslucent>
        <View style={StyleSheet.absoluteFill}>
          <Pressable style={styles.modalBackdrop} onPress={closeMenu} />
          {anchor ? (
            <View style={[styles.menu, { top: anchor.top, right: anchor.right }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  closeMenu();
                  onEdit?.(patient);
                }}
                style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}>
                <Ionicons name="create-outline" size={ms(18)} color={colors.primary[500]} />
                <Text style={[styles.menuLabel, { color: colors.primary[500] }]}>Edit</Text>
              </Pressable>
              {canFiles ? (
                <>
                  <View style={styles.menuDivider} />
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      closeMenu();
                      router.push({
                        pathname: '/patient-files',
                        params: {
                          patientId: String(patient.id),
                          patientName: [patient.name, patient.family].filter(Boolean).join(' '),
                        },
                      } as never);
                    }}
                    style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}>
                    <Ionicons name="folder-outline" size={ms(18)} color={HEADING_COLOR} />
                    <Text style={[styles.menuLabel, { color: HEADING_COLOR }]}>Files</Text>
                  </Pressable>
                </>
              ) : null}
              <View style={styles.menuDivider} />
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  closeMenu();
                  setActiveEvent(patientToHistoryEvent(patient));
                  router.push('/clinical-history' as never);
                }}
                style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}>
                <Ionicons name="library-outline" size={ms(18)} color={HEADING_COLOR} />
                <Text style={[styles.menuLabel, { color: HEADING_COLOR }]}>Clinical History</Text>
              </Pressable>
              {canGeneralInfo ? (
                <>
                  <View style={styles.menuDivider} />
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      closeMenu();
                      router.push({
                        pathname: '/general-info',
                        params: {
                          patientId: String(patient.id),
                          patientName: [patient.name, patient.family].filter(Boolean).join(' '),
                        },
                      } as never);
                    }}
                    style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}>
                    <Ionicons name="clipboard-outline" size={ms(18)} color={HEADING_COLOR} />
                    <Text style={[styles.menuLabel, { color: HEADING_COLOR }]}>General Info</Text>
                  </Pressable>
                </>
              ) : null}
              <View style={styles.menuDivider} />
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  closeMenu();
                  onDelete?.(patient);
                }}
                style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}>
                <Ionicons name="trash-outline" size={ms(18)} color={ALLERGY_RED} />
                <Text style={[styles.menuLabel, { color: ALLERGY_RED }]}>Delete</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

export const PatientCard = memo(PatientCardBase);

function DetailCell({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailCell}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

// Clinical History reads its patient from the shared active-appointment store
// (the same store the calendar popover populates). The screen only consumes
// name, family, patientId and medical_history; the store holds a full
// BackendEvent, so the remaining fields are filled with inert defaults.
function patientToHistoryEvent(patient: PatientListItem): BackendEvent {
  return {
    start: '',
    end: '',
    id: patient.id,
    dob: patient.dob ?? null,
    phone: patient.phone ?? null,
    name: patient.name,
    family: patient.family ?? '',
    doctor: '',
    visit_date: '',
    resourceId: 0,
    patientId: patient.id,
    extendedProps: {
      procedure: null,
      isBookingWhatsappSent: false,
      isAppointmentWhatsappSent: false,
      isAppointmentConfirmed: false,
      isAppointmentCancelled: false,
      mainId: 0,
      medical_history: patient.allergy ?? null,
    },
  };
}

function getInitials(name?: string, family?: string): string {
  const first = (name ?? '').trim().charAt(0).toUpperCase();
  const last = (family ?? '').trim().charAt(0).toUpperCase();
  if (first && last) return `${first}${last}`;
  if (first) return first;
  return '?';
}

// Backend stores DOB as "DD-Month-YYYY" (e.g. "14-August-1990") via
// strftime("%d-%B-%Y") in /register-patient. `new Date("14-August-1990")`
// returns Invalid Date on iOS/Android — parse both formats explicitly so
// the age cell isn't permanently "—" for every live-build patient.
function parseDob(dob: string): Date | null {
  // ISO YYYY-MM-DD
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (iso) {
    const d = new Date(`${iso[1]}-${iso[2]}-${iso[3]}T00:00:00`);
    return isNaN(d.getTime()) ? null : d;
  }
  // Legacy DD-Month-YYYY
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const legacy = /^(\d{1,2})-([A-Za-z]+)-(\d{4})$/.exec(dob);
  if (legacy) {
    const monthIdx = months.findIndex((m) => m.toLowerCase() === legacy[2].toLowerCase());
    if (monthIdx < 0) return null;
    const d = new Date(Number(legacy[3]), monthIdx, Number(legacy[1]));
    return isNaN(d.getTime()) ? null : d;
  }
  const fallback = new Date(dob);
  return isNaN(fallback.getTime()) ? null : fallback;
}

function ageFromDob(dob?: string): number | null {
  if (!dob) return null;
  const date = parseDob(dob);
  if (!date) return null;
  const now = new Date();
  let years = now.getFullYear() - date.getFullYear();
  const monthDiff = now.getMonth() - date.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < date.getDate())) {
    years -= 1;
  }
  return years > 0 ? years : null;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.background.base,
    borderRadius: s(16),
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  avatar: {
    width: s(48),
    height: s(48),
    borderRadius: s(24),
    backgroundColor: AVATAR_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    ...typography.label.large,
    fontFamily: 'Inter_600SemiBold',
    fontSize: ms(14),
    color: colors.primary[500],
  },
  body: {
    flex: 1,
    gap: spacing.md,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  nameBlock: {
    flex: 1,
  },
  name: {
    ...typography.title.medium,
    fontFamily: 'Inter_600SemiBold',
    fontSize: ms(16),
    lineHeight: ms(22),
    color: HEADING_COLOR,
  },
  family: {
    ...typography.body.medium,
    fontFamily: 'Inter_400Regular',
    fontSize: ms(13),
    lineHeight: ms(18),
    color: SUBTITLE_COLOR,
  },
  menuBtn: {
    width: s(24),
    height: s(24),
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  detailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  detailCell: {
    width: '46%',
    gap: 2,
  },
  detailLabel: {
    ...typography.body.medium,
    fontFamily: 'Inter_600SemiBold',
    fontSize: ms(13),
    color: HEADING_COLOR,
  },
  detailValue: {
    ...typography.body.medium,
    fontFamily: 'Inter_400Regular',
    fontSize: ms(13),
    color: SUBTITLE_COLOR,
  },
  allergy: {
    ...typography.body.medium,
    fontFamily: 'Inter_500Medium',
    fontSize: ms(13),
    color: ALLERGY_RED,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  menu: {
    position: 'absolute',
    width: s(240),
    backgroundColor: colors.background.base,
    borderRadius: s(14),
    paddingVertical: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 10,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  menuItemPressed: {
    backgroundColor: colors.background.surface,
  },
  menuDivider: {
    height: 1,
    backgroundColor: colors.border.subtle,
    marginHorizontal: spacing.md,
  },
  menuLabel: {
    ...typography.label.large,
    fontFamily: 'Inter_500Medium',
    fontSize: ms(14),
  },
});
