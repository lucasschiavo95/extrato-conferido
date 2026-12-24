// Plano de contas e as categorias aprendidas com as correções de quem confere.
import { semAcento } from "./valores.js";

export const PLANO_EXEMPLO = `1.1.01;Caixa
1.1.02;Banco conta movimento
1.1.05;Transferência entre contas próprias
1.2.01;Clientes
2.1.01;Fornecedores
2.1.02;Simples Nacional a recolher
2.1.03;Salários a pagar
2.1.04;FGTS e INSS a recolher
2.1.05;Empréstimos
2.1.06;Cartão de crédito a pagar
2.3.01;Retirada de sócios
3.1.01;Receita de vendas
3.1.02;Receitas financeiras
4.1.01;Mercadorias e insumos
4.2.01;Aluguel
4.2.02;Energia, água e gás
4.2.03;Telefone e internet
4.2.05;Manutenção e reparos
4.2.06;Software e assinaturas
4.2.07;Serviços de terceiros
4.2.08;Marketing e gráfica
4.2.09;Outras despesas
4.3.01;Tarifas bancárias
4.3.02;Juros e multas`;

export function lerPlano(texto) {
  const contas = new Map();
  for (const linha of String(texto).split(/\r?\n/)) {
    const m = linha.trim().match(/^([\w.\-]+)\s*[;,\t]\s*(.+?)(?:\s*[;\t]\s*(\d+))?$/); // código;nome ou código;nome;reduzido
    if (m && !contas.has(m[1])) contas.set(m[1], { codigo: m[1], nome: m[2].trim(), ...(m[3] ? { reduzido: m[3] } : {}) });
  }
  return [...contas.values()];
}

export const escreverPlano = plano => plano.map(c => [c.codigo, c.nome, c.reduzido].filter(Boolean).join(";")).join("\n");

// Contrapartida de cada lançamento: o banco para extrato, o cartão a pagar para fatura, o caixa para recibo pago em dinheiro.
// Usa o que a pessoa escolheu; sem escolha válida, procura pelo nome no plano.
export function contrapartidas(plano, escolhidas = {}) {
  const achar = (codigo, nome) => plano.find(c => c.codigo === codigo)?.codigo ?? plano.find(c => nome.test(semAcento(c.nome)))?.codigo ?? "";
  return { banco: achar(escolhidas.banco, /^bancos?\b/i), caixa: achar(escolhidas.caixa, /^caixa\b(?! economica)/i), cartao: achar(escolhidas.cartao, /^(cart(ao|oes)\b.*\bpagar\b|faturas? d[eo]s? cart(ao|oes)\b)/i) };
}

export const chaveRegra = l =>
  `${l.sentido}|${semAcento(l.contraparte || l.historico).toLowerCase().replace(/[^a-z]+/g, " ").trim()}`;

export function aplicarRegras(lancs, regras, plano) {
  const existe = new Set(plano.map(c => c.codigo));
  for (const l of lancs) {
    const conta = regras[chaveRegra(l)];
    if (existe.has(conta)) Object.assign(l, { conta, duvida: "", regra: true });
  }
}
