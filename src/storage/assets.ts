import * as FileSystem from 'expo-file-system/legacy';

const CARD_DIR = `${FileSystem.documentDirectory}cards/`;
const AUDIO_DIR = `${FileSystem.documentDirectory}audio/`;

async function ensureDir(dir: string): Promise<void> {
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
}

/** Copies a transient camera/recorder URI into permanent app storage so it survives app restarts. */
export async function persistCardPhoto(sourceUri: string, contactId: string): Promise<string> {
  await ensureDir(CARD_DIR);
  const dest = `${CARD_DIR}${contactId}.jpg`;
  await FileSystem.copyAsync({ from: sourceUri, to: dest });
  return dest;
}

export async function persistVoiceMemo(sourceUri: string, contactId: string): Promise<string> {
  await ensureDir(AUDIO_DIR);
  const dest = `${AUDIO_DIR}${contactId}.m4a`;
  await FileSystem.copyAsync({ from: sourceUri, to: dest });
  return dest;
}
