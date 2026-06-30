import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActiveEventProvider } from './src/state/ActiveEventContext';
import EventSelectScreen from './src/screens/EventSelectScreen';
import CaptureScreen from './src/screens/CaptureScreen';
import EventReviewScreen from './src/screens/EventReviewScreen';
import { startSyncWorker } from './src/sync/syncWorker';

const Stack = createNativeStackNavigator();

export default function App() {
  useEffect(() => {
    // Background sync only — never gates or delays capture (§2, §8).
    const stop = startSyncWorker();
    return stop;
  }, []);

  return (
    <SafeAreaProvider>
      <ActiveEventProvider>
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="EventSelect" component={EventSelectScreen} />
            <Stack.Screen name="Capture" component={CaptureScreen} />
            <Stack.Screen name="EventReview" component={EventReviewScreen} />
          </Stack.Navigator>
        </NavigationContainer>
        <StatusBar style="auto" />
      </ActiveEventProvider>
    </SafeAreaProvider>
  );
}
