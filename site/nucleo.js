// Regras do produto, sem tela e sem IA: ler valores, conferir, casar comprovantes e exportar.
// Valores são sempre inteiros em centavos.

export const PLANO_EXEMPLO = `1.1.01;Caixa
1.1.02;Banco conta movimento
1.1.05;Transferência entre contas próprias
1.2.01;Clientes
2.1.01;Fornecedores
2.1.02;Simples Nacional a recolher
2.1.03;Salários a pagar
2.1.04;FGTS e INSS a recolher
2.1.05;Empréstimos
2.3.01;Retirada de sócios
3.1.01;Receita de vendas
3.1.02;Receitas financeiras
4.1.01;Mercadorias e insumos
4.2.01;Aluguel
4.2.02;Energia, água e gás
4.2.03;Telefone e internet
4.2.05;Manutenção e reparos
4.2.06;Software e assinaturas
4.2.07;Serviços de terceiros
4.2.08;Marketing e gráfica
4.2.09;Outras despesas
4.3.01;Tarifas bancárias
4.3.02;Juros e multas`;
export const CONTA_CAIXA = "1.1.01", CONTA_BANCO = "1.1.02";

export function lerPlano(texto) {
  const vistos = new Set();
  return String(texto).split(/\r?\n/).map(l => {
    const m = l.trim().match(/^([\w.\-]+)\s*[;,\t]\s*(.+)$/);
    return m && { codigo: m[1], nome: m[2].trim() };
  }).filter(c => c && !vistos.has(c.codigo) && vistos.add(c.codigo));
}

export function lerValor(t) {
  if (typeof t === "number") return Number.isFinite(t) ? Math.round(Math.abs(t) * 100) : null;
  let s = String(t ?? "").replace(/r\$/i, "").replace(/[^\d.,]/g, "");
  if (!/\d/.test(s)) return null;
  const c = s.lastIndexOf(","), p = s.lastIndexOf(".");
  let corte = -1;
  if (c >= 0 && p >= 0) corte = Math.max(c, p);
  else if (c >= 0) corte = s.indexOf(",") === c ? c : -1;
  else if (p >= 0 && s.indexOf(".") === p && s.length - p - 1 !== 3) corte = p; // "1.234" é mil, "12.5" é decimal
  const int = (corte < 0 ? s : s.slice(0, corte)).replace(/\D/g, "") || "0";
  const dec = corte < 0 ? "" : s.slice(corte + 1).replace(/\D/g, "");
  if (dec.length > 2) return null;
  return Number(int) * 100 + Number(dec.padEnd(2, "0"));
}
// Saldo pode ser negativo: "-1.200,00", "1.200,00 D", "(1.200,00)" ou "1.200,00-"
export function lerSaldo(t) {
  const v = lerValor(t);
  return v === null ? null : /^\s*[-(]|-\s*$|\bD\s*$/i.test(String(t).replace(/r\$/i, "")) ? -v : v;
}
export const formatar = c => c == null ? "" : (c < 0 ? "-" : "") + Math.floor(Math.abs(c) / 100).toString().replace(/\B(?=(\d{3})+$)/g, ".") + "," + String(Math.abs(c) % 100).padStart(2, "0");

export function lerData(t) {
  const s = String(t ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/), a, me, d;
  if (m) [, a, me, d] = m;
  else if ((m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})$/))) { [, d, me, a] = m; if (a.length === 2) a = "20" + a; }
  else return null;
  const x = new Date(Date.UTC(+a, me - 1, +d));
  if (x.getUTCFullYear() !== +a || x.getUTCMonth() !== me - 1 || x.getUTCDate() !== +d) return null;
  return x.toISOString().slice(0, 10);
}
export const dataBR = iso => iso ? iso.split("-").reverse().join("/") : "";
const dias = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

export const semAcento = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const chaveRegra = l => l.sentido + "|" + semAcento(l.contraparte || l.historico).toLowerCase().replace(/\d+/g, "").replace(/[^a-z]+/g, " ").trim();

// Acha no texto do PDF a linha de onde saiu cada lançamento. Vale a linha indicada pela IA só se o valor
// estiver escrito nela; senão procura o valor na página, na ordem. Sem achar, fica sem linha e vira pendência.
export function localizar(lancs, paginas) {
  const usadas = new Set(), tem = (li, v) => (li.texto.match(/\d[\d.]*,\d{2}/g) || []).some(x => lerValor(x) === v);
  const chave = (p, n) => p + ":" + n;
  for (const l of lancs) {
    const li = paginas[l.pagina - 1]?.linhas?.[l.linha - 1];
    if (l.linha && li && l.valor != null && tem(li, l.valor) && !usadas.has(chave(l.pagina, l.linha))) usadas.add(chave(l.pagina, l.linha));
    else l.linha = null;
  }
  for (const l of lancs) {
    const pg = paginas[l.pagina - 1];
    if (l.linha || !pg?.linhas?.length || l.valor == null) continue;
    const i = pg.linhas.findIndex((li, k) => !usadas.has(chave(l.pagina, k + 1)) && tem(li, l.valor));
    if (i >= 0) { l.linha = i + 1; usadas.add(chave(l.pagina, i + 1)); }
  }
}

export function aplicarRegras(lancs, regras) {
  for (const l of lancs) {
    const conta = regras[chaveRegra(l)];
    if (conta) { l.conta = conta; l.duvida = ""; l.regra = true; }
  }
}

// Recibo pago pela conta é a mesma despesa que já está no extrato: casa os dois para não lançar em dobro.
export function casar(docs, lancs) {
  const tipo = Object.fromEntries(docs.map(d => [d.id, d.tipo])), pares = new Map(), usados = new Set();
  for (const r of lancs) {
    if (tipo[r.doc] !== "recibo" || r.separado || r.valor == null || !r.data) continue;
    const c = lancs.filter(e => tipo[e.doc] === "extrato" && !usados.has(e.id) && e.sentido === r.sentido && e.valor === r.valor && e.data && dias(e.data, r.data) <= 3)
      .sort((a, b) => dias(a.data, r.data) - dias(b.data, r.data))[0];
    if (c) { usados.add(c.id); pares.set(r.id, c.id); }
  }
  return pares; // recibo -> lançamento do extrato
}

export function conferirSaldo(doc, lancs) {
  const { saldoInicial: ini, saldoFinal: fim } = doc.meta || {};
  const meus = lancs.filter(l => l.doc === doc.id);
  const entradas = meus.reduce((s, l) => s + (l.sentido === "C" ? l.valor || 0 : 0), 0);
  const saidas = meus.reduce((s, l) => s + (l.sentido === "D" ? l.valor || 0 : 0), 0);
  const calculado = ini == null ? null : ini + entradas - saidas;
  let quebra = null;
  if (ini != null) {
    let s = ini;
    for (const l of meus) {
      s += (l.sentido === "C" ? 1 : -1) * (l.valor || 0);
      if (l.saldoApos != null && s !== l.saldoApos) { quebra = { id: l.id, diferenca: l.saldoApos - s }; break; }
    }
  }
  const dif = calculado == null || fim == null ? null : fim - calculado;
  return { ini, fim, entradas, saidas, calculado, diferenca: dif, fecha: dif === null ? null : dif === 0 && !quebra, quebra };
}

// Pendências de cada lançamento. "conferido" quer dizer que uma pessoa olhou e aceitou.
export function conferir(estado) {
  const { docs, lancs, plano } = estado, porId = new Map(lancs.map(l => [l.id, l]));
  const pares = casar(docs, lancs), comprovante = new Map([...pares].map(([r, e]) => [e, r]));
  const contas = new Set(plano.map(c => c.codigo)), grupos = {}, saldos = {}, motivos = new Map();
  for (const l of lancs) (grupos[[l.doc, l.data, l.sentido, l.valor, chaveRegra(l)].join("|")] ||= []).push(l.id);
  for (const d of docs) if (d.tipo === "extrato") saldos[d.id] = conferirSaldo(d, lancs);
  const doc = Object.fromEntries(docs.map(d => [d.id, d]));
  for (const l of lancs) {
    const m = [], d = doc[l.doc];
    if (l.valor == null) m.push("Não foi possível ler o valor.");
    if (!l.data) m.push("Não foi possível ler a data.");
    else if (d.meta?.inicio && d.meta?.fim && (l.data < d.meta.inicio || l.data > d.meta.fim)) m.push("A data está fora do período do extrato.");
    if (!pares.has(l.id)) {
      if (!contas.has(l.conta)) m.push("Falta escolher a conta.");
      else if (l.duvida) {
        const r = porId.get(comprovante.get(l.id));
        m.push(r ? `O extrato não diz o que foi comprado. O comprovante diz: ${r.historico}.` : l.duvida);
      }
    }
    if (grupos[[l.doc, l.data, l.sentido, l.valor, chaveRegra(l)].join("|")].length > 1) m.push("Há outro lançamento igual no mesmo dia. Pode ser cobrança em dobro.");
    if (l.ilegivel) m.push(l.ilegivel);
    if (d.temTexto && !l.linha && !l.manual && l.valor != null) m.push("Este valor não aparece no texto do documento. Confira antes de aceitar.");
    if (!d.temTexto && !l.manual && !l.ilegivel) m.push("Lido de imagem. Compare data e valor com a foto.");
    const q = saldos[l.doc]?.quebra;
    if (q?.id === l.id) m.push(`O saldo impresso aqui difere em R$ ${formatar(Math.abs(q.diferenca))} da soma. Falta ou sobra lançamento até esta linha.`);
    const trava = l.valor == null || !l.data || (!pares.has(l.id) && !contas.has(l.conta));
    motivos.set(l.id, { motivos: m, trava, pendente: trava || (m.length > 0 && !l.conferido) });
  }
  return { motivos, saldos, pares, comprovante, pendentes: lancs.filter(l => motivos.get(l.id).pendente).length };
}

// ---------- exportação ----------
// Partida dobrada: saída debita a conta e credita o banco; entrada faz o contrário. Recibo sem par sai do caixa.
export function partidas(estado) {
  const { motivos, pares, comprovante } = conferir(estado), doc = Object.fromEntries(estado.docs.map(d => [d.id, d]));
  const nome = Object.fromEntries(estado.plano.map(c => [c.codigo, c.nome]));
  return estado.lancs.filter(l => !pares.has(l.id)).map(l => {
    const ex = doc[l.doc].tipo === "extrato", contra = ex ? CONTA_BANCO : CONTA_CAIXA, comp = comprovante.get(l.id);
    return {
      id: l.id, data: l.data, valor: l.valor, sentido: l.sentido, historico: l.historico, conta: l.conta, contaNome: nome[l.conta] || "",
      debito: l.sentido === "D" ? l.conta : contra, credito: l.sentido === "D" ? contra : l.conta,
      documento: doc[l.doc].nome, comprovante: comp ? doc[estado.lancs.find(x => x.id === comp).doc].nome : ex ? "" : doc[l.doc].nome,
      situacao: motivos.get(l.id).pendente ? "Pendente" : l.conferido ? "Conferido" : "Sem alerta",
    };
  }).sort((a, b) => (a.data || "").localeCompare(b.data || ""));
}

const celula = t => { t = String(t ?? "").replace(/[\r\n]+/g, " "); if (/^[=+\-@\t]/.test(t)) t = "'" + t; return /[;"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
export function gerarCSV(estado) {
  const l = [["Data", "Conta débito", "Conta crédito", "Valor", "Histórico", "Comprovante", "Situação"]];
  for (const p of partidas(estado)) l.push([dataBR(p.data), p.debito, p.credito, formatar(p.valor), p.historico, p.comprovante, p.situacao]);
  return "\ufeff" + l.map(x => x.map(celula).join(";")).join("\r\n") + "\r\n";
}

export function gerarOFX(estado, doc) {
  const x = (t, n) => semAcento(t).replace(/[^\x20-\x7e]/g, " ").slice(0, n).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const num = c => (c < 0 ? "-" : "") + Math.floor(Math.abs(c) / 100) + "." + String(Math.abs(c) % 100).padStart(2, "0");
  const dt = iso => iso.replace(/-/g, "") + "120000[-3:BRT]", m = doc.meta || {}, seq = {};
  const meus = estado.lancs.filter(l => l.doc === doc.id && l.data && l.valor != null), datas = meus.map(l => l.data).sort();
  const ini = m.inicio || datas[0], fim = m.fim || datas.at(-1);
  if (!ini) return null;
  const itens = meus.map(l => {
    const base = l.data.replace(/-/g, "") + l.sentido + l.valor; seq[base] = (seq[base] || 0) + 1;
    return `<STMTTRN>\r\n<TRNTYPE>${l.sentido === "C" ? "CREDIT" : "DEBIT"}\r\n<DTPOSTED>${dt(l.data)}\r\n<TRNAMT>${l.sentido === "D" ? "-" : ""}${num(l.valor)}\r\n<FITID>${base}N${seq[base]}\r\n<MEMO>${x(l.historico, 200)}\r\n</STMTTRN>`;
  });
  const s = conferirSaldo(doc, estado.lancs), saldo = m.saldoFinal ?? s.calculado;
  return ["OFXHEADER:100", "DATA:OFXSGML", "VERSION:102", "SECURITY:NONE", "ENCODING:USASCII", "CHARSET:1252", "COMPRESSION:NONE", "OLDFILEUID:NONE", "NEWFILEUID:NONE", "",
    "<OFX>", "<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS>", `<DTSERVER>${dt(fim)}`, "<LANGUAGE>POR</SONRS></SIGNONMSGSRSV1>",
    "<BANKMSGSRSV1><STMTTRNRS><TRNUID>1<STATUS><CODE>0<SEVERITY>INFO</STATUS>", "<STMTRS><CURDEF>BRL",
    `<BANKACCTFROM><BANKID>${x(m.codigoBanco || "000", 9)}<BRANCHID>${x(m.agencia || "0", 22)}<ACCTID>${x(m.conta || "0", 22)}<ACCTTYPE>CHECKING</BANKACCTFROM>`,
    `<BANKTRANLIST><DTSTART>${dt(ini)}<DTEND>${dt(fim)}`, ...itens, "</BANKTRANLIST>",
    ...(saldo == null ? [] : [`<LEDGERBAL><BALAMT>${num(saldo)}<DTASOF>${dt(fim)}</LEDGERBAL>`]),
    "</STMTRS></STMTTRNRS></BANKMSGSRSV1>", "</OFX>", ""].join("\r\n");
}

// ZIP sem compressão: basta para .xlsx e para o pacote, e evita depender de biblioteca.
const TAB = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = TAB[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
export function gerarZip(arquivos) {
  const enc = new TextEncoder(), partes = [], dir = []; let pos = 0;
  const bloco = campos => { const v = new DataView(new ArrayBuffer(campos.reduce((s, [t]) => s + t, 0))); let o = 0; for (const [t, x] of campos) { t === 2 ? v.setUint16(o, x, true) : v.setUint32(o, x, true); o += t; } return new Uint8Array(v.buffer); };
  for (const [nome, cont] of arquivos) {
    const n = enc.encode(nome), d = typeof cont === "string" ? enc.encode(cont) : cont, c = crc(d);
    const comum = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x5a21], [4, c], [4, d.length], [4, d.length], [2, n.length], [2, 0]];
    const cab = bloco([[4, 0x04034b50], ...comum]);
    dir.push(bloco([[4, 0x02014b50], [2, 20], ...comum, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]]), n);
    partes.push(cab, n, d); pos += cab.length + n.length + d.length;
  }
  const tam = dir.reduce((s, p) => s + p.length, 0);
  const tudo = [...partes, ...dir, bloco([[4, 0x06054b50], [2, 0], [2, 0], [2, arquivos.length], [2, arquivos.length], [4, tam], [4, pos], [2, 0]])];
  const out = new Uint8Array(tudo.reduce((s, p) => s + p.length, 0)); let o = 0;
  for (const p of tudo) { out.set(p, o); o += p.length; }
  return out;
}

export function gerarXLSX(estado) {
  const X = t => String(t ?? "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const serial = iso => Math.round(Date.parse(iso) / 864e5) + 25569;
  // estilos: 0 normal, 1 cabeçalho, 2 data, 3 dinheiro, 4 negrito, 5 dinheiro negrito, 6 pendente
  const T = (t, s = 0) => r => `<c r="${r}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${X(t)}</t></is></c>`;
  const N = (n, s = 3) => r => n == null ? T("", 0)(r) : `<c r="${r}" s="${s}"><v>${n}</v></c>`;
  const F = (f, v, s = 3) => r => `<c r="${r}" s="${s}"><f>${X(f)}</f><v>${v}</v></c>`;
  const aba = (linhas, larg, filtro) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${larg.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${linhas.map((l, i) => `<row r="${i + 1}">${l.map((c, j) => c(String.fromCharCode(65 + j) + (i + 1))).join("")}</row>`).join("")}</sheetData>${filtro ? `<autoFilter ref="${filtro}"/>` : ""}</worksheet>`;
  const cab = a => a.map(t => T(t, 1)), ps = partidas(estado), fim = ps.length + 1;
  const lanc = [cab(["Data", "Histórico", "Conta", "Nome da conta", "Entrada", "Saída", "Conta débito", "Conta crédito", "Comprovante", "Situação"]),
    ...ps.map(p => [p.data ? N(serial(p.data), 2) : T(""), T(p.historico), T(p.conta), T(p.contaNome), N(p.sentido === "C" && p.valor != null ? p.valor / 100 : null), N(p.sentido === "D" && p.valor != null ? p.valor / 100 : null), T(p.debito), T(p.credito), T(p.comprovante), T(p.situacao, p.situacao === "Pendente" ? 6 : 0)])];
  const usadas = [...new Set(ps.map(p => p.conta).filter(Boolean))].sort(), soma = (c, s) => ps.reduce((t, p) => t + (p.sentido === s && (c === null || p.conta === c) ? p.valor || 0 : 0), 0) / 100;
  const nome = Object.fromEntries(estado.plano.map(c => [c.codigo, c.nome]));
  const res = [cab(["Conta", "Nome da conta", "Entradas", "Saídas"]), ...usadas.map((c, i) => [T(c), T(nome[c]), F(`SUMIF('Lançamentos'!$C$2:$C$${fim},A${i + 2},'Lançamentos'!$E$2:$E$${fim})`, soma(c, "C")), F(`SUMIF('Lançamentos'!$C$2:$C$${fim},A${i + 2},'Lançamentos'!$F$2:$F$${fim})`, soma(c, "D"))]),
    [T("Total", 4), T("", 4), F(`SUM(C2:C${usadas.length + 1})`, usadas.reduce((t, c) => t + soma(c, "C"), 0), 5), F(`SUM(D2:D${usadas.length + 1})`, usadas.reduce((t, c) => t + soma(c, "D"), 0), 5)]];
  const conf = [cab(["Extrato", "Saldo inicial", "Entradas", "Saídas", "Saldo calculado", "Saldo do extrato", "Diferença"]), ...estado.docs.filter(d => d.tipo === "extrato").map((d, i) => {
    const s = conferirSaldo(d, estado.lancs), r = i + 2, v = c => c == null ? null : c / 100, ok = s.ini != null;
    return [T(d.nome), N(v(s.ini)), N(v(s.entradas)), N(v(s.saidas)), ok ? F(`B${r}+C${r}-D${r}`, v(s.calculado)) : T(""), N(v(s.fim)), ok && s.fim != null ? F(`F${r}-E${r}`, v(s.diferenca), 5) : T("Sem saldo impresso")];
  })];
  const nomes = ["Lançamentos", "Resumo por conta", "Conferência"], rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", tipo = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return gerarZip([
    ["[Content_Types].xml", `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${tipo}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${tipo}styles+xml"/>${nomes.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${tipo}worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${H}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${nomes.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Lançamentos'!$A$1:$J$${fim}</definedName></definedNames><calcPr fullCalcOnLoad="1"/></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${nomes.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId9" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `${H}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF111111"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFE08A"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7"><xf/><xf fontId="2" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf fontId="1" applyFont="1"/><xf numFmtId="4" fontId="1" applyNumberFormat="1" applyFont="1"/><xf fillId="3" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ["xl/worksheets/sheet1.xml", aba(lanc, [12, 46, 9, 28, 13, 13, 13, 13, 24, 13], `A1:J${fim}`)],
    ["xl/worksheets/sheet2.xml", aba(res, [10, 32, 15, 15])],
    ["xl/worksheets/sheet3.xml", aba(conf, [28, 15, 15, 15, 17, 17, 19])],
  ]);
}

// Transforma a resposta da IA em lançamentos. Nada dela é aceito sem passar por aqui.
export function normalizar(resp, doc, novoId) {
  const r = resp && typeof resp === "object" ? resp : {}, txt = (v, n = 160) => v == null ? "" : String(v).replace(/\s+/g, " ").trim().slice(0, n);
  const meta = { emissor: txt(r.emissor, 80), titular: txt(r.titular, 80), agencia: txt(r.agencia, 20), conta: txt(r.conta, 20), codigoBanco: txt(r.codigo_banco, 5).replace(/\D/g, ""), inicio: lerData(r.inicio), fim: lerData(r.fim), saldoInicial: r.saldo_inicial == null ? null : lerSaldo(r.saldo_inicial), saldoFinal: r.saldo_final == null ? null : lerSaldo(r.saldo_final) };
  const lancs = (Array.isArray(r.lancamentos) ? r.lancamentos : []).filter(l => l && typeof l === "object").map(l => ({
    id: novoId(), doc: doc.id, pagina: Math.min(Math.max(parseInt(l.pagina) || 1, 1), doc.paginas?.length || 1), linha: parseInt(l.linha) || null,
    data: lerData(l.data), valor: lerValor(l.valor), sentido: /^c/i.test(String(l.sentido)) ? "C" : "D", historico: txt(l.historico) || "Sem descrição", contraparte: txt(l.contraparte, 80),
    conta: txt(l.conta_codigo, 20), duvida: txt(l.duvida, 240), ilegivel: txt(l.ilegivel, 240), saldoApos: l.saldo_apos == null || l.saldo_apos === "" ? null : lerSaldo(l.saldo_apos), conferido: false,
  }));
  return { tipo: r.tipo === "extrato" ? "extrato" : "recibo", meta, lancs };
}
