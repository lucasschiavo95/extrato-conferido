// A janela que monta o formato do arquivo de lançamentos, com prévia do que vai sair.
import { $, avisar, esc } from "./util.js";
import { E, salvarModelo } from "./estado.js";
import { COLUNAS, MODELO_PADRAO, OPCOES, escreverModelo, faltasDoModelo, lerModelo } from "../regras/modelo.js";
import { partidas } from "../regras/exportacao.js";

const TITULOS = { separador: "Separador", data: "Data", decimal: "Valor", codigo: "Código da conta", letras: "Letras", extensao: "Arquivo" };
let m = MODELO_PADRAO, linhas = [], aoFechar = () => {};

export const resumoDoFormato = x => (JSON.stringify(x) === JSON.stringify(MODELO_PADRAO) ? "" : `Formato próprio: ${x.colunas.map(c => (c.id === "fixo" ? `“${c.fixo}”` : COLUNAS[c.id].nome)).join(", ")}.`);

function desenhar(foco) {
  $("fo-colunas").innerHTML = m.colunas.map((c, i) => {
    const nome = COLUNAS[c.id].nome;
    return `<li><span>${c.id === "fixo" ? `<input id="fo-fixo-${i}" data-fixo="${i}" value="${esc(c.fixo)}" placeholder="Texto fixo" aria-label="Texto fixo da coluna ${i + 1}">` : esc(nome)}</span>
      <button id="fo-sobe-${i}" data-mover="${i},-1" aria-label="Subir ${esc(nome)}"${i ? "" : " disabled"}>↑</button><button id="fo-desce-${i}" data-mover="${i},1" aria-label="Descer ${esc(nome)}"${i < m.colunas.length - 1 ? "" : " disabled"}>↓</button><button id="fo-tira-${i}" data-tira="${i}" aria-label="Tirar ${esc(nome)}"${m.colunas.length > 1 ? "" : " disabled"}>×</button></li>`;
  }).join("");
  const usadas = new Set(m.colunas.map(c => c.id));
  $("fo-nova").innerHTML = `<option value="">Acrescentar coluna</option>${Object.entries(COLUNAS).filter(([id]) => id === "fixo" || !usadas.has(id)).map(([id, c]) => `<option value="${id}">${esc(c.nome)}</option>`).join("")}`;
  $("fo-opcoes").innerHTML = Object.entries(OPCOES).map(([k, valores]) => `<div><label for="fo-${k}">${TITULOS[k]}</label><select id="fo-${k}" data-opcao="${k}">${Object.entries(valores).map(([v, nome]) => `<option value="${esc(v)}"${m[k] === v ? " selected" : ""}>${esc(nome)}</option>`).join("")}</select></div>`).join("");
  $("fo-cabecalho").checked = m.cabecalho;
  previa();
  if (foco) ($(foco)?.disabled ? $(foco).parentElement.querySelector("button:enabled") : $(foco))?.focus();
}
function previa() {
  $("fo-previa").textContent = escreverModelo(linhas.slice(0, 4), m, E.plano).trimEnd().replace(/\t/g, " → ");
  const faltas = faltasDoModelo(linhas, m, E.plano);
  $("fo-falta").textContent = faltas.length ? `Sem código reduzido no plano: ${faltas.slice(0, 4).map(c => c.nome).join(", ")}${faltas.length > 4 ? ` e mais ${faltas.length - 4}` : ""}. No Plano de contas, escreva código;nome;reduzido.` : "";
}
export function abrirFormato(depois) {
  aoFechar = depois; m = lerModelo(E.modelo); linhas = partidas(E);
  desenhar(); $("dFormato").showModal(); $("dFormato").scrollTop = 0;
}

export function ligarFormato() {
  const d = $("dFormato");
  d.addEventListener("click", e => {
    const b = e.target.closest("button")?.dataset; if (!b) return;
    if (b.mover) { const [i, passo] = b.mover.split(",").map(Number), [c] = m.colunas.splice(i, 1); m.colunas.splice(i + passo, 0, c); desenhar(`fo-${passo < 0 ? "sobe" : "desce"}-${i + passo}`); }
    if (b.tira) { m.colunas.splice(Number(b.tira), 1); desenhar(`fo-tira-${Math.min(b.tira, m.colunas.length - 1)}`); }
  });
  d.addEventListener("input", e => { const i = e.target.dataset.fixo; if (i) { m.colunas[i].fixo = e.target.value; previa(); } });
  d.addEventListener("change", e => {
    const { opcao } = e.target.dataset;
    if (opcao) { m[opcao] = e.target.value; previa(); }
    if (e.target.id === "fo-cabecalho") { m.cabecalho = e.target.checked; previa(); }
    if (e.target.id === "fo-nova" && e.target.value) { const id = e.target.value; m.colunas.push(id === "fixo" ? { id, fixo: "" } : { id }); desenhar(id === "fixo" ? `fo-fixo-${m.colunas.length - 1}` : "fo-nova"); }
  });
  $("fo-padrao").onclick = () => { m = lerModelo(null); desenhar("fo-padrao"); };
  $("fo-salva").onclick = () => { salvarModelo(lerModelo(m)); d.close(); avisar("Formato salvo neste navegador."); };
  d.addEventListener("close", () => aoFechar());
}
