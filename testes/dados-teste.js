// Conteúdo inventado, só para os testes. Não tem texto de livro nenhum.
(() => {
  const classe = (n) => ({
    nome: n,
    resumo: 'Classe de teste.',
    caracteristicas: { 'PONTOS DE VIDA INICIAIS': 'teste' },
    nex: ['5%', '10%', '15%', '20%', '25%', '30%', '35%', '40%', '45%', '50%', '55%', '60%', '65%', '70%', '75%', '80%', '85%', '90%', '95%', '99%'].map(
      (x, i) => [x, { 1: 'Habilidade de trilha', 2: 'Poder de teste', 3: 'Aumento de atributo', 6: 'Grau de treinamento', 7: 'Habilidade de trilha' }[i] || (i == 9 ? 'Aumento de atributo, versatilidade' : 'Nada (1 PE, +5)')],
    ),
    habilidades: [{ nome: 'Habilidade inicial ' + n, texto: 'Texto de teste.' }],
    poderes: [
      { nome: 'Poder A', texto: 'Texto do poder A.' },
      { nome: 'Poder B', texto: 'Texto do poder B.' },
    ],
    trilhas: ['Trilha Um', 'Trilha Dois'].map((t) => ({
      nome: t,
      resumo: 'Trilha de teste.',
      habilidades: [
        { nome: 'NEX 10% - ' + t + ' I', texto: 'Texto I.' },
        { nome: 'NEX 40% - ' + t + ' II', texto: 'Texto II.' },
      ],
    })),
  });
  window.CRIS_DADOS = {
    classes: { Combatente: classe('Combatente'), Especialista: classe('Especialista'), Ocultista: classe('Ocultista') },
    origens: [{ nome: 'Origem de teste', poder: 'Poder de origem', texto: 'Texto.', pericias: 'Luta e Vontade' }],
    paranormais: [{ grupo: 'Energia', nome: 'Paranormal X', texto: 'Texto paranormal.' }],
    rituais: [
      ...['Um', 'Dois', 'Três', 'Quatro'].map((n) => ({ nome: 'Inicial ' + n, circulo: 1, elemento: 'Morte', duracao: 'cena', efeito: 'Efeito.' })),
      { nome: 'Ritual de teste', circulo: 2, elemento: 'Sangue', normal: '2d6', discente: '4d6', verdadeiro: '', efeito: 'Efeito.\nDiscente (+3 PE): mais forte.\nVerdadeiro (+7 PE): muito mais forte.' },
    ],
    itens: [
      { aba: 'Geral', nome: 'Lanterna de teste', sub: 'Geral', elem: '', categoria: '0', espacos: '1', defesa: '', texto: 'Ilumina.' },
      { aba: 'Armas', nome: 'Faca de teste', sub: 'Corpo a corpo', elem: '', categoria: '0', espacos: '1', dano: '1d4', critico: '19', tipo: 'corte', texto: '' },
      { aba: 'Munições', nome: 'Balas de teste', sub: 'Munições', elem: '', categoria: '0', espacos: '1', defesa: '', texto: '' },
    ],
    ameacas: Array.from({ length: 8 }, (_, i) => ({ nome: 'Ameaça ' + (i + 1), vd: 20 * (i + 1), tipo: 'criatura', tam: 'médio', elem: 'Sangue', slug: 'ameaca-' + (i + 1) })),
    pericias: { Luta: ['Texto de teste.', [['Uso', 'Texto.']]] },
  };
  window.CRIS_FICHAS = {};
  window.CRIS_DADOS.ameacas.forEach((a) => {
    window.CRIS_FICHAS[a.slug] = { a: [1, 1, 1, 1, 1], pv: 100, def: 15, des: '9m', res: 'Balístico 10, Sangue 20', vuln: 'Morte', imun: 'Dano de Fogo', per: 'Iniciativa 2d20+5', nota: '' };
  });
  window.CRIS_ATAQUES = { 'ameaca-1': ['PADRÃO – Agredir: GOLPE — Corpo a corpo, 2x — Teste 2d20+5 — Dano 1d8 Corte — 4 Corte, + 6 Morte, crítico 19'] };
})();
