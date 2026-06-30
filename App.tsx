import { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActiveEventProvider } from './src/state/ActiveEventContext';
import OnboardingScreen, { ONBOARDING_SEEN_KEY } from './src/screens/OnboardingScreen';
import EventSelectScreen from './src/screens/EventSelectScreen';
import CaptureScreen from './src/screens/CaptureScreen';
import EventReviewScreen from './src/screens/EventReviewScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { startSyncWorker } from './src/sync/syncWorker';

const Stack = createNativeStackNavigator();

export default function App() {
  const [initialRoute, setInitialRoute] = useState<'Onboarding' | 'EventSelect' | null>(null);

  useEffect(() => {
    // Background sync only — never gates or delays capture (§2, §8).
    const stop = startSyncWorker();
    return stop;
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(ONBOARDING_SEEN_KEY).then((seen) => {
      setInitialRoute(seen ? 'EventSelect' : 'Onboarding');
    });
  }, []);

  if (!initialRoute) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <ActiveEventProvider>
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }} initialRouteName={initialRoute}>
            <Stack.Screen name="Onboarding" component={OnboardingScreen} />
            <Stack.Screen name="EventSelect" component={EventSelectScreen} />
            <Stack.Screen name="Capture" component={CaptureScreen} />
            <Stack.Screen name="EventReview" component={EventReviewScreen} />
            <Stack.Screen name="Settings" component={SettingsScreen} />
          </Stack.Navigator>
        </NavigationContainer>
        <StatusBar style="auto" />
      </ActiveEventProvider>
    </SafeAreaProvider>
  );
}
