-- ============================================================
-- Oshi : la base de données des comptes et des amis (Supabase)
-- À coller UNE fois dans Supabase : menu « SQL Editor » → « New query » → « Run ».
-- ============================================================

-- 1. Les profils : un pseudo par compte (c'est avec lui qu'on ajoute ses amis)
create table public.profils (
  id uuid primary key references auth.users on delete cascade,
  pseudo text not null check (pseudo ~ '^[A-Za-z0-9_.-]{3,20}$'),
  cree_le timestamptz not null default now()
);
-- Deux comptes ne peuvent pas avoir le même pseudo (majuscules comprises)
create unique index profils_pseudo_unique on public.profils (lower(pseudo));

-- 2. Le journal de chaque compte (copie de celui du navigateur, pour le montrer à ses amis)
create table public.journaux (
  id uuid primary key references public.profils on delete cascade,
  donnees jsonb not null default '{}'::jsonb check (pg_column_size(donnees) < 2000000),
  maj timestamptz not null default now()
);

-- 3. Les amitiés : une demande, puis l'acceptation par l'autre personne
create table public.amities (
  demandeur uuid not null references public.profils on delete cascade,
  destinataire uuid not null references public.profils on delete cascade,
  acceptee boolean not null default false,
  cree_le timestamptz not null default now(),
  primary key (demandeur, destinataire),
  check (demandeur <> destinataire)
);

-- Vrai si deux comptes sont amis (demande acceptée, dans un sens ou dans l'autre)
create function public.sont_amis(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.amities
    where acceptee and ((demandeur = a and destinataire = b) or (demandeur = b and destinataire = a))
  );
$$;

-- 4. Les règles de sécurité : chacun ne peut lire et modifier que ce qui le concerne
alter table public.profils enable row level security;
alter table public.journaux enable row level security;
alter table public.amities enable row level security;

-- Les visiteurs non connectés n'ont accès à rien
revoke all on public.profils, public.journaux, public.amities from anon;

-- Profils : tout compte connecté peut lire les pseudos (pour trouver ses amis),
-- mais chacun ne crée et ne modifie que le sien
create policy "lire les pseudos" on public.profils for select to authenticated using (true);
create policy "créer son profil" on public.profils for insert to authenticated with check (id = auth.uid());
create policy "modifier son profil" on public.profils for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Journaux : on lit le sien et celui de ses amis ; on n'écrit que le sien
create policy "lire son journal et ceux de ses amis" on public.journaux for select to authenticated
  using (id = auth.uid() or public.sont_amis(id, auth.uid()));
create policy "créer son journal" on public.journaux for insert to authenticated with check (id = auth.uid());
create policy "modifier son journal" on public.journaux for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy "supprimer son journal" on public.journaux for delete to authenticated using (id = auth.uid());

-- Amitiés : on voit celles qui nous concernent ; on envoie des demandes en son nom ;
-- seul le destinataire peut accepter ; chacun des deux peut supprimer l'amitié
create policy "voir ses amitiés" on public.amities for select to authenticated
  using (auth.uid() in (demandeur, destinataire));
create policy "envoyer une demande" on public.amities for insert to authenticated
  with check (demandeur = auth.uid() and not acceptee);
create policy "accepter une demande" on public.amities for update to authenticated
  using (destinataire = auth.uid()) with check (destinataire = auth.uid());
create policy "supprimer une amitié" on public.amities for delete to authenticated
  using (auth.uid() in (demandeur, destinataire));
-- Accepter = changer seulement la case « acceptee » (impossible de modifier qui est concerné)
revoke update on public.amities from authenticated;
grant update (acceptee) on public.amities to authenticated;

-- 5. Supprimer son compte et toutes ses données (droit prévu par le RGPD)
create function public.supprimer_mon_compte() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;
revoke execute on function public.supprimer_mon_compte() from public, anon;
grant execute on function public.supprimer_mon_compte() to authenticated;
