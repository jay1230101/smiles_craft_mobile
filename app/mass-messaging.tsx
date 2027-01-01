import { useQuery } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import {
  getActiveTemplates,
  getApprovalStatus,
  getMassApprovers,
  getUploadIds,
  getUploadMembers,
  getUploads,
  requestApproval,
  sendMass,
  uploadMassExcel,
  type MassApproval,
} from '@/api/mass';
import { getSocket } from '@/api/socket';
import { BackButton } from '@/components/back-button';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { Select } from '@/components/select';
import { useSpecialtyFlags } from '@/hooks/use-terminology';
import { colors, radius, spacing, typography } from '@/theme';

const errorText = (e: any) => e?.response?.data?.message ?? 'Something went wrong';

const STATUS_TEXT: Record<string, string> = {
  pending: 'Waiting for the approvers',
  approved: 'Approved - ready to send',
  rejected: 'Rejected',
  expired: 'Expired - request a new approval',
  used: 'Sent',
};

// Mass WhatsApp from the phone: upload the Excel, pick the list and template,
// request approval, then send. Same steps as the web Registration page.
export default function MassMessagingScreen() {
  const flags = useSpecialtyFlags();
  const allowed = Boolean(flags.data?.mass_allowed);
  const [uploadId, setUploadId] = useState<number | null>(null);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [approval, setApproval] = useState<MassApproval | null>(null);
  const [busy, setBusy] = useState(false);

  const uploads = useQuery({ queryKey: ['mass-uploads'], queryFn: getUploads, enabled: allowed });
  const templates = useQuery({ queryKey: ['mass-templates'], queryFn: getActiveTemplates, enabled: allowed });
  const approvers = useQuery({ queryKey: ['mass-approvers'], queryFn: getMassApprovers, enabled: allowed });
  const members = useQuery({
    queryKey: ['mass-members', uploadId],
    queryFn: () => getUploadMembers(uploadId!),
    enabled: allowed && !!uploadId,
  });
  const ids = useQuery({
    queryKey: ['mass-ids', uploadId, templateId],
    queryFn: () => getUploadIds(uploadId!, templateId!),
    enabled: allowed && !!uploadId && !!templateId,
  });

  const selectedIds = ids.data?.ids ?? [];
  // the approval covers exactly this template + these members
  const matches =
    !!approval &&
    approval.template_id === templateId &&
    approval.member_ids.length === selectedIds.length &&
    approval.member_ids.every((id) => selectedIds.includes(id));
  const canSend = matches && approval?.status === 'approved';

  // restore the last approval request (pending or approved)
  useEffect(() => {
    if (!allowed) return;
    getApprovalStatus()
      .then((data) => {
        if (!data) return;
        setApproval(data);
        if (data.status === 'pending' || data.status === 'approved') setTemplateId(String(data.template_id));
      })
      .catch(() => {});
  }, [allowed]);

  // approvers' answer: socket + a poll every 20 s as a fallback
  useEffect(() => {
    if (approval?.status !== 'pending') return;
    const refresh = () => getApprovalStatus().then((data) => data && setApproval(data)).catch(() => {});
    const socket = getSocket();
    socket?.on('massApprovalUpdated', refresh);
    const timer = setInterval(refresh, 20000);
    return () => {
      socket?.off('massApprovalUpdated', refresh);
      clearInterval(timer);
    };
  }, [approval?.id, approval?.status]);

  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (res.canceled) return;
    const file = res.assets[0];
    if (!/\.xlsx?$/i.test(file.name)) {
      Alert.alert('Upload', 'Choose an Excel file (.xlsx or .xls)');
      return;
    }
    setBusy(true);
    try {
      const data = await uploadMassExcel(file);
      Alert.alert('Upload', data.message);
      await uploads.refetch();
      if (data.upload?.id) setUploadId(data.upload.id); // show the new list right away
    } catch (e) {
      Alert.alert('Upload', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const askApproval = async () => {
    if (!templateId || selectedIds.length === 0) return;
    setBusy(true);
    try {
      const res = await requestApproval(selectedIds, templateId);
      Alert.alert('Approval', res.message);
      if (res.status === 'success' && res.data) setApproval(res.data);
    } catch (e) {
      Alert.alert('Approval', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    if (!approval || !uploadId || !canSend) return;
    Alert.alert('Send the WhatsApp now?', `The approved template will be sent to ${selectedIds.length} people.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Send',
        onPress: async () => {
          setBusy(true);
          try {
            const res = await sendMass(approval, uploadId);
            Alert.alert('Send', res.message);
            if (res.status === 'success') setApproval({ ...approval, status: 'used' });
          } catch (e) {
            Alert.alert('Send', errorText(e));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  if (!flags.isLoading && !allowed) {
    return (
      <Screen contentContainerStyle={styles.container} edges={['top']}>
        <View style={styles.header}>
          <BackButton />
          <Text style={styles.title}>Mass WhatsApp</Text>
        </View>
        <Text style={styles.muted}>Mass WhatsApp is not enabled for this clinic.</Text>
      </Screen>
    );
  }

  // Option 0 = no list, so the counts and members are hidden again.
  const uploadOptions = [{ value: 0, label: 'No list' }, ...(uploads.data ?? []).map((u) => ({ value: u.id, label: `${u.label} (${u.member_count})` }))];
  const templateOptions = (templates.data ?? []).map((t) => ({ value: t.id, label: t.name }));

  return (
    <Screen contentContainerStyle={styles.container} edges={['top']}>
      <View style={styles.header}>
        <BackButton />
        <Text style={styles.title}>Mass WhatsApp</Text>
      </View>

      <Button label="Upload Excel file" variant="secondary" onPress={pickFile} loading={busy} />

      <Select
        label="List"
        placeholder="Choose an upload"
        value={uploadId}
        options={uploadOptions}
        onChange={(v) => setUploadId(v || null)}
        loading={uploads.isLoading}
        emptyMessage="No uploads yet"
      />
      {members.data ? (
        <View style={styles.card}>
          <Text style={styles.label}>
            Members ({members.data.total}){members.data.total > 20 ? ' - first 20 shown' : ''}
          </Text>
          {members.data.members.map((m, i) => (
            <View key={m.id} style={styles.memberRow}>
              <Text style={styles.memberName} numberOfLines={1}>
                {i + 1}. {m.name} {m.family ?? ''}
              </Text>
              <Text style={styles.muted} numberOfLines={1}>
                {m.phone ?? '-'}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <Select
        label="Template"
        placeholder="Choose a template"
        value={templateId}
        options={templateOptions}
        onChange={setTemplateId}
        loading={templates.isLoading}
        emptyMessage="No active templates"
      />

      {ids.data ? (
        <Text style={styles.muted}>
          {selectedIds.length} member(s) selected
          {ids.data.already_sent > 0
            ? ` - ${ids.data.already_sent} already received this template for this upload and were left out`
            : ''}
        </Text>
      ) : null}

      {approval ? (
        <View style={styles.card}>
          <Text style={styles.label}>Approval - {approval.template_name ?? '-'}</Text>
          <Text style={[styles.status, approval.status === 'rejected' && styles.rejected]}>
            {STATUS_TEXT[approval.status] ?? approval.status} ({approval.approved_count} of {approval.approvals_needed})
          </Text>
          {approval.decisions.map((d) => (
            <View key={d.name} style={styles.memberRow}>
              <Text style={styles.memberName}>{d.name}</Text>
              <Text style={d.decision === 'rejected' ? styles.rejected : d.decision === 'approved' ? styles.approved : styles.muted}>
                {d.decision === 'approved' ? 'Approved' : d.decision === 'rejected' ? 'Rejected' : 'Waiting'}
              </Text>
            </View>
          ))}
        </View>
      ) : uploadId && templateId ? (
        <View style={styles.card}>
          <Text style={styles.label}>Approval</Text>
          <Text style={styles.muted}>
            The approval request will be sent to the owners: {approvers.data?.join(', ') || '-'}
          </Text>
        </View>
      ) : null}

      <Button
        label="Request approval"
        variant="secondary"
        onPress={askApproval}
        loading={busy}
        disabled={!uploadId || !templateId || selectedIds.length === 0 || (matches && approval?.status === 'pending')}
      />
      <Button label="Send WhatsApp" onPress={send} loading={busy} disabled={!canSend || !uploadId} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...typography.title.medium, color: colors.text.primary, flex: 1 },
  label: { ...typography.label.medium, color: colors.text.secondary },
  status: { ...typography.label.medium, color: colors.primary[500] },
  muted: { color: colors.text.secondary },
  memberRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  memberName: { flex: 1, color: colors.text.primary },
  card: { borderWidth: 1, borderColor: colors.border.default, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
  rejected: { color: colors.danger[500] },
  approved: { color: colors.success[500] },
});
