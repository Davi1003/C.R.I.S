// Supabase de mentira, em memória, com as mesmas regras do schema.sql. Só para os testes: nada sai do navegador.
(() => {
  const DB = { fichas: [], homebrew: [], campanhas: [], membros: [], rolagens: [], entregas: [], versoes: [], versoes_campanha: [] };
  let seq = 1,
    uid = 'ana';
  const copia = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const canais = [];
  window.__db = DB;
  window.__rede = true; // false = sem internet
  window.__fotos = []; // Storage: { name: 'pasta/arquivo.jpg', created_at, metadata }
  window.__pedidos = [];
  let sessao = true; // false = a sessão terminou: o banco responde como a quem não entrou
  const quem = (u) => ({ id: u, email: u + '@teste.invalid' }),
    ouvintes = [];
  window.__auth = (ev, s) => ouvintes.forEach((f) => f(ev, s));
  window.__como = (u) => {
    uid = u;
    sessao = true;
    U = quem(u);
  };
  window.__fimSessao = () => {
    sessao = false;
    __auth('SIGNED_OUT', null);
  };
  // como o gatilho marca_hora: a hora é do banco e muda a cada gravação
  const hora = () => new Date(Date.now() + seq++).toISOString();
  const minha = (id) => sessao && DB.campanhas.find((c) => c.id == id && c.user_id == uid);
  const naMesa = (id) =>
    DB.campanhas.find((c) => c.id == id && (c.user_id == uid || DB.membros.some((m) => m.campanha_id == id && m.user_id == uid)));
  const mexe = (f) =>
    f && (f.user_id == uid || DB.membros.some((m) => m.ficha_id == f.id && minha(m.campanha_id)));
  // quem pode ler cada tabela (RLS)
  const le = {
    membros: (r) => r.user_id == uid || !!minha(r.campanha_id),
    entregas: (r) => DB.fichas.some((f) => f.id == r.ficha_id && f.user_id == uid) || !!minha(r.campanha_id),
    rolagens: () => false,
  };
  const ve = (t, r) => sessao && (le[t] ? le[t](r) : r.user_id == uid);
  const avisa = (c) =>
    setTimeout(() => canais.filter((x) => x.nome == 'mesa:' + c && x.vivo).forEach((x) => x.f && x.f({})), 1);
  // guarda a versão anterior, no máximo uma por intervalo
  const guarda = (tb, col, velha, nova) => {
    if (JSON.stringify(velha.data) == JSON.stringify(nova.data)) return false;
    if (!DB[tb].some((v) => v[col] == nova.id && Date.now() - v.quando < (window.__intervalo ?? 600000)))
      DB[tb].push({ id: seq++, [col]: nova.id, user_id: nova.user_id, nome: velha.nome, data: copia(velha.data), em: velha.updated_at, quando: Date.now() });
    return true;
  };
  const mudouFicha = (velha, nova) => {
    nova.updated_at = hora();
    if (guarda('versoes', 'ficha_id', velha, nova)) DB.membros.filter((m) => m.ficha_id == nova.id).forEach((m) => avisa(m.campanha_id));
  };
  const mudouCampanha = (velha, nova) => {
    nova.updated_at = hora();
    guarda('versoes_campanha', 'campanha_id', velha, nova);
    avisa(nova.id);
  };
  const projeta = (r, sel) => {
    if (!sel || !sel.includes('->')) return copia(r);
    const o = {};
    sel.split(',').forEach((c) => {
      const m = c.match(/^(\w+):data->(\w+)$/);
      if (m) o[m[1]] = copia(r.data?.[m[2]]) ?? null;
      else o[c] = copia(r[c]);
    });
    return o;
  };
  function consulta(roda) {
    let sel, um, dados, ord, faixa;
    let op = 'select';
    const filtros = [];
    const b = {
      select: (s) => ((sel = s), b),
      insert: (p) => ((op = 'insert'), (dados = p), b),
      update: (p) => ((op = 'update'), (dados = p), b),
      delete: () => ((op = 'delete'), b),
      eq: (k, v) => (filtros.push([k, v]), b),
      order: (k, o) => ((ord = [k, o?.ascending !== false]), b),
      range: (a, z) => ((faixa = [a, z]), b),
      single: () => ((um = true), b),
      then: (ok, nao) =>
        new Promise((r) => setTimeout(r, window.__demora || 2))
          .then(() => {
            if (!window.__rede) return { data: null, error: { message: 'TypeError: Failed to fetch' } };
            let r;
            try {
              r = roda({ op, dados, m: (x) => filtros.every(([k, v]) => String(x[k]) === String(v)) });
            } catch (e) {
              return { data: null, error: { message: e.message } };
            }
            // a gravação chegou, mas a resposta se perdeu no caminho
            if (window.__semResposta && op == 'update') {
              window.__semResposta = false;
              return { data: null, error: { message: 'TypeError: Failed to fetch' } };
            }
            if (r && r.lista) return { data: copia(r.lista), error: null };
            if (!Array.isArray(r)) return { data: copia(r), error: null };
            if (ord) r = [...r].sort((x, y) => (x[ord[0]] < y[ord[0]] ? -1 : 1) * (ord[1] ? 1 : -1));
            if (faixa) r = r.slice(faixa[0], faixa[1] + 1);
            r = r.map((x) => projeta(x, sel));
            if (um) return r[0] ? { data: r[0], error: null } : { data: null, error: { message: 'no rows' } };
            return { data: r, error: null };
          })
          .then(ok, nao),
    };
    return b;
  }
  const from = (t) =>
    consulta(({ op, dados, m }) => {
      __pedidos.push(op + ' ' + t);
      const agora = hora();
      if (op == 'insert')
        return [].concat(dados).map((p) => {
          if (t == 'entregas' && !(minha(p.campanha_id) && DB.membros.some((x) => x.campanha_id == p.campanha_id && x.ficha_id == p.ficha_id)))
            throw Error('new row violates row-level security policy');
          if (!sessao) throw Error('new row violates row-level security policy');
          if (['membros', 'rolagens', 'versoes', 'versoes_campanha'].includes(t)) throw Error('permission denied for table ' + t);
          const r = { id: t == 'entregas' ? seq++ : 'id' + seq++, user_id: uid, convite: null, created_at: agora, updated_at: agora, ...copia(p) };
          DB[t].push(r);
          if (t == 'entregas') avisa(p.campanha_id);
          return r;
        });
      const rs = DB[t].filter((r) => ve(t, r) && m(r));
      if (op == 'update')
        rs.forEach((r) => {
          const velha = copia(r);
          Object.assign(r, copia(dados));
          if (t == 'fichas') mudouFicha(velha, r);
          if (t == 'campanhas') mudouCampanha(velha, r);
        });
      if (op == 'delete') {
        rs.forEach((r) => DB[t].splice(DB[t].indexOf(r), 1));
        if (t == 'fichas' || t == 'campanhas')
          DB.membros = DB.membros.filter((x) => !rs.some((r) => r.id == x.ficha_id || r.id == x.campanha_id));
        if (t == 'membros') rs.forEach((r) => avisa(r.campanha_id));
      }
      return rs;
    });
  const F = {
    entrar_campanha({ p_codigo, p_ficha }) {
      if (!DB.fichas.some((f) => f.id == p_ficha && f.user_id == uid)) throw Error('Essa ficha não é sua.');
      const c = DB.campanhas.find((x) => x.convite && x.convite == p_codigo.trim().toUpperCase());
      if (!c) throw Error('Código de convite inválido.');
      if (!DB.membros.some((m) => m.campanha_id == c.id && m.ficha_id == p_ficha))
        DB.membros.push({ campanha_id: c.id, ficha_id: p_ficha, user_id: uid, presenca: null });
      avisa(c.id);
      return c.nome;
    },
    fichas_da_campanha: ({ p_campanha }) =>
      minha(p_campanha)
        ? DB.membros.filter((m) => m.campanha_id == p_campanha).map((m) => DB.fichas.find((f) => f.id == m.ficha_id))
        : [],
    minhas_participacoes: () =>
      DB.membros
        .filter((m) => m.user_id == uid)
        .map((m) => {
          const c = DB.campanhas.find((x) => x.id == m.campanha_id);
          return { campanha_id: c.id, ficha_id: m.ficha_id, nome: c.nome, descricao: c.data.desc, capa: c.data.capa, ficha: DB.fichas.find((f) => f.id == m.ficha_id).nome, proxima: c.data.proxima, presenca: m.presenca };
        }),
    ajustar_ficha({ p_ficha, p_campo, p_delta }) {
      const f = DB.fichas.find((x) => x.id == p_ficha);
      if (!mexe(f)) throw Error('Sem permissão para mudar essa ficha.');
      const velha = copia(f),
        v = f.data[p_campo] || [];
      f.data[p_campo] = [(+v[0] || 0) + p_delta, +v[1] || 0];
      mudouFicha(velha, f);
      return { ...f.data[p_campo] };
    },
    condicao_ficha({ p_ficha, p_cond, p_on }) {
      const f = DB.fichas.find((x) => x.id == p_ficha);
      if (!mexe(f)) throw Error('Sem permissão para mudar essa ficha.');
      const velha = copia(f);
      f.data.cond = [...(f.data.cond || []).filter((x) => x != p_cond), ...(p_on ? [p_cond] : [])];
      mudouFicha(velha, f);
      return { lista: f.data.cond };
    },
    rolar_mesa({ p_campanha, p_ficha, p_texto, p_pedido, p_total }) {
      const c = DB.campanhas.find((x) => x.id == p_campanha),
        f = p_ficha && DB.fichas.find((x) => x.id == p_ficha && x.user_id == uid),
        q = p_ficha
          ? f && DB.membros.some((m) => m.campanha_id == p_campanha && m.ficha_id == p_ficha) && f.nome
          : c && c.user_id == uid && 'Mestre';
      if (!q) throw Error('Você não está nessa campanha.');
      if (p_pedido) {
        if (c.data.pedido?.id != p_pedido) throw Error('Esse teste já foi encerrado.');
        if (DB.rolagens.some((r) => r.pedido == p_pedido && r.ficha_id == p_ficha)) throw Error('Você já rolou esse teste.');
      }
      DB.rolagens.push({ campanha_id: p_campanha, user_id: uid, ficha_id: p_ficha, quem: q, texto: p_texto, pedido: p_pedido, total: p_total, em: new Date().toISOString() });
      const x = p_pedido && c.data.pedido.pista && +c.data.pedido.dt && p_total >= c.data.pedido.dt && (c.data.pistas || []).find((y) => y.id == c.data.pedido.pista);
      if (x && !(x.pub && !x.so)) {
        const velha = copia(c);
        Object.assign(x, { para: [...((x.pub && x.para) || []).filter((y) => y != p_ficha), p_ficha], pub: true, so: true });
        mudouCampanha(velha, c);
      }
      avisa(p_campanha);
      return null;
    },
    mesa({ p_campanha }) {
      const c = naMesa(p_campanha);
      if (!c) throw Error('Você não está nessa campanha.');
      const mestre = c.user_id == uid,
        k = (c.data.combates || []).find((x) => x.id == c.data.ativo),
        p = c.data.pedido,
        rs = p ? DB.rolagens.filter((r) => r.pedido == p.id) : [],
        meus = DB.membros.filter((m) => m.campanha_id == p_campanha && m.user_id == uid).map((m) => m.ficha_id),
        pista = (c.data.pistas || []).find((x) => x.pub && (!x.so || (x.para || []).some((y) => meus.includes(y)))),
        nome = (x) => (x.tipo != 'agente' && x.sec ? '???' : x.nome),
        px = c.data.proxima;
      return {
        nome: c.nome,
        rodada: k ? k.rodada : null,
        turno: k ? k.turno : null,
        ordem:
          k && k.part.length
            ? [...k.part]
                .sort((a, b) => (+b.ini || 0) - (+a.ini || 0))
                .map((x) => ({
                  id: x.id,
                  nome: nome(x),
                  agente: x.tipo == 'agente',
                  meu: x.tipo == 'agente' && DB.fichas.some((f) => f.id == x.ref && f.user_id == uid),
                  efeitos: x.tipo == 'agente' ? (k.ef || []).filter((e) => e.alvo == x.id).map((e) => ({ nome: e.nome, rest: e.rest, t: e.t })) : null,
                }))
            : null,
        pedido: p
          ? { id: p.id, per: p.per, dt: mestre || p.ver ? p.dt : null, feitos: rs.filter((r) => r.user_id == uid).map((r) => r.ficha_id), resultados: mestre ? rs.map((r) => ({ ficha: r.ficha_id, quem: r.quem, total: r.total })) : null }
          : null,
        pista: pista ? { id: pista.id, titulo: pista.titulo } : null,
        meus_efeitos: ((k && k.ef) || [])
          .filter((e) => meus.includes(e.de))
          .map((e) => ({ id: e.id, nome: e.nome, rest: e.rest, t: e.t, de: e.de, alvo: nome(k.part.find((x) => x.id == e.alvo) || {}) })),
        proxima: px
          ? {
              ...px,
              respostas: DB.membros
                .filter((m) => m.campanha_id == p_campanha)
                .map((m) => ({ nome: DB.fichas.find((f) => f.id == m.ficha_id).nome, r: m.presenca && m.presenca.quando == px.quando ? m.presenca.r : null, meu: m.user_id == uid })),
            }
          : null,
        rolagens: DB.rolagens.filter((r) => r.campanha_id == p_campanha).slice(-40).reverse().map(({ quem, texto, em }) => ({ quem, texto, em })),
      };
    },
    diario_mesa({ p_campanha }) {
      const c = naMesa(p_campanha);
      if (!c) throw Error('Você não está nessa campanha.');
      const meus = DB.membros.filter((m) => m.campanha_id == p_campanha && m.user_id == uid).map((m) => m.ficha_id);
      return {
        pistas: (c.data.pistas || [])
          .filter((x) => x.pub && (c.user_id == uid || !x.so || (x.para || []).some((y) => meus.includes(y))))
          .map(({ titulo, texto, img, so }) => ({ titulo, texto, img, so: !!so })),
        sessoes: (c.data.sessoes || []).filter((x) => x.pub).map(({ titulo, d, texto }) => ({ titulo, d, texto })),
      };
    },
    por_efeito({ p_campanha, p_ficha, p_nome, p_rodadas, p_tipo, p_alvo }) {
      const c = DB.campanhas.find((x) => x.id == p_campanha);
      if (!DB.membros.some((m) => m.campanha_id == p_campanha && m.ficha_id == p_ficha && m.user_id == uid)) throw Error('Você não está nessa campanha.');
      const k = (c.data.combates || []).find((x) => x.id == c.data.ativo),
        eu = k && k.part.find((p) => p.ref == p_ficha);
      if (!eu) throw Error('Seu agente não está num combate em andamento.');
      const velha = copia(c);
      (k.ef = k.ef || []).push({
        id: 'ef' + seq++,
        nome: p_nome,
        alvo: (k.part.find((p) => p.id == p_alvo) || eu).id,
        rest: p_rodadas,
        t: p_rodadas == null ? (p_tipo == 'sustentada' ? 'sus' : 'cena') : null,
        em: eu.id,
        de: p_ficha,
      });
      mudouCampanha(velha, c);
      return null;
    },
    tirar_efeito({ p_campanha, p_ficha, p_efeito }) {
      const c = DB.campanhas.find((x) => x.id == p_campanha),
        velha = copia(c),
        k = c.data.combates.find((x) => x.id == c.data.ativo);
      if (!DB.membros.some((m) => m.campanha_id == p_campanha && m.ficha_id == p_ficha && m.user_id == uid)) throw Error('Você não está nessa campanha.');
      k.ef = k.ef.filter((e) => !(e.id == p_efeito && e.de == p_ficha));
      mudouCampanha(velha, c);
      return null;
    },
    responder_presenca({ p_campanha, p_quando, p_resp }) {
      const L = DB.membros.filter((m) => m.campanha_id == p_campanha && m.user_id == uid);
      if (!L.length) throw Error('Você não está nessa campanha.');
      L.forEach((m) => (m.presenca = { quando: p_quando, r: p_resp }));
      avisa(p_campanha);
      return null;
    },
    apagar_minha_conta() {
      if (!window.__senhaAgora) throw Error('Confirme sua senha de novo.');
      for (const t in DB) DB[t] = DB[t].filter((r) => r.user_id != uid);
      return null;
    },
  };
  const auth = {
    getSession: async () => ({ data: { session: sessao ? { user: quem(uid), access_token: 'teste' } : null }, error: null }),
    onAuthStateChange: (f) => ouvintes.push(f),
    // a senha de todo mundo é "certa"; entrar com outro e-mail troca de conta
    signInWithPassword: async ({ email, password }) => {
      __pedidos.push('entrar ' + email);
      if (password != 'certa') return { data: {}, error: { message: 'Invalid login credentials' } };
      uid = email.split('@')[0];
      sessao = window.__senhaAgora = true;
      return { data: { user: quem(uid), session: {} }, error: null };
    },
    signUp: async () => ({ data: { user: quem(uid) }, error: null }),
    signOut: async () => {
      sessao = false;
      __auth('SIGNED_OUT', null);
      return { error: null };
    },
    resetPasswordForEmail: async (e) => (__pedidos.push('reset ' + e), { error: null }),
    verifyOtp: async (o) =>
      o.token_hash == 'vencido'
        ? { data: {}, error: { message: 'Email link is invalid or has expired' } }
        : { data: { user: { id: uid } }, error: null },
    updateUser: async (o) => (__pedidos.push('senha ' + o.password), { error: null }),
  };
  window.supabase = {
    createClient: () => ({
      from,
      auth,
      rpc: (n, a) =>
        consulta(() => {
          __pedidos.push('rpc ' + n);
          if (!sessao) throw Error('permission denied for function ' + n);
          const r = F[n](a || {});
          return r;
        }),
      storage: {
        from: () => ({
          upload: async (n) => (__fotos.push({ name: n, created_at: new Date().toISOString(), metadata: { size: 50000 } }), { data: {}, error: null }),
          list: async (p, { limit, offset }) => ({
            data: __fotos
              .filter((x) => sessao && x.name.startsWith(p + '/'))
              .slice(offset, offset + limit)
              .map((x) => ({ ...x, name: x.name.slice(p.length + 1) })),
            error: null,
          }),
          remove: async (L) => ((window.__fotos = __fotos.filter((x) => !L.includes(x.name))), { data: [], error: null }),
          getPublicUrl: (n) => ({ data: { publicUrl: 'https://fotos.invalid/' + n } }),
        }),
      },
      realtime: { setAuth() {} },
      channel(nome, cfg) {
        const c = { nome, cfg, on: (t, o, f) => ((c.f = f), c), subscribe: (s) => (canais.push(c), setTimeout(() => ((c.vivo = window.__tempoReal !== false), s(c.vivo ? 'SUBSCRIBED' : 'CHANNEL_ERROR')), 1), c) };
        return c;
      },
      removeChannel: (c) => canais.splice(canais.indexOf(c), 1),
    }),
  };
  window.__canais = canais;
})();
