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
    return {
      id: novoId(), doc: doc.id, pagina: Math.min(Math.max(parseInt(l.pagina) || 1, 1), ultima), linha: parseInt(l.linha) || null,
      data: lerData(l.data), valor: lerValor(l.valor), sentido: sentido || "D",
      historico: texto(l.historico) || "Sem descrição", contraparte: texto(l.contraparte, 80), conta: texto(l.conta_codigo, 20), duvida: texto(l.duvida, 240),
      ilegivel: texto(l.ilegivel, 240) || (sentido ? "" : "Não ficou claro se é entrada ou saída."),
      saldoApos: saldo(l.saldo_apos), conferido: false,
    };
  });
  return { tipo: r.tipo === "extrato" ? "extrato" : "recibo", meta, lancs };
}

// Documento longo é lido em partes. O cabeçalho vem da primeira que o trouxer; o saldo final, da última.
export function juntarPartes(partes) {
  const meta = { ...partes[0].meta };
  for (const { meta: outra } of partes.slice(1)) {
    for (const campo in outra) if (campo !== "saldoFinal" && (meta[campo] == null || meta[campo] === "")) meta[campo] = outra[campo];
    if (outra.fim && meta.fim && outra.fim > meta.fim) meta.fim = outra.fim;
  }
  meta.saldoFinal = partes.map(p => p.meta.saldoFinal).filter(v => v != null).at(-1) ?? null;
  return { tipo: partes[0].tipo, meta, lancs: partes.flatMap(p => p.lancs) };
}
