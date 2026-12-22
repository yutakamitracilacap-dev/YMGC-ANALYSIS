-- YMGC Learning: tabel sesi ujian untuk timer, autosave, dan pemulihan sesi.
-- Jalankan satu kali pada SQL Editor Supabase proyek YMGC Learning.
create extension if not exists pgcrypto;

create table if not exists public.sesi_ujian (
  id uuid primary key default gen_random_uuid(),
  peserta_id uuid not null references public.peserta(id) on delete cascade,
  ujian_id text not null references public.ujian(id) on delete restrict,
  mulai_at timestamptz not null,
  deadline_at timestamptz not null,
  status text not null default 'BERLANGSUNG'
    check (status in ('BERLANGSUNG', 'SELESAI', 'DIBATALKAN')),
  jumlah_soal integer not null check (jumlah_soal > 0),
  jawaban jsonb not null default '{}'::jsonb,
  soal_snapshot jsonb not null default '[]'::jsonb,
  kunci_snapshot jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sesi_ujian_deadline_valid check (deadline_at > mulai_at)
);

create index if not exists sesi_ujian_peserta_status_idx
  on public.sesi_ujian (peserta_id, status, mulai_at desc);

create index if not exists sesi_ujian_ujian_idx
  on public.sesi_ujian (ujian_id);

-- Semua akses tabel dilakukan oleh Worker menggunakan service role.
-- RLS aktif tanpa policy publik agar browser tidak dapat membaca/mengubah sesi.
alter table public.sesi_ujian enable row level security;


-- Kompatibilitas jika tabel sesi sudah pernah dibuat pada checkpoint awal.
alter table public.sesi_ujian
  add column if not exists soal_snapshot jsonb not null default '[]'::jsonb,
  add column if not exists kunci_snapshot jsonb not null default '[]'::jsonb;


-- Satu siswa hanya boleh memiliki satu sesi aktif pada satu waktu.
create unique index if not exists sesi_ujian_satu_aktif_per_peserta
  on public.sesi_ujian (peserta_id)
  where status = 'BERLANGSUNG';
