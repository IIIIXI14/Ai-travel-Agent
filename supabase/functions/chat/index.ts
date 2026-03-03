import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.3';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY')!;
const GEMINI_MODEL = 'gemini-1.5-flash';

const MAX_DAILY_CALLS = 20;
const MAX_OUTPUT_TOKENS = 500;

const corsHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

type Intent = 'trip_summary' | 'itinerary_query' | 'nearby_places' | 'budget_help' | 'general_travel' | 'booking_status';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const jwt = authHeader.replace('Bearer ', '');
    if (!jwt) throw new Error('Missing JWT');

    const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      global: { headers: { Authorization: `Bearer ${jwt}` } }
    });

    const { data: authData, error: authError } = await client.auth.getUser(jwt);
    if (authError || !authData.user) throw new Error('Unauthorized');
    const userId = authData.user.id;

    await enforceRateLimit(client, userId);

    const { message, tripId } = await req.json();
    if (!message || typeof message !== 'string') throw new Error('Invalid message');

    await client.from('messages').insert({ user_id: userId, role: 'user', content: message });

    const intent = await classifyIntent(message);
    const deterministic = await tryDeterministic(client, intent, userId, tripId);

    let toolPayload: Record<string, unknown> | null = null;
    if (!deterministic && intent === 'nearby_places') {
      toolPayload = await getNearbyPlaces(message);
    }

    const ragContext = await buildRagContext(client, message);
    const memoryContext = await getMemoryContext(client, userId);

    const reply = deterministic ?? await generateReply({
      message,
      intent,
      ragContext,
      memoryContext,
      toolPayload
    });

    await client.from('messages').insert({ user_id: userId, role: 'assistant', content: reply });
    await updateUsage(client, userId, reply.length);

    return new Response(JSON.stringify({ reply, intent, tools_used: toolPayload ? ['overpass'] : [] }), {
      status: 200,
      headers: corsHeaders
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: (error as Error).message }), { status: 400, headers: corsHeaders });
  }
});

async function enforceRateLimit(client: ReturnType<typeof createClient>, userId: string) {
  const { data } = await client.from('ai_usage_daily').select('*').eq('user_id', userId).eq('usage_date', new Date().toISOString().slice(0, 10)).maybeSingle();
  if (data && data.request_count >= MAX_DAILY_CALLS) {
    throw new Error('Daily AI quota reached (20 requests)');
  }
}

async function updateUsage(client: ReturnType<typeof createClient>, userId: string, tokenEstimate: number) {
  const usageDate = new Date().toISOString().slice(0, 10);
  const { data } = await client.from('ai_usage_daily').select('*').eq('user_id', userId).eq('usage_date', usageDate).maybeSingle();

  if (!data) {
    await client.from('ai_usage_daily').insert({ user_id: userId, usage_date: usageDate, request_count: 1, token_count: tokenEstimate });
  } else {
    await client.from('ai_usage_daily').update({ request_count: data.request_count + 1, token_count: data.token_count + tokenEstimate }).eq('user_id', userId).eq('usage_date', usageDate);
  }
}

async function classifyIntent(message: string): Promise<Intent> {
  const lower = message.toLowerCase();
  if (lower.includes('budget') || lower.includes('cost')) return 'budget_help';
  if (lower.includes('near') || lower.includes('around me')) return 'nearby_places';
  if (lower.includes('day') || lower.includes('itinerary')) return 'itinerary_query';
  if (lower.includes('book') || lower.includes('reservation')) return 'booking_status';
  if (lower.includes('trip') || lower.includes('summary')) return 'trip_summary';
  return 'general_travel';
}

async function tryDeterministic(client: ReturnType<typeof createClient>, intent: Intent, userId: string, tripId?: string): Promise<string | null> {
  if (intent === 'trip_summary' && tripId) {
    const { data: trip } = await client.from('trips').select('*').eq('id', tripId).eq('user_id', userId).maybeSingle();
    if (trip) return `Trip: ${trip.title} to ${trip.destination} from ${trip.start_date} to ${trip.end_date}. Budget: $${trip.budget}.`;
  }

  if (intent === 'itinerary_query' && tripId) {
    const { data: days } = await client.from('itinerary_days').select('day_number,summary').eq('trip_id', tripId).order('day_number', { ascending: true });
    if (days?.length) return days.map((d) => `Day ${d.day_number}: ${d.summary}`).join('\n');
  }

  return null;
}

async function getMemoryContext(client: ReturnType<typeof createClient>, userId: string): Promise<string> {
  const { data: lastMessages } = await client.from('messages').select('content,role,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(10);
  if (!lastMessages?.length) return '';

  if (lastMessages.length > 5) {
    const older = lastMessages.slice(5);
    const summary = older.map((m) => `${m.role}: ${m.content}`).join(' | ').slice(0, 800);
    const from = older[older.length - 1].created_at;
    const to = older[0].created_at;
    await client.from('conversation_summaries').insert({ user_id: userId, summary, from_message_created_at: from, to_message_created_at: to });
    return `Conversation summary: ${summary}`;
  }

  return lastMessages.slice(0, 5).reverse().map((m) => `${m.role}: ${m.content}`).join('\n');
}

async function embedText(text: string): Promise<number[]> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${GEMINI_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: { parts: [{ text }] } })
  });
  const data = await response.json();
  return data.embedding.values;
}

async function buildRagContext(client: ReturnType<typeof createClient>, message: string): Promise<string> {
  const embedding = await embedText(message);
  const vectorLiteral = `[${embedding.join(',')}]`;
  const { data } = await client.rpc('match_documents', { query_embedding: vectorLiteral, match_count: 3 });
  if (!data?.length) return '';

  return data.map((d: { title: string; content: string }) => `${d.title}: ${d.content.slice(0, 1200)}`).join('\n\n');
}

async function getNearbyPlaces(query: string) {
  const overpass = `[out:json][timeout:25];node["tourism"](around:2500,48.8566,2.3522);out 10;`;
  const response = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: overpass
  });
  const data = await response.json();
  const places = (data.elements ?? []).map((e: any) => ({
    id: e.id,
    name: e.tags?.name ?? 'Unnamed',
    lat: e.lat,
    lon: e.lon,
    category: e.tags?.tourism ?? 'unknown'
  }));
  return { source: 'overpass', query, places };
}

async function generateReply(input: {
  message: string;
  intent: Intent;
  ragContext: string;
  memoryContext: string;
  toolPayload: Record<string, unknown> | null;
}): Promise<string> {
  const system = [
    'You are a travel assistant.',
    'Prefer deterministic and concise outputs.',
    'Return practical steps, estimated cost awareness, and safety tips only when relevant.'
  ].join(' ');

  const prompt = JSON.stringify({
    intent: input.intent,
    memory: input.memoryContext,
    rag: input.ragContext,
    tools: input.toolPayload,
    user: input.message
  });

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        temperature: 0.2,
        responseMimeType: 'application/json'
      }
    })
  });

  const data = await response.json();
  const output = data.candidates?.[0]?.content?.parts?.[0]?.text;
  return output || '{"message":"I could not process that right now."}';
}
