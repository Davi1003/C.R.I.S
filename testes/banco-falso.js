// Supabase de mentira, em memória, com as mesmas regras do schema.sql. Só para os testes: nada sai do navegador.
(() => {
  const DB = { fichas: [], homebrew: [], campanhas: [], membros: [], rolagens: [], entregas: [], versoes: [] };
  let seq = 1,
    uid = 'ana';
  const copia = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const canais = [];
  window.__db = DB;
  window.__rede = true; // false = sem internet
  window.__fotos = [];
  window.__pedidos = [];
  window.__como = (u) => {
    uid = u;
    U = { id: u };
  };
  const minha = (id) => DB.campanhas.find((c) => c.id == id && c.user_id == uid);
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
  const ve = (t, r) => (le[t] ? le[t](r) : r.user_id == uid);
  const avisa = (c) =>
    setTimeout(() => canais.filter((x) => x.nome == 'mesa:' + c && x.vivo).forEach((x) => x.f && x.f({})), 1);
  const mudouFicha = (velha, nova) => {
    if (JSON.stringify(velha.data) == JSON.stringify(nova.data)) return;
    if (!DB.versoes.some((v) => v.ficha_id == nova.id && Date.now() - v.quando < (window.__intervalo ?? 600000)))
      DB.versoes.push({ id: seq++, ficha_id: nova.id, user_id: nova.user_id, nome: velha.nome, data: copia(velha.data), em: velha.updated_at, quando: Date.now() });
    DB.membros.filter((m) => m.ficha_id == nova.id).forEach((m) => avisa(m.campanha_id));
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
    let sel, um, dados, ord;
    let op = 'select';
    const filtros = [];
    const b = {
      select: (s) => ((sel = s), b),
      insert: (p) => ((op = 'insert'), (dados = p), b),
      update: (p) => ((op = 'update'), (dados = p), b),
      delete: () => ((op = 'delete'), b),
      eq: (k, v) => (filtros.push([k, v]), b),
      order: (k, o) => ((ord = [k, o?.ascending !== false]), b),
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
            if (r && r.lista) return { data: copia(r.lista), error: null };
            if (!Array.isArray(r)) return { data: copia(r), error: null };
            if (ord) r = [...r].sort((x, y) => (x[ord[0]] < y[ord[0]] ? -1 : 1) * (ord[1] ? 1 : -1));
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
      const agora = new Date(Date.now() + seq).toISOString();
      if (op == 'insert')
        return [].concat(dados).map((p) => {
          if (t == 'entregas' && !(minha(p.campanha_id) && DB.membros.some((x) => x.campanha_id == p.campanha_id && x.ficha_id == p.ficha_id)))
            throw Error('new row violates row-level security policy');
          if (['membros', 'rolagens', 'versoes'].includes(t)) throw Error('permission denied for table ' + t);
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
          if (t == 'campanhas') avisa(r.id);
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
        DB.membros.push({ campanha_id: c.id, ficha_id: p_ficha, user_id: uid });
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
          return { campanha_id: c.id, ficha_id: m.ficha_id, nome: c.nome, descricao: c.data.desc, capa: c.data.capa, ficha: DB.fichas.find((f) => f.id == m.ficha_id).nome };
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
        pista = (c.data.pistas || []).find((x) => x.pub);
      return {
        nome: c.nome,
        rodada: k ? k.rodada : null,
        turno: k ? k.turno : null,
        ordem:
          k && k.part.length
            ? [...k.part]
                .sort((a, b) => (+b.ini || 0) - (+a.ini || 0))
                .map((x) => ({
                  nome: x.tipo != 'agente' && x.sec ? '???' : x.nome,
                  agente: x.tipo == 'agente',
                  meu: x.tipo == 'agente' && DB.fichas.some((f) => f.id == x.ref && f.user_id == uid),
                  efeitos: x.tipo == 'agente' ? (k.ef || []).filter((e) => e.alvo == x.id).map((e) => ({ nome: e.nome, rest: e.rest })) : null,
                }))
            : null,
        pedido: p
          ? { id: p.id, per: p.per, dt: mestre || p.ver ? p.dt : null, feitos: rs.filter((r) => r.user_id == uid).map((r) => r.ficha_id), resultados: mestre ? rs.map((r) => ({ ficha: r.ficha_id, quem: r.quem, total: r.total })) : null }
          : null,
        pista: pista ? { id: pista.id, titulo: pista.titulo } : null,
        rolagens: DB.rolagens.filter((r) => r.campanha_id == p_campanha).slice(-40).reverse().map(({ quem, texto, em }) => ({ quem, texto, em })),
      };
    },
    diario_mesa({ p_campanha }) {
      const c = naMesa(p_campanha);
      if (!c) throw Error('Você não está nessa campanha.');
      return {
        pistas: (c.data.pistas || []).filter((x) => x.pub).map(({ titulo, texto, img }) => ({ titulo, texto, img })),
        sessoes: (c.data.sessoes || []).filter((x) => x.pub).map(({ titulo, d, texto }) => ({ titulo, d, texto })),
      };
    },
  };
  const auth = {
    getSession: async () => ({ data: { session: { user: { id: uid }, access_token: 'teste' } }, error: null }),
    onAuthStateChange: (f) => (window.__auth = f),
    signInWithPassword: async () => ({ data: { user: { id: uid } }, error: null }),
    signUp: async () => ({ data: { user: { id: uid } }, error: null }),
    signOut: async () => ({ error: null }),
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
          const r = F[n](a || {});
          return r;
        }),
      storage: {
        from: () => ({
          upload: async (n) => (__fotos.push(n), { data: {}, error: null }),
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
