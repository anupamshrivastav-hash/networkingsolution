import * as FileSystem from 'expo-file-system/legacy';
import { ensureSignedIn, getSupabase } from '../config/supabaseClient';
import { getContact } from '../db/contacts';
import { ContactRow } from '../db/types';
import { SyncProvider, SyncResult } from './types';

async function uploadAsset(
  bucket: 'card-photos' | 'voice-memos',
  ownerId: string,
  contactId: string,
  localPath: string,
  contentType: string,
  extension: string
): Promise<string> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase not configured');

  const info = await FileSystem.getInfoAsync(localPath);
  if (!info.exists) throw new Error(`Local asset missing: ${localPath}`);

  const response = await fetch(localPath);
  const blob = await response.blob();
  const destPath = `${ownerId}/${contactId}.${extension}`;

  // Deterministic dest path + upsert makes a re-uploaded-from-scratch retry safe (idempotent)
  // after a dropped connection, even though it isn't a byte-range resume.
  const { error } = await supabase.storage.from(bucket).upload(destPath, blob, {
    contentType,
    upsert: true,
  });
  if (error) throw new Error(error.message);

  return destPath;
}

/**
 * Implements §8/§9: upsert the contact row first, then upload assets, then
 * mark synced. Idempotent on contact.id so retries never duplicate rows;
 * Supabase upsert + deterministic storage paths give the same guarantee for
 * the asset uploads.
 */
export const supabaseSyncProvider: SyncProvider = {
  isAvailable() {
    return getSupabase() !== null;
  },

  async syncContact(contactId: string): Promise<SyncResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, error: 'Supabase not configured' };

    const ownerId = await ensureSignedIn();
    if (!ownerId) return { ok: false, error: 'Not signed in' };

    const contact: ContactRow | null = await getContact(contactId);
    if (!contact) return { ok: false, error: 'Local contact not found' };

    try {
      const { error: upsertError } = await supabase.from('contacts').upsert(
        {
          id: contact.id,
          owner_id: ownerId,
          event_id: contact.event_id,
          capture_mode: contact.capture_mode,
          device_created_at: contact.created_at,
          linkedin_url: contact.linkedin_url,
          quick_text: contact.quick_text,
          quick_tags: contact.quick_tags ? JSON.parse(contact.quick_tags) : null,
        },
        { onConflict: 'id' }
      );
      if (upsertError) throw new Error(upsertError.message);

      const updates: Record<string, string> = {};

      if (contact.card_photo_path) {
        const path = await uploadAsset(
          'card-photos',
          ownerId,
          contact.id,
          contact.card_photo_path,
          'image/jpeg',
          'jpg'
        );
        updates.card_photo_url = path;
      }

      if (contact.voice_memo_path) {
        const path = await uploadAsset(
          'voice-memos',
          ownerId,
          contact.id,
          contact.voice_memo_path,
          'audio/m4a',
          'm4a'
        );
        updates.voice_memo_url = path;
      }

      if (Object.keys(updates).length > 0) {
        const { error: assetUpdateError } = await supabase
          .from('contacts')
          .update(updates)
          .eq('id', contact.id);
        if (assetUpdateError) throw new Error(assetUpdateError.message);
      }

      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  },
};
