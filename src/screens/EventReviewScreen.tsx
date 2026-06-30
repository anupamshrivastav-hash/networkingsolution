import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import { fetchEnrichedContacts, updateContactReview } from '../cloud/contactsApi';
import { EnrichedContact, ReviewStatus } from '../cloud/types';
import { useActiveEvent } from '../state/ActiveEventContext';

const STATUS_FILTERS: { key: ReviewStatus | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'done', label: 'Done' },
  { key: 'snoozed', label: 'Snoozed' },
];

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export default function EventReviewScreen({ navigation }: any) {
  const { activeEvent } = useActiveEvent();
  const [contacts, setContacts] = useState<EnrichedContact[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ReviewStatus | 'all'>('all');
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [draftBuffer, setDraftBuffer] = useState('');

  const refresh = useCallback(async () => {
    if (!activeEvent) return;
    setLoading(true);
    try {
      setContacts(await fetchEnrichedContacts(activeEvent.id));
    } finally {
      setLoading(false);
    }
  }, [activeEvent]);

  useFocusEffect(
    useCallback(() => {
      if (!activeEvent) {
        navigation.replace('EventSelect');
        return;
      }
      refresh();
    }, [activeEvent, navigation, refresh])
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        c.name,
        c.company,
        ...(c.tags ?? []),
        ...(c.topics ?? []),
        ...(c.quick_tags ?? []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [contacts, search, statusFilter]);

  const summary = useMemo(() => {
    const total = contacts.length;
    const highPriority = contacts.filter((c) => (c.follow_up_priority ?? 0) >= 4).length;
    const partnerLeads = contacts.filter((c) =>
      (c.tags ?? []).some((t) => t.toLowerCase().includes('partner'))
    ).length;
    return { total, highPriority, partnerLeads };
  }, [contacts]);

  const applyLocalUpdate = (id: string, patch: Partial<EnrichedContact>) => {
    setContacts((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const handleApproveAndCopy = async (contact: EnrichedContact) => {
    if (!contact.draft_message) {
      Alert.alert('No draft yet', 'This contact has not finished enrichment.');
      return;
    }
    await Clipboard.setStringAsync(contact.draft_message);
    const ok = await updateContactReview(contact.id, { approved: true });
    if (ok) applyLocalUpdate(contact.id, { approved: true });
    Alert.alert('Copied', 'Draft copied to clipboard.');
  };

  const handleMarkDone = async (contact: EnrichedContact) => {
    const ok = await updateContactReview(contact.id, { status: 'done' });
    if (ok) applyLocalUpdate(contact.id, { status: 'done' });
  };

  const handleSnooze = async (contact: EnrichedContact) => {
    const snoozedUntil = new Date(Date.now() + SEVEN_DAYS_MS).toISOString();
    const ok = await updateContactReview(contact.id, { status: 'snoozed', snoozed_until: snoozedUntil });
    if (ok) applyLocalUpdate(contact.id, { status: 'snoozed', snoozed_until: snoozedUntil });
  };

  const handleChangePriority = async (contact: EnrichedContact, priority: number) => {
    const ok = await updateContactReview(contact.id, { follow_up_priority: priority });
    if (ok) applyLocalUpdate(contact.id, { follow_up_priority: priority });
  };

  const startEditingDraft = (contact: EnrichedContact) => {
    setEditingDraftId(contact.id);
    setDraftBuffer(contact.draft_message ?? '');
  };

  const saveDraftEdit = async (contact: EnrichedContact) => {
    const ok = await updateContactReview(contact.id, { draft_message: draftBuffer });
    if (ok) applyLocalUpdate(contact.id, { draft_message: draftBuffer });
    setEditingDraftId(null);
  };

  if (!activeEvent) return null;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.navigate('Capture')}>
          <Text style={styles.backLink}>Back to capture</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{activeEvent.name}</Text>
        <Text style={styles.summaryText}>
          You met {summary.total} {summary.total === 1 ? 'person' : 'people'} · {summary.highPriority}{' '}
          high-priority · {summary.partnerLeads} partnership leads
        </Text>
      </View>

      <TextInput
        style={styles.searchInput}
        placeholder="Search by name, company, tag, or topic"
        value={search}
        onChangeText={setSearch}
      />

      <View style={styles.filterRow}>
        {STATUS_FILTERS.map((f) => (
          <TouchableOpacity
            key={f.key}
            style={[styles.filterChip, statusFilter === f.key && styles.filterChipActive]}
            onPress={() => setStatusFilter(f.key)}
          >
            <Text style={[styles.filterChipText, statusFilter === f.key && styles.filterChipTextActive]}>
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {contacts.length === 0
              ? 'Nothing here yet — captures show up once they sync and finish enrichment.'
              : 'No contacts match your search/filter.'}
          </Text>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardName}>{item.name ?? 'Name pending'}</Text>
                {!!item.company && <Text style={styles.cardCompany}>{item.company}</Text>}
              </View>
              <PriorityPicker
                value={item.follow_up_priority}
                onChange={(p) => handleChangePriority(item, p)}
              />
            </View>

            {item.enrichment_status === 'needs_review' && (
              <Text style={styles.needsReview}>Needs review — couldn't confidently extract context</Text>
            )}
            {item.enrichment_status === 'failed' && (
              <Text style={styles.needsReview}>Enrichment failed for this contact</Text>
            )}
            {(item.enrichment_status === 'queued' || item.enrichment_status === 'processing') && (
              <Text style={styles.pendingText}>Enrichment in progress…</Text>
            )}

            {!!item.what_stood_out && <Field label="What stood out" value={item.what_stood_out} />}
            {!!item.help_area && <Field label="They need help with" value={item.help_area} />}
            {!!item.suggested_next_action && (
              <Field label="Suggested next step" value={item.suggested_next_action} />
            )}

            {editingDraftId === item.id ? (
              <View>
                <TextInput
                  style={styles.draftEditInput}
                  multiline
                  value={draftBuffer}
                  onChangeText={setDraftBuffer}
                />
                <View style={styles.editActionsRow}>
                  <TouchableOpacity onPress={() => setEditingDraftId(null)}>
                    <Text style={styles.cancelLink}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => saveDraftEdit(item)}>
                    <Text style={styles.saveLink}>Save</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              !!item.draft_message && (
                <TouchableOpacity onPress={() => startEditingDraft(item)}>
                  <Text style={styles.draftPreview} numberOfLines={4}>
                    {item.draft_message}
                  </Text>
                  <Text style={styles.editHint}>Tap to edit</Text>
                </TouchableOpacity>
              )
            )}

            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={[styles.actionButton, item.approved && styles.actionButtonApproved]}
                onPress={() => handleApproveAndCopy(item)}
              >
                <Text style={styles.actionButtonText}>
                  {item.approved ? 'Copied ✓ (copy again)' : 'Approve & copy'}
                </Text>
              </TouchableOpacity>
              {item.status !== 'done' && (
                <TouchableOpacity style={styles.secondaryButton} onPress={() => handleMarkDone(item)}>
                  <Text style={styles.secondaryButtonText}>Mark done</Text>
                </TouchableOpacity>
              )}
              {item.status !== 'snoozed' && (
                <TouchableOpacity style={styles.secondaryButton} onPress={() => handleSnooze(item)}>
                  <Text style={styles.secondaryButtonText}>Snooze 7d</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fieldRow}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value}</Text>
    </View>
  );
}

function PriorityPicker({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (p: number) => void;
}) {
  return (
    <View style={styles.priorityRow}>
      {[1, 2, 3, 4, 5].map((p) => (
        <TouchableOpacity key={p} onPress={() => onChange(p)} style={styles.priorityDotTouch}>
          <View style={[styles.priorityDot, value !== null && p <= value && styles.priorityDotFilled]} />
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: { paddingHorizontal: 20, paddingTop: 12 },
  backLink: { color: '#1d4ed8', fontWeight: '600', marginBottom: 8 },
  title: { fontSize: 24, fontWeight: '800' },
  summaryText: { color: '#666', marginTop: 4, marginBottom: 12 },
  searchInput: {
    marginHorizontal: 20,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    padding: 10,
    fontSize: 15,
  },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginVertical: 10 },
  filterChip: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 16, backgroundColor: '#f0f0f0' },
  filterChipActive: { backgroundColor: '#111' },
  filterChipText: { color: '#333', fontWeight: '600', fontSize: 13 },
  filterChipTextActive: { color: '#fff' },
  list: { padding: 20, paddingTop: 0, gap: 14 },
  empty: { textAlign: 'center', color: '#999', marginTop: 40 },
  card: { backgroundColor: '#f7f7f7', borderRadius: 14, padding: 16, gap: 8 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardName: { fontSize: 18, fontWeight: '800' },
  cardCompany: { color: '#666', marginTop: 2 },
  priorityRow: { flexDirection: 'row', gap: 4 },
  priorityDotTouch: { padding: 2 },
  priorityDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#ddd' },
  priorityDotFilled: { backgroundColor: '#dc2626' },
  needsReview: { color: '#b45309', fontWeight: '600', fontSize: 13 },
  pendingText: { color: '#666', fontStyle: 'italic', fontSize: 13 },
  fieldRow: { gap: 2 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#888', textTransform: 'uppercase' },
  fieldValue: { fontSize: 15, color: '#222' },
  draftPreview: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 10,
    fontSize: 14,
    color: '#333',
    borderWidth: 1,
    borderColor: '#eee',
  },
  editHint: { fontSize: 11, color: '#999', marginTop: 2 },
  draftEditInput: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 10,
    fontSize: 14,
    minHeight: 100,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: '#1d4ed8',
  },
  editActionsRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 16, marginTop: 6 },
  cancelLink: { color: '#888', fontWeight: '600' },
  saveLink: { color: '#1d4ed8', fontWeight: '700' },
  actionsRow: { flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' },
  actionButton: { backgroundColor: '#111', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 },
  actionButtonApproved: { backgroundColor: '#166534' },
  actionButtonText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  secondaryButton: {
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  secondaryButtonText: { color: '#333', fontWeight: '600', fontSize: 13 },
});
