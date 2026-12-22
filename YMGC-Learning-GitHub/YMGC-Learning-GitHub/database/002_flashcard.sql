-- Flashcard YMG Learning. Jalankan setelah skema dasar peserta/admin_akun tersedia.
create table if not exists public.flashcard (
  id text primary key,
  jenis text not null,
  bab smallint not null check (bab between 1 and 30),
  depan text not null,
  cara_baca text not null default '',
  romaji text not null default '',
  arti text not null default '',
  contoh text not null default '',
  arti_contoh text not null default '',
  catatan text not null default '',
  status text not null default 'AKTIF' check (status in ('AKTIF','NONAKTIF')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists flashcard_bab_status_idx on public.flashcard (bab, status, jenis);
alter table public.flashcard enable row level security;
-- Worker memakai service role; tidak ada policy akses langsung dari browser.
