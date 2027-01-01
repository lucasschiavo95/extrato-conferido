// O estado da conferência, com desfazer e com o que sobrevive a recarregar a página.
// Plano e regras ficam no navegador. Lançamentos ficam só nesta aba e somem quando ela fecha.
import { PLANO_EXEMPLO, escreverPlano, lerPlano } from "../regras/plano.js";
import { lerModelo } from "../regras/modelo.js";
import { lerData } from "../regras/valores.js";
import { conferir } from "../regras/conferencia.js";
import { buscar, calar, guardar } from "./util.js";

const planoSalvo = lerPlano(buscar("localStorage", "ec.plano", PLANO_EXEMPLO));
export const E = {
  docs: [], lancs: [],
  plano: planoSalvo.length ? planoSalvo : lerPlano(PLANO_EXEMPLO),
  contas: buscar("localStorage", "ec.contas", {}),
  regras: buscar("localStorage", "ec.regras", {}),
  modelo: lerModelo(buscar("localStorage", "ec.modelo", null)), // formato do arquivo de lançamentos
};
export const tela = { doc: null, sel: null, filtro: "todos", busca: "", conta: null, detalhes: buscar("localStorage", "ec.detalhes", false) === true }; // conta: mostra só os lançamentos dela
export const paginas = new Map(); // imagens dos documentos: grandes demais para guardar junto

export const docPor = id => E.docs.find(d => d.id === id);
export const lancPor = id => E.lancs.find(l => l.id === id);
export const contaPor = codigo => E.plano.find(c => c.codigo === codigo);
export const ehExemplo = d => /^e\d+$/.test(d.id);
let contador = Date.now();
export const novoId = () => "x" + (contador++).toString(36);

let resultado = conferir(E);
export const conferencia = () => resultado;

// Leitura que parou no meio deixa de ser incompleta quando o saldo fecha ou quando a pessoa diz que completou
export const faltaLer = d => (d?.incompleta && resultado.saldos.get(d.id)?.fecha !== true ? d.incompleta : null);

// "Sem alerta" é o que nenhuma regra estranhou e ninguém revisou. Não é o mesmo que conferido.
export function contagem() {
  const pendentes = resultado.pendentes, conferidos = E.lancs.filter(l => l.conferido && !resultado.situacao.get(l.id).pendente).length;
  return { total: E.lancs.length, pendentes, conferidos, semAlerta: E.lancs.length - pendentes - conferidos };
}

const pilha = [], ouvintes = [];
export const aoMudar = f => ouvintes.push(f);
const foto = () => JSON.stringify({ docs: E.docs, lancs: E.lancs, regras: E.regras });
const sessao = () => ({ docs: E.docs, lancs: E.lancs, doc: tela.doc, sel: tela.sel, filtro: tela.filtro });

// Refaz as conferências e a tela. Toda mudança passa por aqui.
export function atualizar() {
  if (!lancPor(tela.sel)) tela.sel = null;
  if (!docPor(tela.doc)) tela.doc = E.docs[0]?.id ?? null;
  resultado = conferir(E);
  ouvintes.forEach(f => f());
  guardar("sessionStorage", "ec.sessao", sessao());
  window.claude?.hot?.snapshot(sessao);
}
export function mudar(f) {
  const antes = foto();
  f();
  if (foto() !== antes) { calar(); pilha.push(antes); // o Desfazer de um aviso antigo desfaria a mudança errada
    if (pilha.length > 80) pilha.shift(); }
  guardar("localStorage", "ec.regras", E.regras);
  atualizar();
}
export const podeDesfazer = () => pilha.length > 0;
export function desfazer() {
  if (!pilha.length) return false;
  calar();
  Object.assign(E, JSON.parse(pilha.pop()));
  guardar("localStorage", "ec.regras", E.regras);
  atualizar();
  return true;
}
export function salvarPlano(plano, contas) {
  Object.assign(E, { plano, contas });
  guardar("localStorage", "ec.plano", escreverPlano(plano));
  guardar("localStorage", "ec.contas", contas);
  atualizar();
}
export function salvarModelo(modelo) { E.modelo = modelo; guardar("localStorage", "ec.modelo", modelo); }
// O que foi salvo pode vir de outra versão da página ou estragado. Fica só o que dá para usar.
const texto = v => (typeof v === "string" ? v : ""), objeto = v => !!v && typeof v === "object" && !Array.isArray(v);
function limpar(s) {
  const docs = s.docs.filter(d => objeto(d) && texto(d.id)).map(d => ({ ...d, nome: texto(d.nome) || "documento", tipo: d.tipo === "extrato" ? "extrato" : "recibo", cartao: d.tipo === "extrato" && d.cartao === true, meta: objeto(d.meta) ? d.meta : {} }));
  const ids = new Set(docs.map(d => d.id)), vistos = new Set();
  const lancs = s.lancs.filter(l => objeto(l) && texto(l.id) && ids.has(l.doc) && !vistos.has(l.id) && vistos.add(l.id)).map(({ divisao, ...l }) => ({
    ...l, valor: Number.isSafeInteger(l.valor) ? l.valor : null, data: lerData(l.data), sentido: l.sentido === "C" ? "C" : "D", historico: texto(l.historico) || "Sem histórico", contraparte: texto(l.contraparte), conta: texto(l.conta),
    ...(Array.isArray(divisao) && divisao.length && divisao.every(objeto) ? { divisao } : {}),
  }));
  return { docs, lancs };
}
export function restaurar(salvo) {
  const s = Array.isArray(salvo?.docs) && salvo.docs.length ? salvo : buscar("sessionStorage", "ec.sessao", null);
  if (!Array.isArray(s?.docs) || !Array.isArray(s.lancs) || !s.docs.length) return false;
  const limpo = limpar(s); if (!limpo.docs.length) return false;
  try { conferir({ ...E, ...limpo }); } catch (e) { console.warn("A sessão salva não pôde ser aberta.", e); return false; }
  Object.assign(E, limpo);
  Object.assign(tela, { doc: s.doc ?? s.docAtual, sel: s.sel, filtro: s.filtro === "pend" ? "pend" : "todos" });
  return true;
}
