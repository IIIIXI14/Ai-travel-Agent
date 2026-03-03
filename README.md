# AI Travel Assistant (Expo + Supabase)

Production-oriented mobile app template for a cost-controlled AI travel assistant using free-tier infrastructure.

## Architecture (modular + scalable)

- `src/screens`: Mobile screen modules (Auth, Home, Trip Detail, Chat, Profile).
- `src/services`: Supabase and chat API clients.
- `src/store`: Zustand auth/session state.
- `supabase/migrations`: SQL schema + RLS + pgvector setup.
- `supabase/functions/chat`: JWT-validated AI proxy with intent routing, RAG, memory, and rate limiting.
- `supabase/functions/_shared`: reusable tool wrappers (OSRM route example).

## Environment

Create `.env` for Expo and Supabase deployment:

```bash
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_ANON_KEY
CHAT_FUNCTION_URL=https://YOUR_PROJECT.functions.supabase.co/chat
GEMINI_API_KEY=YOUR_GEMINI_FREE_TIER_KEY
```

## Supabase setup

1. Create a free-tier Supabase project.
2. Apply SQL schema:
   ```bash
   supabase db push
   ```
3. Set Edge Function secrets:
   ```bash
   supabase secrets set GEMINI_API_KEY=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...
   ```
4. Deploy function:
   ```bash
   supabase functions deploy chat
   ```

## Run app

```bash
npm install
npm run start
```

## Cost controls included

- Daily per-user hard limit: 20 AI calls/day.
- Deterministic handling for trip summary + itinerary before LLM fallback.
- Last-5-message memory + summary table for long history.
- Top-3 RAG retrieval only, with truncated document context.
- Max output tokens 500.

## JSON response contract (chat function)

```json
{
  "reply": "assistant content",
  "intent": "trip_summary",
  "tools_used": ["overpass"]
}
```

## Notes

- All external calls (Gemini, Overpass, OSRM) are proxied via Edge Functions.
- No API keys are present in mobile client code.
- RLS enforces user-level isolation.
