// Fila de leitura: um documento por vez, com andamento, parar e erro por documento.
import { explicar, lerComIA } from "../leitura/ia.js";
import { aplicarRegras } from "../regras/plano.js";
import { E, atualizar, desfazer, docPor, mudar, novoId, paginas, tela } from "./estado.js";
import { avisar, plural } from "./util.js";
import { primeiraPendenciaDe } from "./lista.js";

export const leituras = new Map(), erros = new Map(); // por id do documento; erro é { texto, detalhe }
let sample = null, procurou = false, corrente = Promise.resolve();
export const definirIA = s => { sample = s; procurou = true; atualizar(); };
export const temIA = () => !!sample;
export const semIA = () => procurou && !sample; // o claude.ai respondeu que aqui não dá
export const podeLer = id => !!sample && paginas.has(id) && !leituras.has(id);

export function ler(id) {
  if (!podeLer(id)) return corrente;
  erros.delete(id);
  leituras.set(id, { ctl: new AbortController(), fila: true, texto: "Na fila para ler." });
  atualizar();
  return (corrente = corrente.then(() => executar(id)));
}
export function parar(id) {
  const l = leituras.get(id); if (!l) return;
  l.ctl.abort();
  if (l.fila) { leituras.delete(id); atualizar(); }
}

async function executar(id) {
  const l = leituras.get(id), d = docPor(id);
  if (!l || !d) { leituras.delete(id); return; }
  const inicio = Date.now(), segundos = () => Math.round((Date.now() - inicio) / 1000);
  let feitos = 0, pagina = 1;
  const andar = () => {
    l.texto = `${feitos ? plural(feitos, "lançamento encontrado", "lançamentos encontrados") : pagina > 1 ? `Lendo a partir da página ${pagina}` : "O Claude está lendo o documento"}, ${segundos()} s`;
    const p = document.getElementById("andamento"); if (p && document.querySelector('[data-doc][aria-pressed="true"]')?.dataset.doc === id) p.textContent = l.texto;
  };
  l.fila = false; andar(); atualizar();
  const relogio = setInterval(andar, 1000);
  try {
    const lido = await lerComIA(sample, { ...d, paginas: paginas.get(id) }, E.plano, { signal: l.ctl.signal, novoId, aoAndar: (n, p) => { feitos = n; pagina = p; andar(); } });
    leituras.delete(id);
    if (!docPor(id)) return; // removido durante a leitura
    if (!lido.lancs.length) { erros.set(id, { texto: "O Claude não encontrou lançamentos aqui. Tente uma foto mais nítida." }); return; } // mantém o que já havia
    if (lido.falha && E.lancs.some(x => x.doc === id)) throw lido.falha; // meia leitura não apaga uma inteira
    aplicarRegras(lido.lancs, E.regras, E.plano);
    mudar(() => {
      Object.assign(docPor(id), { tipo: lido.tipo, cartao: lido.cartao, meta: lido.meta, origem: "ia", lidos: lido.lancs.length, incompleta: lido.falha ? explicar(lido.falha) : null });
      E.lancs = E.docs.flatMap(x => (x.id === id ? lido.lancs : E.lancs.filter(y => y.doc === x.id)));
    });
    if (lido.falha) console.error(lido.falha);
    // Quem está esperando este documento já cai na primeira pendência; quem está mexendo em outra coisa não é interrompido
    else if (tela.doc === id && !tela.sel && tela.filtro !== "contas" && !tela.busca && !document.activeElement?.matches("input,textarea") && !document.querySelector("dialog[open]") && innerWidth > 940) primeiraPendenciaDe(id);
    avisar(`${plural(lido.lancs.length, "lançamento lido", "lançamentos lidos")} em ${segundos()} s.`, { desfazer });
  } catch (e) {
    if (e?.code !== "cancelled") { erros.set(id, explicar(e)); console.error(e); }
  } finally { clearInterval(relogio); leituras.delete(id); atualizar(); }
}
