export const $ = id => document.getElementById(id);
export const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// O armazenamento pode faltar ou recusar: a página funciona sem ele
export const guardar = (onde, chave, valor) => { try { window[onde].setItem(chave, JSON.stringify(valor)); } catch { /* segue sem guardar */ } };
export const buscar = (onde, chave, padrao) => { try { return JSON.parse(window[onde].getItem(chave)) ?? padrao; } catch { return padrao; } };

// Em tela larga a lista rola dentro do painel: depois de o editor crescer, traz os botões de volta
// Traz o editor inteiro para a tela. Se não couber, quem fica à vista é o começo: o nome do lançamento, o motivo e a conta.
export function mostrarEditor() {
  const editor = document.querySelector("tr.editor"); if (!editor || !matchMedia("(min-width:941px)").matches) return;
  const rol = $("rol"), topo = rol.querySelector("th").getBoundingClientRect().bottom, sobra = editor.getBoundingClientRect().bottom - rol.getBoundingClientRect().bottom, nome = editor.previousElementSibling.getBoundingClientRect().top - topo;
  if (nome < 0) rol.scrollTop += nome; else if (sobra > 0) rol.scrollTop += Math.min(sobra, nome);
}

let relogio;
export function avisar(texto, { desfazer, tempo = desfazer ? 7000 : 4500 } = {}) {
  const caixa = $("aviso"), botao = caixa.querySelector("button");
  caixa.querySelector("span").textContent = texto;
  botao.hidden = !desfazer; botao.onclick = () => { caixa.hidden = true; desfazer(); };
  caixa.hidden = false; clearTimeout(relogio);
  relogio = setTimeout(() => { caixa.hidden = true; }, tempo);
}
export const calar = () => { $("aviso").hidden = true; };
