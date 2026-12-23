import * as N from "./nucleo.js";
import { abrirArquivo, lerComIA, mensagem } from "./leitura.js";

const $ = id => document.getElementById(id);
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const guarda = { ler(k, p) { try { return JSON.parse(localStorage.getItem(k)) ?? p; } catch { return p; } }, por(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento, segue */ } } };
let cont = Date.now();
const novoId = () => "x" + (cont++).toString(36);

let E = { docs: [], lancs: [], plano: N.lerPlano(guarda.ler("ec.plano", N.PLANO_EXEMPLO)), regras: guarda.ler("ec.regras", {}) };
let docAtual = null, sel = null, filtro = "todos", busca = "", sample = null, downloads = null, C;
const pilha = [], paginas = new Map(), lendo = new Map(), erros = new Map(); // páginas ficam fora do estado: são imagens
const nomeConta = c => E.plano.find(p => p.codigo === c)?.nome;
const doc = id => E.docs.find(d => d.id === id), lanc = id => E.lancs.find(l => l.id === id);

// ---------- estado ----------
const foto = () => JSON.stringify({ docs: E.docs, lancs: E.lancs, regras: E.regras });
function mudar(f, aviso) { const antes = foto(); f(); if (foto() !== antes) { pilha.push(antes); if (pilha.length > 60) pilha.shift(); } guarda.por("ec.regras", E.regras); desenhar(); if (aviso) avisar(aviso, true); lembrar(); }
function desfazer() {
  if (!pilha.length) return;
  Object.assign(E, JSON.parse(pilha.pop())); guarda.por("ec.regras", E.regras);
  if (!lanc(sel)) sel = null; if (!doc(docAtual)) docAtual = E.docs[0]?.id ?? null;
  desenhar(); mostrarDoc(); avisar("Desfeito."); lembrar();
}
const lembrar = () => window.claude?.hot?.snapshot(() => ({ docs: E.docs, lancs: E.lancs, docAtual, sel, filtro }));
let relogio;
function avisar(t, volta) { const a = $("aviso"); a.firstElementChild.textContent = t; a.lastElementChild.hidden = !volta; a.hidden = false; clearTimeout(relogio); relogio = setTimeout(() => a.hidden = true, volta ? 7000 : 4000); }

// ---------- desenho ----------
const reais = c => c == null ? "ilegível" : N.formatar(c);
const dataCurta = iso => iso ? iso.slice(8) + "/" + iso.slice(5, 7) : "sem data";

function desenhar() {
  C = N.conferir(E);
  $("desfazer").disabled = !pilha.length; $("proxima").disabled = !C.pendentes; $("abreExportar").disabled = !E.lancs.length;
  desenharAbas(); desenharSaldo(); desenharLista();
}
function desenharAbas() {
  $("abas").innerHTML = E.docs.map(d => { const n = E.lancs.filter(l => l.doc === d.id && C.motivos.get(l.id).pendente).length; return `<button data-doc="${d.id}" aria-pressed="${d.id === docAtual}" title="${esc(d.nome)}"><span>${esc(d.nome)}</span>${lendo.has(d.id) ? "lendo" : n ? `<b aria-label="${n} pendências">${n}</b>` : ""}</button>`; }).join("");
  const d = doc(docAtual), a = $("dacao"); if (!d) { a.innerHTML = ""; return; }
  if (lendo.has(d.id)) a.innerHTML = `<p id="andamento">${esc(lendo.get(d.id).texto)}</p><button data-parar>Parar</button>`;
  else {
    const texto = erros.get(d.id) || (d.origem === "exemplo" ? "Leitura preparada junto com o exemplo. Para ver a IA trabalhando, leia agora." : d.origem === "ia" ? "Lido pelo Claude agora." : "Ainda não lido.");
    a.innerHTML = `<p>${esc(texto)}</p>${sample && paginas.has(d.id) ? `<button data-ler class="${d.origem === "ia" ? "" : "forte"}">${d.origem === "ia" ? "Ler de novo" : "Ler com a IA"}</button>` : ""}${d.origem !== "exemplo" ? `<button class="leve" data-tirar>Remover</button>` : ""}`;
  }
}
function desenharSaldo() {
  const d = doc(docAtual), ex = d?.tipo === "extrato" ? d : null, n = C.pendentes, s = ex && C.saldos[ex.id];
  let t, det = "", classe = "";
  if (!d) t = "Envie um extrato ou recibo para começar";
  else if (!ex) {
    const meus = E.lancs.filter(l => l.doc === d.id), par = meus.find(l => C.pares.has(l.id));
    t = !meus.length ? "Nenhum lançamento lido" : par ? "Este comprovante já está no extrato" : "Pago fora do extrato";
    if (par) det = `Casou com ${N.dataBR(lanc(C.pares.get(par.id)).data)}, R$ ${N.formatar(par.valor)}. Não será lançado em dobro.`;
    else if (meus.length) det = `Nenhuma saída de mesmo valor até 3 dias antes ou depois. Vai para a planilha como saída do caixa.`;
  } else if (!E.lancs.some(l => l.doc === d.id)) t = "Nenhum lançamento lido";
  else if (s.fecha === null) { t = "Sem saldo impresso para comparar"; det = "O extrato não traz saldo inicial e final. Confira os totais à mão."; }
  else if (s.fecha) t = "O saldo fecha com o extrato";
  else { classe = "ruim"; t = s.diferenca ? `O saldo não fecha: diferença de R$ ${N.formatar(Math.abs(s.diferenca))}` : "O total fecha, mas um saldo do meio não";
    if (s.quebra) det = `A diferença aparece em ${N.dataBR(lanc(s.quebra.id).data)}. O erro está nessa linha ou antes dela.`; }
  const num = (r, v) => `<div><small>${r}</small><span class="num">${v == null ? "não consta" : N.formatar(v)}</span></div>`;
  $("saldo").innerHTML = `<h2 class="${classe}">${t}</h2><p class="sub">${esc(det)}${det ? " " : ""}${!E.lancs.length ? "" : n ? `${n === 1 ? "Falta conferir 1 lançamento" : `Faltam conferir ${n} lançamentos`} em ${E.docs.length === 1 ? "1 documento" : E.docs.length + " documentos"}.` : "Nenhuma pendência."}</p>${s && s.fecha !== undefined ? `<div class="conta">${num("Saldo inicial", s.ini)}${num("Entradas", s.entradas)}${num("Saídas", s.saidas)}${num("Saldo final", s.fim)}</div>` : ""}`;
}
function visiveis() {
  const b = N.semAcento(busca).toLowerCase().trim();
  return E.lancs.filter(l => (filtro === "todos" || C.motivos.get(l.id).pendente || l.id === sel) && (!b || N.semAcento([l.historico, l.contraparte, l.conta, nomeConta(l.conta), N.formatar(l.valor), N.dataBR(l.data), doc(l.doc).nome].join(" ")).toLowerCase().includes(b)));
}
function editor(l) {
  const { motivos: m, trava } = C.motivos.get(l.id), par = C.pares.get(l.id), comp = C.comprovante.get(l.id), i = l.id;
  return `<tr class="ed"><td colspan="4">${m.length ? `<ul>${m.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
  <div class="form"><label class="meio">Data<input id="f-data-${i}" data-c="data" inputmode="numeric" placeholder="dd/mm/aaaa" value="${N.dataBR(l.data)}"></label>
  <label class="meio">Valor<input id="f-valor-${i}" data-c="valor" inputmode="decimal" value="${l.valor == null ? "" : N.formatar(l.valor)}"></label>
  <label>Sentido<select id="f-sent-${i}" data-c="sentido"><option value="D"${l.sentido === "D" ? " selected" : ""}>Saída</option><option value="C"${l.sentido === "C" ? " selected" : ""}>Entrada</option></select></label>
  <label class="w3">Histórico<input id="f-hist-${i}" data-c="historico" value="${esc(l.historico)}"></label>
  ${par ? `<p class="w3 sub">Casado com o extrato. A conta fica no lançamento do extrato.</p>` : `<label class="w3">Conta<select id="f-conta-${i}" data-c="conta">${nomeConta(l.conta) ? "" : `<option value="">Escolha a conta</option>`}${E.plano.map(c => `<option value="${esc(c.codigo)}"${c.codigo === l.conta ? " selected" : ""}>${esc(c.codigo + " " + c.nome)}</option>`).join("")}</select></label>`}</div>
  ${comp ? `<p class="tag">Comprovante: ${esc(doc(lanc(comp).doc).nome)}</p>` : ""}
  <div class="acoes"><button class="forte" data-ok ${trava ? "disabled" : ""}>${l.conferido ? "Conferido, ir para a próxima" : "Conferir e ir para a próxima"}</button>
  ${par ? `<button data-separar>Não é a mesma compra</button>` : ""}<button class="leve" data-novo>Inserir abaixo</button><button class="leve" data-apagar>Apagar</button></div></td></tr>`;
}
function desenharLista() {
  $("filtro").innerHTML = [["todos", `Todos ${E.lancs.length}`], ["pend", `Pendentes ${C.pendentes}`]].map(([k, t]) => `<button data-f="${k}" aria-pressed="${filtro === k}">${t}</button>`).join("");
  const v = visiveis(), foco = document.activeElement?.id, rol = $("rol"), pos = rol.scrollTop;
  if (!v.length) { rol.innerHTML = `<p class="nada">${!E.lancs.length ? "Os lançamentos lidos aparecem aqui." : busca ? "Nada encontrado para essa busca." : "Tudo conferido. Pode exportar."}</p>`; return; }
  rol.innerHTML = `<table><thead><tr><th>Data</th><th>Histórico</th><th class="col-c">Conta</th><th class="v">Valor</th></tr></thead><tbody>${v.map(l => {
    const { motivos: m, pendente } = C.motivos.get(l.id), par = C.pares.has(l.id), conta = par ? "Já está no extrato" : nomeConta(l.conta) || "Sem conta", on = l.id === sel;
    return `<tr class="l${on ? " on" : ""}" id="r-${l.id}" data-id="${l.id}"><td>${dataCurta(l.data)}</td><td><button class="abre" aria-expanded="${on}">${esc(l.historico)}</button><span class="tag sub conta-c">${esc(conta)}</span>${pendente ? `<span class="tag pend">${m.length > 1 ? m.length + " pontos a conferir" : "Conferir"}</span>` : l.conferido ? `<span class="tag sub">Conferido</span>` : ""}${l.regra ? ` <span class="tag sub">Conta aprendida</span>` : ""}</td><td class="col-c">${esc(conta)}</td><td class="v${l.sentido === "C" ? " ent" : ""}">${l.sentido === "C" ? "+" : "−"} ${reais(l.valor)}</td></tr>${on ? editor(l) : ""}`;
  }).join("")}</tbody></table>`;
  rol.scrollTop = pos;
  if (foco) $(foco)?.focus({ preventScroll: true });
}

// ---------- documento ----------
let docNaTela = null;
function mostrarDoc() {
  const p = $("papel"), pgs = paginas.get(docAtual), d = doc(docAtual);
  if (!d) { p.innerHTML = `<p class="vazio">Arraste um PDF ou uma foto para cá, ou use o botão Enviar.</p>`; docNaTela = null; return; }
  if (!pgs) { p.innerHTML = `<p class="vazio">${d.origem === "exemplo" ? "Abrindo o documento." : "A imagem deste arquivo não ficou guardada. Envie de novo para vê-la. Os lançamentos continuam aqui."}</p>`; docNaTela = null; return; }
  if (docNaTela !== pgs) { p.innerHTML = pgs.map((g, i) => `<div class="pag" data-p="${i + 1}" style="aspect-ratio:${g.w}/${g.h}${g.h > g.w && !d.temTexto ? ";max-width:520px" : ""}"><img alt="Página ${i + 1} de ${esc(d.nome)}" src="${g.url}"></div>`).join(""); docNaTela = pgs; p.scrollTop = 0; }
  p.querySelectorAll(".risco").forEach(r => r.remove());
  const l = lanc(sel); if (!l || l.doc !== docAtual) return;
  const pag = p.querySelector(`[data-p="${l.pagina}"]`), li = pgs[l.pagina - 1]?.linhas?.[l.linha - 1]; if (!pag) return;
  if (li) { const r = document.createElement("div"); r.className = "risco"; r.style.cssText = `left:${li.x - 1}%;top:${li.y - .25}%;width:${li.l + 2}%;height:${li.a + .5}%`; pag.append(r); }
  p.scrollTop = pag.offsetTop - p.offsetTop + (li ? li.y / 100 * pag.offsetHeight - p.clientHeight * .4 : 0);
}
function selecionar(id, rolar) {
  sel = id; const l = lanc(id); if (l) docAtual = l.doc;
  desenhar(); mostrarDoc();
  if (rolar && l) $("r-" + id)?.scrollIntoView({ block: "center" });
}
function proxima(depois) {
  const v = E.lancs, i = Math.max(0, v.findIndex(l => l.id === depois) + 1), alvo = [...v.slice(i), ...v.slice(0, i)].find(l => C.motivos.get(l.id).pendente);
  if (alvo) { busca = $("busca").value = ""; selecionar(alvo.id, true); $("r-" + alvo.id)?.querySelector("button").focus({ preventScroll: true }); }
  else { sel = null; desenhar(); mostrarDoc(); avisar("Tudo conferido. Pode exportar."); }
}

// ---------- edição ----------
function editar(l, campo, bruto) {
  if (campo === "data") { const v = N.lerData(bruto); if (!v) { avisar("Data inválida. Use dia/mês/ano."); return desenhar(); } return mudar(() => { l.data = v; }); }
  if (campo === "valor") { const v = N.lerValor(bruto); if (v === null) { avisar("Valor inválido. Exemplo: 1.234,56."); return desenhar(); } return mudar(() => { l.valor = v; l.linha = null; N.localizar(E.lancs.filter(x => x.doc === l.doc), paginas.get(l.doc) || []); }); }
  if (campo === "sentido") return mudar(() => { l.sentido = bruto; });
  if (campo === "historico") return mudar(() => { l.historico = bruto.trim() || "Sem descrição"; });
  if (campo === "conta" && bruto) {
    const k = N.chaveRegra(l), irmaos = E.lancs.filter(x => x !== l && !x.conferido && x.conta !== bruto && N.chaveRegra(x) === k);
    mudar(() => { E.regras[k] = bruto; l.conta = bruto; l.duvida = ""; irmaos.forEach(x => { x.conta = bruto; x.duvida = ""; x.regra = true; }); },
      `${l.contraparte || "Este histórico"} vai para ${nomeConta(bruto)}${irmaos.length ? `, aqui e em mais ${irmaos.length}` : ""}. Vale para as próximas leituras.`);
  }
}
$("rol").addEventListener("change", e => { const c = e.target.dataset.c, l = lanc(sel); if (c && l) editar(l, c, e.target.value); });
$("rol").addEventListener("click", e => {
  const l = lanc(sel), b = e.target.closest("button");
  if (b && l) {
    if ("ok" in b.dataset) { mudar(() => { l.conferido = true; }); return proxima(l.id); }
    if ("separar" in b.dataset) return mudar(() => { l.separado = true; }, "Separado. Vai sair como pagamento do caixa.");
    if ("apagar" in b.dataset) { sel = null; mudar(() => { E.lancs = E.lancs.filter(x => x !== l); }, "Lançamento apagado."); return mostrarDoc(); }
    if ("novo" in b.dataset) { const n = { id: novoId(), doc: l.doc, pagina: l.pagina, linha: null, data: l.data, valor: null, sentido: "D", historico: "Novo lançamento", contraparte: "", conta: "", duvida: "", saldoApos: null, manual: true, conferido: false }; mudar(() => { E.lancs.splice(E.lancs.indexOf(l) + 1, 0, n); }); selecionar(n.id, true); return $("f-valor-" + n.id)?.focus(); }
  }
  const tr = e.target.closest("tr.l"); if (tr) selecionar(tr.dataset.id === sel ? null : tr.dataset.id);
});
$("filtro").addEventListener("click", e => { const f = e.target.dataset.f; if (f) { filtro = f; desenharLista(); } });
$("busca").addEventListener("input", e => { busca = e.target.value; desenharLista(); });
$("proxima").onclick = () => proxima(sel);
$("desfazer").onclick = desfazer; $("aviso").lastElementChild.onclick = desfazer;
document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); desfazer(); } });

// ---------- leitura ----------
async function ler(id) {
  const d = doc(id); if (!sample || lendo.has(id) || !paginas.has(id)) return;
  const ctl = new AbortController(), t0 = Date.now(); let feitos = 0, pg = 1;
  const texto = () => `${feitos ? `${feitos} ${feitos === 1 ? "lançamento encontrado" : "lançamentos encontrados"}` : pg > 1 ? `Lendo a partir da página ${pg}` : "O Claude está lendo o documento"}, ${Math.round((Date.now() - t0) / 1000)} s`;
  const andar = () => { const s = lendo.get(id); if (s) { s.texto = texto(); if (docAtual === id && $("andamento")) $("andamento").textContent = s.texto; } };
  erros.delete(id); lendo.set(id, { ctl, texto: texto() }); desenharAbas(); const tique = setInterval(andar, 1000);
  try {
    const r = await lerComIA(sample, { ...d, paginas: paginas.get(id) }, E.plano, { signal: ctl.signal, novoId, aoAndar: (n, p) => { feitos = n; pg = p; andar(); } });
    lendo.delete(id); if (!doc(id)) return;
    N.aplicarRegras(r.lancs, E.regras);
    if (!r.lancs.length) erros.set(id, "O Claude não encontrou lançamentos neste documento.");
    mudar(() => {
      const alvo = doc(id); Object.assign(alvo, { tipo: r.tipo, meta: r.meta, origem: "ia" });
      E.lancs = E.docs.flatMap(x => x.id === id ? r.lancs : E.lancs.filter(l => l.doc === x.id)); if (!lanc(sel)) sel = null;
    }, r.lancs.length ? `${r.lancs.length} ${r.lancs.length === 1 ? "lançamento lido" : "lançamentos lidos"} em ${Math.round((Date.now() - t0) / 1000)} s.` : "");
    mostrarDoc();
  } catch (e) { if (e?.code !== "cancelled") erros.set(id, mensagem(e)); if (!e?.code && !e?.amigavel) console.error(e); }
  finally { clearInterval(tique); lendo.delete(id); desenharAbas(); }
}
async function receber(arquivos) {
  const novos = [];
  for (const f of arquivos) {
    avisar(`Abrindo ${f.name}`);
    try {
      const a = await abrirArquivo(f, f.name, avisar), id = novoId();
      paginas.set(id, a.paginas); novos.push(id);
      const exemplo = E.docs.some(d => /^e\d+$/.test(d.id)); docAtual = id; sel = null;
      mudar(() => {  // o exemplo sai de cena para não casar com documento de verdade
        if (exemplo) { E.docs = E.docs.filter(d => !/^e\d+$/.test(d.id)); E.lancs = E.lancs.filter(l => doc(l.doc)); }
        E.docs.push({ id, nome: f.name, tipo: "recibo", meta: {}, temTexto: a.temTexto, origem: "" });
      });
      mostrarDoc(); $("aviso").hidden = true; if (exemplo) avisar("O exemplo saiu da tela para dar lugar ao seu arquivo.", true);
    } catch (e) { avisar(e?.amigavel || `Não consegui abrir ${f.name}.`); if (!e?.amigavel) console.error(e); }
  }
  if (novos.length) $("cliente").textContent = "Demo. Use documentos fictícios ou autorizados.";
  if (novos.length && !sample) avisar("A leitura pelo Claude não está disponível aqui.");
  for (const id of novos) await ler(id);
}
$("arquivo").onchange = e => { const f = [...e.target.files]; e.target.value = ""; receber(f); };
$("rotArquivo").tabIndex = 0; $("rotArquivo").setAttribute("role", "button");
$("rotArquivo").onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("arquivo").click(); } };
for (const t of ["dragover", "dragleave", "drop"]) addEventListener(t, e => { if (![...e.dataTransfer.types].includes("Files")) return; e.preventDefault(); $("doc").classList.toggle("solta", t === "dragover"); if (t === "drop") receber([...e.dataTransfer.files]); });
$("abas").onclick = e => { const b = e.target.closest("[data-doc]"); if (b) { docAtual = b.dataset.doc; if (lanc(sel)?.doc !== docAtual) sel = null; desenhar(); mostrarDoc(); } };
$("dacao").onclick = e => {
  const s = e.target.dataset; if ("ler" in s) ler(docAtual); if ("parar" in s) lendo.get(docAtual)?.ctl.abort();
  if ("tirar" in s) { const id = docAtual; mudar(() => { E.lancs = E.lancs.filter(l => l.doc !== id); E.docs = E.docs.filter(d => d.id !== id); docAtual = E.docs[0]?.id ?? null; if (!lanc(sel)) sel = null; }, "Documento removido."); mostrarDoc(); }
};

// ---------- exportar e plano ----------
for (const b of document.querySelectorAll("[data-fecha]")) b.onclick = () => b.closest("dialog").close();
$("abreExportar").onclick = () => {
  const ruins = E.docs.filter(d => C.saldos[d.id]?.fecha === false), av = [];
  if (C.pendentes) av.push(`${C.pendentes === 1 ? "Há 1 lançamento pendente" : `Há ${C.pendentes} lançamentos pendentes`}. Eles saem marcados na planilha e no CSV.`);
  for (const d of ruins) av.push(`O saldo de ${d.nome} não fecha.`);
  if (!downloads) av.push("Baixar arquivos não está disponível nesta visualização. Abra a página no claude.ai, com a conta dona dela.");
  $("expResumo").innerHTML = av.length ? `<div class="alerta">${av.map(a => `<p>${esc(a)}</p>`).join("")}</div>` : `<p class="sub" style="margin-bottom:12px">Tudo conferido e o saldo fecha.</p>`;
  for (const b of ["xlsx", "csv", "zip"]) $(b).disabled = !downloads; $("zip").disabled ||= !E.docs.some(d => d.tipo === "extrato" && E.lancs.some(l => l.doc === d.id));
  $("expErro").textContent = ""; $("dExportar").showModal();
};
async function salvar(filename, data) {
  try { await downloads.save({ filename, data }); $("dExportar").close(); avisar(`${filename} enviado para os downloads.`); }
  catch (e) { $("expErro").textContent = e?.code === "declined" ? "Download cancelado." : e?.code === "rate_limited" ? "Já há um download em andamento. Tente em instantes." : "Não foi possível baixar o arquivo aqui."; }
}
$("xlsx").onclick = () => salvar("lancamentos.xlsx", N.gerarXLSX(E));
$("csv").onclick = () => salvar("lancamentos.csv", N.gerarCSV(E));
$("zip").onclick = () => {
  const usados = new Set(), itens = [["lancamentos.xlsx", N.gerarXLSX(E)], ["lancamentos.csv", N.gerarCSV(E)]];
  for (const d of E.docs.filter(d => d.tipo === "extrato")) { const o = N.gerarOFX(E, d); if (!o) continue; let b = N.semAcento(d.nome).replace(/\.\w+$/, "").replace(/[^\w-]+/g, "-") || "extrato", n = b, i = 2; while (usados.has(n)) n = b + "-" + i++; usados.add(n); itens.push([n + ".ofx", o]); }
  salvar("extrato-conferido.zip", N.gerarZip(itens));
};
const textoPlano = () => E.plano.map(c => c.codigo + ";" + c.nome).join("\n");
const contarRegras = () => { const n = Object.keys(E.regras).length; $("regras").textContent = n ? `${n} ${n === 1 ? "categoria aprendida" : "categorias aprendidas"} com as suas correções.` : "Quando você troca a conta de um lançamento, a escolha vale para os próximos da mesma pessoa ou empresa."; $("esquece").hidden = !n; };
$("abrePlano").onclick = () => { $("plano").value = textoPlano(); contarRegras(); $("dPlano").showModal(); };
$("salvaPlano").onclick = () => { const p = N.lerPlano($("plano").value); if (!p.length) return void ($("regras").textContent = "Nenhuma conta reconhecida. Use uma por linha: 4.2.01;Aluguel"); E.plano = p; guarda.por("ec.plano", textoPlano()); $("dPlano").close(); desenhar(); avisar(`Plano salvo com ${p.length} contas.`); };
$("planoPadrao").onclick = () => { $("plano").value = N.PLANO_EXEMPLO; };
$("esquece").onclick = () => { mudar(() => { E.regras = {}; }); contarRegras(); };

// ---------- início ----------
async function iniciar(salvo) {
  if (Array.isArray(salvo?.docs) && Array.isArray(salvo.lancs)) { E.docs = salvo.docs; E.lancs = salvo.lancs; docAtual = salvo.docAtual; sel = salvo.sel; filtro = salvo.filtro || "todos"; }
  else {
    const j = await (await fetch("./exemplos/leitura-preparada.json")).json();
    j.documentos.forEach((d, k) => { E.docs.push({ id: "e" + k, nome: d.arquivo, tipo: d.tipo, meta: d.meta, temTexto: d.tipo === "extrato", origem: "exemplo" }); d.lancamentos.forEach((l, i) => E.lancs.push({ id: `e${k}-${i}`, doc: "e" + k, linha: d.tipo === "extrato" ? 1 : null, conferido: false, ...l })); });
    docAtual = "e0"; N.aplicarRegras(E.lancs, E.regras);
    const c0 = N.conferir(E); sel = E.lancs.find(l => c0.motivos.get(l.id).pendente)?.id ?? null;
  }
  desenhar(); mostrarDoc(); if (sel && innerWidth > 940) $("r-" + sel)?.scrollIntoView({ block: "center" });
  for (const d of E.docs.filter(d => /^e\d+$/.test(d.id))) {
    try {
      const r = await fetch("./exemplos/" + d.nome); if (!r.ok) throw new Error(r.status);
      const a = await abrirArquivo(await r.blob(), d.nome); paginas.set(d.id, a.paginas);
      N.localizar(E.lancs.filter(l => l.doc === d.id), a.paginas); desenhar(); if (docAtual === d.id) mostrarDoc();
    } catch (e) { console.error(e); erros.set(d.id, "Não consegui abrir este documento de exemplo."); desenharAbas(); }
  }
}
window.claude?.use?.("sample").then(s => { sample = s; desenharAbas(); }).catch(() => {});
window.claude?.use?.("downloads").then(d => { downloads = d; }).catch(() => {});
const comecar = d => iniciar(d).catch(e => { console.error(e); $("saldo").innerHTML = `<h2 class="ruim">O exemplo não carregou</h2><p class="sub">Recarregue a página ou envie um documento seu.</p>`; });
window.claude?.hot?.ready ? window.claude.hot.ready(comecar) : comecar(window.claude?.hot?.data);
