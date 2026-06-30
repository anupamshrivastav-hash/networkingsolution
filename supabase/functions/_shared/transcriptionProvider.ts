/** One interface so the speech-to-text vendor is swappable without touching the function (§5, §13). */
export interface TranscriptionProvider {
  transcribe(audioBytes: Uint8Array, mimeType: string): Promise<string | null>;
}

const OPENAI_TRANSCRIPTION_URL = 'https://api.openai.com/v1/audio/transcriptions';

export function createOpenAIWhisperProvider(apiKey: string): TranscriptionProvider {
  return {
    async transcribe(audioBytes, mimeType) {
      const form = new FormData();
      const ext = mimeType.includes('m4a') ? 'm4a' : 'audio';
      form.append('file', new Blob([audioBytes], { type: mimeType }), `memo.${ext}`);
      form.append('model', 'whisper-1');

      const res = await fetch(OPENAI_TRANSCRIPTION_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });

      if (!res.ok) {
        console.error('Transcription failed', res.status, await res.text());
        return null;
      }

      const json = await res.json();
      return typeof json.text === 'string' ? json.text : null;
    },
  };
}
