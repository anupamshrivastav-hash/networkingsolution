import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { createEvent, listEvents } from '../db/events';
import { EventRole, EventRow } from '../db/types';
import { useActiveEvent } from '../state/ActiveEventContext';

export default function EventSelectScreen({ navigation }: any) {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [name, setName] = useState('');
  const [role, setRole] = useState<EventRole>('visitor');
  const { setActiveEvent } = useActiveEvent();

  const refresh = useCallback(async () => {
    setEvents(await listEvents());
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const handleCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const event = await createEvent(trimmed, role);
    setName('');
    await refresh();
    selectEvent(event);
  };

  const selectEvent = (event: EventRow) => {
    setActiveEvent(event);
    navigation.navigate('Capture');
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Wingman</Text>
          <Text style={styles.subtitle}>Pick or start today's event</Text>
        </View>
        <TouchableOpacity onPress={() => navigation.navigate('Settings')}>
          <Text style={styles.settingsLink}>Settings</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.newEventBox}>
        <TextInput
          style={styles.input}
          placeholder="Event name (e.g. SaaS Expo 2026)"
          value={name}
          onChangeText={setName}
        />
        <View style={styles.roleRow}>
          {(['visitor', 'host'] as EventRole[]).map((r) => (
            <TouchableOpacity
              key={r}
              style={[styles.roleChip, role === r && styles.roleChipActive]}
              onPress={() => setRole(r)}
            >
              <Text style={[styles.roleChipText, role === r && styles.roleChipTextActive]}>
                {r === 'visitor' ? 'Visiting' : 'Hosting'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={styles.createButton} onPress={handleCreate}>
          <Text style={styles.createButtonText}>Start event</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={events}
        keyExtractor={(e) => e.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.eventRow} onPress={() => selectEvent(item)}>
            <Text style={styles.eventName}>{item.name}</Text>
            <Text style={styles.eventMeta}>
              {item.role} · {new Date(item.created_at).toLocaleDateString()}
            </Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No events yet — create one above.</Text>}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#fff' },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  settingsLink: { color: '#1d4ed8', fontWeight: '600', marginTop: 4 },
  title: { fontSize: 32, fontWeight: '800' },
  subtitle: { fontSize: 16, color: '#666', marginBottom: 16 },
  newEventBox: { marginBottom: 24, gap: 10 },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
  },
  roleRow: { flexDirection: 'row', gap: 8 },
  roleChip: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: '#f0f0f0',
  },
  roleChipActive: { backgroundColor: '#1d4ed8' },
  roleChipText: { color: '#333', fontWeight: '600' },
  roleChipTextActive: { color: '#fff' },
  createButton: {
    backgroundColor: '#111',
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
  },
  createButtonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  list: { gap: 8 },
  eventRow: {
    padding: 14,
    borderRadius: 10,
    backgroundColor: '#f7f7f7',
  },
  eventName: { fontSize: 17, fontWeight: '700' },
  eventMeta: { color: '#777', marginTop: 2 },
  empty: { textAlign: 'center', color: '#999', marginTop: 40 },
});
