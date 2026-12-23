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
    await ate(() => F.length == 3, 'importar as duas');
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
    await responde(false);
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
    await responde(false);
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
    const camp = {
      desc: 'x', capa: 'x', notas: 'x', ativo: 'x', agentes: ['x'], proxima: { quando: 'x', obs: 'x' },
      sessoes: [{ id: 'x', titulo: 'x', texto: 'x', priv: 'x', d: 'x', pub: 'x' }],
      pistas: [{ id: 'x', titulo: 'x', texto: 'x', img: 'x', pub: 'x', so: 'x', para: ['x'], per: 'x', dt: 'x' }],
      combates: [{ id: 'x', nome: 'x', rodada: 'x', turno: 'x', part: [{ id: 'x', tipo: 'ameaca', nome: 'x', ini: 'x', pv: ['x', 'x'], df: 'x', pi: ['x', 'x'], rs: { res: 'x' }, notas: 'x', cond: ['x'], ata: ['x'] }], ef: [{ id: 'x', nome: 'x', alvo: 'x', em: 'x', rest: 'x', t: 'x' }] }],
    };
    importa({ cris: 'backup', campanhas: [{ nome: mau('campanha'), data: enche(camp, 'campanha') }] });
    await responde(true);
    await kload();
    for (const t of ['agentes', 'combates', 'mesa', 'sessoes', 'pistas']) await kview(K.list[0].id, t);
    await kview(K.list[0].id, 'combates');
    await kact('k:cm:open:' + K.c.data.combates[0].id);
    const pt = K.cm.part[0].id;
    for (const o of ['cond', 'dano', 'area']) {
      await kact('k:cm:' + o + ':' + pt);
      q('#hm')?.remove();
    }
    await busca('x');
    await espera(300);
    igual([...new Set(window.__campos)], []);
  });

  teste('Sem internet: abre a cópia e, quando volta, junta com o que mudou', async () => {
    const id = await ficha('Ana');
    await list();
    __rede = false;
    await list();
    igual([$$('.card[data-open]').length, /Sem conexão/.test(q('.bkpw').textContent)], [1, true]);
    await clica('.card[data-open]');
    escreve('[data-k="origem"]', 'sem rede');
    await flush();
    certo(FILA.size == 1 && /sem conexão/.test(q('#st').textContent), 'achou que salvou');
    await list();
    igual(F[0].data.origem, 'sem rede', 'a lista esqueceu a mudança');
    await clica('.card[data-open]');
    banco(id).data.jogador = 'mudou no outro';
    banco(id).updated_at = '2099-01-01';
    __rede = true;
    retenta();
    await flush();
    igual([banco(id).data.origem, banco(id).data.jogador, FILA.size], ['sem rede', 'mudou no outro', 0]);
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
    await conta();
    mede('conta');
    q('#hm').remove();
    m.mestre();
    await tela(m.c);
    mede('tela da mesa');
    document.body.classList.remove('mtela');
    igual(largo, []);
  });

  teste('Dados: fórmula com vários termos, e crítico só no primeiro', async () => {
    sorte(20);
    const t = (s) => (rola(s) || {}).t;
    igual([t('2d6+2d8'), t('2d6+1d8+3'), t('d20-2'), t('1d4 − 1d4'), t('3'), t('2d6x'), t('101d6'), t('')], [28, 23, 18, 0, undefined, undefined, undefined, undefined]);
    igual('Dano 2d6 + 1d8+3 de corte e 1d4'.match(FORM), ['2d6 + 1d8+3', '1d4']);
    igual([vezes('2d6+1d8+3', 3), vezes('d8+2', 2)], ['6d6+1d8+3', '2d8+2']);
    igual([{ crítico: '19' }, { crítico: 'x3' }, { crítico: '19/x3' }, { crítico: '18', multiplicador: 'x4' }, {}].map(critDe), [{ lim: 19, mul: 2 }, { lim: 20, mul: 3 }, { lim: 19, mul: 3 }, { lim: 18, mul: 4 }, null]);
  });

  teste('Atacar: rola o teste antes e multiplica o dano no crítico', async () => {
    await abre(await ficha('Ana', { per: { Luta: { t: 5, o: 0 } }, atq: [{ nome: 'Golpe', teste: 'Luta', dano: '2d6+1d8+1', crítico: '19', multiplicador: '3', atributo: 'Força' }] }));
    sorte(20);
    await clica('[data-atk]');
    certo(/dano crítico x3 6d6\+1d8\+1\+1/.test(LOG[0]) && /= <b>46<\/b>/.test(LOG[0]), 'dano: ' + LOG[0]);
    certo(/crítico x3/.test(LOG[1]) && /Golpe \(Luta\)|Golpe/.test(LOG[1]), 'teste: ' + LOG[1]);
    sorte(10);
    await clica('[data-atk]');
    certo(!/crítico/.test(LOG[0] + LOG[1]) && /2d6\+1d8\+1\+1/.test(LOG[0]), 'crítico sem tirar 19: ' + LOG[0]);
  });

  teste('Proteção vestida soma na Defesa; carga demais tira 5', async () => {
    const id = await ficha('Ana', { per: { Furtividade: { t: 5, o: 0 }, Luta: { t: 5, o: 0 } } });
    await abre(id);
    await clica('[data-tab="inv"]');
    f.inv.push({ item: 'Colete', defesa: '5', espaços: '2' }, { item: 'Escudo', descrição: 'Defesa +2. Texto', espaços: '2' }, { item: 'Armadura', defesa: '10', espaços: '1' });
    panel();
    const def = () => +q('[data-d="def"]').textContent,
      veste = async (n) => clica(`[data-ves="${f.inv.findIndex((x) => x.item == n)}"]`);
    igual(def(), 12);
    await veste('Colete');
    await veste('Escudo');
    igual(def(), 19, 'colete e escudo');
    await veste('Armadura');
    igual([def(), f.inv.filter((x) => x.ves).map((x) => x.item)], [24, ['Armadura', 'Escudo']], 'uma proteção por vez');
    igual([bon('Furtividade'), bon('Luta')], [5, 5]);
    f.inv.push({ item: 'Caixa', espaços: '1' });
    panel();
    upd();
    igual([def(), bon('Furtividade'), bon('Luta')], [19, 0, 5], 'sobrecarga');
    certo(/−5 na Defesa/.test(q('#carga').textContent), 'não avisou');
    escreve('[data-k="exc"]', '3');
    igual([def(), bon('Furtividade')], [24, 5], 'limite extra');
    await flush();
    igual([defDe(banco(id).data), banco(id).data.inv.find((x) => x.item == 'Armadura').ves], [24, true]);
  });

  teste('Criar: rituais do ocultista e NEX mais alto, com as escolhas em sequência', async () => {
    wiz(true);
    Object.assign(W, { attr: { AGI: 2, FOR: 1, INT: 2, PRE: 2, VIG: 2 }, origem: 'Origem de teste', classe: 'Ocultista', step: 4 });
    wiz();
    escreve('[data-wi="nome"]', 'Eva');
    escreve('[data-wi="nex"]', '20%', 'change');
    const b = $$('[data-a^="w:r:"]').length;
    igual(b, 4, 'só os de 1º círculo');
    for (let i = 0; i < 3; i++) await clica($$('[data-a^="w:r:"]')[i]);
    certo($$('[data-a^="w:r:"]')[3].disabled, 'deixou escolher quatro');
    igual([q('[data-wi="nome"]').value, q('[data-wi="nex"]').value], ['Eva', '20%'], 'perdeu o que foi escrito');
    await clica('#wfin', 60);
    igual([f.rit.length, f.rit[0]['círculo'], f.nex], [3, '1', '5%']);
    certo(/Faltam 3 aumentos/.test(q('#hm').textContent), 'não disse quantos faltam');
    await clica('#nub');
    igual([f.nex, !!q('#nud')], ['10%', true]);
    await clica('#nud');
    igual([f.nex, q('#hm'), f.pv[0]], ['20%', null, f.pv[1]]);
  });

  teste('Dois aparelhos: a ficha junta as duas mudanças', async () => {
    const id = await ficha('Ana', { origem: 'a', hab: [{ nome: 'H1', descrição: 'x' }], inv: [{ item: 'Corda' }, { item: 'Lanterna' }], desc: 'Primeira linha.' });
    await abre(id);
    await flush();
    const outro = async (muda) => {
      const d = JSON.parse(JSON.stringify(banco(id).data));
      muda(d);
      await sb.from('fichas').update({ nome: d.nome, data: d }).eq('id', id);
    };
    f.pv[0] = 10;
    await save();
    await outro((d) => {
      d.pv[0] -= 4;
      d.origem = 'do outro';
      d.hab.push({ nome: 'H2', descrição: 'nova' });
      d.inv = [{ item: 'Lanterna', usos: '3' }];
      d.desc += '\nEscrito lá, com texto comprido o bastante para juntar.';
      d.nome = 'Nome do outro';
    });
    f.pv[0] -= 1;
    f.hab[0].descrição = 'mudei aqui';
    f.inv.push({ item: 'Mapa' });
    f.desc += '\nEscrito aqui, também com texto comprido.';
    avisos();
    escreve('[data-k="nome"]', 'Meu nome');
    await flush();
    const d = banco(id).data;
    igual([d.pv[0], d.origem, d.nome], [5, 'do outro', 'Meu nome']);
    igual(d.hab.map((x) => [x.nome, x.descrição]), [['H1', 'mudei aqui'], ['H2', 'nova']]);
    igual(d.inv.map((x) => [x.item, x.usos]).sort(), [['Lanterna', '3'], ['Mapa', undefined]]);
    certo(/Escrito lá/.test(d.desc) && /Escrito aqui/.test(d.desc), 'texto: ' + d.desc);
    certo(/Mudou nos dois aparelhos.*ficou “Meu nome”.*“Nome do outro”/.test(avisos()), 'não avisou do conflito');
    igual([q('[data-k="pv.0"]').value, q('[data-k="origem"]').value], ['5', 'do outro'], 'a tela');
    // só o outro mudou: a tela parada recebe sozinha, sem gravar nada por cima
    await outro((x) => (x.origem = 'de novo'));
    await puxa();
    igual([f.origem, dirty, banco(id).data.origem], ['de novo', false, 'de novo']);
  });

  teste('Dois aparelhos: o mesmo dano nos dois soma; resposta perdida não conta duas vezes', async () => {
    const m = await mesa('Z');
    m.jogador();
    await abre(m.jf);
    f.pv[0] = 20;
    await save();
    await sb.rpc('ajustar_ficha', { p_ficha: m.jf, p_campo: 'pv', p_delta: -5 });
    f.pv[0] -= 5;
    await save();
    igual([pvDe(m.jf), f.pv[0]], [10, 10]);
    window.__semResposta = true;
    f.pv[0] -= 3;
    await save();
    igual([pvDe(m.jf), FILA.size], [7, 1], 'gravou sem a tela saber');
    f.pv[0] -= 1;
    retenta();
    await svQ;
    igual([pvDe(m.jf), f.pv[0], FILA.size], [6, 6, 0]);
    m.mestre();
    await kview(m.c, 'agentes');
    K.c.data.combates = [{ id: 'c', nome: 'C', rodada: 1, turno: 0, part: [{ id: 'p', tipo: 'livre', nome: 'X', pv: [50, 50] }] }];
    ksave();
    await kfl();
    window.__semResposta = true;
    K.c.data.combates[0].part[0].pv[0] = 40;
    ksave();
    await kfl();
    ksave();
    await kfl();
    igual([m.dados().combates[0].part[0].pv[0], K.c.data.combates[0].part[0].pv[0]], [40, 40]);
  });

  teste('Dois aparelhos: redesenhar não tira o cursor do campo', async () => {
    const id = await ficha('Ana');
    await abre(id);
    await flush();
    if (innerWidth <= 700) await clica('#topm');
    const e = q('[data-k="origem"]');
    e.focus();
    escreve('[data-k="origem"]', 'escrevendo');
    e.setSelectionRange(3, 3);
    const d = JSON.parse(JSON.stringify(banco(id).data));
    d.jogador = 'Outro';
    await sb.from('fichas').update({ data: d }).eq('id', id);
    await flush();
    const a = document.activeElement;
    igual([a.dataset.k, a.value, a.selectionStart, q('[data-k="jogador"]').value], ['origem', 'escrevendo', 3, 'Outro']);
  });

  teste('Dois aparelhos: a campanha junta sessões, pistas e combate', async () => {
    const m = await mesa('M');
    await kview(m.c, 'sessoes');
    await clica('[data-a="k:bl:add:sessoes"]', 60);
    escreve('[data-kb$="|titulo"]', 'Minha sessão');
    const c = JSON.parse(JSON.stringify(m.dados()));
    c.notas = 'Escrito no outro aparelho';
    c.pistas = [{ id: 'p1', titulo: 'Pista do outro', texto: '' }];
    await sb.from('campanhas').update({ data: c }).eq('id', m.c);
    await kfl();
    const d = m.dados();
    igual([d.notas, d.pistas.length, d.sessoes.length, d.sessoes[0].titulo], ['Escrito no outro aparelho', 1, 1, 'Minha sessão']);
    d.notas = 'Mudou de novo';
    __db.campanhas.find((x) => x.id == m.c).updated_at = '2099-01-01';
    await kpuxa();
    igual(K.c.data.notas, 'Mudou de novo');
  });

  teste('Sessão vencida: entra de novo sem perder o que estava escrito', async () => {
    const eu = U.id,
      id = await ficha('Ana');
    await abre(id);
    __fimSessao();
    await ate(() => q('#sfd'), 'janela de entrar de novo');
    f.origem = 'não perder';
    await save();
    igual([banco(id).data.origem, FILA.size, q('#st').textContent], ['', 1, 'entre de novo para salvar']);
    const entra = async (em, s) => {
      q('#sfe').value = em;
      q('#sfp').value = s;
      await clica('#sfb', 60);
    };
    await entra(eu + '@teste.invalid', 'errada');
    igual(q('#sfm').textContent, 'E-mail ou senha incorretos.');
    await entra('outra@teste.invalid', 'certa');
    certo(/outra conta/.test(q('#sfm').textContent), 'aceitou outra conta');
    await entra(eu + '@teste.invalid', 'certa');
    await ate(() => banco(id).data.origem == 'não perder', 'salvar depois de entrar');
    igual([q('#sfd'), FILA.size], [null, 0]);
  });

  teste('Erro que não é de internet não vira “Sem conexão”', async () => {
    await ficha('Ana');
    await list();
    const de = sb.from;
    sb.from = () => ({ select: () => ({ order: async () => ({ data: null, error: { message: 'JWT expired' } }) }) });
    await list();
    sb.from = de;
    igual([OFF, q('.bkpw b')?.textContent == 'Sem conexão.', $$('.card[data-open]').length], [false, false, 1]);
    certo(/sessão venceu/.test(avisos()), 'não explicou o erro');
  });

  teste('Backup completo: leva tudo e volta com a campanha apontando para as cópias', async () => {
    const a = await ficha('Ana', { foto: 'https://x.invalid/storage/v1/object/public/fotos/u/f.jpg' });
    await sb.from('homebrew').insert({ tipo: 'item', nome: 'HB', data: { nome: 'HB' } });
    await sb.from('campanhas').insert({ nome: 'Camp', data: { agentes: [a], combates: [{ id: 'c1', nome: 'Luta', rodada: 2, turno: 0, part: [{ id: 'p1', tipo: 'agente', ref: a, nome: 'Ana', ini: 3 }] }] } });
    // o banco de teste dá ids curtos; o backup de verdade usa uuid
    const uuid = '11111111-2222-3333-4444-555555555555';
    const cria = URL.createObjectURL,
      busca0 = window.fetch;
    let blob;
    URL.createObjectURL = (b) => ((blob = b), cria.call(URL, b));
    window.fetch = async (u) => (/fotos/.test(u) ? new Response(new Blob(['foto'], { type: 'image/jpeg' })) : busca0(u));
    const clique = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = () => {};
    await backupTodos();
    HTMLAnchorElement.prototype.click = clique;
    URL.createObjectURL = cria;
    window.fetch = busca0;
    const o = JSON.parse((await blob.text()).replaceAll(a, uuid));
    igual([o.agentes.length, o.homebrew.length, o.campanhas.length, /^data:image\/jpeg/.test(o.agentes[0].foto)], [1, 1, 1, true]);
    __como('nova');
    await list();
    const d = new DataTransfer();
    d.items.add(new File([JSON.stringify(o)], 'b.json'));
    q('#imp').files = d.files;
    q('#imp').dispatchEvent(new Event('change', { bubbles: true }));
    await responde(true);
    await ate(() => __db.campanhas.some((x) => x.user_id == 'nova'), 'importar a campanha');
    const n = __db.fichas.find((x) => x.user_id == 'nova'),
      c = __db.campanhas.find((x) => x.user_id == 'nova').data;
    igual([c.agentes, c.combates[0].part[0].ref, c.combates[0].rodada, /^https/.test(n.data.foto)], [[n.id], n.id, 2, true]);
    igual(__db.homebrew.filter((x) => x.user_id == 'nova').length, 1);
  });

  teste('Versões da campanha: restaura e desfaz', async () => {
    window.__intervalo = 0;
    const m = await mesa('N');
    await kview(m.c, 'agentes');
    K.c.data.desc = 'primeira';
    ksave();
    await kfl();
    K.c.data.desc = 'segunda';
    ksave();
    await kfl();
    await clica('[data-a="k:edit"]');
    await clica('#kdv', 80);
    const v = __db.versoes_campanha.find((x) => x.data.desc == 'primeira');
    await clica(`[data-vr="${v.id}"]`, 80);
    await kfl();
    igual(m.dados().desc, 'primeira');
    await clica('.toast.und button', 60);
    await kfl();
    igual(m.dados().desc, 'segunda');
    window.__intervalo = undefined;
  });

  teste('Imprimir: sai a ficha inteira, com o que está nas outras abas', async () => {
    await abre(
      await ficha('Ana <b>', {
        atq: [{ nome: 'ATQ1', dano: '1d6' }],
        hab: [{ nome: 'HAB1', descrição: 'texto hab' }],
        rit: [{ nome: 'RIT1', efeito: 'texto rit' }],
        inv: [{ item: 'INV1', espaços: '2' }],
        historico: 'HISTORIA1',
        diario: [{ d: '2026-01-02', t: 'DIARIO1' }],
      }),
    );
    dispatchEvent(new Event('beforeprint'));
    const t = q('#papel').textContent;
    igual('Ana <b>,ATQ1,HAB1,texto hab,RIT1,texto rit,INV1,HISTORIA1,DIARIO1,02/01/2026,Furtividade'.split(',').filter((x) => !t.includes(x)), []);
    igual(q('#papel').querySelectorAll('.ppe>div').length, 28);
    dispatchEvent(new Event('afterprint'));
    igual([q('#papel'), document.body.classList.contains('imp')], [null, false]);
  });

  teste('Celular: a ficha começa logo e o topo abre para editar', async () => {
    const m = await mesa('O');
    m.jogador();
    await abre(m.jf);
    await ate(() => !q('#mst').hidden, 'tira da mesa');
    if (innerWidth > 700) return igual([getComputedStyle(q('.topm')).display, getComputedStyle(q('.top')).display], ['none', 'flex']);
    const y = Math.round(q('.cols').getBoundingClientRect().top + scrollY);
    certo(y <= 330, 'o conteúdo começa em ' + y);
    igual(getComputedStyle(q('.top')).display, 'none');
    await clica('#topm');
    igual(getComputedStyle(q('.top')).display, 'flex');
    escreve('[data-k="nome"]', 'Trocado');
    igual(q('#topm b').textContent, 'Trocado');
    await clica('.mtb [data-mt="1"]');
    certo($$('.bxs').some((e) => e.offsetParent && e.textContent.includes('Próximo teste')), 'sem o próximo teste nas perícias');
  });

  // mestre no combate com a ficha de um jogador e ameaças
  const luta = async (n, am = 1, extra) => {
    const m = await mesa(n, extra);
    await kview(m.c, 'combates');
    await clica('[data-a="k:cmb"]');
    if (am) {
      await clica('[data-a="k:cm:add"]', 60);
      escreve('#cs', 't:0');
      escreve('#cq', String(am));
      await clica('#cadd');
    }
    return { ...m, ag: K.cm.part[0], am: K.cm.part.slice(1) };
  };

  teste('Ataques de ameaça: lê os formatos do catálogo e do homebrew', async () => {
    const le = (s) => leAtaque(s).map((a) => [a.nome, a.n, a.b, a.D.map((x) => x.f + ' ' + x.tipo).join(' + '), a.lim, a.mul]);
    igual(le('PADRÃO – Agredir: GARRAS — Corpo a corpo, 2x — Teste 5d20+40 — Dano 4d10 Sangue — 30 Sangue — Crítico x3'), [['GARRAS', 5, 40, '4d10 sangue + 30 sangue', 20, 3]]);
    igual(le('PADRÃO – Agredir: A — Corpo a corpo — Teste 4d20+10 — Dano 1d8 Corte — 5 Corte; B — Corpo a corpo, 2x — Teste 4d20+10 — Dano 1d6 Corte — 5 Corte, crítico 19'), [
      ['A', 4, 10, '1d8 corte + 5 corte', 20, 1],
      ['B', 4, 10, '1d6 corte + 5 corte', 19, 2],
    ]);
    igual(le('X: Y — Distância (Curto), 2x — Teste 5d20+25 — Dano 3d6 Morte — 30 Morte + 3d8 Mental'), [['Y', 5, 25, '3d6 morte + 30 morte + 3d8 mental', 20, 1]]);
    igual(le('X: Y — Corpo a corpo — Teste 3d20 — Dano 2d8 Impacto — 8 Impacto, + 2d12 Morte')[0][3], '2d8 impacto + 8 impacto + 2d12 morte');
    igual(le('Garras: Corpo a corpo — Teste 3d20+10 — Dano 2d8+5'), [['Garras', 3, 10, '2d8  + 5 ', 20, 1]]);
    igual(le('Mordida: Corpo a corpo - Teste 2d20+5 - Dano 1d6+2 perfuração (veneno DT 15)'), [['Mordida', 2, 5, '1d6 perfuracao + 2 perfuracao', 20, 1]]);
    igual([le('PADRÃO – Agredir: Z — Corpo a corpo — Teste ? — Dano ?'), le('texto solto')], [[], []]);
  });

  teste('Ameaça ataca: compara com a Defesa, aplica o dano e desfaz', async () => {
    const m = await luta('P', 1, { res: 'corte 3' }),
      antes = pvDe(m.jf);
    sorte(20);
    await clica(`[data-a="k:cm:atk:${m.am[0].id}"]`);
    certo(/Defesa 12/.test(q('#akf').textContent), 'defesa do alvo: ' + q('#akf').textContent);
    escreve('#akm', true);
    await clica('#ako');
    // 1d8 dobrado no crítico (16) + 4 de corte, menos a resistência 3, mais 6 de morte
    igual(q('#dnf').value, '23', q('#akr').textContent);
    certo(/crítico x2/.test(q('#akr').textContent), 'sem crítico');
    await clica('#akb');
    q('#hm').remove();
    await kfl();
    igual(pvDe(m.jf), antes - 23);
    certo(/ataca Bia P: acerto crítico, 23 de dano/.test(__db.rolagens.at(-1).texto), 'mesa: ' + __db.rolagens.at(-1).texto);
    await clica('.toast.und button');
    await kfl();
    igual(pvDe(m.jf), antes, 'desfazer');
    sorte(1);
    await clica(`[data-a="k:cm:atk:${m.am[0].id}"]`);
    await clica('#ako');
    igual([/errou/.test(q('#akr').textContent), q('#dnf').value], [true, '']);
  });

  teste('Dano em área: metade, resistência de cada um e um desfazer só', async () => {
    const m = await luta('Q', 2),
      antes = pvDe(m.jf);
    await clica('[data-a="k:cm:area"]');
    escreve('#dnv', '31', 'change');
    escreve('#dnt', 'sangue', 'change');
    for (const p of m.am) await clica(`[data-ar="${p.id}"]`);
    await clica(`[data-am="${m.ag.id}"]`);
    igual(q(`[data-av="${m.am[0].id}"]`).textContent, '−11 PV (resistência 20)');
    await clica('#dnb');
    await kfl();
    igual([m.am.map((p) => p.pv[0]), pvDe(m.jf)], [[89, 89], antes - 15]);
    await clica('.toast.und button');
    await kfl();
    igual([m.am.map((p) => p.pv[0]), pvDe(m.jf)], [[100, 100], antes]);
  });

  teste('Combate: desfazer toques, remover e zerar; voltar o turno', async () => {
    const m = await luta('R', 2),
      [a, b] = m.am;
    for (let i = 0; i < 3; i++) await clica(`[data-a="k:cm:hp:${a.id}:pv:-5"]`);
    certo(/−15 PV/.test(q('.toast.und').textContent), 'juntou: ' + q('.toast.und').textContent);
    await clica('.toast.und button');
    igual(a.pv[0], 100);
    m.ag.ini = 30;
    a.ini = 20;
    b.ini = 10;
    K.cm.turno = 1;
    kcmv(K.cm.id);
    await clica(`[data-a="k:cm:rm:${m.ag.id}"]`);
    igual([K.cm.part.length, kord()[K.cm.turno].id], [2, a.id]);
    await clica('.toast.und button');
    igual([K.cm.part.length, kord()[K.cm.turno].id], [3, a.id]);
    await clica('[data-a="k:cm:zero"]');
    igual(K.cm.part.length, 0);
    await clica('.toast.und button');
    igual(K.cm.part.length, 3);
    // efeito de 1 rodada que acaba ao passar o turno volta quando o turno volta
    K.cm.turno = 0;
    K.cm.ef = [{ id: 'e1', nome: 'Lento', alvo: m.ag.id, rest: 1, em: a.id, cond: true }];
    await kcondSet(m.ag, 'Lento', true);
    await clica('[data-a="k:cm:next"]', 60);
    igual([K.cm.ef.length, banco(m.jf).data.cond], [0, []]);
    await clica('[data-a="k:cm:prev"]', 60);
    igual([K.cm.turno, K.cm.ef.length, banco(m.jf).data.cond], [0, 1, ['Lento']]);
    K.cm.rodada = 1;
    await clica('[data-a="k:cm:prev"]');
    igual([K.cm.turno, K.cm.rodada], [0, 1], 'voltou antes do começo');
    K.c.data.combates.unshift({ id: 'outro', nome: 'Outro', rodada: 1, turno: 0, part: [] });
    await kact('k:tab:combates');
    // dois toques seguidos, antes de a tela mudar
    const x = q('[data-a="k:cm:del:outro"]');
    x.dataset.held = '1';
    x.click();
    x.dataset.held = '1';
    x.click();
    await espera(60);
    igual(K.c.data.combates.map((y) => y.nome), ['Combate 1'], 'apagou mais do que devia');
    await clica('[data-a^="k:cm:del"]', 60);
    igual(K.c.data.combates.length, 0);
    await clica('.toast.und button', 60);
    igual(K.c.data.combates.length, 1);
  });

  teste('Combate no celular: barra do turno presa e cartões curtos', async () => {
    await luta('S', 7);
    igual(getComputedStyle(q('.cmf')).position, 'sticky');
    const alt = q('main').scrollHeight;
    if (innerWidth <= 900) {
      certo(alt < 1250, '8 participantes ocupam ' + alt + ' px');
      const c = $$('.cmr.min')[0];
      igual(getComputedStyle(c.querySelector('.hp')).display, 'none');
      await clica(c.querySelector('.cmn'));
      certo(getComputedStyle(c.querySelector('.hp')).display != 'none', 'não abriu');
    } else certo(!$$('.cmr .hp').some((e) => getComputedStyle(e).display == 'none'), 'no PC tem que aparecer tudo');
  });

  teste('Iniciativa: cada jogador rola a sua e a ordem se ajeita', async () => {
    const m = await luta('T');
    sorte(5);
    await clica('[data-a="k:cm:roll"]');
    await responde(true);
    await kfl();
    igual([m.ag.esp, kord()[0].id], [true, m.am[0].id]);
    certo(/Esperando: Bia T/.test(q('.cmf').textContent), 'não diz quem falta');
    m.jogador();
    await abre(m.jf);
    sorte(20);
    await clica(await ate(() => q('[data-pdi]'), 'pedido na ficha'), 80);
    igual(__db.rolagens.at(-1).total, 20);
    m.mestre();
    await kload();
    await combate(m.c + '|' + m.dados().combates[0].id);
    await aoVivo();
    await kfl();
    const p = K.cm.part[0];
    igual([p.ini, p.esp, kord()[K.cm.turno].id, m.dados().pedido], [20, undefined, p.id, null]);
    // de novo, mas o mestre rola por quem não respondeu
    await clica('[data-a="k:cm:roll"]');
    await responde(true);
    await clica('[data-a="k:cm:inip"]');
    igual([K.cm.part.some((x) => x.esp), q('[data-a="k:cm:inip"]')], [false, null]);
  });

  teste('Ritual no combate: vira efeito, sustenta com PE e o jogador encerra', async () => {
    const m = await luta('U', 1, { rit: [{ nome: 'Véu', círculo: '1', duração: 'sustentada' }] });
    K.c.data.ativo = K.cm.id;
    ksave();
    await kfl();
    m.jogador();
    await abre(m.jf);
    await ate(() => MSD, 'mesa na ficha');
    await clica('[data-tab="rit"]');
    f.pe[0] = 5;
    await clica('[data-conj]');
    igual(q('#cjd').value, 'sustentada');
    escreve('#cja', m.am[0].id);
    await clica('#cjb', 80);
    igual(m.dados().combates[0].ef.map((e) => [e.nome, e.alvo, e.t, e.rest]), [['Véu', m.am[0].id, 'sus', null]]);
    await ate(() => /Véu em Ameaça 1 \(sustentado\)/.test(q('#mst').textContent), 'efeito na tira');
    igual(f.pe[0], 4);
    const b = await ate(() => q('[data-esu]'), 'botão de sustentar na sua vez');
    b.click();
    igual(f.pe[0], 3);
    m.mestre();
    await kload();
    await combate(m.c + '|' + m.dados().combates[0].id);
    certo(/Véu \(sustentado\)/.test(q('main').textContent), 'o mestre não vê');
    await clica('[data-a="k:cm:next"]');
    await clica('[data-a="k:cm:next"]');
    igual(K.cm.ef.length, 1, 'sustentado não conta rodada');
    await kfl();
    m.jogador();
    await abre(m.jf);
    await clica('[data-eff]', 80);
    igual(m.dados().combates[0].ef.length, 0);
  });

  teste('Pista com teste: só quem passa recebe', async () => {
    const m = await mesa('V');
    await kview(m.c, 'pistas');
    await clica('[data-a="k:bl:add:pistas"]', 60);
    escreve('[data-kb$="|titulo"]', 'Diário rasgado');
    escreve('[data-kb$="|per"]', 'Luta', 'change');
    escreve('[data-kb$="|dt"]', '15');
    await clica('[data-a^="k:bl:teste"]', 100);
    certo(/pista “Diário rasgado”/.test(q('#pdr').textContent), 'mestre: ' + q('#pdr').textContent);
    const ve = async () => (await sb.rpc('diario_mesa', { p_campanha: m.c })).data.pistas.length;
    m.jogador();
    igual(await ve(), 0);
    await abre(m.jf);
    sorte(5);
    await clica(await ate(() => q('[data-pdi]'), 'pedido'), 80);
    igual(await ve(), 0, 'falhou e recebeu');
    m.mestre();
    await kpuxa();
    await kview(m.c, 'pistas');
    await clica('[data-a^="k:bl:teste"]', 100);
    m.jogador();
    await abre(m.jf);
    sorte(20);
    await clica(await ate(() => q('[data-pdi]'), 'pedido de novo'), 80);
    igual(await ve(), 1, 'passou e não recebeu');
    m.mestre();
    await kpuxa();
    await kview(m.c, 'pistas');
    igual([q('[data-kbq]').value, q('[data-a^="k:bl:para"]').classList.contains('on')], ['s', true]);
    await clica('[data-a^="k:bl:para"]', 60);
    await kfl();
    m.jogador();
    igual(await ve(), 0, 'tirar a pista de alguém');
    m.mestre();
    escreve('[data-kbq]', 't', 'change');
    await espera(60);
    await kfl();
    m.jogador();
    igual(await ve(), 1, 'todos veem');
  });

  teste('Fim de missão: jogador e agente do mestre recebem NEX e prestígio', async () => {
    const m = await mesa('W'),
      meu = await ficha('Do mestre', { nex: '5%' });
    m.dados().agentes = [meu];
    await kload();
    await kview(m.c, 'agentes');
    await clica('[data-a="k:missao"]');
    igual($$('[data-ms]').length, 2);
    escreve('#msn', 'O <b>Farol');
    escreve('#msp', '25');
    await clica('#msb', 100);
    igual([__db.entregas.at(-1).item, banco(meu).data.pend], [{ missao: { nome: 'O <b>Farol', nex: 1, pp: 25 } }, [{ nome: 'O <b>Farol', nex: 1, pp: 25 }]]);
    const recebe = async (id, nex) => {
      await abre(id);
      await responde(true);
      await ate(() => q('#nub'), 'escolhas do NEX');
      await clica('#nub', 60);
      await flush();
      const d = banco(id).data;
      igual([d.nex, d.prestigio, d.patente, (d.pend || []).length], [nex, 25, 'Operador', 0]);
    };
    await recebe(meu, '10%');
    m.jogador();
    await recebe(m.jf, '15%');
    igual(__db.entregas.filter((e) => e.ficha_id == m.jf).length, 0);
  });

  teste('Próxima sessão: mestre marca, jogador responde, mestre vê', async () => {
    const m = await mesa('X');
    await kview(m.c, 'sessoes');
    escreve('#pxq', '2099-05-06T20:00');
    escreve('#pxo', 'Tragam dados');
    await clica('[data-a="k:prox:ok"]', 100);
    m.jogador();
    await klist();
    certo(/06\/05.*Tragam dados/.test(q('.pxt').textContent), 'data: ' + q('.pxt').textContent);
    await clica('[data-prs*="|sim|"]', 60);
    igual(q('[data-prs*="|sim|"]').getAttribute('aria-pressed'), 'true');
    await klist();
    certo(q('[data-prs*="|sim|"]').classList.contains('on'), 'não lembrou a resposta');
    m.mestre();
    await kload();
    await kview(m.c, 'sessoes');
    await ate(() => /Bia X.*Vou/.test(q('#pxr').textContent), 'resposta para o mestre');
    igual(q('#pxq').value, '2099-05-06T20:00');
    escreve('#pxq', '2099-05-07T20:00');
    await clica('[data-a="k:prox:ok"]', 100);
    await ate(() => /sem resposta/.test(q('#pxr').textContent), 'data nova pede resposta nova');
  });

  teste('Tela da mesa: turnos e pistas de todos, sem segredos', async () => {
    const m = await luta('Y');
    m.am[0].sec = true;
    Object.assign(K.c.data, {
      ativo: K.cm.id,
      notas: 'SEGREDO',
      pedido: { id: 'q', per: 'Luta', dt: 17, ver: false },
      pistas: [
        { id: '1', titulo: 'Para todos', texto: 'aberta', pub: true },
        { id: '2', titulo: 'Só da Bia', texto: 'x', pub: true, so: true, para: [m.jf] },
        { id: '3', titulo: 'Guardada', texto: 'x' },
      ],
    });
    ksave();
    await kfl();
    await tela(m.c);
    const t = q('#tela').textContent;
    igual(['???', 'Bia Y', 'Para todos', 'Teste de Luta'].filter((x) => !t.includes(x)), []);
    igual(['Ameaça 1', 'SEGREDO', 'Só da Bia', 'Guardada', '17'].filter((x) => t.includes(x)), []);
    igual(getComputedStyle(q('header')).display, 'none');
    igual(quais(), [m.c]);
    document.body.classList.remove('mtela');
  });

  teste('Busca: acha agente, campanha, sessão, pista e homebrew da conta', async () => {
    await ficha('Zoraide');
    await sb.from('campanhas').insert({ nome: 'Zona Zero', data: { sessoes: [{ id: 's', titulo: 'Zepelim', texto: '' }], pistas: [{ id: 'p', titulo: 'Pista', texto: 'zinco' }] } });
    await sb.from('homebrew').insert({ tipo: 'habilidade', nome: 'Zelo', data: { nome: 'Zelo', texto: '' } });
    await clica('nav a[data-a="busca"]', 80);
    const acha = (t) => {
      escreve('#bq', t);
      return $$('.bhit.meu b').map((x) => x.textContent);
    };
    igual([acha('zoraide'), acha('zona zero'), acha('zepelim'), acha('zinco'), acha('zelo')], [['Zoraide'], ['Zona Zero', 'Pista', 'Zepelim'], ['Zepelim'], ['Pista'], ['Zelo']]);
    acha('zepelim');
    await clica('.bhit.meu', 100);
    igual([K.c.nome, K.tab], ['Zona Zero', 'sessoes']);
    await clica('nav a[data-a="busca"]', 80);
    acha('zoraide');
    await clica('.bhit.meu', 60);
    igual(f.nome, 'Zoraide');
  });

  teste('Conta: troca a senha, limpa fotos sem uso e apaga tudo', async () => {
    const eu = U.id,
      velha = '2020-01-01T00:00:00Z',
      nome = (n) => n.repeat(8) + '-1111-1111-1111-111111111111.jpg',
      foto = (n, em) => ({ name: eu + '/' + nome(n), created_at: em, metadata: { size: 1e6 } });
    window.__fotos = [foto('a', velha), foto('b', velha), foto('c', new Date().toISOString()), { ...foto('d', velha), name: 'outro/' + nome('d') }];
    await ficha('Ana', { foto: 'https://x.invalid/fotos/' + eu + '/' + nome('a') });
    await list();
    await clica('[data-a="conta"]');
    escreve('#ctp', 'errada');
    escreve('#ctn', 'nova-senha');
    avisos();
    await clica('#ctb', 60);
    certo(/atual está errada/.test(avisos()), 'aceitou a senha errada');
    escreve('#ctp', 'certa');
    await clica('#ctb', 60);
    certo(__pedidos.includes('senha nova-senha'), 'não trocou');
    await clica('[data-a="conta"]');
    await clica('#ctf', 60);
    await responde(true);
    igual(__fotos.map((x) => x.name[x.name.indexOf('/') + 1]), ['a', 'c', 'd'], 'só a velha e sem uso');
    await clica('#cta');
    escreve('#apc', 'certa');
    certo(q('#apb').disabled, 'liberou sem escrever APAGAR');
    escreve('#apt', 'APAGAR');
    await clica('#apb', 100);
    igual([__db.fichas.filter((x) => x.user_id == eu).length, __fotos.length, U, !!q('.auth-box')], [0, 1, null, true]);
  });

  teste('Sair com mudança sem salvar pergunta antes', async () => {
    const id = await ficha('Ana');
    await abre(id);
    __rede = false;
    escreve('[data-k="origem"]', 'pendente');
    sair();
    await responde(false);
    igual([!!U, FILA.size], [true, 1]);
    __rede = true;
    await flush();
    igual([banco(id).data.origem, FILA.size], ['pendente', 0]);
    await sair();
    igual([U, HB, F.length], [null, null, 0]);
  });

  // parte e de: roda só um pedaço da lista; filtro: só os testes com esse texto no nome
  return async (parte = 0, de = 1, filtro = '') => {
    const R = [],
      erros = [];
    addEventListener('error', (e) => e.message && erros.push(e.message));
    addEventListener('unhandledrejection', (e) => erros.push(String((e.reason && e.reason.stack) || e.reason).slice(0, 300)));
    let n = 0;
    for (const t of T) {
      if (n++ % de != parte || !new RegExp(filtro, 'i').test(t.nome)) continue;
      localStorage.clear();
      sorte(0);
      erros.length = 0;
      window.__rede = true;
      $$('.toast,#hm,dialog').forEach((x) => x.remove());
      __como('conta' + n);
      HB = null;
      dirty = SEMS = OFF = false;
      FILA.clear();
      KF.clear();
      HIS = [];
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
      R.push({ n, nome: t.nome, erro });
    }
    return R;
  };
})();
