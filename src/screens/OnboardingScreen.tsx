import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const ONBOARDING_SEEN_KEY = 'wingman.onboarding.seen';

const STEPS = [
  {
    title: 'Capture instantly, offline',
    body:
      'Scan a LinkedIn QR, snap a business card, or hold to record a quick voice memo to ' +
      'yourself. No network needed — everything saves to your device immediately.',
  },
  {
    title: 'One bundled record per person',
    body:
      'Every contact you capture is saved as a single record, never scattered files. ' +
      'Add quick tags if you skip the voice memo.',
  },
  {
    title: 'Intelligence happens later',
    body:
      'When you are back on wifi, captures sync in the background and get enriched ' +
      'automatically. Open "Review" to see drafted follow-ups and approve or edit them.',
  },
];

export default function OnboardingScreen({ navigation }: any) {
  const handleDone = async () => {
    await AsyncStorage.setItem(ONBOARDING_SEEN_KEY, '1');
    navigation.replace('EventSelect');
  };

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.appName}>Wingman</Text>
      <View style={styles.steps}>
        {STEPS.map((step) => (
          <View key={step.title} style={styles.step}>
            <Text style={styles.stepTitle}>{step.title}</Text>
            <Text style={styles.stepBody}>{step.body}</Text>
          </View>
        ))}
      </View>
      <TouchableOpacity style={styles.button} onPress={handleDone}>
        <Text style={styles.buttonText}>Get started</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, backgroundColor: '#fff', justifyContent: 'space-between' },
  appName: { fontSize: 34, fontWeight: '800', marginTop: 12 },
  steps: { gap: 28, marginTop: 24 },
  step: {},
  stepTitle: { fontSize: 19, fontWeight: '700', marginBottom: 6 },
  stepBody: { fontSize: 15, color: '#555', lineHeight: 21 },
  button: {
    backgroundColor: '#111',
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
    marginBottom: 12,
  },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 17 },
});
