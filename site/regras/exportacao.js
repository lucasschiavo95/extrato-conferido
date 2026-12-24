// Gera Excel, CSV, OFX e o pacote ZIP a partir do estado conferido.
import { semAcento } from "./valores.js";
import { conferir, conferirSaldo } from "./conferencia.js";
import { contrapartidas } from "./plano.js";
import { MODELO_PADRAO, emBytes, escreverModelo, lerModelo, linhasDoModelo } from "./modelo.js";
import { partesDe } from "./divisao.js";
import { contarCorrecoes } from "./correcoes.js";

// Partida dobrada: saída debita a conta e credita o banco; entrada faz o contrário. Compra na fatura credita o cartão a pagar. Recibo sem par sai do caixa.
// Lançamento dividido vira uma partida por conta.
export function partidas(estado) {
  const { situacao, pares, comprovante } = conferir(estado), padrao = contrapartidas(estado.plano, estado.contas);
  const doc = new Map(estado.docs.map(d => [d.id, d])), lanc = new Map(estado.lancs.map(l => [l.id, l])), nome = new Map(estado.plano.map(c => [c.codigo, c.nome]));
  return estado.lancs.filter(l => !pares.has(l.id)).flatMap(l => {
    const d = doc.get(l.doc), extrato = d.tipo === "extrato", recibos = [...new Set((comprovante.get(l.id) || []).map(id => doc.get(lanc.get(id).doc).nome))];
    const contra = extrato ? (nome.has(d.contaContabil) ? d.contaContabil : d.cartao ? padrao.cartao : padrao.banco) : padrao.caixa;
    return partesDe(l).map(({ conta, valor, sentido }) => ({
      id: l.id, data: l.data, valor, sentido, historico: l.historico, conta, contaNome: nome.get(conta) || "",
      debito: sentido === "D" ? conta : contra, credito: sentido === "D" ? contra : conta,
      comprovante: extrato ? recibos.join(", ") : d.nome,
      situacao: situacao.get(l.id).pendente ? "Pendente" : l.conferido ? "Conferido" : "Sem alerta",
    }));
  }).sort((a, b) => (a.data || "").localeCompare(b.data || ""));
}

export function totaisPorConta(estado) {
  const contas = new Map();
  for (const p of partidas(estado)) {
    const c = contas.get(p.conta) || { conta: p.conta, nome: p.contaNome, entradas: 0, saidas: 0, quantos: 0, pendentes: 0 };
    c[p.sentido === "C" ? "entradas" : "saidas"] += p.valor || 0; c.quantos++; if (p.situacao === "Pendente") c.pendentes++;
    contas.set(p.conta, c);
  }
  return [...contas.values()].sort((a, b) => a.conta.localeCompare(b.conta, "pt-BR", { numeric: true }));
}

// "Padaria Trigo Bom Ltda", novembro de 2026 -> "padaria-trigo-bom-ltda-2026-11"
export function nomeBase({ docs }) {
  const d = docs.find(x => x.tipo === "extrato") || docs[0];
  const titular = semAcento(d?.meta?.titular).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).replace(/-$/, "");
  return [titular || "lancamentos", d?.meta?.fim?.slice(0, 7)].filter(Boolean).join("-");
}

// O arquivo de lançamentos sai no formato que a pessoa montou; a tabela copiada é sempre a padrão
export const gerarLancamentos = estado => { const m = lerModelo(estado.modelo); return emBytes(escreverModelo(partidas(estado), m, estado.plano), m.letras); };
export const gerarTabela = estado => linhasDoModelo(partidas(estado), MODELO_PADRAO, estado.plano).map(l => l.join("\t")).join("\n");

// ---------- OFX ----------
export const foraDoOFX = (estado, doc) => estado.lancs.filter(l => l.doc === doc.id && (!l.data || l.valor == null)).length;

export function gerarOFX(estado, doc) {
  const limpo = (t, max) => semAcento(t).replace(/[^\x20-\x7e]/g, " ").slice(0, max).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const numero = c => `${c < 0 ? "-" : ""}${Math.floor(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, "0")}`;
  const data = iso => `${iso.replace(/-/g, "")}120000[-3:BRT]`;
  const meta = doc.meta || {}, meus = estado.lancs.filter(l => l.doc === doc.id && l.data && l.valor != null);
  const datas = meus.map(l => l.data).sort(), inicio = meta.inicio || datas[0], fim = meta.fim || datas.at(-1);
  if (!meus.length || !inicio || !fim) return null;

  const vezes = new Map(); // FITID estável: importar de novo não duplica
  const itens = meus.map(l => {
    const base = l.data.replace(/-/g, "") + l.sentido + l.valor, n = (vezes.get(base) || 0) + 1;
    vezes.set(base, n);
    return ["<STMTTRN>", `<TRNTYPE>${l.sentido === "C" ? "CREDIT" : "DEBIT"}`, `<DTPOSTED>${data(l.data)}`, `<TRNAMT>${numero(l.sentido === "C" ? l.valor : -l.valor)}`,
      `<FITID>${base}N${n}`, `<MEMO>${limpo(l.historico, 200)}`, "</STMTTRN>"].join("\r\n");
  });
  const cartao = doc.cartao, [grupo, resposta, extrato] = cartao ? ["CREDITCARDMSGSRSV1", "CCSTMTTRNRS", "CCSTMTRS"] : ["BANKMSGSRSV1", "STMTTRNRS", "STMTRS"];
  const saldo = meta.saldoFinal ?? conferirSaldo(doc, estado.lancs).calculado;
  return ["OFXHEADER:100", "DATA:OFXSGML", "VERSION:102", "SECURITY:NONE", "ENCODING:USASCII", "CHARSET:1252", "COMPRESSION:NONE", "OLDFILEUID:NONE", "NEWFILEUID:NONE", "",
    "<OFX>", "<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS>", `<DTSERVER>${data(fim)}`, "<LANGUAGE>POR</SONRS></SIGNONMSGSRSV1>",
    `<${grupo}><${resposta}><TRNUID>1<STATUS><CODE>0<SEVERITY>INFO</STATUS>`, `<${extrato}><CURDEF>BRL`,
    cartao ? `<CCACCTFROM><ACCTID>${limpo(meta.conta || "0", 22)}</CCACCTFROM>` : `<BANKACCTFROM><BANKID>${limpo(meta.codigoBanco || "000", 9)}<BRANCHID>${limpo(meta.agencia || "0", 22)}<ACCTID>${limpo(meta.conta || "0", 22)}<ACCTTYPE>CHECKING</BANKACCTFROM>`,
    `<BANKTRANLIST><DTSTART>${data(inicio)}<DTEND>${data(fim)}`, ...itens, "</BANKTRANLIST>",
    ...(saldo == null ? [] : [`<LEDGERBAL><BALAMT>${numero(saldo)}<DTASOF>${data(fim)}</LEDGERBAL>`]),
    `</${extrato}></${resposta}></${grupo}>`, "</OFX>", ""].join("\r\n");
}

// ---------- ZIP ----------
// Sem compressão: basta para .xlsx e para o pacote, e evita depender de biblioteca.
const TABELA_CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = bytes => { let c = ~0; for (const b of bytes) c = TABELA_CRC[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
const tamanho = partes => partes.reduce((s, p) => s + p.length, 0);

// campos: lista de [bytes, valor], em little-endian
function bloco(campos) {
  const v = new DataView(new ArrayBuffer(campos.reduce((s, [n]) => s + n, 0)));
  let pos = 0;
  for (const [n, valor] of campos) { n === 2 ? v.setUint16(pos, valor, true) : v.setUint32(pos, valor, true); pos += n; }
  return new Uint8Array(v.buffer);
}

export function gerarZip(arquivos) {
  const enc = new TextEncoder(), corpo = [], diretorio = [];
  for (const [nome, conteudo] of arquivos) {
    const n = enc.encode(nome), dados = typeof conteudo === "string" ? enc.encode(conteudo) : conteudo, inicio = tamanho(corpo);
    const comum = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x5a21], [4, crc32(dados)], [4, dados.length], [4, dados.length], [2, n.length], [2, 0]];
    corpo.push(bloco([[4, 0x04034b50], ...comum]), n, dados);
    diretorio.push(bloco([[4, 0x02014b50], [2, 20], ...comum, [2, 0], [2, 0], [2, 0], [4, 0], [4, inicio]]), n);
  }
  const fim = bloco([[4, 0x06054b50], [2, 0], [2, 0], [2, arquivos.length], [2, arquivos.length], [4, tamanho(diretorio)], [4, tamanho(corpo)], [2, 0]]);
  const partes = [...corpo, ...diretorio, fim], saida = new Uint8Array(tamanho(partes));
  let pos = 0;
  for (const p of partes) { saida.set(p, pos); pos += p.length; }
  return saida;
}

// ---------- Excel ----------
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const xml = t => String(t ?? "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ESTILO = { normal: 0, cabecalho: 1, data: 2, dinheiro: 3, negrito: 4, total: 5, pendente: 6 }; // índices de cellXfs em ESTILOS
const ESTILOS = `${XML}<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0D3A6B"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFE08A"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7"><xf/><xf fontId="2" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf fontId="1" applyFont="1"/><xf numFmtId="4" fontId="1" applyNumberFormat="1" applyFont="1"/><xf fillId="3" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

// Cada célula é uma função que recebe a referência ("B3") e devolve o XML
const celTexto = (t, s = ESTILO.normal) => ref => `<c r="${ref}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${xml(t)}</t></is></c>`;
const celNumero = (n, s) => ref => (n == null ? celTexto("")(ref) : `<c r="${ref}" s="${s}"><v>${n}</v></c>`);
const celReais = (centavos, s = ESTILO.dinheiro) => celNumero(centavos == null ? null : centavos / 100, s);
const celData = iso => celNumero(iso ? Math.round(Date.parse(iso) / 864e5) + 25569 : null, ESTILO.data);
const celFormula = (f, centavos, s = ESTILO.dinheiro) => ref => `<c r="${ref}" s="${s}"><f>${xml(f)}</f><v>${centavos / 100}</v></c>`;
const cabecalho = titulos => titulos.map(t => celTexto(t, ESTILO.cabecalho));

function planilha(linhas, larguras, filtro) {
  const cols = larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const dados = linhas.map((l, i) => `<row r="${i + 1}">${l.map((c, j) => c(String.fromCharCode(65 + j) + (i + 1))).join("")}</row>`).join("");
  return `${XML}<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${dados}</sheetData>${filtro ? `<autoFilter ref="${filtro}"/>` : ""}</worksheet>`;
}

export function gerarXLSX(estado) {
  const ps = partidas(estado), fim = ps.length + 1, nome = new Map(estado.plano.map(c => [c.codigo, c.nome]));
  const se = (p, sentido) => (p.sentido === sentido ? p.valor : null);
  const lancamentos = [cabecalho(["Data", "Histórico", "Conta", "Nome da conta", "Entrada", "Saída", "Conta débito", "Conta crédito", "Comprovante", "Situação"]),
    ...ps.map(p => [celData(p.data), celTexto(p.historico), celTexto(p.conta), celTexto(p.contaNome), celReais(se(p, "C")), celReais(se(p, "D")),
      celTexto(p.debito), celTexto(p.credito), celTexto(p.comprovante), celTexto(p.situacao, p.situacao === "Pendente" ? ESTILO.pendente : ESTILO.normal)])];

  // Lançamento sem conta entra no resumo como "Sem conta", para o total bater com a primeira aba
  const usadas = [...new Set(ps.map(p => p.conta))].sort(), soma = (conta, s) => ps.reduce((t, p) => t + (conta === null || p.conta === conta ? se(p, s) || 0 : 0), 0);
  const somaCod = (col, i) => `SUMIF('Lançamentos'!$C$2:$C$${fim},A${i + 2},'Lançamentos'!$${col}$2:$${col}$${fim})`;
  const linhaConta = (c, i) => c ? [celTexto(c), celTexto(nome.get(c) || "Conta fora do plano"), celFormula(somaCod("E", i), soma(c, "C")), celFormula(somaCod("F", i), soma(c, "D"))]
    : [celTexto(""), celTexto("Sem conta"), celReais(soma(c, "C")), celReais(soma(c, "D"))];
  const ultima = usadas.length + 1;
  const resumo = [cabecalho(["Conta", "Nome da conta", "Entradas", "Saídas"]), ...usadas.map(linhaConta),
    [celTexto("Total", ESTILO.negrito), celTexto("", ESTILO.negrito), celFormula(`SUM(C2:C${ultima})`, soma(null, "C"), ESTILO.total), celFormula(`SUM(D2:D${ultima})`, soma(null, "D"), ESTILO.total)]];

  const conferencia = [cabecalho(["Extrato", "Saldo inicial", "Entradas", "Saídas", "Saldo calculado", "Saldo do extrato", "Diferença"]),
    ...estado.docs.filter(d => d.tipo === "extrato").map((d, i) => {
      const s = conferirSaldo(d, estado.lancs), r = i + 2;
      return [celTexto(d.nome), celReais(s.ini), celReais(s.entradas), celReais(s.saidas), s.calculado === null ? celTexto("") : celFormula(`B${r}+C${r}-D${r}`, s.calculado), celReais(s.fim),
        s.diferenca === null ? celTexto("Sem saldo impresso") : celFormula(`F${r}-E${r}`, s.diferenca, ESTILO.total)];
    })];

  const abas = [["Lançamentos", planilha(lancamentos, [12, 46, 12, 28, 13, 13, 13, 13, 24, 13], `A1:J${fim}`)], ["Resumo por conta", planilha(resumo, [12, 32, 15, 15])], ["Conferência", planilha(conferencia, [28, 15, 15, 15, 17, 17, 19])]];
  const medidos = estado.docs.map(d => [d, contarCorrecoes(d, estado.lancs)]).filter(([, c]) => c);
  if (medidos.length) abas.push(["Correções", planilha([cabecalho(["Documento", "Lidos pela IA", "Sem mudança", "Valores", "Datas", "Entrada ou saída", "Contas", "Faltavam", "A mais"]),
    ...medidos.map(([d, c]) => [celTexto(d.nome), ...[c.lidos, c.intactos, c.valores, c.datas, c.sentidos, c.contas, c.faltavam, c.sobravam].map(n => celNumero(n, ESTILO.normal))])], [28, 14, 14, 10, 10, 17, 10, 11, 10])]);
  const tipo = "application/vnd.openxmlformats-officedocument.spreadsheetml.", pacote = "http://schemas.openxmlformats.org/package/2006";
  return gerarZip([
    ["[Content_Types].xml", `${XML}<Types xmlns="${pacote}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${tipo}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${tipo}styles+xml"/>${abas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${tipo}worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${XML}<Relationships xmlns="${pacote}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${XML}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${abas.map(([n], i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Lançamentos'!$A$1:$J$${fim}</definedName></definedNames><calcPr fullCalcOnLoad="1"/></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${XML}<Relationships xmlns="${pacote}/relationships">${abas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId9" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", ESTILOS],
    ...abas.map(([, conteudo], i) => [`xl/worksheets/sheet${i + 1}.xml`, conteudo]),
  ]);
}
