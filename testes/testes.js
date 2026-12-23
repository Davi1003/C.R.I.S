// Testes do C.R.I.S. Rode com: node testes/rodar.mjs
// Cada teste usa uma conta própria no banco de mentira e mexe na tela como uma pessoa faria.
window.TESTES = (() => {
  const T = [];
  const teste = (nome, f) => T.push({ nome, f });
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const igual = (a, b, o = '') => {
    if (JSON.stringify(a) !== JSON.stringify(b)) throw Error(`${o} esperava ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`);
  };
  const certo = (v, o) => {
    if (!v) throw Error(o);
  };
  const q = (s) => document.querySelector(s);
  const ate = async (f, o) => {
    for (let i = 0; i < 100; i++) {
      const v = await f();
      if (v) return v;
      await espera(20);
    }
    throw Error('não aconteceu: ' + o);
  };
  const clica = async (s, ms = 30) => {
    const e = await ate(() => (typeof s == 'string' ? q(s) : s), s);
    if (e.hasAttribute('data-hold')) e.dataset.held = '1';
    e.click();
    await espera(ms);
  };
  const escreve = (s, v, ev = 'input') => {
    const e = q(s);
    if (!e) throw Error('sem ' + s);
    if (e.type == 'checkbox') e.checked = v;
    else e.value = v;
    e.dispatchEvent(new Event('input', { bubbles: true }));
    if (ev == 'change') e.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const avisos = () => {
    const t = $$('.toast').map((x) => x.textContent);
    $$('.toast').forEach((x) => x.remove());
    return t.join(' | ');
  };
  const responde = async (v) => {
    await ate(() => q('dialog'), 'pergunta');
    await espera(10);
    v === null ? q('dialog').dispatchEvent(new Event('cancel', { cancelable: true })) : q(`dialog [data-r="${v ? 1 : ''}"]`).click();
    await espera(60);
  };
  // os próximos d20 caem sempre em v
  const sorteReal = Math.random;
  const sorte = (v) => (Math.random = v ? () => (v - 0.5) / 20 : sorteReal);
  const ficha = async (nome, extra = {}) => {
    const r = await sb.from('fichas').insert({ nome, data: { ...blank(), nome, classe: 'Combatente', nex: '10%', attr: { AGI: 2, FOR: 1, INT: 1, PRE: 2, VIG: 2 }, ...extra } }).select().single();
    return r.data.id;
  };
  const abre = async (id) => {
    await list();
    open_(F.find((x) => x.id == id));
    await espera(40);
  };
  const banco = (id) => __db.fichas.find((x) => x.id == id);
  // mestre com campanha e um jogador conectado
  const mesa = async (n, extra) => {
    __como('jog' + n);
    const jf = await ficha('Bia ' + n, { per: { Luta: { t: 5, o: 0 } }, ...extra });
    __como('mes' + n);
    const c = (await sb.from('campanhas').insert({ nome: 'Mesa ' + n, convite: 'ABCDEFG' + n, data: {} }).select().single()).data.id;
    __como('jog' + n);
    await sb.rpc('entrar_campanha', { p_codigo: 'ABCDEFG' + n, p_ficha: jf });
    __como('mes' + n);
    await kload();
    return { jf, c, mestre: () => __como('mes' + n), jogador: () => __como('jog' + n), dados: () => __db.campanhas.find((x) => x.id == c).data };
  };
  const pvDe = (id) => banco(id).data.pv[0];

  teste('Ficha: cria, salva sozinha e reabre igual', async () => {
    const id = await ficha('Ana');
    await abre(id);
    escreve('[data-k="origem"]', 'Teste & <b>');
    await flush();
    igual(banco(id).data.origem, 'Teste & <b>');
    await abre(id);
    igual(q('[data-k="origem"]').value, 'Teste & <b>');
  });

  teste('Próximo teste: bônus e dado extra valem uma vez só', async () => {
    await abre(await ficha('Ana', { per: { Luta: { t: 5, o: 0 } } }));
    sorte(10);
    await clica('[data-bx="n:1"]');
    await clica('[data-bx="n:1"]');
    await clica('[data-bx="d:1"]');
    await clica('[data-roll^="Luta"]');
    certo(/\[10,10\]/.test(LOG[0]) && /<b>17<\/b>/.test(LOG[0]), 'rolou errado: ' + LOG[0]);
    igual([BX.n, BX.d], [0, 0]);
    await clica('[data-roll^="Luta"]');
    certo(/\[10\]/.test(LOG[0]) && /<b>15<\/b>/.test(LOG[0]), 'o bônus ficou: ' + LOG[0]);
  });

  teste('Favoritos: perícia e ataque sobem para o topo e ficam salvos', async () => {
    const id = await ficha('Ana', { atq: [{ nome: 'A' }, { nome: 'B' }] });
    await abre(id);
    await clica('[data-fav="Vontade"]');
    igual(q('.ptb tr[data-d]').dataset.d, 'row:Vontade');
    await clica('[data-fva="1"]');
    igual(f.atq.map((x) => x.nome), ['B', 'A']);
    await flush();
    await abre(id);
    igual([q('.ptb tr[data-d]').dataset.d, f.atq[0].nome], ['row:Vontade', 'B']);
    await clica('[data-fav="Vontade"]');
    igual(q('.ptb tr[data-d]').dataset.d, 'row:Acrobacia');
  });

  teste('Munição: gasta um uso por ataque e trava quando acaba', async () => {
    await abre(await ficha('Ana', { atq: [{ nome: 'Tiro', teste: 'Pontaria', dano: '1d6', munição: 'balas de teste' }], inv: [{ item: 'Balas de teste', usos: '1' }] }));
    certo(/\(1\)/.test(q('[data-atk]').textContent), 'o botão não mostra a munição');
    await clica('[data-atk]');
    igual(f.inv[0].usos, '0');
    const n = LOG.length;
    avisos();
    await clica('[data-atk]');
    certo(LOG.length == n && /Sem munição/.test(avisos()), 'atacou sem munição');
    f.inv[0].usos = '';
    await clica('[data-atk]');
    igual([LOG.length > n, f.inv[0].usos], [true, '']);
  });

  teste('Descanso: recupera até o máximo e dá para desfazer', async () => {
    await abre(await ficha('Ana', { pv: [1, 1] }));
    f.pv[0] = 5;
    f.pe[0] = 0;
    const max = f.pv[1];
    await clica('[data-desc]');
    escreve('#dc-pv', '9999');
    escreve('#dc-san', '0');
    escreve('#dc-pe', '2');
    await clica('#dcb');
    igual([f.pv[0], f.pe[0], +q('[data-k="pv.0"]').value], [max, 2, max]);
    await clica('.toast.und button');
    igual([f.pv[0], f.pe[0]], [5, 0]);
  });

  teste('Subir NEX: aplica atributo, poder, trilha e desfaz', async () => {
    await abre(await ficha('Ana', { nex: '10%' }));
    const pv = f.pv[1];
    await clica('[data-nexup]');
    escreve('[data-nu^="pod"]', 'p:0', 'change');
    certo(/poder A/.test(q('#nux').textContent), 'não mostrou o texto do poder');
    await clica('#nub');
    igual([f.nex, f.hab.map((x) => x.nome), f.pv[1] > pv], ['15%', ['Poder A'], true]);
    await clica('[data-nexup]');
    escreve('[data-nu="at"]', 'VIG', 'change');
    await clica('#nub');
    igual([f.nex, f.attr.VIG], ['20%', 3]);
    await clica($$('.toast.und button').pop());
    igual([f.nex, f.attr.VIG], ['15%', 2]);
    f.nex = '35%';
    sheet();
    await clica('[data-nexup]');
    escreve('[data-nu="tri"]', 't:1', 'change');
    await clica('#nub');
    igual([f.trilha, f.hab.at(-1).nome], ['Trilha Dois', 'Trilha Dois II']);
  });

  teste('Subir NEX: Transcender não dá Sanidade naquele aumento', async () => {
    await abre(await ficha('Ana', { nex: '10%' }));
    const san = f.san[1];
    await clica('[data-nexup]');
    escreve('[data-nu^="pod"]', 'x:0', 'change');
    await clica('#nub');
    igual([f.san[1], f.ex.tr, f.hab[0].nome], [san, 1, 'Paranormal X']);
  });

  teste('Conjurar: gasta PE com o custo da versão e avisa se faltar', async () => {
    await abre(await ficha('Ana', { rit: [{ nome: 'Ritual de teste', círculo: '2', normal: '2d6', discente: '4d6' }] }));
    f.pe[0] = 7;
    await clica('[data-tab="rit"]');
    await clica('[data-conj]');
    escreve('#cjv', 'discente', 'change');
    igual(q('#cjc').value, '6');
    await clica('#cjb');
    igual(f.pe[0], 1);
    await clica('[data-conj]');
    certo(q('#cjb').disabled, 'deixou conjurar sem PE');
  });

  teste('Versões: guarda a anterior, restaura e desfaz', async () => {
    window.__intervalo = 0;
    const id = await ficha('Ana', { origem: 'primeira' });
    await abre(id);
    await flush();
    escreve('[data-k="origem"]', 'segunda');
    await flush();
    await clica('[data-vers]', 80);
    certo($$('[data-vr]').length >= 1, 'nenhuma versão');
    await clica($$('[data-vr]').find((b) => __db.versoes.find((v) => v.id == b.dataset.vr).data.origem == 'primeira'), 80);
    igual(f.origem, 'primeira');
    await clica('.toast.und button');
    igual(f.origem, 'segunda');
    window.__intervalo = undefined;
  });

  teste('Apagar agente: desfazer traz de volta', async () => {
    const id = await ficha('Ana');
    await list();
    await clica(`[data-del="${id}"]`);
    igual($$('.card[data-open]').length, 0);
    await clica('.toast.und button');
    igual([$$('.card[data-open]').length, !!banco(id)], [1, true]);
  });

  teste('Importar: ficha, backup com várias e arquivo ruim', async () => {
    await list();
    const manda = async (txt) => {
      const d = new DataTransfer();
      d.items.add(new File([txt], 'x.json'));
      q('#imp').files = d.files;
      q('#imp').dispatchEvent(new Event('change', { bubbles: true }));
      await espera(60);
    };
    await manda(JSON.stringify({ nome: 'Uma' }));
    await manda(JSON.stringify({ agentes: [{ nome: 'A', pv: 'x' }, { nome: 'B' }] }));
    await responde(true);
    igual(F.map((x) => x.nome).sort(), ['A', 'B', 'Uma']);
    avisos();
    await manda('isto não é json');
    certo(/Falha ao importar/.test(avisos()), 'não avisou do arquivo ruim');
  });

  teste('Dano: resistência subtrai, vulnerabilidade dobra, imunidade zera', async () => {
    const c = [
      [30, 'sangue', { res: 'Balístico 10, Sangue 20' }, 10],
      [10, 'sangue', { res: 'Sangue 20' }, 0],
      [60, 'fogo', { res: 'Dano 50' }, 10],
      [10, 'morte', { vuln: 'Morte', res: 'morte 5' }, 15],
      [10, 'sangue', { imun: 'Dano de Sangue' }, 0],
      [10, 'corte', { imun: 'condições de Paralisia' }, 10],
      [12, 'mental', { res: 'corte 5 e mental 3' }, 9],
    ];
    igual(c.map(([v, t, r]) => danoFinal(v, t, r).v), c.map((x) => x[3]));
  });

  teste('Combate: iniciativa com bônus, dano na ameaça e na ficha', async () => {
    const m = await mesa(2);
    await kview(m.c, 'combates');
    await clica('[data-a="k:cmb"]');
    igual([K.cm.part.length, K.c.data.ativo || ''], [1, ''], 'combate novo');
    await clica('[data-a="k:cm:add"]', 60);
    escreve('#cs', 't:0');
    await clica('#cadd');
    sorte(10);
    await clica('[data-a="k:cm:roll"]');
    igual(kord().map((p) => [p.nome, p.ini]), [['Ameaça 1', 15], ['Bia 2', 10]]);
    igual(K.c.data.ativo, K.cm.id, 'jogadores veem depois da iniciativa');
    const am = K.cm.part[1],
      ag = K.cm.part[0],
      antes = pvDe(m.jf);
    await clica(`[data-a="k:cm:dano:${am.id}"]`);
    escreve('#dnv', '50', 'change');
    escreve('#dnt', 'sangue', 'change');
    await clica('#dnb');
    igual(am.pv, [70, 100]);
    await clica(`[data-a="k:cm:hp:${ag.id}:pv:-5"]`);
    banco(m.jf).data.pv[0] -= 2; // o jogador perde 2 ao mesmo tempo
    await kfl();
    igual(pvDe(m.jf), antes - 7, 'PV somado no banco');
  });

  teste('Efeitos: contam por turno, avisam e tiram a condição no fim', async () => {
    const m = await mesa(3);
    await kview(m.c, 'combates');
    await clica('[data-a="k:cmb"]');
    await clica('[data-a="k:cm:add"]', 60);
    escreve('#cn', 'Vilão');
    await clica('#cadd');
    const [ag, vi] = K.cm.part;
    ag.ini = 10;
    vi.ini = 5;
    K.cm.turno = 0;
    K.cm.curId = null;
    kcmv(K.cm.id);
    await clica(`[data-a="k:cm:cond:${ag.id}"]`);
    await clica('[data-kn="Lento"]');
    igual(banco(m.jf).data.cond, ['Lento'], 'condição na ficha');
    escreve('#cdn', 'caido');
    escreve('#cdr', '2');
    await clica('#cdb2', 60);
    igual([banco(m.jf).data.cond, K.cm.ef[0].nome], [['Lento', 'Caído'], 'Caído']);
    q('#hm').remove();
    certo(/Lento · Caído \(2\)/.test(q('.cmr').textContent), 'não aparece no combate');
    const passa = () => clica('[data-a="k:cm:next"]', 40);
    await passa();
    await passa();
    igual(K.cm.ef[0].rest, 1);
    avisos();
    await passa();
    await passa();
    igual([K.cm.ef.length, banco(m.jf).data.cond], [0, ['Lento']]);
    certo(/Acabou: Caído em Bia 3/.test(avisos()), 'não avisou o fim');
  });

  teste('Combate: remover quem já agiu não pula o turno; duplicar enche o PV', async () => {
    const m = await mesa(4);
    await kview(m.c, 'combates');
    await clica('[data-a="k:cmb"]');
    K.cm.part = [30, 20, 10].map((i) => ({ id: 'p' + i, tipo: 'livre', nome: 'N' + i, ini: i, pv: [1, 9], cond: ['Cego'] }));
    K.cm.turno = 1;
    kcmv(K.cm.id);
    await clica('[data-a="k:cm:rm:p30"]');
    igual(kord()[K.cm.turno].nome, 'N20');
    const id = K.cm.id;
    await kview(m.c, 'combates');
    await clica(`[data-a="k:cm:dup:${id}"]`, 80);
    const c = K.c.data.combates[1];
    igual([c.part.map((p) => [p.pv[0], p.ini, p.cond]), c.id != id], [[[9, 0, []], [9, 0, []]], true]);
  });

  teste('Segredo: jogador não recebe nome oculto, PV nem anotação', async () => {
    const m = await mesa(5);
    await kview(m.c, 'combates');
    await clica('[data-a="k:cmb"]');
    await clica('[data-a="k:cm:add"]', 60);
    escreve('#cs', 't:2');
    escreve('#csec', true);
    await clica('#cadd');
    await clica('[data-a="k:cm:roll"]');
    K.c.data.notas = 'SEGREDO';
    ksave();
    await kfl();
    m.jogador();
    const t = JSON.stringify((await sb.rpc('mesa', { p_campanha: m.c })).data);
    certo(/\?\?\?/.test(t) && !/Ameaça 3|SEGREDO|"pv"/.test(t), 'vazou: ' + t);
    m.mestre();
    await clica(`[data-a="k:cm:sec:${K.cm.part[1].id}"]`);
    await kfl();
    m.jogador();
    certo(/Ameaça 3/.test(JSON.stringify((await sb.rpc('mesa', { p_campanha: m.c })).data)), 'não revelou');
  });

  teste('Pedir teste: jogador rola uma vez e o mestre vê quem passou', async () => {
    const m = await mesa(6);
    await kview(m.c, 'mesa');
    escreve('#pdp', 'Luta');
    escreve('#pdd', '15');
    await clica('[data-a="k:pedir"]', 80);
    certo(/aguardando/.test(q('#pdr').textContent), 'mestre não vê a espera');
    m.jogador();
    await abre(m.jf);
    const b = await ate(() => q('[data-pdi]'), 'botão do teste pedido');
    igual(b.textContent.trim(), '🎲 Rolar Luta', 'a DT não era para aparecer');
    localStorage.cris_mesa = '0'; // rolagens desligadas: o teste pedido vai mesmo assim
    sorte(12);
    b.click();
    await espera(80);
    igual(__db.rolagens.map((r) => [r.quem, r.total]).at(-1), ['Bia 6', 17]);
    const n = __db.rolagens.length;
    await clica('[data-roll^="Luta"]', 60);
    igual([__db.rolagens.length, q('[data-pdi]')], [n, null]);
    m.mestre();
    await kview(m.c, 'mesa');
    await ate(() => /17 ✔ passou/.test(q('#pdr')?.textContent), 'resultado do mestre');
  });

  teste('Condição do mestre chega na ficha aberta e pesa na rolagem', async () => {
    const m = await mesa(7);
    m.jogador();
    await abre(m.jf);
    m.mestre();
    await sb.rpc('condicao_ficha', { p_ficha: m.jf, p_cond: 'Abalado', p_on: true });
    await sb.rpc('ajustar_ficha', { p_ficha: m.jf, p_campo: 'pv', p_delta: -3 });
    m.jogador();
    const pv = f.pv[0];
    escreve('[data-k="origem"]', 'mudou junto');
    await flush();
    igual([f.cond, f.pv[0], banco(m.jf).data.cond, banco(m.jf).data.origem], [['Abalado'], pv - 3, ['Abalado'], 'mudou junto']);
    certo(q('[data-cd="Abalado"]').classList.contains('on'), 'a tela não marcou');
    f.cond = [];
    await save();
    igual(banco(m.jf).data.cond, []);
  });

  teste('Entregar item: pega, recusa e deixa para depois', async () => {
    const m = await mesa(8);
    await kview(m.c, 'agentes');
    const da = async (nome) => {
      await clica(`[data-a="k:ag:dar:${m.jf}"]`, 60);
      if (/^i:/.test(nome)) escreve('#ens', nome, 'change');
      else escreve('#enn', nome);
      await clica('#enb', 60);
    };
    await da('i:1');
    await da('Chave <img src=x onerror=window.__xss=1>');
    await da('Mapa');
    m.jogador();
    await abre(m.jf);
    await responde(true);
    await responde(false);
    await responde(null);
    igual([f.inv.map((x) => x.item), f.atq.map((x) => x.nome), __db.entregas.length, window.__xss], [['Faca de teste'], ['Faca de teste'], 1, undefined]);
  });

  teste('Sessões e pistas: o jogador só vê o que foi liberado', async () => {
    const m = await mesa(9);
    await kview(m.c, 'sessoes');
    await clica('[data-a="k:bl:add:sessoes"]', 60);
    escreve('[data-kb$="|titulo"]', 'Sessão um');
    escreve('[data-kb$="|texto"]', 'Aconteceu <b>algo</b>');
    escreve('[data-kb$="|priv"]', 'SEGREDO');
    await clica('[data-a^="k:bl:pub"]', 60);
    await clica('[data-a="k:tab:pistas"]', 60);
    await clica('[data-a="k:bl:add:pistas"]', 60);
    escreve('[data-kb$="|titulo"]', 'Pista guardada');
    await kfl();
    m.jogador();
    await kmesa(m.c, m.jf);
    await ate(() => /Sessão um/.test(q('#msd')?.textContent), 'diário');
    certo(/<b>algo<\/b>/.test(q('#msd').textContent) && !/SEGREDO|Pista guardada/.test(q('#msd').textContent), 'vazou ou não escapou');
    m.mestre();
    await kload();
    await kview(m.c, 'pistas');
    await clica('[data-a^="k:bl:rm"]', 60);
    igual(K.c.data.pistas.length, 0);
    await clica('.toast.und button', 60);
    igual(K.c.data.pistas.length, 1);
  });

  teste('Tempo real: o aviso atualiza na hora e a consulta espaça', async () => {
    const m = await mesa('H');
    m.jogador();
    await abre(m.jf);
    await ate(() => MES.length, 'campanha da ficha');
    await tic();
    await ate(() => __canais.some((c) => c.vivo), 'canal ligado');
    igual([__canais.map((c) => c.nome), __canais[0].cfg.config.private], [['mesa:' + m.c], true]);
    const pv = f.pv[0];
    await sb.rpc('ajustar_ficha', { p_ficha: m.jf, p_campo: 'pv', p_delta: -4 });
    await ate(() => f.pv[0] == pv - 4, 'dano na hora');
    await espera(250);
    const n = __pedidos.length;
    await tic();
    igual(__pedidos.length, n, 'não devia consultar de novo');
    await list();
    await tic();
    igual(__canais.length, 0, 'canal fechado ao sair');
  });

  teste('Sem tempo real: continua consultando', async () => {
    window.__tempoReal = false;
    const m = await mesa('J');
    m.jogador();
    await abre(m.jf);
    await ate(() => MES.length, 'campanha da ficha');
    await tic();
    await espera(40);
    const n = __pedidos.length;
    await tic();
    certo(__pedidos.length > n, 'parou de consultar');
    window.__tempoReal = true;
  });

  teste('Teclado: menu e abas funcionam com Enter', async () => {
    await list();
    const tecla = (e, k) => e.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    const a = q('nav a[data-a="ameacas"]');
    igual(a.tabIndex, 0);
    a.focus();
    tecla(a, 'Enter');
    await ate(() => document.activeElement?.dataset?.a == 'ameacas' && q('#amr'), 'foco no menu depois de trocar');
    await abre(await ficha('Ana'));
    tecla(q('.ftabs [data-tab="inv"]'), ' ');
    igual(tab, 'inv');
  });

  teste('Ameaças: sem a pasta de imagens, não pede uma por uma', async () => {
    await clica('nav a[data-a="ameacas"]', 300);
    await clica('nav a[data-a="ameacas"]', 100);
    const n = performance.getEntriesByType('resource').filter((x) => /img\/ameacas/.test(x.name)).length;
    certo(n <= 3, n + ' pedidos de imagem');
    igual($$('#amr .tc').length, 8);
  });

  teste('Homebrew: cria cada tipo e usa na ficha', async () => {
    for (const [t, s] of [['ameaca'], ['habilidade'], ['ritual'], ['item', 'arma']]) {
      window.hsub = s;
      hbEdit(t, null, s);
      set(HF, 'nome', 'HB ' + t);
      if (t == 'item') set(HF, 'dano', '1d8');
      await hbSave();
      await espera(30);
    }
    igual(__db.homebrew.filter((x) => x.user_id == U.id).length, 4);
    await loadHB();
    await abre(await ficha('Ana'));
    HB.filter((x) => x.tipo != 'ameaca').forEach(hbAdd);
    igual([f.hab.length, f.rit.length, f.inv.length, f.atq.length], [1, 1, 1, 1]);
  });

  teste('Conteúdo malicioso aparece como texto', async () => {
    const mau = '<img src=x onerror="window.__xss=1">',
      m = await mesa('K', { jogador: mau, classe: mau, atq: [{ nome: mau }], hab: [{ nome: mau }], inv: [{ item: mau }], cond: [mau] });
    banco(m.jf).nome = mau;
    m.mestre();
    m.dados().pistas = [{ id: '1', titulo: mau, texto: mau, img: 'javascript:1', pub: true }];
    m.dados().desc = mau;
    for (const t of ['agentes', 'jogadores', 'mesa', 'pistas']) await kview(m.c, t), await espera(40);
    kver(K.fd[m.jf]);
    q('#hm').remove();
    await kact('k:cmb');
    kcond(K.cm.part[0].id);
    q('#hm').remove();
    m.jogador();
    await kmesa(m.c, m.jf);
    await espera(80);
    await abre(m.jf);
    for (const t of ['hab', 'inv', 'atq']) await clica(`[data-tab="${t}"]`);
    await espera(100);
    igual(window.__xss, undefined);
  });

  teste('Arquivo malicioso: nenhum campo de ficha ou homebrew importado vira código', async () => {
    const mau = (o) => '"><img src=x onerror="(window.__campos=window.__campos||[]).push(\'' + o + '\')">';
    const enche = (o, c) => {
      if (Array.isArray(o)) return o.length ? o.map((x, i) => enche(x, c + i)) : [mau(c)];
      if (o && typeof o == 'object') return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enche(v, c + '.' + k)]));
      return mau(c);
    };
    window.__campos = [];
    const linha = (L) => Object.fromEntries(L.map((k) => [k, 'x'])),
      cheia = {
        ...blank(),
        per: Object.fromEntries(P.map(([n]) => [n, { t: 5, o: 1 }])),
        atq: [linha(TABS.atq[1])],
        hab: [linha(TABS.hab[1])],
        rit: [linha(TABS.rit[1])],
        inv: [linha(TABS.inv[1])],
        ...Object.fromEntries('foto,dt,afin,aparencia,personalidade,historico,objetivo,trilha,res'.split(',').map((k) => [k, 'x'])),
        bol: { pv: 1, san: 1 },
        diario: [{ d: 'x', t: 'x' }],
        cond: ['x'],
        fav: ['x'],
      };
    // uma vez com tudo trocado e outra mantendo classe e NEX válidos, que abrem mais telas
    for (const fixo of [{}, { classe: 'Combatente', nex: '10%' }]) {
      const r = await sb.from('fichas').insert({ nome: mau('nome'), data: { ...enche(cheia, 'ficha'), ...fixo } }).select().single();
      await abre(r.data.id);
      for (const t of ['hab', 'rit', 'inv', 'desc', 'atq']) await clica(`[data-tab="${t}"]`);
      for (const s of ['[data-roll^="Luta"]', '[data-atk]', '[data-nexcmp]', '[data-nexup]', '[data-desc]']) {
        if (q(s)) await clica(s);
        q('#hm')?.remove();
      }
    }
    for (const [t, s] of [['ameaca'], ['habilidade'], ['ritual'], ['item', 'arma'], ['item', 'protecao']]) {
      window.hsub = s;
      hbEdit(t, null, s);
      const d = enche({ ...HF, img: 'x', imgf: 'x', ataques: 'x', habs: 'x', desc: 'x', res: { fogo: 1 }, imun: ['x'], vuln: ['x'], elems2: ['x'], desl2: [{ t: 'x', v: 'x' }], peradd: [{ n: 'x', d: 1, b: 1 }], melh: [{ t: 'x' }], pericias: 'x', resist: 'x' }, t);
      await sb.from('homebrew').insert({ tipo: t, nome: mau(t), data: { ...d, sub: s } });
      await hb(t);
      if (t == 'ameaca') hbFicha(HB[0]);
      hbEdit(t, HB[0], s);
    }
    await espera(200);
    igual([...new Set(window.__campos)], []);
  });

  teste('Sem internet: abre a cópia e pergunta antes de gravar por cima', async () => {
    const id = await ficha('Ana');
    await list();
    __rede = false;
    await list();
    igual([$$('.card[data-open]').length, /Sem conexão/.test(q('.bkpw').textContent)], [1, true]);
    await clica('.card[data-open]');
    escreve('[data-k="origem"]', 'sem rede');
    await flush();
    certo(dirty, 'achou que salvou');
    banco(id).updated_at = '2099-01-01';
    __rede = true;
    save();
    await responde(true);
    igual(banco(id).data.origem, 'sem rede');
    OFF = false;
  });

  teste('Senha: aceita o link colado e avisa se venceu', async () => {
    igual([tokenDe('https://x.co/auth/v1/verify?token=abc&type=recovery'), tokenDe('https://www.google.com/url?q=https%3A%2F%2Fx.co%2Fverify%3Ftoken%3Dabd'), tokenDe('123456')], ['abc', 'abd', null]);
    esqueci();
    escreve('#esl', 'https://x.co/verify?token=vencido');
    escreve('#esn', 'senha-de-teste');
    avisos();
    await clica('#ess', 60);
    certo(/vencido ou já usado/.test(avisos()), 'não avisou');
    escreve('#esl', 'https://x.co/verify?token=bom');
    await clica('#ess', 100);
    certo(__pedidos.includes('senha senha-de-teste'), 'não trocou');
  });

  teste('Celular: nenhuma tela passa da largura', async () => {
    const m = await mesa('L'),
      largo = [];
    const mede = (n) => document.documentElement.scrollWidth > innerWidth + 1 && largo.push(n + ' ' + document.documentElement.scrollWidth);
    for (const k of ['list', 'campanhas', 'combate', 'ameacas', 'homebrew', 'classes', 'busca']) await clica(`nav a[data-a="${k}"]`, 60), mede(k);
    await kload();
    for (const t of ['agentes', 'jogadores', 'combates', 'mesa', 'sessoes', 'pistas']) await kview(m.c, t), mede('campanha ' + t);
    await kact('k:cmb');
    mede('combate');
    m.jogador();
    await kmesa(m.c, m.jf);
    mede('mesa');
    await abre(m.jf);
    for (const i of [0, 1, 2]) await clica(`.mtb [data-mt="${i}"]`), mede('ficha ' + i);
    igual(largo, []);
  });

  return async () => {
    const R = [],
      erros = [];
    addEventListener('error', (e) => e.message && erros.push(e.message));
    addEventListener('unhandledrejection', (e) => erros.push(String((e.reason && e.reason.stack) || e.reason).slice(0, 300)));
    let n = 0;
    for (const t of T) {
      localStorage.clear();
      sorte(0);
      erros.length = 0;
      window.__rede = true;
      $$('.toast,#hm,dialog').forEach((x) => x.remove());
      __como('conta' + ++n);
      HB = null;
      K = { list: null, c: null, fd: {}, cm: null, tab: 'agentes', err: '' };
      let erro = null;
      try {
        await t.f();
        if (erros.length) throw Error('erro no console: ' + erros.join(' / '));
      } catch (e) {
        erro = e.message + (e.message.startsWith('erro') ? '' : '');
      }
      try {
        await flush();
        await kfl();
      } catch (e) {}
      R.push({ nome: t.nome, erro });
    }
    return R;
  };
})();
