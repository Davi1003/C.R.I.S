// Roda os testes do C.R.I.S. num navegador invisível, no tamanho de PC e de celular.
// Uso, na pasta do projeto: node testes/rodar.mjs
// Só alguns: node testes/rodar.mjs combate (roda os que têm essa palavra no nome)
// Precisa do Node 22 ou mais novo e do Edge, Chrome ou Brave. Não usa internet nem o seu banco.
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const aqui = path.dirname(fileURLToPath(import.meta.url)),
  raiz = path.dirname(aqui),
  tipos = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png' };
const NAVEGADORES = [
  process.env.NAVEGADOR,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter((x) => x && fs.existsSync(x));
if (!NAVEGADORES.length) {
  console.error('Nenhum navegador encontrado. Informe o caminho na variável NAVEGADOR.');
  process.exit(2);
}

// O index.html de verdade, com o banco e os dados trocados pelos de teste
const pagina = () =>
  fs
    .readFileSync(path.join(raiz, 'index.html'), 'utf8')
    .replace(/<script src="https:\/\/cdn[^"]*supabase[^"]*">/, '<script src="testes/banco-falso.js">')
    .replace(/<script src="config\.js">/, '<script src="testes/config-falso.js">')
    .replace(/<script src="dados\.js">/, '<script src="testes/dados-teste.js">')
    .replace(/<script src="(fichas|ataques)\.js"><\/script>/g, '')
    .replace(/<link href="https:[^>]*>/, '')
    .replace('</body>', () => '<script src="testes/testes.js"></script></body>');
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const manda = (t, b) => (res.writeHead(200, { 'content-type': t }), res.end(b));
  if (u == '/') return manda('text/html', pagina());
  if (u == '/testes/config-falso.js') return manda('text/javascript', "window.CRIS_CONFIG={url:'http://teste.invalid',key:'teste'}");
  const f = path.join(raiz, u);
  if (!f.startsWith(path.join(raiz, 'testes') + path.sep) || !fs.existsSync(f)) return res.writeHead(404).end();
  manda(tipos[path.extname(f)] || 'text/plain', fs.readFileSync(f));
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${srv.address().port}/`,
  dorme = (ms) => new Promise((r) => setTimeout(r, ms));

async function roda(largura, altura, parte, de) {
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'cris-teste-')),
    nav = spawn(
      NAVEGADORES[0],
      ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + perfil, '--no-first-run', '--disable-extensions', '--disable-background-timer-throttling', 'about:blank'],
      { stdio: 'ignore' },
    );
  let ws;
  try {
    let porta;
    for (let i = 0; i < 80 && !porta; i++) {
      await dorme(100);
      try {
        porta = fs.readFileSync(path.join(perfil, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      } catch {}
    }
    if (!porta) throw Error('o navegador não abriu');
    const alvo = (await (await fetch(`http://127.0.0.1:${porta}/json`)).json()).find((t) => t.type == 'page');
    ws = new WebSocket(alvo.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let n = 0;
    const espera = {};
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (espera[d.id]) espera[d.id](d);
    };
    const cmd = (method, params = {}) =>
      new Promise((r) => {
        espera[++n] = r;
        ws.send(JSON.stringify({ id: n, method, params }));
      });
    const js = async (expression) => {
      const d = (await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result;
      if (d.exceptionDetails) throw Error(d.exceptionDetails.exception?.description || d.exceptionDetails.text);
      return d.result.value;
    };
    await cmd('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: false });
    await cmd('Page.navigate', { url });
    for (let i = 0; i < 100; i++) {
      await dorme(50);
      if (await js("typeof TESTES=='function' && !!document.querySelector('header')").catch(() => 0)) break;
    }
    return await js(`TESTES(${parte}, ${de}, ${JSON.stringify(process.argv[2] || '')})`);
  } finally {
    ws?.close();
    nav.kill();
    await dorme(300);
    try {
      fs.rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {}
  }
}

let falhas = 0;
try {
  // os dois tamanhos ao mesmo tempo, cada um dividido em partes, cada parte no seu navegador
  const PARTES = 3,
    tamanhos = [
      ['PC (1300 px)', 1300, 900],
      ['Celular (390 px)', 390, 844],
    ].map(([nome, l, a]) => [nome, Promise.all(Array.from({ length: PARTES }, (_, i) => roda(l, a, i, PARTES)))]);
  await Promise.all(tamanhos.map((x) => x[1]));
  for (const [nome, p] of tamanhos) {
    const res = (await p).flat().sort((a, b) => a.n - b.n);
    console.log('\n' + nome);
    for (const r of res) {
      if (r.erro) falhas++;
      console.log((r.erro ? '  FALHOU  ' : '  ok      ') + r.nome + (r.erro ? '\n          ' + r.erro : ''));
    }
  }
  console.log(falhas ? `\n${falhas} teste(s) com falha.` : '\nTudo certo.');
} catch (e) {
  falhas = 1;
  console.error('Não foi possível rodar os testes: ' + e.message);
}
srv.close();
srv.closeAllConnections();
process.exit(falhas ? 1 : 0);
