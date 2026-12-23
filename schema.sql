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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Fichas que jogadores trouxeram para a campanha de outra pessoa
create table public.membros (
  campanha_id uuid not null references public.campanhas (id) on delete cascade,
  ficha_id uuid not null references public.fichas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  presenca jsonb, -- resposta para a próxima sessão
  primary key (campanha_id, ficha_id)
);
create index on public.membros (ficha_id);
create index on public.membros (user_id);

-- Rolagens que a mesa toda vê (só as 100 últimas de cada campanha)
create table public.rolagens (
  id bigint generated always as identity primary key,
  campanha_id uuid not null references public.campanhas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  ficha_id uuid references public.fichas (id) on delete set null,
  quem text not null,
  texto text not null,
  pedido text, -- teste pedido pelo mestre
  total int,
  created_at timestamptz not null default now()
);
create index on public.rolagens (campanha_id, id desc);
create index on public.rolagens (user_id);
create index on public.rolagens (ficha_id);
create unique index on public.rolagens (campanha_id, pedido, ficha_id) where pedido is not null;

-- Versões anteriores das fichas (gravadas pelo gatilho guarda_versao; até 20 por ficha)
create table public.versoes (
  id bigint generated always as identity primary key,
  ficha_id uuid not null references public.fichas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  nome text not null,
  data jsonb not null,
  em timestamptz not null,
  guardada_em timestamptz not null default now()
);
create index on public.versoes (ficha_id, id desc);
create index on public.versoes (user_id);

-- O mesmo para as campanhas (gatilho guarda_versao_campanha)
create table public.versoes_campanha (
  id bigint generated always as identity primary key,
  campanha_id uuid not null references public.campanhas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  nome text not null,
  data jsonb not null,
  em timestamptz not null,
  guardada_em timestamptz not null default now()
);
create index on public.versoes_campanha (campanha_id, id desc);
create index on public.versoes_campanha (user_id);

-- Itens que o mestre entregou e o jogador ainda não pegou
create table public.entregas (
  id bigint generated always as identity primary key,
  campanha_id uuid not null references public.campanhas (id) on delete cascade,
  ficha_id uuid not null references public.fichas (id) on delete cascade,
  item jsonb not null check (jsonb_typeof(item) = 'object' and octet_length(item::text) < 60000),
  created_at timestamptz not null default now()
);
create index on public.entregas (ficha_id);
create index on public.entregas (campanha_id);

-- ============================================================ Permissões: cada conta só enxerga o que é dela
alter table public.fichas enable row level security;
alter table public.homebrew enable row level security;
alter table public.campanhas enable row level security;
alter table public.membros enable row level security;
alter table public.rolagens enable row level security;
alter table public.versoes enable row level security;
alter table public.versoes_campanha enable row level security;
alter table public.entregas enable row level security;

revoke all on public.fichas, public.homebrew, public.campanhas, public.membros, public.rolagens, public.versoes, public.versoes_campanha, public.entregas from anon, authenticated;
grant select, insert, update, delete on public.fichas, public.homebrew, public.campanhas to authenticated;
grant select, delete on public.membros to authenticated;
grant select on public.versoes, public.versoes_campanha to authenticated;
grant select, insert, delete on public.entregas to authenticated;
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

create policy "versoes: ler" on public.versoes for select to authenticated using (user_id = (select auth.uid()));
create policy "versoes_campanha: ler" on public.versoes_campanha for select to authenticated using (user_id = (select auth.uid()));
create policy "entregas: mestre entrega" on public.entregas for insert to authenticated with check (
  exists (select 1 from public.campanhas c where c.id = campanha_id and c.user_id = (select auth.uid()))
  and exists (select 1 from public.membros m where m.campanha_id = entregas.campanha_id and m.ficha_id = entregas.ficha_id));
create policy "entregas: ler" on public.entregas for select to authenticated using (
  exists (select 1 from public.fichas f where f.id = ficha_id and f.user_id = (select auth.uid()))
  or exists (select 1 from public.campanhas c where c.id = campanha_id and c.user_id = (select auth.uid())));
create policy "entregas: pegar ou cancelar" on public.entregas for delete to authenticated using (
  exists (select 1 from public.fichas f where f.id = ficha_id and f.user_id = (select auth.uid()))
  or exists (select 1 from public.campanhas c where c.id = campanha_id and c.user_id = (select auth.uid())));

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
 RETURNS TABLE(campanha_id uuid, ficha_id uuid, nome text, descricao text, capa text, ficha text, proxima jsonb, presenca jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select c.id, f.id, c.nome, c.data->>'desc', c.data->>'capa', f.nome, c.data->'proxima', m.presenca from public.membros m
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

-- Liga ou desliga uma condição: dono da ficha ou mestre de uma campanha em que ela entrou
create function public.condicao_ficha(p_ficha uuid, p_cond text, p_on boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare r jsonb;
begin
  if p_cond is null or length(p_cond) not between 1 and 40 or p_on is null then raise exception 'Condição inválida.'; end if;
  update public.fichas f set updated_at = now(), data = jsonb_set(f.data, '{cond}',
      ((case when jsonb_typeof(f.data->'cond') = 'array' then f.data->'cond' else '[]' end) - p_cond)
      || (case when p_on then jsonb_build_array(p_cond) else '[]' end))
  where f.id = p_ficha and (f.user_id = auth.uid() or exists (
    select 1 from public.membros m join public.campanhas c on c.id = m.campanha_id
    where m.ficha_id = f.id and c.user_id = auth.uid()))
  returning f.data->'cond' into r;
  if r is null then raise exception 'Sem permissão para mudar essa ficha.'; end if;
  return r;
end $$;

-- Mostra uma rolagem à mesa: o mestre (sem ficha) ou um jogador com uma ficha dele que está na campanha.
-- Se o teste pedido estiver ligado a uma pista, quem passa na DT recebe a pista
create function public.rolar_mesa(p_campanha uuid, p_ficha uuid, p_texto text, p_pedido text DEFAULT NULL::text, p_total integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare q text; d jsonb; i int; pi jsonb;
begin
  if p_ficha is null then
    select 'Mestre' into q from public.campanhas c where c.id = p_campanha and c.user_id = auth.uid();
  else
    select f.nome into q from public.membros m join public.fichas f on f.id = m.ficha_id
    where m.campanha_id = p_campanha and m.ficha_id = p_ficha and f.user_id = auth.uid();
  end if;
  if q is null then raise exception 'Você não está nessa campanha.'; end if;
  if coalesce(trim(p_texto), '') = '' then raise exception 'Rolagem vazia.'; end if;
  if p_pedido is not null then
    select c.data into d from public.campanhas c where c.id = p_campanha for update;
    if p_ficha is null or p_total is null or d->'pedido'->>'id' is distinct from p_pedido then raise exception 'Esse teste já foi encerrado.'; end if;
    if exists (select 1 from public.rolagens r where r.campanha_id = p_campanha and r.pedido = p_pedido and r.ficha_id = p_ficha) then
      raise exception 'Você já rolou esse teste.';
    end if;
  end if;
  insert into public.rolagens (campanha_id, user_id, ficha_id, quem, texto, pedido, total)
  values (p_campanha, auth.uid(), p_ficha, left(q, 80), left(trim(p_texto), 300), p_pedido, case when p_pedido is not null then p_total end);
  delete from public.rolagens r where r.campanha_id = p_campanha and r.id <= (
    select x.id from public.rolagens x where x.campanha_id = p_campanha order by x.id desc offset 100 limit 1);
  -- quem passa no teste ligado a uma pista recebe a pista
  if p_pedido is not null and d->'pedido'->>'pista' is not null and jsonb_typeof(d->'pedido'->'dt') = 'number'
    and p_total >= (d->'pedido'->>'dt')::numeric and jsonb_typeof(d->'pistas') = 'array' then
    select x.n - 1, x.c into i, pi from jsonb_array_elements(d->'pistas') with ordinality x(c, n) where x.c->>'id' = d->'pedido'->>'pista' limit 1;
    if pi is not null and not (pi->'pub' = 'true' and coalesce(pi->'so', 'false') <> 'true') then
      update public.campanhas set data = jsonb_set(d, array['pistas', i::text], pi || jsonb_build_object('pub', true, 'so', true, 'para',
        ((case when jsonb_typeof(pi->'para') = 'array' and pi->'pub' = 'true' then pi->'para' else '[]' end) - p_ficha::text) || jsonb_build_array(p_ficha))) where id = p_campanha;
    end if;
  end if;
end $$;

-- O que a mesa vê: turnos, teste pedido e rolagens. Nunca devolve PV das ameaças, nomes ocultos nem anotações
create function public.mesa(p_campanha uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare c record; cb jsonb; efs jsonb; ordem jsonb; ped jsonb; pista jsonb; meus text[]; prox jsonb;
begin
  select k.nome, k.data, k.user_id = auth.uid() as mestre into c from public.campanhas k where k.id = p_campanha and (k.user_id = auth.uid()
    or exists (select 1 from public.membros m where m.campanha_id = k.id and m.user_id = auth.uid()));
  if not found then raise exception 'Você não está nessa campanha.'; end if;
  select coalesce(array_agg(m.ficha_id::text), '{}') into meus from public.membros m where m.campanha_id = p_campanha and m.user_id = auth.uid();
  if jsonb_typeof(c.data->'combates') = 'array' and coalesce(c.data->>'ativo', '') <> '' then
    select x into cb from jsonb_array_elements(c.data->'combates') x where x->>'id' = c.data->>'ativo' limit 1;
  end if;
  efs := case when jsonb_typeof(cb->'ef') = 'array' then cb->'ef' else '[]' end;
  if jsonb_typeof(cb->'part') = 'array' then
    select jsonb_agg(jsonb_build_object(
        'id', p->>'id',
        'nome', case when p->>'tipo' <> 'agente' and p->'sec' = 'true' then '???' else p->>'nome' end,
        'agente', p->>'tipo' = 'agente',
        'meu', p->>'tipo' = 'agente' and exists (select 1 from public.fichas f where f.id::text = p->>'ref' and f.user_id = auth.uid()),
        'efeitos', case when p->>'tipo' = 'agente' then (
          select jsonb_agg(jsonb_build_object('nome', e->>'nome', 'rest', e->'rest', 't', e->>'t')) from jsonb_array_elements(efs) e where e->>'alvo' = p->>'id') end)
      order by case when jsonb_typeof(p->'ini') = 'number' then (p->>'ini')::numeric else 0 end desc, n)
    into ordem from jsonb_array_elements(cb->'part') with ordinality t(p, n);
  end if;
  if c.data->'pedido'->>'id' is not null then
    ped := jsonb_build_object('id', c.data->'pedido'->>'id', 'per', c.data->'pedido'->>'per',
      'dt', case when c.mestre or c.data->'pedido'->'ver' = 'true' then c.data->'pedido'->'dt' end,
      'feitos', coalesce((select jsonb_agg(r.ficha_id) from public.rolagens r where r.campanha_id = p_campanha
        and r.pedido = c.data->'pedido'->>'id' and r.user_id = auth.uid()), '[]'),
      'resultados', case when c.mestre then coalesce((select jsonb_agg(jsonb_build_object('ficha', r.ficha_id, 'quem', r.quem, 'total', r.total) order by r.id)
        from public.rolagens r where r.campanha_id = p_campanha and r.pedido = c.data->'pedido'->>'id'), '[]') end);
  end if;
  if jsonb_typeof(c.data->'pistas') = 'array' then
    select jsonb_build_object('id', x->>'id', 'titulo', x->>'titulo') into pista
    from jsonb_array_elements(c.data->'pistas') with ordinality t(x, n)
    where x->'pub' = 'true' and (coalesce(x->'so', 'false') <> 'true' or (jsonb_typeof(x->'para') = 'array' and x->'para' ?| meus)) order by n limit 1;
  end if;
  if c.data->'proxima'->>'quando' is not null then
    prox := jsonb_build_object('quando', c.data->'proxima'->>'quando', 'obs', c.data->'proxima'->>'obs',
      'respostas', coalesce((select jsonb_agg(jsonb_build_object('nome', f.nome, 'r', case when m.presenca->>'quando' = c.data->'proxima'->>'quando' then m.presenca->>'r' end,
        'meu', m.user_id = auth.uid()) order by m.created_at) from public.membros m join public.fichas f on f.id = m.ficha_id where m.campanha_id = p_campanha), '[]'));
  end if;
  return jsonb_build_object('nome', c.nome, 'rodada', cb->'rodada', 'turno', cb->'turno', 'ordem', ordem, 'pedido', ped, 'pista', pista, 'proxima', prox,
    'meus_efeitos', coalesce((select jsonb_agg(jsonb_build_object('id', e->>'id', 'nome', e->>'nome', 'rest', e->'rest', 't', e->>'t', 'de', e->>'de',
      'alvo', (select case when p->>'tipo' <> 'agente' and p->'sec' = 'true' then '???' else p->>'nome' end from jsonb_array_elements(cb->'part') p where p->>'id' = e->>'alvo' limit 1)))
      from jsonb_array_elements(efs) e where e->>'de' = any (meus)), '[]'),
    'rolagens', coalesce((select jsonb_agg(jsonb_build_object('quem', r.quem, 'texto', r.texto, 'em', r.created_at) order by r.id desc)
      from (select * from public.rolagens z where z.campanha_id = p_campanha order by z.id desc limit 40) r), '[]'));
end $$;

-- Pistas e sessões que o mestre liberou para os jogadores
create function public.diario_mesa(p_campanha uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare d jsonb; mestre boolean; meus text[];
begin
  select k.data, k.user_id = auth.uid() into d, mestre from public.campanhas k where k.id = p_campanha and (k.user_id = auth.uid()
    or exists (select 1 from public.membros m where m.campanha_id = k.id and m.user_id = auth.uid()));
  if not found then raise exception 'Você não está nessa campanha.'; end if;
  select coalesce(array_agg(m.ficha_id::text), '{}') into meus from public.membros m where m.campanha_id = p_campanha and m.user_id = auth.uid();
  return jsonb_build_object(
    'pistas', coalesce((select jsonb_agg(jsonb_build_object('titulo', x->>'titulo', 'texto', x->>'texto', 'img', x->>'img', 'so', coalesce(x->'so', 'false') = 'true') order by n)
      from jsonb_array_elements(case when jsonb_typeof(d->'pistas') = 'array' then d->'pistas' else '[]' end) with ordinality t(x, n)
      where x->'pub' = 'true' and (mestre or coalesce(x->'so', 'false') <> 'true' or (jsonb_typeof(x->'para') = 'array' and x->'para' ?| meus))), '[]'),
    'sessoes', coalesce((select jsonb_agg(jsonb_build_object('titulo', x->>'titulo', 'd', x->>'d', 'texto', x->>'texto') order by n)
      from jsonb_array_elements(case when jsonb_typeof(d->'sessoes') = 'array' then d->'sessoes' else '[]' end) with ordinality t(x, n) where x->'pub' = 'true'), '[]'));
end $$;

-- Ritual que vira efeito no combate em andamento: só quem está nele, com até 10 efeitos por ficha
create function public.por_efeito(p_campanha uuid, p_ficha uuid, p_nome text, p_rodadas integer DEFAULT NULL::integer, p_tipo text DEFAULT NULL::text, p_alvo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare d jsonb; i int; cb jsonb; pt jsonb; ef jsonb; eu text; alvo text;
begin
  if coalesce(trim(p_nome), '') = '' or (p_rodadas is not null and p_rodadas not between 1 and 999) then raise exception 'Efeito inválido.'; end if;
  if not exists (select 1 from public.membros m join public.fichas f on f.id = m.ficha_id
    where m.campanha_id = p_campanha and m.ficha_id = p_ficha and f.user_id = auth.uid()) then raise exception 'Você não está nessa campanha.'; end if;
  select k.data into d from public.campanhas k where k.id = p_campanha for update;
  if jsonb_typeof(d->'combates') = 'array' and coalesce(d->>'ativo', '') <> '' then
    select x.n - 1, x.c into i, cb from jsonb_array_elements(d->'combates') with ordinality x(c, n) where x.c->>'id' = d->>'ativo' limit 1;
  end if;
  pt := case when jsonb_typeof(cb->'part') = 'array' then cb->'part' else '[]' end;
  select p->>'id' into eu from jsonb_array_elements(pt) p where p->>'ref' = p_ficha::text limit 1;
  if eu is null then raise exception 'Seu agente não está num combate em andamento.'; end if;
  select p->>'id' into alvo from jsonb_array_elements(pt) p where p->>'id' = p_alvo limit 1;
  ef := case when jsonb_typeof(cb->'ef') = 'array' then cb->'ef' else '[]' end;
  if (select count(*) from jsonb_array_elements(ef) e where e->>'de' = p_ficha::text) >= 10 then raise exception 'Você já tem 10 efeitos ativos. Encerre algum antes.'; end if;
  update public.campanhas set data = jsonb_set(d, array['combates', i::text, 'ef'], ef || jsonb_build_array(jsonb_build_object(
    'id', gen_random_uuid(), 'nome', left(trim(p_nome), 40), 'alvo', coalesce(alvo, eu), 'rest', p_rodadas,
    't', case when p_rodadas is null then case when p_tipo = 'sustentada' then 'sus' else 'cena' end end, 'em', eu, 'de', p_ficha))) where id = p_campanha;
end $$;

create function public.tirar_efeito(p_campanha uuid, p_ficha uuid, p_efeito text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare d jsonb; i int; ef jsonb;
begin
  if not exists (select 1 from public.membros m join public.fichas f on f.id = m.ficha_id
    where m.campanha_id = p_campanha and m.ficha_id = p_ficha and f.user_id = auth.uid()) then raise exception 'Você não está nessa campanha.'; end if;
  select k.data into d from public.campanhas k where k.id = p_campanha for update;
  if jsonb_typeof(d->'combates') <> 'array' then return; end if;
  select x.n - 1, x.c->'ef' into i, ef from jsonb_array_elements(d->'combates') with ordinality x(c, n) where x.c->>'id' = d->>'ativo' limit 1;
  if jsonb_typeof(ef) = 'array' and exists (select 1 from jsonb_array_elements(ef) e where e->>'id' = p_efeito and e->>'de' = p_ficha::text) then
    update public.campanhas set data = jsonb_set(d, array['combates', i::text, 'ef'],
      coalesce((select jsonb_agg(e order by n) from jsonb_array_elements(ef) with ordinality z(e, n) where not (e->>'id' = p_efeito and e->>'de' = p_ficha::text)), '[]')) where id = p_campanha;
  end if;
end $$;

-- Resposta do jogador para a próxima sessão
create function public.responder_presenca(p_campanha uuid, p_quando text, p_resp text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  if p_resp is null or p_resp not in ('sim', 'nao', 'talvez') or length(coalesce(p_quando, '')) not between 1 and 40 then raise exception 'Resposta inválida.'; end if;
  update public.membros m set presenca = jsonb_build_object('quando', p_quando, 'r', p_resp) where m.campanha_id = p_campanha and m.user_id = auth.uid();
  if not found then raise exception 'Você não está nessa campanha.'; end if;
end $$;

-- Apaga a conta de quem pede e tudo que é dela. Exige ter digitado a senha há menos de 10 minutos.
-- As fotos saem antes, pelo app: o Storage não deixa apagar por SQL
create function public.apagar_minha_conta()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  if auth.uid() is null or coalesce((select max((a->>'timestamp')::bigint) from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]')) a where a->>'method' = 'password'), 0)
    < extract(epoch from now()) - 600 then raise exception 'Confirme sua senha de novo.'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ============================================================ Gatilhos
-- A hora de cada gravação é sempre a do banco. O app só grava se ela não mudou desde que leu: é assim que
-- dois aparelhos não se apagam
create function public.marca_hora()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $$
begin new.updated_at := clock_timestamp(); return new; end $$;
create trigger marca_hora before update on public.fichas for each row execute function public.marca_hora();
create trigger marca_hora before update on public.campanhas for each row execute function public.marca_hora();

-- Guarda como a ficha estava antes de mudar, no máximo uma vez a cada 10 minutos
create function public.guarda_versao()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  if old.data is distinct from new.data and not exists (
    select 1 from public.versoes v where v.ficha_id = old.id and v.guardada_em > now() - interval '10 minutes') then
    insert into public.versoes (ficha_id, user_id, nome, data, em) values (old.id, old.user_id, old.nome, old.data, old.updated_at);
    delete from public.versoes v where v.ficha_id = old.id and v.id <= (
      select x.id from public.versoes x where x.ficha_id = old.id order by x.id desc offset 20 limit 1);
  end if;
  return null;
end $$;
create trigger guarda_versao after update on public.fichas for each row execute function public.guarda_versao();

create function public.guarda_versao_campanha()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  if old.data is distinct from new.data and not exists (
    select 1 from public.versoes_campanha v where v.campanha_id = old.id and v.guardada_em > now() - interval '10 minutes') then
    insert into public.versoes_campanha (campanha_id, user_id, nome, data, em) values (old.id, old.user_id, old.nome, old.data, old.updated_at);
    delete from public.versoes_campanha v where v.campanha_id = old.id and v.id <= (
      select x.id from public.versoes_campanha x where x.campanha_id = old.id order by x.id desc offset 20 limit 1);
  end if;
  return null;
end $$;
create trigger guarda_versao after update on public.campanhas for each row execute function public.guarda_versao_campanha();

-- Tempo real: avisa quem está na mesa que algo mudou. O aviso não leva dado nenhum
create function public.avisa_mesa()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare c uuid;
begin
  if tg_table_name = 'fichas' then
    for c in select m.campanha_id from public.membros m where m.ficha_id = new.id loop
      perform realtime.send('{}'::jsonb, 'mudou', 'mesa:' || c, true);
    end loop;
  elsif tg_table_name = 'campanhas' then
    perform realtime.send('{}'::jsonb, 'mudou', 'mesa:' || new.id, true);
  elsif tg_op = 'DELETE' then
    perform realtime.send('{}'::jsonb, 'mudou', 'mesa:' || old.campanha_id, true);
  else
    perform realtime.send('{}'::jsonb, 'mudou', 'mesa:' || new.campanha_id, true);
  end if;
  return null;
end $$;
create trigger avisa_mesa after update on public.fichas for each row execute function public.avisa_mesa();
create trigger avisa_mesa after update on public.campanhas for each row execute function public.avisa_mesa();
create trigger avisa_mesa after insert or update or delete on public.membros for each row execute function public.avisa_mesa();
create trigger avisa_mesa after insert on public.rolagens for each row execute function public.avisa_mesa();
create trigger avisa_mesa after insert on public.entregas for each row execute function public.avisa_mesa();
create policy "mesa: ouvir" on realtime.messages for select to authenticated using (
  extension = 'broadcast' and (
    exists (select 1 from public.campanhas c where 'mesa:' || c.id = (select realtime.topic()) and c.user_id = (select auth.uid()))
    or exists (select 1 from public.membros m where 'mesa:' || m.campanha_id = (select realtime.topic()) and m.user_id = (select auth.uid()))));

-- ============================================================ Quem pode chamar
revoke execute on function public.entrar_campanha(text, uuid), public.fichas_da_campanha(uuid), public.minhas_participacoes(),
  public.ajustar_ficha(uuid, text, int), public.condicao_ficha(uuid, text, boolean),
  public.rolar_mesa(uuid, uuid, text, text, int), public.mesa(uuid), public.diario_mesa(uuid),
  public.por_efeito(uuid, uuid, text, int, text, text), public.tirar_efeito(uuid, uuid, text),
  public.responder_presenca(uuid, text, text), public.apagar_minha_conta(),
  public.marca_hora(), public.guarda_versao(), public.guarda_versao_campanha(), public.avisa_mesa() from public, anon, authenticated;
grant execute on function public.entrar_campanha(text, uuid), public.fichas_da_campanha(uuid), public.minhas_participacoes(),
  public.ajustar_ficha(uuid, text, int), public.condicao_ficha(uuid, text, boolean),
  public.rolar_mesa(uuid, uuid, text, text, int), public.mesa(uuid), public.diario_mesa(uuid),
  public.por_efeito(uuid, uuid, text, int, text, text), public.tirar_efeito(uuid, uuid, text),
  public.responder_presenca(uuid, text, text), public.apagar_minha_conta() to authenticated;

-- ============================================================ Fotos (Storage)
-- Bucket público: quem tiver o link abre a foto. Cada conta só envia, lista e apaga na própria pasta.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 1048576, array['image/jpeg']);
create policy "fotos: enviar na propria pasta" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fotos: ver as proprias" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fotos: apagar as proprias" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
