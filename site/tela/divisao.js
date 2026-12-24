// A divisão de um lançamento em contas, dentro do editor.
import { $, avisar, esc, mostrarEditor, plural } from "./util.js";
import { E, conferencia, contaPor, desfazer, mudar } from "./estado.js";
import { htmlSeletor, ligarSeletor } from "./seletor.js";
import { formatar, lerValor, semAcento } from "../regras/valores.js";
import { chaveRegra } from "../regras/plano.js";
import { daParaRepetir, faltaNaDivisao, lerPorcento, recalcular, repetirDivisao, restoDe } from "../regras/divisao.js";

// Outros lançamentos da mesma pessoa e com o mesmo histórico, ainda sem divisão e sem revisão.
// Só a pessoa não basta: a adquirente é a mesma no débito e no crédito, e a taxa não.
const nomeDe = l => semAcento(l.historico).toLowerCase().replace(/[^a-z]+/g, " ").trim();
const iguais = l => (daParaRepetir(l) ? E.lancs.filter(x => x !== l && x.valor && !x.conferido && !x.divisao && x.conta === l.conta && chaveRegra(x) === chaveRegra(l) && nomeDe(x) === nomeDe(l) && !conferencia().pares.has(x.id)) : []);
const pct = n => String(n).replace(".", ",") + "%";

export function htmlDivisao(l) {
  if (!l.divisao?.length) return "";
  const resto = restoDe(l), principal = contaPor(l.conta)?.nome || "a conta principal", desconto = l.divisao.some(p => p.contra && p.valor), outras = iguais(l).length;
  const frase = !(resto > 0) ? "Quanto vai para cada conta:" : desconto ? `Valor cheio de <b>${formatar(resto)}</b> em ${esc(principal)}. As outras partes:` : `<b>${formatar(resto)}</b> em ${esc(principal)}, e o resto em:`;
  return `<div class="divisao" role="group" aria-label="Divisão em contas"><p id="resto">${frase}</p>
    ${l.divisao.map((p, i) => `<div class="parte"><div>${htmlSeletor(`f-parte-${i}`, contaPor(p.conta), "Outra conta")}</div><div><label for="f-vparte-${i}">${p.pct ? `Valor, ${pct(p.pct)}` : "Valor ou %"}</label><input id="f-vparte-${i}" data-campo="parte" data-i="${i}" placeholder="0,00 ou 3%" value="${formatar(p.valor)}"></div><button class="leve" id="b-tira-${i}" data-tira="${i}" aria-label="Tirar a parte ${i + 1}">×</button>
      <label class="marcar"><input type="checkbox" id="f-contra-${i}" data-campo="contra" data-i="${i}"${p.contra ? " checked" : ""}> ${l.sentido === "C" ? "Foi descontado antes de cair na conta, como taxa de cartão" : "É desconto, não saiu da conta"}</label></div>`).join("")}
    <div class="elos"><button class="elo" id="b-parte">Mais uma conta</button>${outras ? `<button class="elo" id="b-repetir">Repetir em ${plural(outras, "lançamento igual", "lançamentos iguais")}</button>` : ""}</div></div>`;
}
export function ligarDivisao(l) {
  (l.divisao || []).forEach((p, i) => { const campo = $(`f-parte-${i}`); if (campo) ligarSeletor(campo, E.plano, p.conta, codigo => { mudar(() => { l.divisao[i].conta = codigo; }); if (!l.divisao[i].valor) $(`f-vparte-${i}`)?.focus(); }); });
}
export function acrescentarParte(l) {
  if (!l.valor) { avisar("Antes, informe o valor do lançamento."); return $("f-valor")?.focus(); }
  mudar(() => { l.divisao = [...(l.divisao || []), { conta: "", valor: null, contra: l.sentido === "C" }]; }); mostrarEditor(); // em recebimento, o comum é a taxa já descontada
  $(`f-parte-${l.divisao.length - 1}`)?.focus();
}
export function tirarParte(l, i) {
  mudar(() => { l.divisao = l.divisao.filter((_, k) => k !== i); if (!l.divisao.length) delete l.divisao; else recalcular(l); });
  $(l.divisao ? "b-parte" : "b-dividir")?.focus();
}
export function editarParte(l, i, bruto) {
  const texto = bruto.trim(), taxa = lerPorcento(texto), valor = taxa || !texto ? null : lerValor(texto), p = l.divisao?.[i]; if (!p) return;
  if (texto && !taxa && (valor === null || texto.includes("%"))) return avisar("Valor inválido. Escreva como 1.234,56 ou 3%.");
  if (!taxa && valor === p.valor) return;
  mudar(() => { if (taxa) p.pct = taxa; else { delete p.pct; p.valor = valor; } recalcular(l); });
}
export const marcarContra = (l, i, sim) => l.divisao?.[i] && mudar(() => { l.divisao[i].contra = sim; recalcular(l); });
export function repetir(l) {
  const outras = iguais(l); if (!outras.length) return;
  mudar(() => { for (const x of outras) repetirDivisao(l, x); });
  avisar(`Divisão repetida em ${plural(outras.length, "lançamento", "lançamentos")}.`, { desfazer }); $("b-parte")?.focus({ preventScroll: true });
}
// Leva o cursor ao que falta na divisão. Devolve falso se não falta nada nela
export function focarFalta(l) {
  const f = faltaNaDivisao(l, new Set(E.plano.map(c => c.codigo)));
  if (f) $(`${f.campo === "conta" ? "f-parte-" : "f-vparte-"}${f.i}`)?.focus();
  return !!f;
}
