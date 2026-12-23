// Formato do arquivo de lançamentos. Cada sistema contábil pede colunas, separador e datas de um jeito.
import { semAcento } from "./valores.js";

const soTexto = p => String(p ?? "").replace(/[\r\n\t]+/g, " ");
// texto: conteúdo livre, que na planilha pode ser confundido com fórmula
export const COLUNAS = {
  data: { nome: "Data", valor: (p, f) => f.data(p.data) },
  debito: { nome: "Conta débito", valor: (p, f) => f.conta(p.debito) },
  credito: { nome: "Conta crédito", valor: (p, f) => f.conta(p.credito) },
  valor: { nome: "Valor", valor: (p, f) => f.valor(p.valor) },
  valorSinal: { nome: "Valor com sinal", valor: (p, f) => f.valor(p.valor == null ? null : p.sentido === "D" ? -p.valor : p.valor) },
  historico: { nome: "Histórico", texto: true, valor: p => soTexto(p.historico) },
  comprovante: { nome: "Comprovante", texto: true, valor: p => soTexto(p.comprovante) },
  situacao: { nome: "Situação", valor: p => p.situacao },
  conta: { nome: "Conta", valor: (p, f) => f.conta(p.conta) },
  contaNome: { nome: "Nome da conta", texto: true, valor: p => soTexto(p.contaNome) },
  sentido: { nome: "Entrada ou saída", valor: p => (p.sentido === "C" ? "E" : "S") },
  numero: { nome: "Número da linha", valor: (p, f, i) => String(i + 1) },
  fixo: { nome: "Texto fixo", texto: true, valor: (p, f, i, c) => soTexto(c.fixo) },
};
export const OPCOES = {
  separador: { ";": "Ponto e vírgula", ",": "Vírgula", "\t": "Tabulação", "|": "Barra vertical" },
  data: { "dd/mm/aaaa": "05/11/2026", ddmmaaaa: "05112026", "aaaa-mm-dd": "2026-11-05", aaaammdd: "20261105" },
  decimal: { ",": "1234,56", ".": "1234.56", milhar: "1.234,56", nenhum: "123456" },
  codigo: { completo: "Igual ao plano", numeros: "Só os números", reduzido: "Código reduzido" },
  letras: { utf8: "UTF-8", ansi: "ANSI (Windows)", simples: "Sem acentos" },
  extensao: { csv: ".csv", txt: ".txt" },
};
export const MODELO_PADRAO = {
  colunas: ["data", "debito", "credito", "valor", "historico", "comprovante", "situacao"].map(id => ({ id })),
  cabecalho: true, separador: ";", data: "dd/mm/aaaa", decimal: "milhar", codigo: "completo", letras: "utf8", extensao: "csv",
};

// Aceita só o que conhece: o modelo vem do navegador e pode ser de outra versão
export function lerModelo(salvo) {
  const m = { ...MODELO_PADRAO }, s = salvo && typeof salvo === "object" ? salvo : {};
  for (const k in OPCOES) if (Object.hasOwn(OPCOES[k], s[k])) m[k] = s[k];
  if (typeof s.cabecalho === "boolean") m.cabecalho = s.cabecalho;
  const colunas = (Array.isArray(s.colunas) ? s.colunas : []).filter(c => c && Object.hasOwn(COLUNAS, c.id)).slice(0, 40).map(c => (c.id === "fixo" ? { id: "fixo", fixo: soTexto(c.fixo).slice(0, 80) } : { id: c.id }));
  if (colunas.length) m.colunas = colunas;
  return m;
}

function formatos(m, plano) {
  const reduzido = new Map(plano.map(c => [c.codigo, c.reduzido || ""]));
  return {
    data: iso => { if (!iso) return ""; const [a, mes, d] = iso.split("-"); return { "dd/mm/aaaa": `${d}/${mes}/${a}`, ddmmaaaa: d + mes + a, "aaaa-mm-dd": iso, aaaammdd: a + mes + d }[m.data]; },
    valor: c => {
      if (c == null) return "";
      const abs = Math.abs(c), sinal = c < 0 ? "-" : "", inteiro = String(Math.floor(abs / 100)), resto = String(abs % 100).padStart(2, "0");
      if (m.decimal === "nenhum") return sinal + String(abs);
      if (m.decimal === "milhar") return `${sinal}${inteiro.replace(/\B(?=(\d{3})+$)/g, ".")},${resto}`;
      return `${sinal}${inteiro}${m.decimal}${resto}`;
    },
    conta: c => ({ completo: c, numeros: String(c ?? "").replace(/\D/g, ""), reduzido: reduzido.get(c) || "" }[m.codigo] ?? ""),
  };
}

// Linhas prontas, em texto. "protegido" evita que um histórico como "=1+1" vire fórmula no Excel
export function linhasDoModelo(partidas, m, plano, protegido = true) {
  const f = formatos(m, plano), proteger = t => (protegido && /^[=+\-@]/.test(t) ? `'${t}` : t);
  const corpo = partidas.map((p, i) => m.colunas.map(c => { const col = COLUNAS[c.id], t = String(col.valor(p, f, i, c) ?? ""); return col.texto ? proteger(t) : t; }));
  return m.cabecalho ? [m.colunas.map(c => (c.id === "fixo" ? c.fixo : COLUNAS[c.id].nome)), ...corpo] : corpo;
}
export function escreverModelo(partidas, m, plano) {
  const especial = new RegExp(`["\\r\\n${m.separador === "\t" ? "\\t" : "\\" + m.separador}]`);
  const texto = linhasDoModelo(partidas, m, plano).map(l => l.map(c => (especial.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(m.separador)).join("\r\n") + "\r\n";
  return m.letras === "simples" ? semAcento(texto).replace(/[^\x00-\x7f]/g, " ") : texto;
}

// Windows-1252 é igual ao Latin-1 fora da faixa 80–9F; o que não couber perde o acento ou vira "?"
const EXTRAS = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99 };
export function emBytes(texto, letras) {
  if (letras !== "ansi") return new TextEncoder().encode((letras === "utf8" ? "\ufeff" : "") + texto);
  const bytes = [];
  for (const c of texto.normalize("NFC")) {
    const n = c.codePointAt(0);
    if (n < 0x80 || (n >= 0xa0 && n <= 0xff)) bytes.push(n);
    else if (EXTRAS[c]) bytes.push(EXTRAS[c]);
    else bytes.push(...[...(semAcento(c).replace(/[^\x20-\x7e]/g, "") || "?")].map(x => x.charCodeAt(0)));
  }
  return new Uint8Array(bytes);
}

// O que impede o arquivo de ser importado neste formato
export function faltasDoModelo(partidas, m, plano) {
  if (m.codigo !== "reduzido" || !m.colunas.some(c => ["debito", "credito", "conta"].includes(c.id))) return [];
  const usadas = new Set(partidas.flatMap(p => [p.debito, p.credito]).filter(Boolean));
  return plano.filter(c => usadas.has(c.codigo) && !c.reduzido);
}
