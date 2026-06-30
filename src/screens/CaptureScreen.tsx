import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import { Audio } from 'expo-av';
import {
  createContact,
  getSyncStatusCounts,
  resetFailedContactsToPending,
  SyncStatusCounts,
} from '../db/contacts';
import { countContactsForEvent } from '../db/events';
import { resetAllFailedSyncJobs } from '../db/syncQueue';
import { persistCardPhoto, persistVoiceMemo } from '../storage/assets';
import { useActiveEvent } from '../state/ActiveEventContext';
import { drainSyncQueue } from '../sync/syncWorker';
import * as Crypto from 'expo-crypto';

const VISITOR_QUICK_TAGS = ['hot lead', 'partner', 'vendor', 'follow up next week'];
const HOST_QUICK_TAGS = ['interested', 'just browsing', 'send pricing', 'book demo', 'investor'];

type ScanMode = 'qr' | 'photo' | null;

export default function CaptureScreen({ navigation }: any) {
  const { activeEvent } = useActiveEvent();
  const isHost = activeEvent?.role === 'host';
  const quickTags = isHost ? HOST_QUICK_TAGS : VISITOR_QUICK_TAGS;
  const [permission, requestPermission] = useCameraPermissions();
  const [scanMode, setScanMode] = useState<ScanMode>(null);
  const cameraRef = useRef<CameraView>(null);

  const [linkedinUrl, setLinkedinUrl] = useState<string | null>(null);
  const [manualLinkedin, setManualLinkedin] = useState('');
  const [cardPhotoUri, setCardPhotoUri] = useState<string | null>(null);
  const [voiceMemoUri, setVoiceMemoUri] = useState<string | null>(null);
  const [quickText, setQuickText] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [todayCount, setTodayCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [syncCounts, setSyncCounts] = useState<SyncStatusCounts>({
    pending: 0,
    syncing: 0,
    failed: 0,
    synced: 0,
  });
  const [retrying, setRetrying] = useState(false);

  const refreshCount = useCallback(async () => {
    if (!activeEvent) return;
    setTodayCount(await countContactsForEvent(activeEvent.id));
    setSyncCounts(await getSyncStatusCounts(activeEvent.id));
  }, [activeEvent]);

  useFocusEffect(
    useCallback(() => {
      if (!activeEvent) {
        navigation.replace('EventSelect');
        return;
      }
      refreshCount();
      const interval = setInterval(refreshCount, 5000);
      return () => clearInterval(interval);
    }, [activeEvent, navigation, refreshCount])
  );

  const handleRetrySync = async () => {
    if (!activeEvent) return;
    setRetrying(true);
    try {
      await resetAllFailedSyncJobs();
      await resetFailedContactsToPending(activeEvent.id);
      await drainSyncQueue();
      await refreshCount();
    } finally {
      setRetrying(false);
    }
  };

  if (!activeEvent) {
    return null;
  }

  const resetForm = () => {
    setLinkedinUrl(null);
    setManualLinkedin('');
    setCardPhotoUri(null);
    setVoiceMemoUri(null);
    setQuickText('');
    setSelectedTags([]);
  };

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (scanMode !== 'qr') return;
    setLinkedinUrl(result.data);
    setScanMode(null);
  };

  const handleTakePhoto = async () => {
    if (!cameraRef.current) return;
    const photo = await cameraRef.current.takePictureAsync({ quality: 0.6 });
    if (photo) setCardPhotoUri(photo.uri);
    setScanMode(null);
  };

  const openCamera = async (mode: ScanMode) => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        Alert.alert('Camera permission needed', 'Enable camera access to scan or snap.');
        return;
      }
    }
    setScanMode(mode);
  };

  const startRecording = async () => {
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Microphone permission needed', 'Enable mic access to record a memo.');
        return;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const { recording: rec } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      setRecording(rec);
      setIsRecording(true);
    } catch (e) {
      Alert.alert('Recording failed', String(e));
    }
  };

  const stopRecording = async () => {
    if (!recording) return;
    setIsRecording(false);
    try {
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      if (uri) setVoiceMemoUri(uri);
    } finally {
      setRecording(null);
    }
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSave = async () => {
    const finalLinkedin = linkedinUrl ?? (manualLinkedin.trim() || null);
    const hasAnything =
      finalLinkedin || cardPhotoUri || voiceMemoUri || quickText.trim() || selectedTags.length;
    if (!hasAnything) {
      Alert.alert('Nothing captured', 'Add at least one detail before saving.');
      return;
    }
    setSaving(true);
    try {
      const contactId = Crypto.randomUUID();
      const cardPhotoPath = cardPhotoUri ? await persistCardPhoto(cardPhotoUri, contactId) : null;
      const voiceMemoPath = voiceMemoUri ? await persistVoiceMemo(voiceMemoUri, contactId) : null;

      await createContact({
        eventId: activeEvent.id,
        captureMode: activeEvent.role,
        linkedinUrl: finalLinkedin,
        cardPhotoPath,
        voiceMemoPath,
        quickText: quickText.trim() || null,
        quickTags: selectedTags.length ? selectedTags : null,
      });

      resetForm();
      await refreshCount();
    } catch (e) {
      Alert.alert('Save failed', String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eventName}>{activeEvent.name}</Text>
            <Text style={styles.eventRole}>{activeEvent.role === 'host' ? 'Hosting' : 'Visiting'}</Text>
          </View>
          <View style={styles.counterBadge}>
            <Text style={styles.counterText}>{todayCount}</Text>
            <Text style={styles.counterLabel}>captured</Text>
          </View>
        </View>

        {(syncCounts.pending > 0 || syncCounts.syncing > 0 || syncCounts.failed > 0) && (
          <View style={styles.syncRow}>
            <Text style={styles.syncText}>
              {syncCounts.synced} synced
              {syncCounts.pending + syncCounts.syncing > 0
                ? ` · ${syncCounts.pending + syncCounts.syncing} pending`
                : ''}
              {syncCounts.failed > 0 ? ` · ${syncCounts.failed} failed` : ''}
            </Text>
            {syncCounts.failed > 0 && (
              <TouchableOpacity onPress={handleRetrySync} disabled={retrying}>
                <Text style={styles.retryText}>{retrying ? 'Retrying...' : 'Retry sync'}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        <Section title="LinkedIn">
          {linkedinUrl ? (
            <Chip text={linkedinUrl} onClear={() => setLinkedinUrl(null)} />
          ) : (
            <>
              <TouchableOpacity style={styles.actionButton} onPress={() => openCamera('qr')}>
                <Text style={styles.actionButtonText}>Scan their LinkedIn QR</Text>
              </TouchableOpacity>
              <TextInput
                style={styles.input}
                placeholder="...or type name / URL"
                value={manualLinkedin}
                onChangeText={setManualLinkedin}
              />
            </>
          )}
        </Section>

        <Section title="Business card">
          {cardPhotoUri ? (
            <View style={styles.photoPreviewRow}>
              <Image source={{ uri: cardPhotoUri }} style={styles.photoPreview} />
              <TouchableOpacity onPress={() => setCardPhotoUri(null)}>
                <Text style={styles.clearText}>Remove</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.actionButton} onPress={() => openCamera('photo')}>
              <Text style={styles.actionButtonText}>Snap card photo</Text>
            </TouchableOpacity>
          )}
        </Section>

        <Section title="Voice memo (to yourself)">
          {voiceMemoUri ? (
            <Chip text="Voice memo recorded" onClear={() => setVoiceMemoUri(null)} />
          ) : (
            <TouchableOpacity
              style={[styles.actionButton, isRecording && styles.actionButtonRecording]}
              onPressIn={startRecording}
              onPressOut={stopRecording}
            >
              <Text style={styles.actionButtonText}>
                {isRecording ? 'Recording... release to stop' : 'Hold to record'}
              </Text>
            </TouchableOpacity>
          )}
        </Section>

        <Section title={isHost ? 'Quick tags (rapid capture)' : 'Quick tags (no-voice fallback)'}>
          <View style={styles.tagRow}>
            {quickTags.map((tag) => (
              <TouchableOpacity
                key={tag}
                style={[styles.tagChip, selectedTags.includes(tag) && styles.tagChipActive]}
                onPress={() => toggleTag(tag)}
              >
                <Text
                  style={[
                    styles.tagChipText,
                    selectedTags.includes(tag) && styles.tagChipTextActive,
                  ]}
                >
                  {tag}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            style={styles.input}
            placeholder="A few words (optional)"
            value={quickText}
            onChangeText={setQuickText}
          />
        </Section>

        <TouchableOpacity
          style={[styles.saveButton, saving && styles.saveButtonDisabled]}
          onPress={handleSave}
          disabled={saving}
        >
          <Text style={styles.saveButtonText}>{saving ? 'Saving...' : 'Save & next'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.switchEventButton}
          onPress={() => navigation.navigate('EventReview')}
        >
          <Text style={styles.switchEventText}>Review this event's contacts</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.switchEventButton}
          onPress={() => navigation.navigate('EventSelect')}
        >
          <Text style={styles.switchEventText}>Switch event</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={scanMode !== null} animationType="slide">
        <SafeAreaView style={styles.cameraModal}>
          {permission?.granted && (
            <CameraView
              ref={cameraRef}
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={scanMode === 'qr' ? { barcodeTypes: ['qr'] } : undefined}
              onBarcodeScanned={scanMode === 'qr' ? handleBarcodeScanned : undefined}
            />
          )}
          <View style={styles.cameraControls}>
            {scanMode === 'photo' && (
              <TouchableOpacity style={styles.shutterButton} onPress={handleTakePhoto} />
            )}
            <TouchableOpacity style={styles.cancelButton} onPress={() => setScanMode(null)}>
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Chip({ text, onClear }: { text: string; onClear: () => void }) {
  return (
    <View style={styles.filledChip}>
      <Text style={styles.filledChipText} numberOfLines={1}>
        {text}
      </Text>
      <TouchableOpacity onPress={onClear}>
        <Text style={styles.clearText}>Clear</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  scroll: { padding: 20, paddingBottom: 40 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  eventName: { fontSize: 22, fontWeight: '800' },
  eventRole: { color: '#666' },
  counterBadge: { alignItems: 'center', backgroundColor: '#111', borderRadius: 12, padding: 10, minWidth: 64 },
  counterText: { color: '#fff', fontSize: 20, fontWeight: '800' },
  counterLabel: { color: '#ccc', fontSize: 11 },
  syncRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 2,
  },
  syncText: { color: '#777', fontSize: 13 },
  retryText: { color: '#b91c1c', fontWeight: '700', fontSize: 13 },
  section: { marginBottom: 20 },
  sectionTitle: { fontWeight: '700', fontSize: 15, marginBottom: 8, color: '#333' },
  actionButton: {
    backgroundColor: '#eef2ff',
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
    marginBottom: 8,
  },
  actionButtonRecording: { backgroundColor: '#fee2e2' },
  actionButtonText: { color: '#1d4ed8', fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
  },
  filledChip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#f0fdf4',
    borderRadius: 10,
    padding: 12,
  },
  filledChipText: { flex: 1, marginRight: 8, color: '#166534', fontWeight: '600' },
  clearText: { color: '#b91c1c', fontWeight: '600' },
  photoPreviewRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  photoPreview: { width: 80, height: 60, borderRadius: 8 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  tagChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#f0f0f0',
  },
  tagChipActive: { backgroundColor: '#1d4ed8' },
  tagChipText: { color: '#333', fontWeight: '600' },
  tagChipTextActive: { color: '#fff' },
  saveButton: {
    backgroundColor: '#111',
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
    marginTop: 8,
  },
  saveButtonDisabled: { opacity: 0.6 },
  saveButtonText: { color: '#fff', fontWeight: '800', fontSize: 17 },
  switchEventButton: { alignItems: 'center', marginTop: 16 },
  switchEventText: { color: '#1d4ed8', fontWeight: '600' },
  cameraModal: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1 },
  cameraControls: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 24,
    padding: 24,
  },
  shutterButton: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: '#fff',
    borderWidth: 4,
    borderColor: '#ccc',
  },
  cancelButton: { padding: 12 },
  cancelButtonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
