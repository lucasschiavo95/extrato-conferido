// As conferências que não dependem da IA: origem do valor, saldo, repetição e comprovante casado.
import { diasEntre, formatar, lerValor, semAcento } from "./valores.js";
import { chaveRegra, contrapartidas } from "./plano.js";
import { faltaNaDivisao } from "./divisao.js";

const DIAS_COMPROVANTE = 3;
const comSinal = l => (l.sentido === "C" ? 1 : -1) * (l.valor || 0);

// Acha no texto do PDF a linha de onde saiu cada lançamento. A linha indicada pela IA só vale se o valor
// estiver escrito nela; senão procura o valor na página, na ordem. Sem achar, fica sem linha e vira pendência.
export function localizar(lancs, paginas) {
  const usadas = new Set();
  const chave = (pagina, linha) => `${pagina}:${linha}`;
  const contem = (linha, valor) => (linha.texto.match(/\d[\d.]*,\d{2}/g) || []).some(t => lerValor(t) === valor);
  const linhasDe = l => paginas[l.pagina - 1]?.linhas || [];

  for (const l of lancs) {
    const indicada = linhasDe(l)[l.linha - 1];
    const serve = indicada && l.valor != null && contem(indicada, l.valor) && !usadas.has(chave(l.pagina, l.linha));
    if (serve) usadas.add(chave(l.pagina, l.linha));
    else l.linha = null;
  }
  for (const l of lancs) {
    if (l.linha || l.valor == null) continue;
    const i = linhasDe(l).findIndex((linha, k) => !usadas.has(chave(l.pagina, k + 1)) && contem(linha, l.valor));
    if (i >= 0) { l.linha = i + 1; usadas.add(chave(l.pagina, l.linha)); }
  }
}

// Recibo pago pela conta é a mesma despesa que já está no extrato: casa os dois para não lançar em dobro.
// O que a pessoa ligou à mão ("par") vale mesmo com valor diferente, e um pagamento pode ter vários recibos.
// Devolve Map de id do recibo para id do lançamento do extrato.
// O pagamento impresso na fatura do cartão também casa, com a saída que ele fez na conta do banco.
export function casar(docs, lancs) {
  const tipo = new Map(docs.map(d => [d.id, d.tipo])), cartao = new Set(docs.filter(d => d.cartao).map(d => d.id)), usados = new Set(), pares = new Map();
  const doExtrato = lancs.filter(l => tipo.get(l.doc) === "extrato" && l.data);
  for (const r of lancs) {
    const e = r.par && !r.separado && tipo.get(r.doc) === "recibo" && lancs.find(x => x.id === r.par);
    if (e && tipo.get(e.doc) === "extrato" && e.sentido === r.sentido) { usados.add(e.id); pares.set(r.id, e.id); }
  }
  for (const r of lancs) {
    if (pares.has(r.id) || tipo.get(r.doc) !== "recibo" || r.separado || r.valor == null || !r.data) continue;
    const [melhor] = doExtrato
      .filter(e => !usados.has(e.id) && e.sentido === r.sentido && e.valor === r.valor && diasEntre(e.data, r.data) <= DIAS_COMPROVANTE)
      .sort((a, b) => diasEntre(a.data, r.data) - diasEntre(b.data, r.data));
    if (melhor) { usados.add(melhor.id); pares.set(r.id, melhor.id); }
  }
  for (const p of lancs) {
    if (!cartao.has(p.doc) || p.sentido !== "C" || p.separado || p.valor == null || !p.data || !/\b(pagamento|pagto|pgto|pag)\b/i.test(semAcento(p.historico))) continue;
    const [melhor] = doExtrato.filter(e => !cartao.has(e.doc) && !usados.has(e.id) && e.sentido === "D" && e.valor === p.valor && diasEntre(e.data, p.data) <= DIAS_COMPROVANTE).sort((a, b) => diasEntre(a.data, p.data) - diasEntre(b.data, p.data));
    if (melhor) { usados.add(melhor.id); pares.set(p.id, melhor.id); }
  }
  return pares;
}

export function conferirSaldo(doc, lancs) {
  const { saldoInicial: ini = null, saldoFinal: fim = null } = doc.meta || {};
  const meus = lancs.filter(l => l.doc === doc.id);
  const somar = sentido => meus.reduce((s, l) => s + (l.sentido === sentido ? l.valor || 0 : 0), 0);
  const entradas = somar("C"), saidas = somar("D");
  const calculado = ini === null ? null : ini + entradas - saidas;

  // Primeiro saldo impresso no meio do extrato que não bate com a soma até ali
  let quebra = null, corrente = ini;
  if (ini !== null) for (const l of meus) {
    corrente += comSinal(l);
    if (l.saldoApos != null && corrente !== l.saldoApos) { quebra = { id: l.id, diferenca: l.saldoApos - corrente }; break; }
  }
  const diferenca = calculado === null || fim === null ? null : fim - calculado;
  return { ini, fim, entradas, saidas, calculado, diferenca, fecha: diferenca === null ? null : diferenca === 0 && !quebra, quebra };
}

// Lançamentos cujo valor o próprio papel prova: sozinhos entre dois saldos impressos que batem com a soma, e com data na ordem.
// Com dois ou mais entre os saldos não vale, porque a leitura pode ter trocado o valor de um pelo do outro.
export function provadosPeloSaldo(doc, lancs) {
  const ini = doc.meta?.saldoInicial ?? null, provados = new Set(), { inicio, fim } = doc.meta || {}; if (ini === null) return provados;
  let anterior = ini, corrente = ini, desde = 0, data = inicio || "";
  for (const l of lancs) {
    if (l.doc !== doc.id) continue;
    corrente += comSinal(l); desde++;
    const naOrdem = !!l.data && l.data >= data && (!fim || l.data <= fim); if (l.data) data = l.data;
    if (l.saldoApos == null) continue;
    if (desde === 1 && naOrdem && l.valor && anterior !== null && l.saldoApos === corrente) provados.add(l.id);
    anterior = corrente = l.saldoApos; desde = 0;
  }
  return provados;
}

// Mesmo lançamento no mesmo documento, ou em outro documento que pode ser cópia dele
function acharRepetidos(docs, lancs) {
  const doc = new Map(docs.map(d => [d.id, d])), grupos = new Map(), repetidos = new Map();
  for (const l of lancs) {
    if (l.valor == null || !l.data) continue;
    const d = doc.get(l.doc);
    // Em recibo o nome pode ser lido de dois jeitos, então basta data e valor
    const chave = d.tipo === "recibo" ? `r|${l.data}|${l.sentido}|${l.valor}` : `e|${d.meta?.conta || ""}|${l.data}|${l.valor}|${chaveRegra(l)}`;
    grupos.has(chave) ? grupos.get(chave).push(l) : grupos.set(chave, [l]);
  }
  for (const grupo of grupos.values()) for (const l of grupo) {
    if (grupo.length === 1) break;
    const fora = grupo.find(x => x.doc !== l.doc);
    repetidos.set(l.id, fora ? { fora: doc.get(fora.doc).nome } : {});
  }
  return repetidos;
}

// Pendências de cada lançamento. "conferido" quer dizer que uma pessoa olhou e aceitou.
// "trava" é o que ninguém pode aceitar sem corrigir: falta valor, data ou conta.
export function conferir({ docs, lancs, plano, contas: escolhidas }) {
  const doc = new Map(docs.map(d => [d.id, d])), lanc = new Map(lancs.map(l => [l.id, l]));
  const contas = new Set(plano.map(c => c.codigo));
  const pares = casar(docs, lancs), comprovante = new Map(); // comprovante: id do extrato para os ids dos seus recibos
  for (const [r, e] of pares) comprovante.has(e) ? comprovante.get(e).push(r) : comprovante.set(e, [r]);
  const repetidos = acharRepetidos(docs, lancs);
  const saldos = new Map(docs.filter(d => d.tipo === "extrato").map(d => [d.id, conferirSaldo(d, lancs)]));
  const provados = new Set(docs.filter(d => d.tipo === "extrato" && !d.temTexto).flatMap(d => [...provadosPeloSaldo(d, lancs)]));
  const situacao = new Map();

  for (const l of lancs) {
    const d = doc.get(l.doc), { inicio, fim } = d.meta || {}, casado = pares.has(l.id), semConta = !casado && !contas.has(l.conta);
    const motivos = [], anotar = (curto, texto) => motivos.push({ curto, texto });

    if (l.valor == null) anotar("Sem valor", "Não foi possível ler o valor.");
    if (!l.data) anotar("Sem data", "Não foi possível ler a data.");
    else if (inicio && fim && (l.data < inicio || l.data > fim)) anotar("Fora do período", "A data está fora do período do extrato.");
    if (d.temTexto && !l.linha && !l.manual && l.valor != null) anotar("Valor não está no PDF", "Este valor não aparece no texto do documento. Confira antes de aceitar.");
    const quebra = saldos.get(l.doc)?.quebra;
    if (quebra?.id === l.id) anotar("Saldo diverge aqui", `O saldo impresso aqui difere em R$ ${formatar(Math.abs(quebra.diferenca))} da soma. Falta, sobra ou está errado um lançamento até esta linha.`);
    const rep = repetidos.get(l.id);
    if (rep) anotar("Repetido", rep.fora ? `O mesmo lançamento aparece em ${rep.fora}. Pode ser o mesmo documento enviado duas vezes.` : "Há outro lançamento igual no mesmo dia. Pode ser cobrança em dobro.");
    if (semConta) anotar("Sem conta", "Falta escolher a conta.");
    else if (!casado && l.duvida) {
      const recibos = (comprovante.get(l.id) || []).map(id => lanc.get(id)).filter(r => !doc.get(r.doc).cartao).map(r => r.historico);
      anotar("Confirme a conta", recibos.length ? `O extrato não diz o que foi comprado. O comprovante diz: ${recibos.join("; ")}.` : l.duvida);
    }
    const fatura = (comprovante.get(l.id) || []).map(id => doc.get(lanc.get(id).doc)).find(x => x.cartao);
    if (fatura && !semConta) {
      const certa = contas.has(fatura.contaContabil) ? fatura.contaContabil : contrapartidas(plano, escolhidas).cartao;
      if (certa && l.conta !== certa) anotar("Pagamento de fatura", `Este valor pagou ${fatura.nome}. A conta costuma ser ${certa}, a do cartão, porque as compras já entram pela fatura.`);
    }
    const divisao = casado ? null : faltaNaDivisao(l, contas);
    if (divisao) anotar("Divisão incompleta", divisao.texto);
    if (l.ilegivel) anotar("Leitura incerta", l.ilegivel);
    else if (!d.temTexto && !l.manual && !provados.has(l.id)) anotar("Compare com a foto", "Lido de imagem. Compare data e valor com a foto.");

    const trava = l.valor == null || !l.data || semConta || !!divisao;
    situacao.set(l.id, { motivos, trava, pendente: trava || (motivos.length > 0 && !l.conferido) });
  }
  return { situacao, saldos, pares, comprovante, pendentes: lancs.filter(l => situacao.get(l.id).pendente).length };
}
