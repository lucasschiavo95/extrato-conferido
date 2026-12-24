// Transforma a resposta da IA em lançamentos. Nada dela é aceito sem passar por aqui.
import { lerData, lerSaldo, lerSentido, lerValor } from "./valores.js";

const texto = (v, max = 160) => (v == null || typeof v === "object" ? "" : String(v).replace(/\s+/g, " ").trim().slice(0, max));
const saldo = v => (v == null || v === "" ? null : lerSaldo(v));

export function normalizar(resposta, doc, novoId) {
  const r = resposta && typeof resposta === "object" ? resposta : {};
  const meta = {
    emissor: texto(r.emissor, 80), titular: texto(r.titular, 80), agencia: texto(r.agencia, 20), conta: texto(r.conta, 20),
    codigoBanco: texto(r.codigo_banco, 5).replace(/\D/g, ""), inicio: lerData(r.inicio), fim: lerData(r.fim),
    saldoInicial: saldo(r.saldo_inicial), saldoFinal: saldo(r.saldo_final),
  };
  const ultima = doc.paginas?.length || 1;
  const lancs = (Array.isArray(r.lancamentos) ? r.lancamentos : []).filter(l => l && typeof l === "object").map(l => {
    const sentido = lerSentido(l.sentido);
    const lanc = {
      id: novoId(), doc: doc.id, pagina: Math.min(Math.max(parseInt(l.pagina) || 1, 1), ultima), linha: parseInt(l.linha) || null,
      data: lerData(l.data), valor: lerValor(l.valor), sentido: sentido || "D",
      historico: texto(l.historico) || "Sem descrição", contraparte: texto(l.contraparte, 80), conta: texto(l.conta_codigo, 20), duvida: texto(l.duvida, 240),
      ilegivel: texto(l.ilegivel, 240) || (sentido ? "" : "Não ficou claro se é entrada ou saída."),
      saldoApos: saldo(l.saldo_apos), conferido: false,
    };
    return { ...lanc, lido: { valor: lanc.valor, data: lanc.data, sentido: lanc.sentido, conta: lanc.conta } }; // para contar as correções depois
  });
  return { tipo: r.tipo === "extrato" || r.tipo === "fatura" ? "extrato" : "recibo", cartao: r.tipo === "fatura", meta, lancs }; // fatura é um extrato do cartão
}

// Resposta cortada no meio: fica com os lançamentos que chegaram inteiros. Devolve null se não houver nenhum.
export function aproveitar(resposta) {
  const t = String(resposta ?? ""), inicio = t.indexOf("{"), abertos = [];
  let dentroDeTexto = false, corte = -1;
  for (let i = Math.max(inicio, 0); inicio >= 0 && i < t.length; i++) {
    const c = t[i];
    if (dentroDeTexto) { if (c === "\\") i++; else if (c === '"') dentroDeTexto = false; }
    else if (c === '"') dentroDeTexto = true;
    else if (c === "{" || c === "[") abertos.push(c);
    else if (c === "}" || c === "]") { abertos.pop(); if (c === "}" && abertos.join("") === "{[") corte = i + 1; if (!abertos.length) break; }
  }
  if (corte < 0) return null;
  try { return JSON.parse(t.slice(inicio, corte) + "]}"); } catch { return null; }
}

// Documento longo é lido em partes. O cabeçalho vem da primeira que o trouxer; o saldo final, da última.
export function juntarPartes(partes) {
  const meta = { ...partes[0].meta };
  for (const { meta: outra } of partes.slice(1)) {
    for (const campo in outra) if (campo !== "saldoFinal" && (meta[campo] == null || meta[campo] === "")) meta[campo] = outra[campo];
    if (outra.fim && meta.fim && outra.fim > meta.fim) meta.fim = outra.fim;
  }
  meta.saldoFinal = partes.map(p => p.meta.saldoFinal).filter(v => v != null).at(-1) ?? null;
  return { tipo: partes[0].tipo, cartao: partes[0].cartao, meta, lancs: partes.flatMap(p => p.lancs) };
}
