import {
  CardExtraction,
  ContactEnrichmentInput,
  ContextStructure,
  DraftMessage,
  isCardExtraction,
  isContextStructure,
  isDraftMessage,
} from './types.ts';

/**
 * One interface so the LLM provider can be swapped without touching the
 * enrichment function (§5, §13). Anthropic is the only implementation for v1.
 */
export interface LLMProvider {
  extractCard(imageBase64: string, mediaType: string): Promise<CardExtraction | null>;
  structureContext(input: ContactEnrichmentInput): Promise<ContextStructure | null>;
  draftFollowUp(
    input: ContactEnrichmentInput,
    context: ContextStructure
  ): Promise<DraftMessage | null>;
}

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-sonnet-4-6';

async function callClaude(
  apiKey: string,
  system: string,
  content: Array<Record<string, unknown>>
): Promise<string> {
  const res = await fetch(ANTHROPIC_API_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1024,
      system,
      messages: [{ role: 'user', content }],
    }),
  });

  if (!res.ok) {
    throw new Error(`Anthropic API error ${res.status}: ${await res.text()}`);
  }

  const json = await res.json();
  const text = json?.content?.[0]?.text;
  if (typeof text !== 'string') throw new Error('Unexpected Anthropic response shape');
  return text;
}

function extractJson(text: string): unknown {
  // Models sometimes wrap JSON in prose or code fences despite instructions; pull out
  // the first {...} block rather than failing the whole field set over formatting.
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('No JSON object found in model response');
  return JSON.parse(match[0]);
}

async function callClaudeForJson<T>(
  apiKey: string,
  system: string,
  content: Array<Record<string, unknown>>,
  validate: (v: unknown) => v is T
): Promise<T | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const text = await callClaude(apiKey, system, content);
      const parsed = extractJson(text);
      if (validate(parsed)) return parsed;
    } catch (e) {
      console.error(`callClaudeForJson attempt ${attempt} failed:`, e);
    }
  }
  return null; // caller treats as needs-review, never throws to fail the whole contact
}

const CARD_SYSTEM_PROMPT = `You read a single photo of a business card and extract contact
details. Return ONLY a JSON object with exactly these keys: name, company, title, email, phone.
Every value must be a string taken verbatim from the card, or null if that field is not visible
or not present. Do not guess, infer, or normalize values you cannot read directly from the image.
If the image is not a legible business card, return all fields as null.`;

const CONTEXT_SYSTEM_PROMPT = `You structure notes from a B2B networking conversation into JSON.
You will be given: a self-dictated voice memo transcript (the user talking to themselves, not a
conversation recording), extracted business-card fields, quick tags/text the user picked, the
event name, and whether the user was visiting or hosting. Return ONLY a JSON object with exactly
these keys:
- their_offering (string or null): what this person's company offers, only if stated
- help_area (string or null): what they said they need help with, only if stated
- my_objective (string or null): what the user said they wanted from this contact, only if stated
- topics (string array): topics actually discussed, can be empty
- what_stood_out (string or null): a specific notable detail from the memo, only if present
- suggested_next_action (string or null): a concrete next step grounded in what was said
- follow_up_priority (integer 1-5): 5 = clear hot lead, 1 = low priority, judged only from given context
- tags (string array): short labels, can reuse the user's quick tags
CRITICAL: never invent facts not present in the inputs. If something is unknown, use null or an
empty array. Hallucinated business context is worse than a missing field.`;

const DRAFT_SYSTEM_PROMPT = `You draft a short, professional follow-up message (email or
LinkedIn message) for a B2B contact met at an event. You will be given the structured context
for this contact. Return ONLY a JSON object with exactly these keys: draft_subject (string),
draft_message (string). Ground the message only in the given context — reference the actual
topics/objective/next action, do not invent shared history or commitments that weren't stated.
Keep it concise (3-6 sentences), warm but professional, with one clear next step.`;

export function createAnthropicProvider(apiKey: string): LLMProvider {
  return {
    async extractCard(imageBase64, mediaType) {
      return callClaudeForJson(
        apiKey,
        CARD_SYSTEM_PROMPT,
        [
          {
            type: 'image',
            source: { type: 'base64', media_type: mediaType, data: imageBase64 },
          },
          { type: 'text', text: 'Extract the card fields as instructed.' },
        ],
        isCardExtraction
      );
    },

    async structureContext(input) {
      const userText = JSON.stringify({
        transcript: input.transcript,
        card: input.card,
        quick_text: input.quickText,
        quick_tags: input.quickTags,
        event_name: input.eventName,
        role: input.role,
      });
      return callClaudeForJson(
        apiKey,
        CONTEXT_SYSTEM_PROMPT,
        [{ type: 'text', text: userText }],
        isContextStructure
      );
    },

    async draftFollowUp(input, context) {
      const userText = JSON.stringify({ ...context, event_name: input.eventName, role: input.role });
      return callClaudeForJson(
        apiKey,
        DRAFT_SYSTEM_PROMPT,
        [{ type: 'text', text: userText }],
        isDraftMessage
      );
    },
  };
}
