create extension if not exists vector;

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  created_at timestamptz not null default now()
);

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  destination text not null,
  start_date date not null,
  end_date date not null,
  budget numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.itinerary_days (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  day_number int not null,
  summary text not null,
  unique(trip_id, day_number)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  embedding vector(768),
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_summaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  summary text not null,
  from_message_created_at timestamptz not null,
  to_message_created_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_usage_daily (
  user_id uuid not null references public.users(id) on delete cascade,
  usage_date date not null default current_date,
  request_count int not null default 0,
  token_count int not null default 0,
  primary key(user_id, usage_date)
);

create or replace function public.match_documents(query_embedding vector(768), match_count int default 3)
returns table(id uuid, title text, content text, similarity float)
language sql
as $$
  select d.id, d.title, d.content, 1 - (d.embedding <=> query_embedding) as similarity
  from public.documents d
  where d.embedding is not null
  order by d.embedding <=> query_embedding
  limit match_count;
$$;

alter table public.users enable row level security;
alter table public.trips enable row level security;
alter table public.itinerary_days enable row level security;
alter table public.messages enable row level security;
alter table public.conversation_summaries enable row level security;
alter table public.ai_usage_daily enable row level security;
alter table public.documents enable row level security;

create policy "users_own_row" on public.users for all using (auth.uid() = id) with check (auth.uid() = id);
create policy "trips_own" on public.trips for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "itinerary_own" on public.itinerary_days for all using (
  exists (select 1 from public.trips t where t.id = itinerary_days.trip_id and t.user_id = auth.uid())
) with check (
  exists (select 1 from public.trips t where t.id = itinerary_days.trip_id and t.user_id = auth.uid())
);
create policy "messages_own" on public.messages for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "summaries_own" on public.conversation_summaries for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "usage_own" on public.ai_usage_daily for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "documents_read_authenticated" on public.documents for select to authenticated using (true);

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.users (id, name) values (new.id, coalesce(new.raw_user_meta_data->>'name',''));
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
