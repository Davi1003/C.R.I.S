# C.R.I.S

Ficha de agente, consulta de ameaças, rituais e itens para **Ordem Paranormal RPG**.

> Fã-site não oficial. Ordem Paranormal é marca e obra de seus respectivos autores e editoras. Este projeto não é afiliado nem endossado por eles.

## O que tem aqui

- `index.html`: o app inteiro (ficha, combate, campanhas, homebrew, busca).
- `efeitos.css` / `efeitos.js`: efeitos visuais usados pelo app.
- `efeitos-demo.html`: página de demonstração dos efeitos.
- `schema.sql`: cria o banco inteiro (tabelas, permissões, funções e espaço das fotos).
- `sw.js`, `manifest.json` e `icone-*.png`: instalar no celular e abrir sem internet.
- `exemplos/`: modelos fictícios dos arquivos de dados.
- `testes/`: testes automáticos, com banco e dados de mentira.

## O que não tem aqui

Os dados de jogo não estão neste repositório, por direitos autorais e por dados pessoais:

- `dados.js`: classes, origens, rituais, itens e ameaças.
- `ataques.js`: ataques das ameaças.
- `fichas.js`: números das fichas das ameaças.
- `config.js`: configuração do banco (URL e chave pública).

Sem esses arquivos, o app abre mas não carrega o conteúdo. Para rodar com dados próprios, crie os arquivos com a mesma estrutura, usando só conteúdo que você tenha direito de usar.

## Banco de dados

O app usa Supabase para salvar fichas, homebrew e campanhas. Para montar o seu:

1. Crie um projeto no Supabase, abra o SQL Editor, cole o `schema.sql` inteiro e rode uma vez. Ele já ativa o RLS: cada conta só enxerga o que é dela.
2. Coloque a URL e a chave pública (publishable) no `config.js`. Nunca use a chave `service_role` no site.
3. Para "Esqueci a senha" funcionar para todos, configure um SMTP próprio em Authentication. O e-mail padrão do Supabase só envia para a equipe do projeto.

## Uso

Abra `index.html` no navegador, ou publique a pasta com GitHub Pages.

- **Vários aparelhos:** a mesma ficha ou campanha pode ficar aberta em mais de um. O app junta as mudanças; se os dois mudarem o mesmo campo, fica o da tela e ele avisa.
- **Backup:** em Agentes, "Backup completo" guarda agentes, homebrew e campanhas num arquivo só, com as fotos. "Importar" traz tudo de volta como cópias novas.
- **Tela da mesa:** o botão na campanha abre uma janela para a TV ou para compartilhar, só com o que todos podem ver.
- **Conta:** trocar senha, apagar fotos sem uso, sair e apagar a conta ficam no botão "Conta".

Instalar no celular e abrir sem internet só funcionam com o site publicado em https, não com o arquivo aberto direto do computador.

Opcional: imagens das ameaças em `img/ameacas/<slug>-profile.webp`, com o `slug` de cada ameaça do `dados.js`.

## Testes

Com o Node 22 ou mais novo e o Edge, Chrome ou Brave instalado:

```
node testes/rodar.mjs
node testes/rodar.mjs combate
```

Com uma palavra no fim, roda só os testes que têm essa palavra no nome.

Abre o app num navegador invisível, no tamanho de PC e de celular, e usa um banco de mentira na memória. Não toca no seu Supabase nem precisa de internet.
