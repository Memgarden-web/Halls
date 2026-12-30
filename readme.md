# 360° Panoramic Collage Studio — Netlify & Supabase Setup

## 1. Supabase Setup
1. In your **Supabase Dashboard**, open **Storage** and create a **Public** bucket named `collage-media`.
2. Open **SQL Editor** and run:
```sql
create table rooms (
  id uuid default gen_random_uuid() primary key,
  title text default 'Untitled Sanctuary',
  scene_data jsonb not null,
  created_at timestamp with time zone default now()
);
alter table rooms enable row level security;
create policy "Public read/write rooms" on rooms for all using (true) with check (true);
```
3. Copy your **Project URL** and **anon public key** from **Project Settings -> API**.

## 2. Configure & Deploy to Netlify
1. Open `index.html` and paste your Supabase URL and Anon Key into lines 224–225:
   ```js
   const SUPABASE_URL = "https://YOUR_PROJECT_ID.supabase.co";
   const SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_KEY";
   ```
2. Drag and drop the folder containing `index.html` into **Netlify Drop** (or deploy via Git).
