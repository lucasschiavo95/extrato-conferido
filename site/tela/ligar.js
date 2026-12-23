// Liga à mão um comprovante ao pagamento do extrato, quando o valor ou a data não batem sozinhos.
import { $, avisar, esc, mostrarEditor } from "./util.js";
import { E, conferencia, desfazer, docPor, lancPor, mudar } from "./estado.js";
import { dataBR, diasEntre, formatar, semAcento } from "../regras/valores.js";

const LIMITE = 40;
let recibo = null;
const doExtrato = r => E.lancs.filter(l => docPor(l.doc).tipo === "extrato" && l.sentido === r.sentido);
export const podeLigar = r => docPor(r.doc).tipo === "recibo" && doExtrato(r).length > 0;

function desenhar() {
  const r = lancPor(recibo), termo = semAcento($("li-busca").value).toLowerCase().trim(), { comprovante } = conferencia();
  const longe = l => (r.valor == null || l.valor == null ? Infinity : Math.abs(l.valor - r.valor)), dias = l => (r.data && l.data ? diasEntre(l.data, r.data) : 999);
  const achados = doExtrato(r).filter(l => semAcento([l.historico, l.contraparte, formatar(l.valor), dataBR(l.data), docPor(l.doc).nome].join(" ")).toLowerCase().includes(termo))
    .sort((a, b) => longe(a) - longe(b) || dias(a) - dias(b));
  $("li-lista").innerHTML = achados.slice(0, LIMITE).map(l => {
    const ja = (comprovante.get(l.id) || []).map(id => docPor(lancPor(id).doc).nome), d = longe(l);
    const nota = [d === 0 ? "Mesmo valor" : d < Infinity ? `Diferença de R$ ${formatar(d)}` : "", ja.length ? `já tem ${ja.join(", ")}` : ""].filter(Boolean).join(", ");
    return `<li><button data-par="${esc(l.id)}"><span>${dataBR(l.data) || "Sem data"}</span><span><b>${esc(l.historico)}</b><small>${esc(nota)}</small></span><span class="v">${formatar(l.valor) || "?"}</span></button></li>`;
  }).join("") || `<li class="sub">Nada encontrado no extrato.</li>`;
}
export function abrirLigar(r) {
  recibo = r.id; $("li-busca").value = "";
  $("li-qual").textContent = `${docPor(r.doc).nome}${r.data ? `, de ${dataBR(r.data)}` : ""}${r.valor == null ? "" : `, R$ ${formatar(r.valor)}`}. Escolha o pagamento que ele comprova. O valor sai uma vez só, pelo extrato.`;
  desenhar(); $("dLigar").showModal(); $("li-lista").scrollTop = 0;
}
export function ligarLigar() {
  $("li-busca").addEventListener("input", desenhar);
  $("li-lista").addEventListener("click", e => {
    const id = e.target.closest("[data-par]")?.dataset.par, r = lancPor(recibo), l = lancPor(id); if (!r || !l) return;
    $("dLigar").close();
    mudar(() => { r.par = id; delete r.separado; }); mostrarEditor();
    avisar(`Ligado a ${l.historico}. Não será lançado em dobro.`, { desfazer });
  });
}
