// Início: liga as partes, recebe arquivos e carrega o exemplo.
import { $, avisar, buscar, calar, mostrarEditor, plural } from "./util.js";
import { E, aoMudar, atualizar, conferencia, contagem, desfazer, docPor, ehExemplo, faltaLer, lancPor, mudar, novoId, paginas, podeDesfazer, restaurar, tela } from "./estado.js";
import { desenharAbas, ligarDocumento, mostrarDoc, pintar, recolherDoc } from "./documento.js";
import { desenharLista, desenharResumo, irParaDocumento, ligarLista, limparBusca, mostrarGuia, proximaPendencia, revisarLivres, selecionar } from "./lista.js";
import { abrirDados, abrirExportar, definirDownloads, ligarDialogos, pedirSenha } from "./dialogos.js";
import { ligarLigar } from "./ligar.js";
import { definirIA, erros, ler, leituras, parar, temIA } from "./leituras.js";
import { buscarPaginas, guardarPaginas, limparAntigas } from "../leitura/imagens.js";
import { ErroDeArquivo, abrirArquivo, impressaoDigital } from "../leitura/arquivo.js";
import { aplicarRegras, chaveRegra } from "../regras/plano.js";
import { localizar } from "../regras/conferencia.js";

aoMudar(() => {
  $("desfazer").disabled = !podeDesfazer(); $("abreExportar").disabled = !E.lancs.length;
  const comExemplo = E.docs.some(ehExemplo);
  $("volta").hidden = !E.docs.length || (comExemplo && assinatura(E) === exemploIntacto);
  $("volta").textContent = comExemplo ? "Recomeçar exemplo" : "Abrir o exemplo";
  const titular = E.docs.find(d => d.meta?.titular)?.meta.titular;
  $("cliente").textContent = comExemplo ? `Exemplo fictício${E.docs.some(d => d.origem === "exemplo") ? ", com leitura preparada" : ""}` : titular || "Use documentos fictícios ou autorizados";
  document.querySelector("main").classList.toggle("vazia", !E.docs.length);
  // Um botão forte por vez: o próximo passo de verdade
  const { pendentes } = contagem(), { saldos } = conferencia(), pronto = E.lancs.length && !pendentes && !leituras.size && E.docs.every(d => !faltaLer(d) && !erros.has(d.id) && saldos.get(d.id)?.fecha !== false);
  $("abreExportar").classList.toggle("forte", !!pronto); $("proxima").classList.toggle("forte", !!pendentes && !tela.sel);
  desenharAbas(); desenharResumo(); desenharLista(); pintar();
});

// ---------- arquivos ----------
async function receber(arquivos) {
  const novos = [], recusados = [];
  for (const f of arquivos) {
    avisar(`Abrindo ${f.name}`, { tempo: 60000 });
    try {
      const digital = await impressaoDigital(f);
      if (digital && E.docs.some(d => d.digital === digital)) throw new ErroDeArquivo("já está aberto.");
      const a = await abrirArquivo(f, f.name, (n, total) => avisar(`Abrindo ${f.name}, página ${n} de ${total}`, { tempo: 60000 }), errada => pedirSenha(f.name, errada)), id = novoId();
      paginas.set(id, a.paginas); novos.push(id); guardarPaginas(id, a.paginas);
      mudar(() => { // o exemplo sai de cena para não casar com documento de verdade
        E.docs = E.docs.filter(d => !ehExemplo(d)); E.lancs = E.lancs.filter(l => docPor(l.doc));
        E.docs.push({ id, nome: f.name, tipo: "recibo", meta: {}, temTexto: a.temTexto, origem: "", digital });
      });
    } catch (e) { recusados.push(`${f.name} ${e instanceof ErroDeArquivo ? e.message : "não abriu."}`); if (!(e instanceof ErroDeArquivo)) console.error(e); }
  }
  calar();
  if (recusados.length) avisar(recusados.join(" "), { tempo: 10000 });
  if (!novos.length) return;
  tela.doc = novos[0]; tela.sel = null; tela.filtro = "todos"; atualizar(); mostrarDoc();
  if (!temIA()) avisar("A leitura pelo Claude não funciona nesta visualização. Abra a página no claude.ai.", { tempo: 9000 });
  novos.forEach(ler);
}
function remover(id) {
  parar(id); erros.delete(id);
  const nome = docPor(id).nome, qtd = E.lancs.filter(l => l.doc === id).length;
  mudar(() => { E.docs = E.docs.filter(d => d.id !== id); E.lancs = E.lancs.filter(l => l.doc !== id); });
  mostrarDoc(); avisar(`${nome} removido${qtd ? `, com ${plural(qtd, "lançamento", "lançamentos")}` : ""}.`, { desfazer: voltar });
}
function voltar() { if (desfazer()) { mostrarDoc(); avisar("Desfeito."); } }

// ---------- exemplo ----------
// O que a pessoa pode ter mudado no exemplo. Serve para saber se há o que recomeçar.
const assinatura = ({ docs, lancs }) => JSON.stringify([docs.map(d => [d.id, d.tipo, d.origem, d.meta]), lancs.map(l => [l.id, l.data, l.valor, l.sentido, l.historico, l.conta, l.conferido, !!l.separado, l.par ?? null, l.divisao ?? null])]);
let exemploIntacto = "";
async function montarExemplo() {
  const { documentos } = await (await fetch("./exemplos/leitura-preparada.json")).json(), docs = [], lancs = [];
  documentos.forEach((d, k) => {
    const id = "e" + k, temTexto = d.tipo === "extrato";
    docs.push({ id, nome: d.arquivo, tipo: d.tipo, meta: d.meta, temTexto, origem: "exemplo" });
    d.lancamentos.forEach((l, i) => lancs.push({ id: `${id}-${i}`, doc: id, linha: temTexto ? 1 : null, conferido: false, ...l }));
  });
  exemploIntacto = assinatura({ docs, lancs });
  return { docs, lancs };
}
async function abrirImagensDoExemplo() {
  for (const d of E.docs.filter(ehExemplo)) {
    if (!paginas.has(d.id)) { const g = await buscarPaginas(d.id); if (g) paginas.set(d.id, Object.assign(g, { giradas: true })); } // só foi guardado se a pessoa girou
    if (!paginas.has(d.id)) try {
      const r = await fetch("./exemplos/" + d.nome); if (!r.ok) throw new Error(`${d.nome}: ${r.status}`);
      paginas.set(d.id, (await abrirArquivo(await r.blob(), d.nome)).paginas);
    } catch (e) { console.error(e); erros.set(d.id, { texto: "Não consegui abrir este documento de exemplo.", detalhe: String(e?.message || e).slice(0, 200) }); }
    const pgs = paginas.get(d.id); if (pgs) localizar(E.lancs.filter(l => l.doc === d.id), pgs);
    atualizar(); if (tela.doc === d.id) { mostrarDoc(); mostrarEditor(); } // o trecho do documento fez o editor crescer
  }
}
async function abrirExemplo() {
  leituras.forEach((_, id) => parar(id));
  const ex = await montarExemplo();
  for (const d of ex.docs) if (paginas.get(d.id)?.giradas) paginas.delete(d.id);
  // Esquece só o que foi aprendido com o exemplo, para a próxima demonstração começar igual
  const doExemplo = [...ex.lancs, ...E.lancs.filter(l => ehExemplo(docPor(l.doc)))].map(chaveRegra);
  mudar(() => { for (const k of doExemplo) delete E.regras[k]; Object.assign(E, ex); aplicarRegras(E.lancs, E.regras, E.plano); });
  erros.clear(); tela.doc = "e0"; tela.filtro = "todos"; limparBusca(false); irParaPrimeiraPendencia();
  avisar("Exemplo do começo.", { desfazer: voltar });
  await abrirImagensDoExemplo();
}

function irParaPrimeiraPendencia() {
  atualizar();
  if (innerWidth <= 560) return selecionar(null); // no celular, primeiro a lista inteira
  selecionar(E.lancs.find(l => conferencia().situacao.get(l.id).pendente)?.id ?? null, { rolar: innerWidth > 940 });
}

async function iniciar(salvo) {
  // Recupera antes de esperar qualquer coisa: um redesenho no meio gravaria uma sessão vazia por cima
  const recuperado = restaurar(salvo), ex = await montarExemplo().catch(e => { if (recuperado) return null; throw e; });
  if (recuperado) { atualizar(); selecionar(tela.sel, { rolar: innerWidth > 940 }); }
  else { Object.assign(E, ex); aplicarRegras(E.lancs, E.regras, E.plano); tela.doc = "e0"; irParaPrimeiraPendencia(); }
  await Promise.all([abrirImagensDoExemplo(), recuperarImagens(recuperado)]);
}
async function recuperarImagens(recuperado) {
  for (const d of recuperado ? E.docs.filter(d => !ehExemplo(d)) : []) {
    const g = !paginas.has(d.id) && await buscarPaginas(d.id);
    if (g) { paginas.set(d.id, g); atualizar(); if (tela.doc === d.id) { mostrarDoc(); mostrarEditor(); } }
  }
  limparAntigas();
}

// ---------- ligações ----------
ligarDocumento(); ligarLista(abrirExportar); ligarDialogos(); ligarLigar();
$("enviar").onclick = () => $("arquivo").click();
$("arquivo").onchange = e => { const f = [...e.target.files]; e.target.value = ""; if (f.length) receber(f); };
$("desfazer").onclick = voltar; $("volta").onclick = abrirExemplo;
$("resumo").addEventListener("click", e => { if (e.target.id === "abreDados") abrirDados(); if (e.target.dataset.livres !== undefined) revisarLivres(); });
$("guia").hidden = !!buscar("localStorage", "ec.guia", null);
$("abreGuia").onclick = () => { mostrarGuia($("guia").hidden); if (!$("guia").hidden) $("guia").scrollIntoView({ block: "nearest" }); };
$("fechaGuia").onclick = () => { mostrarGuia(false); $("abreGuia").focus(); };
$("guiaPendentes").onclick = () => proximaPendencia(null);
$("abas").onclick = e => { const id = e.target.closest("[data-doc]")?.dataset.doc; if (id) { tela.doc = id; if (lancPor(tela.sel)?.doc !== id) tela.sel = null; recolherDoc(false); atualizar(); mostrarDoc(); irParaDocumento(id); } };
$("acaoDoc").onclick = e => { const b = e.target.closest("button")?.dataset; if (!b) return; if ("ler" in b) ler(tela.doc); if ("continuar" in b) ler(tela.doc, true); if ("parar" in b) parar(tela.doc); if ("completei" in b) mudar(() => { docPor(tela.doc).incompleta = null; }); if ("tirar" in b) remover(tela.doc); };
$("papel").addEventListener("click", e => { const lanc = e.target.dataset?.lanc; if (lanc) return selecionar(lanc, { rolar: true, parado: true }); const b = e.target.closest("button")?.dataset; if (!b) return; if ("enviar" in b) $("arquivo").click(); if ("exemplo" in b) abrirExemplo(); });

addEventListener("paste", e => {
  const f = [...(e.clipboardData?.files || [])]; if (!f.length || document.querySelector("dialog[open]")) return;
  e.preventDefault(); const hora = new Date().toTimeString().slice(0, 8).replace(/:/g, "-");
  receber(f.map((x, i) => (/^image\.\w+$/.test(x.name) ? new File([x], `imagem colada ${hora}${i ? ` ${i + 1}` : ""}.${x.name.split(".").pop()}`, { type: x.type }) : x)));
});
let camadas = 0; // dragenter e dragleave disparam a cada filho
const temArquivo = e => [...(e.dataTransfer?.types || [])].includes("Files"), cobrir = v => { $("solta").hidden = !v; };
addEventListener("dragenter", e => { if (temArquivo(e)) { camadas++; cobrir(true); } });
addEventListener("dragleave", e => { if (temArquivo(e) && --camadas <= 0) { camadas = 0; cobrir(false); } });
addEventListener("dragover", e => { if (temArquivo(e)) e.preventDefault(); });
addEventListener("drop", e => { if (!temArquivo(e)) return; e.preventDefault(); camadas = 0; cobrir(false); receber([...e.dataTransfer.files]); });

(window.claude?.use?.("sample") ?? Promise.resolve(null)).then(definirIA, () => definirIA(null));
window.claude?.use?.("downloads").then(definirDownloads).catch(() => {});
const comecar = d => iniciar(d).catch(e => { console.error(e); avisar("O exemplo não carregou. Recarregue a página ou envie um documento.", { tempo: 20000 }); atualizar(); mostrarDoc(); });
window.claude?.hot?.ready ? window.claude.hot.ready(comecar) : comecar(window.claude?.hot?.data);
