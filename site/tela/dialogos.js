// Janelas: exportar, plano de contas e dados do documento.
import { $, avisar, esc, plural } from "./util.js";
import { E, conferencia, contagem, contaPor, desfazer, docPor, faltaLer, mudar, salvarPlano, tela } from "./estado.js";
import { htmlSeletor, ligarSeletor } from "./seletor.js";
import { proximaPendencia, revisarLivres, textoPendencias } from "./lista.js";
import { PLANO_EXEMPLO, contrapartidas, escreverPlano, lerPlano } from "../regras/plano.js";
import { dataBR, formatar, lerData, lerSaldo, semAcento } from "../regras/valores.js";
import { abrirFormato, ligarFormato, resumoDoFormato } from "./formato.js";
import { contarCorrecoes, descrever } from "../regras/correcoes.js";
import { faltasDoModelo } from "../regras/modelo.js";
import { foraDoOFX, gerarLancamentos, gerarOFX, gerarTabela, gerarXLSX, gerarZip, nomeBase, partidas } from "../regras/exportacao.js";

let downloads = null;
export const definirDownloads = d => { downloads = d; };

// ---------- exportar ----------
const comLancamentos = () => E.docs.filter(d => d.tipo === "extrato" && E.lancs.some(l => l.doc === d.id));

export function abrirExportar() {
  const { pendentes, saldos, pares } = conferencia(), alertas = [], contas = contrapartidas(E.plano, E.contas), extratos = comLancamentos();
  if (pendentes) alertas.push(`${textoPendencias(pendentes)}. ${pendentes === 1 ? "Sai marcado" : "Saem marcados"} como Pendente. <button class="elo" data-pendencias>Conferir agora</button>`);
  for (const d of E.docs) if (faltaLer(d)) alertas.push(`A leitura de ${esc(d.nome)} ficou incompleta. Podem faltar lançamentos.`);
  for (const d of extratos) {
    if (saldos.get(d.id).fecha === false) alertas.push(`O saldo de ${esc(d.nome)} não fecha.`);
    const fora = foraDoOFX(E, d); if (fora) alertas.push(`${plural(fora, "lançamento", "lançamentos")} de ${esc(d.nome)} sem data ou valor ${fora === 1 ? "fica" : "ficam"} fora do OFX.`);
  }
  if (extratos.some(d => d.cartao && !contaPor(d.contaContabil)) && !contas.cartao) alertas.push(`Falta dizer qual é a conta do cartão a pagar. <button class="elo" data-plano>Abrir plano de contas</button>`);
  if (extratos.some(d => !d.cartao && !contaPor(d.contaContabil)) && !contas.banco) alertas.push(`Falta dizer qual é a conta do banco. <button class="elo" data-plano>Abrir plano de contas</button>`);
  if (!contas.caixa && E.lancs.some(l => docPor(l.doc).tipo === "recibo" && !pares.has(l.id))) alertas.push(`Falta dizer qual é a conta do caixa. <button class="elo" data-plano>Abrir plano de contas</button>`);
  const semReduzido = faltasDoModelo(partidas(E), E.modelo, E.plano).length;
  if (semReduzido) alertas.push(`${plural(semReduzido, "conta usada está", "contas usadas estão")} sem código reduzido. <button class="elo" data-plano>Abrir plano de contas</button>`);
  if (!downloads) alertas.push("Baixar arquivos não funciona nesta visualização. Use Copiar tabela e cole na sua planilha.");

  $("alertas").innerHTML = alertas.map(a => `<li>${a}</li>`).join(""); $("alertas").hidden = !alertas.length; $("tudoCerto").hidden = !!alertas.length;
  $("nomeArquivo").textContent = nomeBase(E);
  $("csv").textContent = `Baixar .${E.modelo.extensao}`; $("formatoAtual").textContent = resumoDoFormato(E.modelo) || "Data, débito, crédito, valor e histórico, separados por ponto e vírgula.";
  const { semAlerta } = contagem(); $("semAlerta").innerHTML = semAlerta ? `${plural(semAlerta, "lançamento sem alerta não foi revisado", "lançamentos sem alerta não foram revisados")} por ninguém. Na planilha, a coluna Situação mostra quais são. <button class="elo" data-livres>Revisar agora</button>` : "";
  $("correcoes").textContent = textoCorrecoes(pendentes); $("correcoes").hidden = !$("correcoes").textContent;
  for (const id of ["xlsx", "csv", "zip"]) $(id).disabled = !downloads;
  $("zip").disabled ||= !extratos.length;
  $("erroExportar").textContent = "";
  $("dExportar").showModal();
}
function textoCorrecoes(pendentes) {
  const medidas = E.docs.map(d => contarCorrecoes(d, E.lancs)).filter(Boolean); if (!medidas.length) return "";
  const t = medidas.reduce((a, b) => Object.fromEntries(Object.keys(a).map(k => [k, a[k] + b[k]]))), mudou = descrever(t);
  return `A IA leu ${plural(t.lidos, "lançamento", "lançamentos")}. ${mudou ? `${t.intactos} ${t.intactos === 1 ? "ficou" : "ficaram"} sem mudança. Correções: ${mudou}.` : "Nenhuma correção até agora."}${pendentes ? " Ainda há pendentes para conferir." : ""}`;
}
async function salvar(extensao, gerar) {
  const filename = `${nomeBase(E)}.${extensao}`;
  try { await downloads.save({ filename, data: gerar(E) }); $("dExportar").close(); avisar(`${filename} foi para os downloads.`); }
  catch (e) { $("erroExportar").textContent = { declined: "Download cancelado.", rate_limited: "Já há um download em andamento. Tente em instantes." }[e?.code] || "Não foi possível baixar aqui. Use Copiar tabela."; }
}
function gerarPacote(estado) {
  const base = nomeBase(estado), itens = [[`${base}.xlsx`, gerarXLSX(estado)], [`${base}.${estado.modelo.extensao}`, gerarLancamentos(estado)]], usados = new Set();
  for (const d of comLancamentos()) {
    const ofx = gerarOFX(estado, d); if (!ofx) continue;
    const raiz = semAcento(d.nome).replace(/\.\w+$/, "").replace(/[^\w-]+/g, "-") || "extrato";
    let nome = raiz; for (let i = 2; usados.has(nome); i++) nome = `${raiz}-${i}`;
    usados.add(nome); itens.push([`${nome}.ofx`, ofx]);
  }
  return gerarZip(itens);
}
async function copiar() {
  try { await navigator.clipboard.writeText(gerarTabela(E)); $("dExportar").close(); avisar("Tabela copiada. Cole no Excel ou no Google Planilhas."); }
  catch { $("erroExportar").textContent = "O navegador não deixou copiar."; }
}

// ---------- plano de contas ----------
let escolhidas = {};
function desenharContrapartidas() {
  const plano = lerPlano($("plano").value), atual = contrapartidas(plano, escolhidas), achar = c => plano.find(x => x.codigo === c);
  $("planoQtd").textContent = plural(plano.length, "conta reconhecida", "contas reconhecidas");
  $("contrapartidas").innerHTML = `<div>${htmlSeletor("p-banco", achar(atual.banco), "Conta do banco")}</div><div>${htmlSeletor("p-caixa", achar(atual.caixa), "Conta do caixa")}</div><div>${htmlSeletor("p-cartao", achar(atual.cartao), "Conta do cartão a pagar")}</div>`;
  ligarSeletor($("p-banco"), plano, atual.banco, c => { escolhidas.banco = c; }); ligarSeletor($("p-caixa"), plano, atual.caixa, c => { escolhidas.caixa = c; }); ligarSeletor($("p-cartao"), plano, atual.cartao, c => { escolhidas.cartao = c; });
}
function desenharRegras() {
  const regras = Object.entries(E.regras);
  $("regrasTitulo").textContent = regras.length ? plural(regras.length, "categoria aprendida", "categorias aprendidas") : "Nenhuma categoria aprendida ainda";
  $("regras").innerHTML = regras.map(([k, c]) => `<li><span>${esc(k.slice(2))} <i>${k[0] === "C" ? "entrada" : "saída"}</i></span><span>${esc(contaPor(c)?.nome || `${c}, fora do plano`)}</span><button class="leve" data-esquecer="${esc(k)}" aria-label="Esquecer ${esc(k.slice(2))}">Esquecer</button></li>`).join("");
}
export function abrirPlano() {
  $("plano").value = escreverPlano(E.plano); escolhidas = { ...E.contas }; $("erroPlano").textContent = "";
  desenharContrapartidas(); desenharRegras(); $("dPlano").showModal(); $("plano").setSelectionRange(0, 0); $("plano").scrollTop = 0;
}
function gravarPlano() {
  const plano = lerPlano($("plano").value);
  if (!plano.length) { $("erroPlano").textContent = "Nenhuma conta reconhecida. Escreva uma por linha, como 4.2.01;Aluguel"; return; }
  salvarPlano(plano, escolhidas); $("dPlano").close();
  const orfaos = E.lancs.filter(l => l.conta && !contaPor(l.conta)).length;
  avisar(`Plano salvo com ${plural(plano.length, "conta", "contas")}.${orfaos ? ` ${plural(orfaos, "lançamento ficou", "lançamentos ficaram")} sem conta. Leia de novo com a IA ou escolha à mão.` : ""}`, { tempo: orfaos ? 9000 : 4500 });
}

// ---------- senha do PDF ----------
export function pedirSenha(nome, errada) {
  const dlg = $("dSenha"), campo = $("senha"); let senha = null;
  $("senhaDe").textContent = nome; $("erroSenha").textContent = errada ? "Senha errada. Tente de novo." : ""; campo.value = "";
  $("fSenha").onsubmit = e => { e.preventDefault(); if (!campo.value) { $("erroSenha").textContent = "Digite a senha."; campo.focus(); return; } senha = campo.value; dlg.close(); };
  dlg.showModal(); campo.focus();
  return new Promise(ok => dlg.addEventListener("close", () => { campo.value = ""; ok(senha); }, { once: true }));
}

// ---------- dados do documento ----------
let contaDoBanco = "";
export function abrirDados() {
  const d = docPor(tela.doc), m = d.meta || {}, preencher = (id, v) => { $(id).value = v ?? ""; };
  $("tituloDados").textContent = d.nome; $("erroDados").textContent = "";
  $("d-tipo").value = d.cartao ? "fatura" : d.tipo; preencher("d-titular", m.titular); preencher("d-ini", formatar(m.saldoInicial)); preencher("d-fim", formatar(m.saldoFinal));
  preencher("d-de", dataBR(m.inicio)); preencher("d-ate", dataBR(m.fim)); preencher("d-agencia", m.agencia); preencher("d-conta", m.conta);
  desenharContaContabil(contaPor(d.contaContabil)?.codigo); mostrarCamposExtrato(); $("dDados").showModal();
}
function desenharContaContabil(escolhida) {
  const cartao = $("d-tipo").value === "fatura", padrao = contrapartidas(E.plano, E.contas);
  contaDoBanco = escolhida || (cartao ? padrao.cartao : padrao.banco);
  $("d-contabil").innerHTML = htmlSeletor("d-banco", contaPor(contaDoBanco), cartao ? "Conta contábil deste cartão" : "Conta contábil deste banco"); ligarSeletor($("d-banco"), E.plano, contaDoBanco, c => { contaDoBanco = c; });
}
const mostrarCamposExtrato = () => { $("soExtrato").hidden = $("d-tipo").value === "recibo"; };
function gravarDados() {
  const ler = (id, f, erro) => { const t = $(id).value.trim(); if (!t) return null; const v = f(t); if (v === null) throw { id, erro }; return v; };
  try {
    const d = docPor(tela.doc), tipo = $("d-tipo").value;
    const novo = { titular: $("d-titular").value.trim(), saldoInicial: ler("d-ini", lerSaldo, "Saldo inicial inválido."), saldoFinal: ler("d-fim", lerSaldo, "Saldo final inválido."), inicio: ler("d-de", lerData, "Data de início inválida."), fim: ler("d-ate", lerData, "Data de fim inválida."), agencia: $("d-agencia").value.trim(), conta: $("d-conta").value.trim() };
    if (novo.inicio && novo.fim && novo.inicio > novo.fim) throw { id: "d-de", erro: "O início vem depois do fim." };
    mudar(() => { d.tipo = tipo === "recibo" ? "recibo" : "extrato"; d.cartao = tipo === "fatura"; d.meta = { ...d.meta, ...novo }; d.contaContabil = contaDoBanco; });
    $("dDados").close(); avisar("Dados atualizados.", { desfazer });
  } catch (e) { if (!e.erro) throw e; $("erroDados").textContent = e.erro; $(e.id).focus(); }
}

export function ligarDialogos() {
  for (const b of document.querySelectorAll("[data-fecha]")) b.onclick = () => b.closest("dialog").close();
  for (const d of document.querySelectorAll("dialog")) d.addEventListener("click", e => { if (e.target === d) d.close(); }); // clique fora fecha
  $("abreExportar").onclick = abrirExportar; $("abrePlano").onclick = abrirPlano;
  $("alertas").onclick = e => { const b = e.target.closest("button"); if (!b) return; $("dExportar").close(); b.dataset.plano !== undefined ? abrirPlano() : proximaPendencia(null); };
  $("semAlerta").onclick = e => { if (e.target.matches("button")) { $("dExportar").close(); revisarLivres(); } };
  $("xlsx").onclick = () => salvar("xlsx", gerarXLSX); $("csv").onclick = () => salvar(E.modelo.extensao, gerarLancamentos); $("zip").onclick = () => salvar("zip", gerarPacote); $("copiar").onclick = copiar;
  ligarFormato(); $("mudaFormato").onclick = () => { $("dExportar").close(); abrirFormato(abrirExportar); };
  $("plano").addEventListener("input", desenharContrapartidas); $("salvaPlano").onclick = gravarPlano;
  $("planoPadrao").onclick = () => { $("plano").value = PLANO_EXEMPLO; escolhidas = {}; desenharContrapartidas(); };
  $("regras").onclick = e => { const k = e.target.dataset.esquecer; if (k) { mudar(() => { delete E.regras[k]; }); desenharRegras(); } };
  $("d-tipo").onchange = () => { mostrarCamposExtrato(); desenharContaContabil(); }; $("salvaDados").onclick = gravarDados;
  $("dDados").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("input") && !e.defaultPrevented) { e.preventDefault(); gravarDados(); } });
}
