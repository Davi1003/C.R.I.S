-- C.R.I.S. - banco de dados completo (Supabase)
-- Como usar: num projeto novo do Supabase, abra SQL Editor, cole este arquivo inteiro e rode uma vez.
-- Depois preencha o config.js com a URL do projeto e a chave pública (publishable).
-- Nunca use a chave service_role no site.

-- ============================================================ Tabelas
create table public.fichas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null default '',
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.homebrew (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tipo text not null check (tipo in ('ameaca', 'habilidade', 'ritual', 'item')),
  nome text not null default '',
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.campanhas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null default '',
  data jsonb not null default '{}',
  convite text unique check (convite ~ '^[A-Z2-9]{8}$'),
  created_at timestamptz not null default now()
);

-- Fichas que jogadores trouxeram para a campanha de outra pessoa
create table public.membros (
  campanha_id uuid not null references public.campanhas (id) on delete cascade,
  ficha_id uuid not null references public.fichas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (campanha_id, ficha_id)
);
create index on public.membros (ficha_id);
create index on public.membros (user_id);

-- Rolagens que a mesa toda vê (só as 100 últimas de cada campanha)
create table public.rolagens (
  id bigint generated always as identity primary key,
  campanha_id uuid not null references public.campanhas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  quem text not null,
  texto text not null,
  created_at timestamptz not null default now()
);
create index on public.rolagens (campanha_id, id desc);
create index on public.rolagens (user_id);

-- ============================================================ Permissões: cada conta só enxerga o que é dela
alter table public.fichas enable row level security;
alter table public.homebrew enable row level security;
alter table public.campanhas enable row level security;
alter table public.membros enable row level security;
alter table public.rolagens enable row level security;

revoke all on public.fichas, public.homebrew, public.campanhas, public.membros, public.rolagens from anon, authenticated;
grant select, insert, update, delete on public.fichas, public.homebrew, public.campanhas to authenticated;
grant select, delete on public.membros to authenticated;
-- rolagens: sem acesso direto, só pelas funções abaixo

create policy "fichas do dono" on public.fichas for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "homebrew do dono" on public.homebrew for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "campanhas do dono" on public.campanhas for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Entrar numa campanha só pela função entrar_campanha; sair (ou ser removido) é direto
create policy "membros: ler" on public.membros for select to authenticated
  using (user_id = (select auth.uid()) or exists (
    select 1 from public.campanhas c where c.id = campanha_id and c.user_id = (select auth.uid())));
create policy "membros: sair ou remover" on public.membros for delete to authenticated
  using (user_id = (select auth.uid()) or exists (
    select 1 from public.campanhas c where c.id = campanha_id and c.user_id = (select auth.uid())));

-- ============================================================ Funções
-- Rodam com permissão elevada (security definer); por isso cada uma confere quem está pedindo.

create function public.entrar_campanha(p_codigo text, p_ficha uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  if not exists (select 1 from public.fichas f where f.id = p_ficha and f.user_id = auth.uid()) then
    raise exception 'Essa ficha não é sua.';
  end if;
  select id, nome into c from public.campanhas where convite = upper(trim(p_codigo));
  if not found then raise exception 'Código de convite inválido.'; end if;
  if (select count(*) from public.membros m where m.campanha_id = c.id) >= 30 then
    raise exception 'A campanha já tem 30 fichas de jogadores.';
  end if;
  insert into public.membros (campanha_id, ficha_id, user_id) values (c.id, p_ficha, auth.uid()) on conflict do nothing;
  return c.nome;
end $$;

create function public.fichas_da_campanha(p_campanha uuid) returns table (id uuid, nome text, data jsonb)
language sql stable security definer set search_path = '' as $$
  select f.id, f.nome, f.data from public.membros m
  join public.campanhas c on c.id = m.campanha_id and c.user_id = auth.uid()
  join public.fichas f on f.id = m.ficha_id
  where m.campanha_id = p_campanha order by m.created_at
$$;

create function public.minhas_participacoes()
returns table (campanha_id uuid, ficha_id uuid, nome text, descricao text, capa text, ficha text)
language sql stable security definer set search_path = '' as $$
  select c.id, f.id, c.nome, c.data->>'desc', c.data->>'capa', f.nome from public.membros m
  join public.campanhas c on c.id = m.campanha_id
  join public.fichas f on f.id = m.ficha_id
  where m.user_id = auth.uid() order by m.created_at
$$;

-- Soma um valor ao PV, SAN ou PE atual: dono da ficha ou mestre de uma campanha em que ela entrou
create function public.ajustar_ficha(p_ficha uuid, p_campo text, p_delta int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if p_campo is null or p_campo not in ('pv', 'san', 'pe') then raise exception 'Campo inválido.'; end if;
  update public.fichas f set updated_at = now(), data = jsonb_set(f.data, array[p_campo], jsonb_build_array(
      (case when jsonb_typeof(f.data->p_campo->0) = 'number' then (f.data->p_campo->>0)::numeric else 0 end) + coalesce(p_delta, 0),
      case when jsonb_typeof(f.data->p_campo->1) = 'number' then (f.data->p_campo->>1)::numeric else 0 end))
  where f.id = p_ficha and (f.user_id = auth.uid() or exists (
    select 1 from public.membros m join public.campanhas c on c.id = m.campanha_id
    where m.ficha_id = f.id and c.user_id = auth.uid()))
  returning f.data->p_campo into r;
  if r is null then raise exception 'Sem permissão para mudar essa ficha.'; end if;
  return r;
end $$;

-- >>> mesa
-- Mostra uma rolagem à mesa: o mestre (sem ficha) ou um jogador com uma ficha dele que está na campanha
create function public.rolar_mesa(p_campanha uuid, p_ficha uuid, p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
declare q text;
begin
  if p_ficha is null then
    select 'Mestre' into q from public.campanhas c where c.id = p_campanha and c.user_id = auth.uid();
  else
    select f.nome into q from public.membros m join public.fichas f on f.id = m.ficha_id
    where m.campanha_id = p_campanha and m.ficha_id = p_ficha and f.user_id = auth.uid();
  end if;
  if q is null then raise exception 'Você não está nessa campanha.'; end if;
  if coalesce(trim(p_texto), '') = '' then raise exception 'Rolagem vazia.'; end if;
  insert into public.rolagens (campanha_id, user_id, quem, texto) values (p_campanha, auth.uid(), left(q, 80), left(trim(p_texto), 300));
  delete from public.rolagens r where r.campanha_id = p_campanha and r.id <= (
    select x.id from public.rolagens x where x.campanha_id = p_campanha order by x.id desc offset 100 limit 1);
end $$;

-- O que a mesa vê: rodada, ordem dos turnos e rolagens. Nunca devolve PV das ameaças nem anotações do mestre
create function public.mesa(p_campanha uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c record; cb jsonb; ordem jsonb;
begin
  select k.nome, k.data into c from public.campanhas k where k.id = p_campanha and (k.user_id = auth.uid()
    or exists (select 1 from public.membros m where m.campanha_id = k.id and m.user_id = auth.uid()));
  if not found then raise exception 'Você não está nessa campanha.'; end if;
  if jsonb_typeof(c.data->'combates') = 'array' and coalesce(c.data->>'ativo', '') <> '' then
    select x into cb from jsonb_array_elements(c.data->'combates') x where x->>'id' = c.data->>'ativo' limit 1;
  end if;
  if jsonb_typeof(cb->'part') = 'array' then
    select jsonb_agg(jsonb_build_object('nome', p->>'nome', 'agente', p->>'tipo' = 'agente',
        'meu', p->>'tipo' = 'agente' and exists (select 1 from public.fichas f where f.id::text = p->>'ref' and f.user_id = auth.uid()))
      order by case when jsonb_typeof(p->'ini') = 'number' then (p->>'ini')::numeric else 0 end desc, n)
    into ordem from jsonb_array_elements(cb->'part') with ordinality t(p, n);
  end if;
  return jsonb_build_object('nome', c.nome, 'rodada', cb->'rodada', 'turno', cb->'turno', 'ordem', ordem,
    'rolagens', coalesce((select jsonb_agg(jsonb_build_object('quem', r.quem, 'texto', r.texto, 'em', r.created_at) order by r.id desc)
      from (select * from public.rolagens z where z.campanha_id = p_campanha order by z.id desc limit 40) r), '[]'));
end $$;
-- <<< mesa

revoke execute on function public.entrar_campanha(text, uuid), public.fichas_da_campanha(uuid), public.minhas_participacoes(),
  public.ajustar_ficha(uuid, text, int), public.rolar_mesa(uuid, uuid, text), public.mesa(uuid) from public, anon;
grant execute on function public.entrar_campanha(text, uuid), public.fichas_da_campanha(uuid), public.minhas_participacoes(),
  public.ajustar_ficha(uuid, text, int), public.rolar_mesa(uuid, uuid, text), public.mesa(uuid) to authenticated;

-- ============================================================ Fotos (Storage)
-- Bucket público: quem tiver o link abre a foto. Cada conta só envia para a própria pasta.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 1048576, array['image/jpeg']);
create policy "fotos: enviar na propria pasta" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
