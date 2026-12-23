// A visão por conta: os mesmos totais da aba "Resumo por conta" da planilha, antes de exportar.
import { E, conferencia } from "./estado.js";
import { esc, plural } from "./util.js";
import { totaisPorConta } from "../regras/exportacao.js";
import { formatar } from "../regras/valores.js";

const dinheiro = v => (v ? formatar(v) : "");
export function htmlContas() {
  const contas = totaisPorConta(E), soma = campo => contas.reduce((t, c) => t + c[campo], 0), casados = conferencia().pares.size;
  return `<table class="contas"><thead><tr><th>Conta</th><th class="v">Entradas</th><th class="v">Saídas</th></tr></thead><tbody>${contas.map((c, i) => `<tr class="l" data-conta="${esc(c.conta)}"><td><button class="abre" id="c-${i}"><span class="codigo">${esc(c.conta)}</span> ${esc(c.nome || (c.conta ? "Conta fora do plano" : "Sem conta"))}</button>
    <span class="nota">${plural(c.quantos, "lançamento", "lançamentos")}</span>${c.pendentes ? `<span class="etiqueta">${plural(c.pendentes, "pendente", "pendentes")}</span>` : ""}</td><td class="v entrada">${dinheiro(c.entradas)}</td><td class="v">${dinheiro(c.saidas)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td>Total</td><td class="v">${formatar(soma("entradas"))}</td><td class="v">${formatar(soma("saidas"))}</td></tr></tfoot></table>
    ${casados ? `<p class="rodape">${plural(casados, "comprovante que já está no extrato ficou", "comprovantes que já estão no extrato ficaram")} fora da soma.</p>` : ""}`;
}
