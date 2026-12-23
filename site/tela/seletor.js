// Campo de conta com busca por código ou nome. Um plano de verdade tem centenas de contas, e lista corrida não serve.
import { esc } from "./util.js";
import { semAcento } from "../regras/valores.js";

const LIMITE = 60;
let aberta = null; // o campo com a lista à mostra
const rotulo = c => `${c.codigo} ${c.nome}`;
const chave = t => semAcento(t).toLowerCase();

export const htmlSeletor = (id, conta, titulo = "Conta") => `<label for="${id}">${titulo}</label>
  <input id="${id}" class="conta-busca" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-lista" autocomplete="off" spellcheck="false" placeholder="Código ou nome" value="${conta ? esc(rotulo(conta)) : ""}">
  <ul id="${id}-lista" class="opcoes" role="listbox" aria-label="Contas" hidden></ul>`;

export function ligarSeletor(campo, plano, atual, aoEscolher) {
  const lista = document.getElementById(campo.id + "-lista");
  let achadas = [], foco = -1;
  const textoAtual = () => { const c = plano.find(x => x.codigo === atual); return c ? rotulo(c) : ""; };

  function posicionar() {
    const r = campo.getBoundingClientRect(), abaixo = innerHeight - r.bottom, sobe = abaixo < 220 && r.top > abaixo;
    Object.assign(lista.style, { left: r.left + "px", width: r.width + "px", maxHeight: Math.min(300, (sobe ? r.top : abaixo) - 12) + "px", top: sobe ? "auto" : r.bottom + 4 + "px", bottom: sobe ? innerHeight - r.top + 4 + "px" : "auto" });
  }
  function mostrar(filtro) {
    const termos = chave(filtro).split(/\s+/).filter(Boolean);
    achadas = plano.filter(c => termos.every(t => chave(`${rotulo(c)} ${c.reduzido || ""}`).includes(t))).slice(0, LIMITE);
    foco = filtro ? 0 : achadas.findIndex(c => c.codigo === atual);
    lista.innerHTML = achadas.map((c, i) => `<li id="${campo.id}-${i}" role="option" data-i="${i}" aria-selected="${c.codigo === atual}"><b>${esc(c.codigo)}</b> ${esc(c.nome)}</li>`).join("") || `<li class="sub">Nenhuma conta com esse nome</li>`;
    lista.hidden = false; campo.setAttribute("aria-expanded", "true");
    aberta = { campo, posicionar }; posicionar(); marcar();
  }
  function marcar() {
    lista.querySelectorAll("[data-i]").forEach((li, i) => li.classList.toggle("foco", i === foco));
    const li = lista.children[foco];
    achadas[foco] ? campo.setAttribute("aria-activedescendant", li.id) : campo.removeAttribute("aria-activedescendant");
    li?.scrollIntoView({ block: "nearest" });
  }
  function fechar() { if (aberta?.campo === campo) aberta = null; lista.hidden = true; campo.setAttribute("aria-expanded", "false"); campo.removeAttribute("aria-activedescendant"); campo.value = textoAtual(); }
  function escolher(c) { const mudou = c.codigo !== atual; atual = c.codigo; fechar(); if (mudou) aoEscolher(c.codigo); }

  campo.addEventListener("focus", () => { campo.select(); });
  campo.addEventListener("click", () => { if (lista.hidden) mostrar(""); });
  campo.addEventListener("input", () => mostrar(campo.value));
  campo.addEventListener("blur", fechar);
  campo.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (lista.hidden) return mostrar("");
      foco = (foco + (e.key === "ArrowDown" ? 1 : -1) + achadas.length) % (achadas.length || 1); marcar();
    } else if (e.key === "Enter" && !lista.hidden && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (achadas[foco]) escolher(achadas[foco]); }
    else if (e.key === "Escape" && !lista.hidden) { e.preventDefault(); e.stopPropagation(); fechar(); }
  });
  lista.addEventListener("pointerdown", e => e.preventDefault()); // não tira o foco do campo
  lista.addEventListener("click", e => { const i = e.target.closest("[data-i]")?.dataset.i; if (i) escolher(achadas[i]); });
}
// A lista flutua sobre a página: acompanha o campo quando algo que o contém rola
for (const evento of ["scroll", "resize"]) addEventListener(evento, e => {
  if (aberta && (evento === "resize" || e.target.contains?.(aberta.campo))) aberta.posicionar();
}, true);
