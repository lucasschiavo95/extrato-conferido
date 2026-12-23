// A divisão de um lançamento em contas, dentro do editor.
import { $, avisar, esc, mostrarEditor } from "./util.js";
import { E, contaPor, mudar } from "./estado.js";
import { htmlSeletor, ligarSeletor } from "./seletor.js";
import { formatar, lerValor } from "../regras/valores.js";
import { faltaNaDivisao, restoDe } from "../regras/divisao.js";

export function htmlDivisao(l) {
  if (!l.divisao?.length) return "";
  const resto = restoDe(l), principal = contaPor(l.conta)?.nome || "a conta principal";
  return `<div class="divisao" role="group" aria-label="Divisão em contas"><p id="resto">${resto > 0 ? `<b>${formatar(resto)}</b> em ${esc(principal)}, e o resto em:` : "Quanto vai para cada conta:"}</p>
    ${l.divisao.map((p, i) => `<div class="parte"><div>${htmlSeletor(`f-parte-${i}`, contaPor(p.conta), "Outra conta")}</div><div><label for="f-vparte-${i}">Valor</label><input id="f-vparte-${i}" data-campo="parte" data-i="${i}" inputmode="decimal" placeholder="0,00" value="${formatar(p.valor)}"></div><button class="leve" id="b-tira-${i}" data-tira="${i}" aria-label="Tirar a parte ${i + 1}">×</button></div>`).join("")}
    <button class="elo" id="b-parte">Mais uma conta</button></div>`;
}
export function ligarDivisao(l) {
  (l.divisao || []).forEach((p, i) => { const campo = $(`f-parte-${i}`); if (campo) ligarSeletor(campo, E.plano, p.conta, codigo => { mudar(() => { l.divisao[i].conta = codigo; }); if (!l.divisao[i].valor) $(`f-vparte-${i}`)?.focus(); }); });
}
export function acrescentarParte(l) {
  if (!l.valor) { avisar("Antes, informe o valor do lançamento."); return $("f-valor")?.focus(); }
  mudar(() => { l.divisao = [...(l.divisao || []), { conta: "", valor: null }]; }); mostrarEditor();
  $(`f-parte-${l.divisao.length - 1}`)?.focus();
}
export function tirarParte(l, i) {
  mudar(() => { l.divisao = l.divisao.filter((_, k) => k !== i); if (!l.divisao.length) delete l.divisao; });
  $(l.divisao ? "b-parte" : "b-dividir")?.focus();
}
export function editarParte(l, i, bruto) {
  const valor = bruto.trim() ? lerValor(bruto) : null;
  if (bruto.trim() && valor === null) return avisar("Valor inválido. Escreva como 1.234,56.");
  if (l.divisao?.[i] && valor !== l.divisao[i].valor) mudar(() => { l.divisao[i].valor = valor; });
}
// Leva o cursor ao que falta na divisão. Devolve falso se não falta nada nela
export function focarFalta(l) {
  const f = faltaNaDivisao(l, new Set(E.plano.map(c => c.codigo)));
  if (f) $(`${f.campo === "conta" ? "f-parte-" : "f-vparte-"}${f.i}`)?.focus();
  return !!f;
}
