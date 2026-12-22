import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { recordPackageSession, type PhysioPackage } from '@/api/physio';
import { Button } from '@/components/button';
import { TextInput } from '@/components/text-input';
import { colors, radius, spacing, typography } from '@/theme';

// The patient's open physio packages on the Orders screen, like the web's
// PhysioPackageBox: use 1 session for this appointment (no new charge).
export function PhysioPackagesCard({
  packages,
  bookingId,
  onChanged,
}: {
  packages: PhysioPackage[];
  bookingId: number;
  onChanged: () => void;
}) {
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const takeSession = async (pkg: PhysioPackage) => {
    setError(null);
    setBusyId(pkg.id);
    try {
      await recordPackageSession({ package_id: pkg.id, booking_id: bookingId, note: notes[pkg.id] });
      onChanged();
    } catch {
      setError('Could not use the session');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Packages</Text>
      <Text style={styles.hint}>
        Already paid with the package: using a session adds no charge and is saved right away. Add a
        procedure below only for something extra.
      </Text>
      {packages.map((pkg) => {
        const usedHere = pkg.sessions.some((x) => !x.cancelled && x.booking_id === bookingId);
        return (
          <View key={pkg.id} style={styles.pkg}>
            <Text style={styles.name}>
              {pkg.procedure} · Package of {pkg.total_sessions}
            </Text>
            <Text style={styles.meta}>
              Used {pkg.used} / {pkg.total_sessions} · {pkg.left} left
            </Text>
            {usedHere ? (
              <Text style={styles.done}>Session used for this appointment - saved</Text>
            ) : pkg.left === 0 ? (
              <Text style={styles.meta}>All the sessions of this package are used</Text>
            ) : (
              <>
                <TextInput
                  label="Note"
                  placeholder="Optional"
                  value={notes[pkg.id] ?? ''}
                  onChangeText={(v) => setNotes((prev) => ({ ...prev, [pkg.id]: v }))}
                  maxLength={255}
                />
                <Button
                  label="Use 1 session for this appointment"
                  variant="secondary"
                  loading={busyId === pkg.id}
                  onPress={() => takeSession(pkg)}
                />
              </>
            )}
          </View>
        );
      })}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.background.surface,
  },
  title: { ...typography.label.medium, color: colors.text.primary },
  hint: { ...typography.body.small, color: colors.text.secondary },
  pkg: { gap: spacing.xs, paddingTop: spacing.sm },
  name: { ...typography.title.small, color: colors.text.primary },
  meta: { ...typography.body.small, color: colors.text.secondary },
  done: { ...typography.body.small, color: colors.success[600] },
  error: { ...typography.body.small, color: colors.danger[500] },
});
