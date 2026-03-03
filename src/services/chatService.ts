import Constants from 'expo-constants';
import { z } from 'zod';
import { supabase } from './supabase';

const chatInputSchema = z.object({
  message: z.string().min(1),
  tripId: z.string().uuid().optional()
});

export interface ChatResponse {
  reply: string;
  intent: string;
  tools_used: string[];
}

export async function sendChat(message: string, tripId?: string): Promise<ChatResponse> {
  const parsed = chatInputSchema.parse({ message, tripId });
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  if (!token) {
    throw new Error('Missing auth token');
  }

  const functionUrl = Constants.expoConfig?.extra?.chatFunctionUrl as string;
  const response = await fetch(functionUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(parsed)
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Chat failed: ${errorText}`);
  }

  return response.json();
}
