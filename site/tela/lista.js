// A lista de lançamentos: resumo do saldo, filtro, linhas, edição e navegação pelas pendências.
import { $, avisar, esc, plural } from "./util.js";
import { E, conferencia, contagem, contaPor, desfazer, docPor, faltaLer, lancPor, mudar, novoId, paginas, atualizar, tela } from "./estado.js";
import { mostrarDoc, recolherDoc } from "./documento.js";
import { leituras } from "./leituras.js";
import { htmlContas } from "./contas.js";
import { htmlSeletor, ligarSeletor } from "./seletor.js";
import { dataBR, formatar, lerData, lerValor, semAcento } from "../regras/valores.js";
import { chaveRegra } from "../regras/plano.js";
import { localizar } from "../regras/conferencia.js";

// ---------- resumo ----------
export function desenharResumo() {
  const { saldos, pares } = conferencia(), { total, pendentes, conferidos, semAlerta } = contagem();
  $("resumo").hidden = !E.docs.length; if (!E.docs.length) return;
  const d = docPor(tela.doc), meus = E.lancs.filter(l => l.doc === d.id), s = saldos.get(d.id);
  let titulo = "", texto = "", tom = "", numeros = "";

  if (leituras.has(d.id)) { titulo = "Lendo o documento"; texto = meus.length ? "Os lançamentos abaixo serão trocados pela nova leitura." : "Os lançamentos aparecem aqui quando a leitura terminar."; }
  else if (faltaLer(d)) { titulo = "Leitura incompleta"; tom = "ruim"; texto = "Compare com o documento e acrescente o que falta, ou leia de novo."; }
  else if (!meus.length) { titulo = "Nenhum lançamento lido"; texto = "Use Ler com a IA, no painel do documento."; }
  else if (!s) {
    const par = meus.find(l => pares.has(l.id));
    titulo = par ? "Este comprovante já está no extrato" : "Pago fora do extrato"; tom = par ? "bom" : "";
    texto = par ? `Casou com a saída de ${dataBR(lancPor(pares.get(par.id)).data)}, de R$ ${formatar(par.valor)}. Não será lançado em dobro.` : "Nenhum lançamento de mesmo valor no extrato em até 3 dias. Vai para a planilha pelo caixa.";
  } else {
    if (s.fecha === null) { titulo = "Sem saldo para comparar"; texto = "Informe o saldo inicial e o final em Dados do extrato para conferir a soma."; }
    else if (s.fecha) { titulo = "O saldo fecha com o extrato"; tom = "bom"; }
    else {
      titulo = s.diferenca ? `O saldo não fecha: diferença de R$ ${formatar(Math.abs(s.diferenca))}` : "O total fecha, mas um saldo do meio não"; tom = "ruim";
      if (s.quebra) texto = `A diferença aparece em ${dataBR(lancPor(s.quebra.id).data) || "uma linha sem data"}. O erro está nessa linha ou antes dela.`;
    }
    const num = (sinal, rotulo, v) => `<div><i aria-hidden="true">${sinal}</i><p><small>${rotulo}</small><b>${v === null ? "não consta" : formatar(v)}</b></p></div>`;
    numeros = `<div class="equacao">${num("", "Saldo inicial", s.ini)}${num("+", "Entradas", s.entradas)}${num("−", "Saídas", s.saidas)}${num(s.fecha === false ? "≠" : "=", "Saldo final", s.fim)}</div>`;
  }
  $("resumo").innerHTML = `<div class="titulo"><h2 class="${tom}">${titulo}</h2><button class="leve" id="abreDados">${d.tipo === "extrato" ? "Dados do extrato" : "Dados do recibo"}</button></div>${texto ? `<p class="sub">${esc(texto)}</p>` : ""}${numeros}
  ${total ? `<div class="avanco"><div aria-hidden="true"><span style="width:${conferidos / total * 100}%"></span><span class="fraco" style="width:${semAlerta / total * 100}%"></span></div><p>${[pendentes ? plural(pendentes, "pendente", "pendentes") : "Nenhuma pendência", conferidos && plural(conferidos, "conferido", "conferidos"), semAlerta && `${semAlerta} sem alerta`].filter(Boolean).join(", ")}</p></div>` : ""}`;
}

// ---------- linhas ----------
function visiveis() {
  const { situacao, pares } = conferencia(), termo = semAcento(tela.busca).toLowerCase().trim();
  return E.lancs.filter(l => {
    if (tela.filtro === "pend" && !situacao.get(l.id).pendente && l.id !== tela.sel) return false;
    if (tela.conta !== null && (l.conta !== tela.conta || pares.has(l.id))) return false;
    if (!termo) return true;
    return semAcento([l.historico, l.contraparte, l.conta, contaPor(l.conta)?.nome, formatar(l.valor), dataBR(l.data), docPor(l.doc).nome].join(" ")).toLowerCase().includes(termo);
  });
}
function linha(l) {
  const { situacao, pares } = conferencia(), { motivos, pendente } = situacao.get(l.id), aberto = l.id === tela.sel;
  const conta = pares.has(l.id) ? "Já está no extrato" : contaPor(l.conta)?.nome || "Sem conta";
  const sinal = pendente ? `<span class="etiqueta">${esc(motivos[0].curto)}${motivos.length > 1 ? ` e mais ${motivos.length - 1}` : ""}</span>` : l.conferido ? `<span class="nota">✓ Conferido</span>` : l.regra ? `<span class="nota">Conta aprendida</span>` : "";
  return `<tr class="l${aberto ? " aberto" : ""}" id="r-${l.id}" data-id="${l.id}"><td>${l.data ? `${l.data.slice(8)}/${l.data.slice(5, 7)}` : "?"}</td>
    <td><button class="abre" id="a-${l.id}" aria-expanded="${aberto}">${esc(l.historico)}</button><span class="nota conta-c">${esc(conta)}</span>${sinal}</td>
    <td class="col-c">${esc(conta)}</td><td class="v${l.sentido === "C" ? " entrada" : ""}">${l.sentido === "C" ? "+" : "−"} ${l.valor == null ? "?" : formatar(l.valor)}</td></tr>${aberto ? editor(l) : ""}`;
}
function editor(l) {
  const { situacao, pares, comprovante } = conferencia(), { motivos } = situacao.get(l.id), casado = pares.has(l.id), recibo = lancPor(comprovante.get(l.id));
  return `<tr class="editor"><td colspan="4">${motivos.length ? `<ul>${motivos.map(m => `<li>${esc(m.texto)}</li>`).join("")}</ul>` : ""}
    <div class="form">
      <div class="meio"><label for="f-data">Data</label><input id="f-data" data-campo="data" inputmode="numeric" placeholder="dd/mm/aaaa" value="${dataBR(l.data)}"></div>
      <div class="meio"><label for="f-valor">Valor</label><input id="f-valor" data-campo="valor" inputmode="decimal" placeholder="0,00" value="${formatar(l.valor)}"></div>
      <div role="group" aria-label="Entrada ou saída" class="seg"><button id="f-saida" data-sentido="D" aria-pressed="${l.sentido === "D"}">Saída</button><button id="f-entrada" data-sentido="C" aria-pressed="${l.sentido === "C"}">Entrada</button></div>
      <div class="w3"><label for="f-historico">Histórico</label><input id="f-historico" data-campo="historico" value="${esc(l.historico)}"></div>
      <div class="w3">${casado ? `<p class="sub">A conta fica no lançamento do extrato.</p>` : htmlSeletor("f-conta", contaPor(l.conta))}</div>
    </div>
    ${recibo ? `<p class="sub">Comprovante: <button class="elo" id="b-comprovante" data-ir="${recibo.id}">${esc(docPor(recibo.doc).nome)}</button></p>` : ""}
    ${casado ? `<p class="sub">No extrato: <button class="elo" id="b-comprovante" data-ir="${pares.get(l.id)}">${esc(lancPor(pares.get(l.id)).historico)}</button></p>` : ""}
    <div class="acoes"><button class="forte" id="b-ok">${l.conferido ? "Próxima pendência" : "Está certo"}</button>${casado ? `<button id="b-separar">Não é a mesma compra</button>` : l.separado ? `<button id="b-juntar">Procurar no extrato de novo</button>` : ""}<button class="leve" id="b-novo">Inserir abaixo</button><button class="leve" id="b-apagar">Apagar</button></div></td></tr>`;
}

// Com mais de um documento, cada um ganha um título na lista
function linhas(v) {
  let atual = null;
  const varios = E.docs.length > 1;
  return v.map(l => {
    if (!varios || l.doc === atual) return linha(l);
    atual = l.doc;
    return `<tr class="grupo" id="g-${esc(atual)}"><th colspan="4" scope="rowgroup">${esc(docPor(atual).nome)}</th></tr>${linha(l)}`;
  }).join("");
}

// Redesenhar no meio de um clique ou de um Tab faria o clique e o foco se perderem. Enquanto isso, espera.
let ponteiro = false, segurando = false, adiado = false, gravado = "";
function soltar() { segurando = false; if (adiado) desenharLista(); }

export function desenharLista() {
  if (segurando) { adiado = true; return; }
  adiado = false;
  const { pendentes } = conferencia(), rol = $("rol"), v = visiveis();
  $("filtro").innerHTML = [["todos", `Todos <b>${E.lancs.length}</b>`], ["pend", `Pendentes <b>${pendentes}</b>`], ["contas", "Por conta"]].map(([k, t]) => `<button id="filtro-${k}" data-filtro="${k}" aria-pressed="${tela.filtro === k}">${t}</button>`).join("");
  const conta = tela.conta !== null && tela.filtro !== "contas"; $("tiraConta").hidden = !conta;
  if (conta) { const nome = contaPor(tela.conta)?.nome || tela.conta || "Sem conta"; $("tiraConta").textContent = `${nome} ×`; $("tiraConta").setAttribute("aria-label", `Parar de mostrar só ${nome}`); }
  $("barra").hidden = !E.lancs.length; $("proxima").disabled = !pendentes; $("teclas").hidden = !E.lancs.length;

  // Guarda o que está sendo digitado: uma leitura que termina ao fundo não pode apagar
  const ativo = document.activeElement, id = ativo?.id, dentro = rol.contains(ativo) || $("filtro").contains(ativo) || !document.body.contains(ativo);
  const digitando = rol.contains(ativo) && ativo.matches("input") && ativo.value !== ativo.defaultValue && id !== gravado ? { valor: ativo.value, ini: ativo.selectionStart, fim: ativo.selectionEnd } : null;
  const topo = rol.scrollTop;
  rol.innerHTML = tela.filtro === "contas" && E.lancs.length ? htmlContas() : v.length ? `<table><thead><tr><th>Data</th><th>Histórico</th><th class="col-c">Conta</th><th class="v">Valor</th></tr></thead><tbody>${linhas(v)}</tbody></table>`
    : `<div class="nada">${!E.lancs.length ? "<p>Os lançamentos lidos aparecem aqui.</p>" : tela.busca ? `<p>Nada encontrado para “${esc(tela.busca)}”.</p><button data-limpar>Limpar busca</button>` : tela.conta !== null ? `<p>Nenhum lançamento desta conta aqui.</p><button data-limpar>Mostrar todas as contas</button>` : "<h2>Nenhuma pendência</h2><button class=\"forte\" data-exportar>Exportar</button>"}</div>`;
  rol.scrollTop = topo; gravado = "";
  const l = lancPor(tela.sel), campo = $("f-conta");
  if (l && campo) ligarSeletor(campo, E.plano, l.conta, codigo => trocarConta(l, codigo));
  if (dentro && id && $(id)) {
    $(id).focus({ preventScroll: true });
    if (digitando) { $(id).value = digitando.valor; try { $(id).setSelectionRange(digitando.ini, digitando.fim); } catch { /* campo sem seleção */ } }
  }
}

// ---------- navegação ----------
const largo = () => matchMedia("(min-width:941px)").matches;
export function selecionar(id, { rolar = false, focar = false } = {}) {
  tela.sel = id;
  const l = lancPor(id); if (l) { tela.doc = l.doc; if (tela.filtro === "contas") tela.filtro = "todos"; }
  recolherDoc(!l);
  atualizar(); mostrarDoc();
  if (!l) return;
  if (rolar) $("r-" + id)?.scrollIntoView({ block: largo() ? "center" : "start" });
  if (largo()) document.querySelector("tr.editor")?.scrollIntoView({ block: "nearest" }); // botões à vista
  if (focar) $("a-" + id)?.focus({ preventScroll: true });
}
export function primeiraPendenciaDe(doc) {
  const l = E.lancs.find(x => x.doc === doc && conferencia().situacao.get(x.id).pendente);
  if (l) selecionar(l.id, { rolar: true });
}
export function proximaPendencia(depois = tela.sel) {
  const { situacao } = conferencia(), i = E.lancs.findIndex(l => l.id === depois) + 1;
  const alvo = [...E.lancs.slice(i), ...E.lancs.slice(0, i)].find(l => situacao.get(l.id).pendente);
  if (alvo) { limparBusca(false); return selecionar(alvo.id, { rolar: true, focar: true }); }
  selecionar(null);
  avisar("Nenhuma pendência. Pode exportar.");
}
function mover(passo) {
  const v = visiveis(); if (!v.length || tela.filtro === "contas") return;
  const i = v.findIndex(l => l.id === tela.sel);
  const alvo = v[i < 0 ? (passo > 0 ? 0 : v.length - 1) : Math.min(v.length - 1, Math.max(0, i + passo))];
  selecionar(alvo.id, { rolar: true, focar: true });
}
export function limparBusca(redesenhar = true) { tela.busca = $("busca").value = ""; tela.conta = null; if (redesenhar) desenharLista(); }

function verConta(codigo) {
  limparBusca(false); Object.assign(tela, { conta: codigo, filtro: "todos" }); atualizar();
  $("rol").scrollTop = 0; $("rol").querySelector(".abre")?.focus({ preventScroll: true });
}
// Leva a lista até o começo de um documento
export function irParaDocumento(id) {
  if (tela.filtro === "contas") return;
  const alvo = $("g-" + id); if (alvo && largo()) $("rol").scrollTop += alvo.getBoundingClientRect().top - $("rol").querySelector("thead").getBoundingClientRect().bottom;
}

// ---------- edição ----------
function aceitar() {
  const l = lancPor(tela.sel); if (!l) return;
  const { trava, motivos } = conferencia().situacao.get(l.id);
  if (trava) { avisar(`Antes, corrija: ${motivos[0].curto.toLowerCase()}.`); $(l.valor == null ? "f-valor" : !l.data ? "f-data" : "f-conta")?.focus(); return; }
  if (!l.conferido) mudar(() => { l.conferido = true; });
  proximaPendencia(l.id);
}
function editar(l, campo, bruto) {
  if (campo === "data") {
    const data = lerData(bruto);
    if (!data) { avisar("Data inválida. Use dia/mês/ano, como 05/11/2026."); return atualizar(); }
    if (data !== l.data) mudar(() => { l.data = data; l.conferido = false; });
  } else if (campo === "valor") {
    const valor = lerValor(bruto);
    if (valor === null) { avisar("Valor inválido. Escreva como 1.234,56."); return atualizar(); }
    if (valor !== l.valor) mudar(() => {
      l.valor = valor; l.conferido = false;
      const pgs = paginas.get(l.doc); // sem as páginas na memória não dá para comparar com o texto
      if (pgs) { l.linha = null; localizar(E.lancs.filter(x => x.doc === l.doc), pgs); }
    });
  } else if (campo === "historico") { const h = bruto.trim(); if (h && h !== l.historico) mudar(() => { l.historico = h; }); }
  atualizar(); mostrarDoc({ rolar: false });
}
function trocarConta(l, codigo) {
  const k = chaveRegra(l), irmaos = E.lancs.filter(x => x !== l && !x.conferido && x.conta !== codigo && chaveRegra(x) === k);
  mudar(() => {
    E.regras[k] = codigo;
    Object.assign(l, { conta: codigo, duvida: "" });
    for (const x of irmaos) Object.assign(x, { conta: codigo, duvida: "", regra: true });
  });
  avisar(`${l.contraparte || "Este histórico"} vai para ${contaPor(codigo).nome}${irmaos.length ? `, aqui e em mais ${irmaos.length}` : ""}. Vale para as próximas leituras.`, { desfazer });
}
function inserirDepois(l) {
  const novo = { id: novoId(), doc: l.doc, pagina: l.pagina, linha: null, data: l.data, valor: null, sentido: "D", historico: "Novo lançamento", contraparte: "", conta: "", duvida: "", ilegivel: "", saldoApos: null, manual: true, conferido: false };
  mudar(() => { E.lancs.splice(E.lancs.indexOf(l) + 1, 0, novo); });
  selecionar(novo.id, { rolar: true }); $("f-valor")?.focus({ preventScroll: true });
}
function apagar(l) {
  const v = visiveis(), vizinho = v[v.indexOf(l) + 1] || v[v.indexOf(l) - 1];
  mudar(() => { E.lancs = E.lancs.filter(x => x !== l); });
  selecionar(vizinho?.id ?? null, { rolar: true, focar: true });
  avisar("Lançamento apagado.", { desfazer: () => { desfazer(); selecionar(l.id, { rolar: true }); } });
}

export function ligarLista(abrirExportar) {
  const rol = $("rol");
  document.addEventListener("pointerdown", () => { ponteiro = true; }, true);
  for (const t of ["pointerup", "pointercancel"]) document.addEventListener(t, () => { ponteiro = false; setTimeout(soltar); }, true);
  document.addEventListener("click", () => { segurando = false; }, true);

  rol.addEventListener("change", e => {
    const campo = e.target.dataset.campo, l = lancPor(tela.sel); if (!campo || !l) return;
    segurando = true; gravado = e.target.id;
    editar(l, campo, e.target.value);
    if (!ponteiro) setTimeout(soltar);
  });
  rol.addEventListener("click", e => {
    const b = e.target.closest("button"), l = lancPor(tela.sel);
    if (b?.dataset.limpar !== undefined) return limparBusca();
    if (b?.dataset.exportar !== undefined) return abrirExportar();
    if (l && b?.dataset.sentido) { if (b.dataset.sentido !== l.sentido) mudar(() => { l.sentido = b.dataset.sentido; l.conferido = false; }); return; }
    if (b?.dataset.ir) return selecionar(b.dataset.ir, { rolar: true, focar: true });
    const acao = l && { "b-ok": aceitar, "b-novo": () => inserirDepois(l), "b-apagar": () => apagar(l), "b-separar": () => { mudar(() => { l.separado = true; }); avisar("Separado. Vai para a planilha pelo caixa.", { desfazer }); }, "b-juntar": () => mudar(() => { l.separado = false; }) }[b?.id];
    if (acao) return acao();
    const tr = e.target.closest("tr.l");
    if (tr?.dataset.conta !== undefined) return verConta(tr.dataset.conta);
    if (tr && !getSelection().toString()) selecionar(tr.dataset.id === tela.sel ? null : tr.dataset.id);
  });
  $("filtro").addEventListener("click", e => { const f = e.target.closest("[data-filtro]")?.dataset.filtro; if (f) { tela.filtro = f; if (f === "contas") tela.sel = null; atualizar(); if (f === "contas") $("rol").scrollTop = 0; } });
  $("tiraConta").onclick = () => { tela.conta = null; desenharLista(); $("busca").focus({ preventScroll: true }); };
  $("busca").addEventListener("input", e => { tela.busca = e.target.value; if (tela.filtro === "contas") tela.filtro = "todos"; desenharLista(); });
  $("proxima").onclick = () => proximaPendencia();

  document.addEventListener("keydown", e => {
    if (document.querySelector("dialog[open]") || e.defaultPrevented) return;
    const escrevendo = e.target.matches("input,textarea,select"), comando = e.ctrlKey || e.metaKey;
    if (comando && e.key === "Enter" && lancPor(tela.sel)) { e.preventDefault(); document.activeElement.blur(); setTimeout(aceitar); return; }
    if (e.key === "Escape" && tela.sel && rol.contains(e.target)) { const id = tela.sel; selecionar(null); $("a-" + id)?.focus(); return; }
    if (escrevendo) return;
    if (comando && !e.shiftKey && e.key.toLowerCase() === "z") { e.preventDefault(); if (desfazer()) { mostrarDoc(); avisar("Desfeito."); } return; }
    if (comando || e.altKey || $("papel").contains(e.target)) return;
    const f = { ArrowDown: () => mover(1), ArrowUp: () => mover(-1), c: aceitar, p: () => proximaPendencia() }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (f) { e.preventDefault(); f(); }
  });
}
export const textoPendencias = n => plural(n, "lançamento pendente", "lançamentos pendentes");
