# C.R.I.S

Ficha de agente, consulta de ameaças, rituais e itens para **Ordem Paranormal RPG**.

> Fã-site não oficial. Ordem Paranormal é marca e obra de seus respectivos autores e editoras. Este projeto não é afiliado nem endossado por eles.

## O que tem aqui

- `index.html`: o app inteiro (ficha, combate, campanhas, homebrew, busca).
- `efeitos.css` / `efeitos.js`: efeitos visuais usados pelo app.
- `efeitos-demo.html`: página de demonstração dos efeitos.

## O que não tem aqui

Os dados de jogo não estão neste repositório, por direitos autorais e por dados pessoais:

- `dados.js`: classes, origens, rituais, itens e ameaças.
- `ataques.js`: ataques das ameaças.
- `fichas.js`: números das fichas das ameaças.
- `config.js`: configuração do banco (URL e chave pública).

Sem esses arquivos, o app abre mas não carrega o conteúdo. Para rodar com dados próprios, crie os arquivos com a mesma estrutura, usando só conteúdo que você tenha direito de usar.

## Banco de dados

O app usa Supabase para salvar fichas, homebrew e campanhas. A chave pública fica em `config.js`. Ative RLS nas tabelas antes de usar, senão qualquer pessoa com o site lê os dados.

## Uso

Abra `index.html` no navegador, ou publique a pasta com GitHub Pages.
