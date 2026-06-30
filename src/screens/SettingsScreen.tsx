import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import Constants from 'expo-constants';
import {
  getGlobalSyncStatusCounts,
  resetAllFailedContactsToPending,
  SyncStatusCounts,
} from '../db/contacts';
import { resetAllFailedSyncJobs } from '../db/syncQueue';
import { drainSyncQueue } from '../sync/syncWorker';
import { isSupabaseConfigured } from '../config/env';

export default function SettingsScreen({ navigation }: any) {
  const [counts, setCounts] = useState<SyncStatusCounts>({
    pending: 0,
    syncing: 0,
    failed: 0,
    synced: 0,
  });
  const [retrying, setRetrying] = useState(false);
  const configured = isSupabaseConfigured();

  const refresh = useCallback(async () => {
    setCounts(await getGlobalSyncStatusCounts());
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const handleRetryAll = async () => {
    setRetrying(true);
    try {
      await resetAllFailedSyncJobs();
      await resetAllFailedContactsToPending();
      await drainSyncQueue();
      await refresh();
    } finally {
      setRetrying(false);
    }
  };

  const totalContacts = counts.pending + counts.syncing + counts.failed + counts.synced;

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>Settings</Text>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Backend</Text>
        <Text style={styles.row}>
          Supabase sync: {configured ? 'Connected' : 'Not configured (offline only)'}
        </Text>
        {!configured && (
          <Text style={styles.hint}>
            Add EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY to .env to enable cloud
            sync and enrichment. Capture keeps working fully offline either way.
          </Text>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Sync status (all events)</Text>
        <Text style={styles.row}>Total contacts: {totalContacts}</Text>
        <Text style={styles.row}>Synced: {counts.synced}</Text>
        <Text style={styles.row}>Pending: {counts.pending}</Text>
        <Text style={styles.row}>Syncing: {counts.syncing}</Text>
        <Text style={styles.row}>Failed: {counts.failed}</Text>
        {counts.failed > 0 && (
          <TouchableOpacity
            style={styles.retryButton}
            onPress={handleRetryAll}
            disabled={retrying}
          >
            <Text style={styles.retryButtonText}>
              {retrying ? 'Retrying...' : 'Retry all failed syncs'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>About</Text>
        <Text style={styles.row}>
          Wingman v{Constants.expoConfig?.version ?? '1.0.0'}
        </Text>
      </View>

      <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
        <Text style={styles.backButtonText}>Back</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#fff' },
  title: { fontSize: 28, fontWeight: '800', marginBottom: 20 },
  section: {
    marginBottom: 24,
    backgroundColor: '#f7f7f7',
    borderRadius: 12,
    padding: 16,
  },
  sectionTitle: { fontWeight: '700', fontSize: 15, marginBottom: 10, color: '#333' },
  row: { fontSize: 15, color: '#333', marginBottom: 4 },
  hint: { fontSize: 13, color: '#888', marginTop: 6 },
  retryButton: {
    marginTop: 10,
    backgroundColor: '#111',
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
  },
  retryButtonText: { color: '#fff', fontWeight: '700' },
  backButton: { alignItems: 'center', marginTop: 8 },
  backButtonText: { color: '#1d4ed8', fontWeight: '600', fontSize: 16 },
});
