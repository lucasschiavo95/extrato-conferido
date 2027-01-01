// O painel do documento original: abas, estado da leitura, zoom e destaque da linha de origem.
import { $, avisar, esc, plural } from "./util.js";
import { E, conferencia, docPor, faltaLer, lancPor, paginas, tela } from "./estado.js";
import { girar, guardarPaginas } from "../leitura/imagens.js";
import { leituras, erros, podeLer, semIA } from "./leituras.js";

const ZOOMS = [1, 1.5, 2, 3];
let zoom = innerWidth <= 560 ? 2 : 0, noPapel = null;

export function desenharAbas() {
  const { situacao } = conferencia();
  $("abas").innerHTML = E.docs.map(d => {
    const n = E.lancs.filter(l => l.doc === d.id && situacao.get(l.id).pendente).length, lendo = leituras.get(d.id);
    const sinal = lendo ? `<i>${lendo.fila ? "na fila" : "lendo"}</i>` : erros.has(d.id) ? `<i class="ruim">erro</i>` : faltaLer(d) ? `<i class="ruim">incompleto</i>` : n ? `<b title="${plural(n, "pendência", "pendências")}">${n}</b>` : E.lancs.some(l => l.doc === d.id) ? `<i aria-label="sem pendência">✓</i>` : "";
    return `<button data-doc="${esc(d.id)}" aria-pressed="${d.id === tela.doc}" title="${esc(d.nome)}"><span>${esc(d.nome)}</span>${sinal}</button>`;
  }).join("");

  const d = docPor(tela.doc), acao = $("acaoDoc");
  if (!d) { acao.innerHTML = ""; return; }
  const lendo = leituras.get(d.id);
  if (lendo) { acao.innerHTML = `<p id="andamento">${esc(lendo.texto)}</p><button data-parar>Parar</button>`; return; }
  const erro = erros.get(d.id) || (faltaLer(d) ? { texto: `Faltam lançamentos. ${d.incompleta.texto}`, detalhe: d.incompleta.detalhe } : null);
  const situ = erro?.texto || (semIA() && d.origem !== "ia" ? "A leitura ao vivo não funciona nesta visualização. Abra no claude.ai pelo navegador." : "") || { exemplo: "Leitura preparada junto com o exemplo.", ia: "Lido pelo Claude." }[d.origem] || "Ainda não lido.";
  const ler = podeLer(d.id) ? `<button data-ler class="${(d.origem && !erros.has(d.id)) || faltaLer(d)?.pagina > 1 ? "" : "forte"}">${d.origem === "ia" ? "Ler de novo" : d.origem === "exemplo" ? "Ler ao vivo com a IA" : "Ler com a IA"}</button>` : "";
  const parou = faltaLer(d)?.pagina > 1 && podeLer(d.id) ? `<button data-continuar class="forte">Continuar da página ${d.incompleta.pagina}</button>` : "";
  acao.innerHTML = `<p${erro ? ' class="ruim" role="alert"' : ""}>${esc(situ)}${erro?.detalhe ? ` <small>Código: ${esc(erro.detalhe)}</small>` : ""}</p>${parou}${ler}${faltaLer(d) ? "<button data-completei>Já completei</button>" : ""}<button class="leve" data-tirar aria-label="Remover ${esc(d.nome)}">Remover</button>`;
}

export function mostrarDoc({ rolar = true } = {}) {
  const papel = $("papel"), d = docPor(tela.doc), pgs = paginas.get(tela.doc);
  $("lentes").hidden = !pgs; $("girar").hidden = !pgs || pgs.some(p => p.linhas.length); // com texto extraído, a página já está em pé
  if (!pgs) {
    noPapel = null;
    papel.innerHTML = !d ? `<div class="vazio"><h2>Nenhum documento aberto</h2><p>Arraste, cole ou escolha um PDF ou uma foto.</p><div class="acoes"><button class="forte" data-enviar>Enviar PDF ou foto</button><button data-exemplo>Abrir o exemplo</button></div></div>`
      : `<div class="vazio"><p>${d.origem === "exemplo" ? "Abrindo o documento." : "A imagem não ficou guardada neste navegador. Os lançamentos continuam aqui. Para ver o original, remova este arquivo e envie de novo."}</p></div>`;
    return;
  }
  if (noPapel !== pgs) {
    papel.innerHTML = pgs.map((p, i) => `<div class="pagina${p.h > p.w && !d.temTexto ? " foto" : ""}" data-p="${i + 1}" style="aspect-ratio:${p.w}/${p.h}"><img alt="Página ${i + 1} de ${esc(d.nome)}" src="${p.url}" ${i ? 'loading="lazy"' : ""} draggable="false"></div>`).join("");
    noPapel = pgs; papel.scrollTop = 0;
  }
  papel.style.setProperty("--zoom", ZOOMS[zoom]);
  $("zoomValor").textContent = `${ZOOMS[zoom] * 100}%`; $("menos").disabled = !zoom; $("mais").disabled = zoom === ZOOMS.length - 1;
  pintar(); destacar(papel, pgs, rolar);
}

const ondeFica = ({ x, y, largura, altura }) => `left:${x - 1}%;top:${y - .25}%;width:${largura + 2}%;height:${altura + .5}%`;

// Pinta no papel o estado de cada lançamento. Clicar numa linha abre o lançamento dela (o teclado faz o mesmo pela lista).
export function pintar() {
  const papel = $("papel"), pgs = paginas.get(tela.doc); papel.querySelectorAll(".traco").forEach(t => t.remove());
  if (!pgs || noPapel !== pgs) return;
  const { situacao } = conferencia();
  for (const l of E.lancs) {
    const linha = l.doc === tela.doc && pgs[l.pagina - 1]?.linhas?.[l.linha - 1]; if (!linha) continue;
    const t = document.createElement("div"), falta = situacao.get(l.id).pendente;
    t.className = `traco${falta ? " falta" : l.conferido ? " feito" : ""}${l.id === tela.sel ? " aberta" : ""}`; t.dataset.lanc = l.id; t.style.cssText = ondeFica(linha);
    t.title = `${l.historico}: ${falta ? "pendente" : l.conferido ? "conferido" : "sem alerta"}`;
    papel.querySelector(`[data-p="${l.pagina}"]`).append(t);
  }
}

function destacar(papel, pgs, rolar) {
  papel.querySelectorAll(".risco").forEach(r => r.remove());
  const l = lancPor(tela.sel), pagina = l?.doc === tela.doc && papel.querySelector(`[data-p="${l.pagina}"]`);
  if (!pagina) return;
  const linha = pgs[l.pagina - 1]?.linhas?.[l.linha - 1];
  if (linha) {
    const r = document.createElement("div"); r.className = "risco";
    r.style.cssText = ondeFica(linha);
    pagina.append(r);
  }
  if (!rolar) return;
  const topo = pagina.offsetTop + (linha ? linha.y / 100 * pagina.offsetHeight - papel.clientHeight * .4 : 0);
  // Com zoom, a coluna de valor fica à vista
  const lado = linha ? (linha.x + linha.largura + 2) / 100 * pagina.offsetWidth - papel.clientWidth * .92 : 0;
  papel.scrollTo({ top: topo, left: lado });
}

// No celular o documento só ocupa a tela enquanto um lançamento está aberto, a não ser que a pessoa decida diferente
let decidiu = false;
function definirCurto(some) {
  $("doc").classList.toggle("curto", some);
  $("esconder").textContent = some ? "Ver documento" : "Esconder"; $("esconder").setAttribute("aria-expanded", !some);
}
export function recolherDoc(some) { if (!decidiu && matchMedia("(max-width:560px)").matches) definirCurto(some); }

async function girarDocumento() {
  const id = tela.doc, b = $("girar"); b.disabled = true;
  try {
    const giradas = []; for (const p of paginas.get(id)) giradas.push(await girar(p));
    paginas.get(id).forEach(p => URL.revokeObjectURL(p.url)); paginas.set(id, Object.assign(giradas, { giradas: true }));
    guardarPaginas(id, giradas); mostrarDoc();
  } catch (e) { console.error(e); avisar("Não consegui girar esta imagem."); }
  b.disabled = false;
}

export function ligarDocumento() {
  $("girar").onclick = girarDocumento;
  $("menos").onclick = () => { zoom = Math.max(0, zoom - 1); mostrarDoc(); };
  $("mais").onclick = () => { zoom = Math.min(ZOOMS.length - 1, zoom + 1); mostrarDoc(); };
  $("esconder").onclick = () => { decidiu = true; const some = !$("doc").classList.contains("curto"); definirCurto(some); if (!some) mostrarDoc(); };
}
