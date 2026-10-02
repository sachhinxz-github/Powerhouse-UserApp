import { api } from './api';

/**
 * AI chat goes through the PowerHouse backend, which holds the OmniRoute key
 * and forwards to the gateway.
 *
 * It must NOT call OmniRoute directly from the app: `localhost` is the phone on
 * a real device, and any EXPO_PUBLIC_* key is inlined into the shipped JS
 * bundle where every user can read it. See backend/server.js -> POST /ai/chat.
 */

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionResponse {
  id: string;
  choices: {
    message: ChatMessage;
    finish_reason: string;
  }[];
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

/**
 * Send a chat completion request. The backend routes it through OmniRoute,
 * which picks the cheapest/best available provider.
 *
 * @param messages - Array of chat messages
 * @param model    - Model name (default: 'auto' lets OmniRoute pick)
 */
export async function chatCompletion(
  messages: ChatMessage[],
  model = 'auto',
): Promise<ChatCompletionResponse> {
  const { data } = await api.post<ChatCompletionResponse>(
    '/ai/chat',
    { model, messages },
    { timeout: 30000 }, // AI responses can take longer than the default
  );
  return data;
}
