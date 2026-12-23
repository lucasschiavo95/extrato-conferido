# Extrato conferido

Entra extrato bancário em PDF ou foto de recibo, sai planilha conferida. Protótipo para escritórios de contabilidade, com documentos fictícios.

A página roda como artefato do claude.ai: a leitura e os downloads usam recursos de lá. Aberta em outro lugar, ela mostra o exemplo e as conferências, mas não lê documentos nem baixa arquivos.

## O que a demo faz

- Lê PDF com texto, PDF escaneado e foto (JPG, PNG, WebP), até 12 páginas por arquivo.
- Compara cada valor com o texto do PDF. Valor que não está lá vira pendência.
- Soma tudo e compara com o saldo inicial, o final e os do meio.
- Aponta lançamento repetido, data fora do período, conta duvidosa e leitura de foto.
- Aprende a conta escolhida para cada pessoa ou empresa e aceita o plano de contas do escritório.
- Exporta Excel, CSV em partida dobrada e OFX.

## O que ficou de fora, de propósito

- Login, vários clientes e histórico. Fechou a página, os lançamentos somem.
- Integração com sistema contábil. O CSV é genérico.
- WhatsApp, cobrança de documentos e nota fiscal eletrônica.
- Cálculo de imposto ou retenção.

## Cuidado com dados

A demo é para documentos fictícios. O arquivo enviado vai para o Claude pela conta de quem está usando. Não use extrato de cliente sem autorização do escritório.

## Limites conhecidos

- Os totais só são verificáveis quando o extrato traz saldo inicial e final.
- Em foto não há texto para comparar, então todo lançamento de foto pede conferência humana.
- O OFX não leva a conta escolhida nem os recibos pagos em dinheiro.
- A leitura real pelo Claude ainda não foi medida. O teste de tela usa uma IA simulada.
- O OFX passou em um leitor independente, mas não foi importado em nenhum sistema contábil.
- Quem abrir a página sem conta no Claude não consegue ler documentos nem baixar arquivos.

## Arquivos

- `site/nucleo.js`: regras, conferências e exportação, sem tela e sem IA.
- `site/leitura.js`: abre PDF e foto e pede a leitura ao Claude.
- `site/app.js` e `site/index.html`: a tela.
- `site/exemplos/`: documentos fictícios, criados por `ferramentas/gerar_exemplos.py`.
- `testes/`: `npm test` para as regras; `NODE_PATH=$(npm root -g) node testes/tela.mjs` para a tela, com IA simulada e Playwright.

O pdf.js (Apache 2.0) está em `site/lib/`. As fontes dos documentos fictícios, Caveat e Share Tech Mono, são OFL.
