# Extrato conferido

Entra extrato bancário em PDF ou foto de recibo, sai planilha conferida. Protótipo para escritórios de contabilidade, com documentos fictícios.

A página roda como artefato do claude.ai: a leitura e os downloads usam recursos de lá. Aberta em outro lugar, ela mostra o exemplo e as conferências, mas não lê documentos nem baixa arquivos.

## O que a demo faz

- Lê PDF com texto, PDF escaneado e foto (JPG, PNG, WebP), até 30 páginas por arquivo.
- Abre PDF com senha. A senha não é guardada nem enviada.
- Se a leitura de um documento longo parar, guarda o que veio e continua da mesma página.
- Compara cada valor com o texto do PDF. Valor que não está lá vira pendência.
- Soma tudo e compara com o saldo inicial, o final e os do meio.
- Aponta lançamento repetido, data fora do período, conta duvidosa e leitura de foto.
- Pinta no próprio documento o que está pendente e o que foi conferido. Clicar numa linha dele abre o lançamento, e o lançamento aberto mostra o trecho dele ampliado. Data, valor e histórico só abrem quando o alerta é sobre eles ou a pessoa pede.
- Em extrato escaneado, permite conferir de uma vez os lançamentos do mesmo dia que só pedem comparação com a foto.
- Mostra o total por conta, igual ao da planilha, antes de exportar.
- Abre pelo conteúdo do arquivo: foto salva como PDF, ou PDF salvo como JPG, não atrapalha.
- Gira foto deitada, aceita print colado com Ctrl+V e separa a lista por documento.
- Aponta o mesmo documento enviado duas vezes e evita lançar em dobro o comprovante que já está no extrato.
- Liga à mão um comprovante a um pagamento, mesmo com valor diferente, e mostra a diferença.
- Divide um lançamento em mais de uma conta, como boleto com juros ou venda no cartão com a taxa já descontada, em valor ou porcentagem, sem mudar o saldo nem o OFX. A porcentagem pode ser repetida nos lançamentos iguais.
- Separa o que alguém conferiu do que só não gerou alerta, e permite revisar o restante de uma vez.
- Aprende a conta escolhida para cada pessoa ou empresa e aceita o plano de contas do escritório.
- Exporta Excel, OFX e um arquivo de lançamentos em partida dobrada, com colunas, separador, datas, código reduzido e codificação à escolha.
- Conta o que foi corrigido depois da leitura da IA, por documento.

## O que ficou de fora, de propósito

- Login, vários clientes e histórico. Os lançamentos ficam só na aba aberta: sobrevivem a recarregar e somem ao fechar. As imagens são guardadas cifradas no navegador, com a chave só na aba, e apagadas em outra visita depois de 12 horas.
- Integração direta com sistema contábil. O formato do arquivo é configurável, mas ainda não foi importado em nenhum.
- WhatsApp, cobrança de documentos e nota fiscal eletrônica.
- Cálculo de imposto ou retenção.

## Cores

Uma mesa clara com dois papéis em cima: o documento e a lista. Cada cor quer dizer uma coisa, sempre junto de um texto: tinta escura é texto e ação, amarelo de marca-texto é o que falta olhar, verde é o que foi conferido ou fecha, vermelho é erro. As mesmas cores pintam as linhas do documento. Títulos em Space Grotesk, o resto em Inter. Só um botão por vez tem a cor cheia: o próximo passo. `testes/regras.test.js` confere o contraste mínimo da WCAG 2.2 nos temas claro e escuro.

## Cuidado com dados

A demo é para documentos fictícios. O arquivo enviado vai para o Claude pela conta de quem está usando. Não use extrato de cliente sem autorização do escritório.

## Limites conhecidos

- Os totais só são verificáveis quando o extrato traz saldo inicial e final.
- Em foto ou PDF escaneado não há texto para comparar, então o lançamento pede conferência humana. A exceção é o que está sozinho entre dois saldos impressos que batem com a soma.
- Fatura de cartão só é conferida quando traz o total da fatura anterior e o desta.
- Compra da fatura sai contra a conta de cartão a pagar. O pagamento que aparece na fatura e no extrato do banco conta uma vez só, se o valor for igual e a diferença for de até 3 dias.
- O OFX não leva a conta escolhida nem os recibos pagos em dinheiro.
- A leitura real pelo Claude ainda não foi medida. O teste de tela usa uma IA simulada.
- O OFX passou em um leitor independente, mas não foi importado em nenhum sistema contábil.
- Quem abrir a página sem conta no Claude não consegue ler documentos nem baixar arquivos.

## Atalhos

`↑` e `↓` navegam, `C` aceita e vai para a próxima pendência, `P` pula para a próxima, `Ctrl+Enter` aceita enquanto se digita, `Ctrl+Z` desfaz.

## Código

Sem etapa de build: são módulos JavaScript servidos como estão.

- `site/regras/`: valores, plano de contas, conferências, divisão em contas, resposta da IA, formato do arquivo, contagem de correções e exportação. Não conhece tela nem IA.
- `site/leitura/`: abre PDF e foto (`arquivo.js`), pede a leitura ao Claude (`ia.js`) e guarda e gira as imagens (`imagens.js`).
- `site/tela/`: estado com desfazer, documento, lista, seletor de conta, janelas e fila de leitura. `app.js` liga tudo.
- `site/exemplos/`: documentos fictícios, criados por `ferramentas/gerar_exemplos.py`.
- `site/lib/`: pdf.js (Apache 2.0) e os decodificadores de PDF escaneado, com as licenças ao lado.

As fontes dos documentos fictícios, Caveat e Share Tech Mono, são OFL.

## Testes

```bash
npm test
```

```bash
NODE_PATH=$(npm root -g) node testes/tela.mjs
```

O primeiro cobre as regras. O segundo abre a página no Chromium com Playwright, uma IA simulada e uma política de segurança parecida com a do claude.ai. `SO="celular"` antes do comando roda só os cenários com esse nome.
