import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { formatar, lerData, lerSaldo, lerSentido, lerValor } from "../site/regras/valores.js";
import { PLANO_EXEMPLO, aplicarRegras, chaveRegra, contrapartidas, escreverPlano, lerPlano } from "../site/regras/plano.js";
import { conferir, conferirSaldo, localizar, provadosPeloSaldo } from "../site/regras/conferencia.js";
import { aproveitar, juntarPartes, normalizar } from "../site/regras/resposta.js";
import { MODELO_PADRAO, emBytes, faltasDoModelo, lerModelo } from "../site/regras/modelo.js";
import { daParaRepetir, lerPorcento, partesDe, recalcular, repetirDivisao, restoDe } from "../site/regras/divisao.js";
import { contarCorrecoes, descrever } from "../site/regras/correcoes.js";
import { foraDoOFX, gerarLancamentos, gerarOFX, gerarTabela, gerarXLSX, nomeBase, partidas, totaisPorConta } from "../site/regras/exportacao.js";

const preparada = JSON.parse(fs.readFileSync(new URL("../site/exemplos/leitura-preparada.json", import.meta.url)));
const plano = lerPlano(PLANO_EXEMPLO);

// l0 a l25 são do extrato, l26 é o cupom, l27 o recibo em dinheiro
function exemplo() {
  let n = 0;
  const docs = [], lancs = [];
  for (const d of preparada.documentos) {
    const id = "d" + docs.length, temTexto = d.tipo === "extrato";
    docs.push({ id, nome: d.arquivo, tipo: d.tipo, meta: { ...d.meta }, temTexto });
    for (const l of d.lancamentos) lancs.push({ id: "l" + n++, doc: id, linha: temTexto ? 1 : null, conferido: false, ...l });
  }
  return { docs, lancs, plano, contas: {} };
}
const lanc = (id, doc, extra) => ({ id, doc, pagina: 1, linha: 1, data: "2026-11-03", valor: 5000, sentido: "D", historico: "Compra", contraparte: "Loja", conta: "4.2.01", duvida: "", saldoApos: null, conferido: false, ...extra });
const doc = (id, tipo, meta = {}) => ({ id, nome: id + ".pdf", tipo, meta, temTexto: tipo === "extrato" });
const texto = bytes => new TextDecoder().decode(bytes);
const curtos = (e, id) => conferir(e).situacao.get(id).motivos.map(m => m.curto);

test("valores em formatos brasileiros e bagunçados", () => {
  const casos = [["1.234,56", 123456], ["R$ 187,40", 18740], ["1.234", 123400], ["12.5", 1250], ["1,234.56", 123456], ["350", 35000], ["1.234.567,89", 123456789], ["-89,90 D", 8990], [12.3, 1230], ["abc", null], ["", null], ["12,345", null]];
  for (const [texto, valor] of casos) assert.equal(lerValor(texto), valor, String(texto));
  assert.deepEqual(["1.200,00 D", "-5,00", "5,00 C", "(10,00)", "7,00-"].map(lerSaldo), [-120000, -500, 500, -1000, -700]);
  for (const ruim of ["3%", "12abc", "31/12/2026", "abc 5", "5 a 7", "9".repeat(30), 1e30, "-", ","]) assert.equal(lerValor(ruim), null, `${ruim} não é dinheiro`);
  assert.deepEqual(["R$ 1.234,56", "R$1 234,56", "1.234,56 reais", "(1.234,56)", "1.234,56-", "-R$ 1.234,56", "1.234,56 D"].map(lerValor), Array(7).fill(123456));
  assert.equal(formatar(-123456), "-1.234,56"); assert.equal(formatar(5), "0,05");
});
test("datas que não existem viram nulo", () => assert.deepEqual(["31/11/2026", "5/11/26", "05/11", "2026-02-28"].map(lerData), [null, "2026-11-05", null, "2026-02-28"]));
test("sentido aceita sinônimos e não chuta", () => {
  assert.deepEqual(["C", "crédito", "Entrada", "+"].map(lerSentido), ["C", "C", "C", "C"]);
  assert.deepEqual(["D", "débito", "saída", "-"].map(lerSentido), ["D", "D", "D", "D"]);
  assert.equal(lerSentido("talvez"), null);
});

test("o extrato de exemplo fecha ao centavo", () => { const e = exemplo(), s = conferirSaldo(e.docs[0], e.lancs); assert.equal(s.diferenca, 0); assert.equal(s.fecha, true); });
test("apagar um lançamento quebra o saldo e aponta a linha", () => { const e = exemplo(); e.lancs.splice(5, 1); const s = conferirSaldo(e.docs[0], e.lancs); assert.equal(s.fecha, false); assert.deepEqual(s.quebra, { id: "l6", diferenca: -8990 }); });
test("dois erros que se anulam não passam", () => { const e = exemplo(); e.lancs[0].valor += 100; e.lancs[5].valor += 100; const s = conferirSaldo(e.docs[0], e.lancs); assert.equal(s.diferenca, 0); assert.equal(s.fecha, false); });
test("sem saldo impresso não afirma que fecha", () => { const e = exemplo(); e.docs[0].meta = {}; assert.equal(conferirSaldo(e.docs[0], e.lancs).fecha, null); });

test("cobrança repetida vira pendência; conferir resolve", () => { const e = exemplo(), [a] = e.lancs.filter(l => l.valor === 14990); assert.deepEqual(curtos(e, a.id), ["Repetido"]); a.conferido = true; assert.equal(conferir(e).situacao.get(a.id).pendente, false); });
test("mesmo recibo em duas fotos é apontado", () => { const e = { docs: [doc("a", "recibo"), doc("b", "recibo")], plano, lancs: [lanc("1", "a"), lanc("2", "b", { contraparte: "Loja Ltda" })] }; assert.ok(curtos(e, "2").includes("Repetido")); });
test("mesmo extrato enviado duas vezes é apontado, contas diferentes não", () => {
  const e = { docs: [doc("a", "extrato", { conta: "1" }), doc("b", "extrato", { conta: "1" })], plano, lancs: [lanc("1", "a"), lanc("2", "b")] };
  assert.deepEqual(curtos(e, "2"), ["Repetido"]); e.docs[1].meta.conta = "2"; assert.deepEqual(curtos(e, "2"), []);
});
test("conferido não libera lançamento sem conta, valor ou data", () => { const e = exemplo(); e.lancs[0].conta = ""; e.lancs[1].valor = null; e.lancs[2].data = null; for (const i of [0, 1, 2]) e.lancs[i].conferido = true; const { situacao } = conferir(e); for (const i of [0, 1, 2]) assert.ok(situacao.get("l" + i).pendente); });
test("valor inventado pela IA perde a linha; repetido usa linhas diferentes", () => {
  const paginas = [{ linhas: [{ texto: "03/11 TARIFA 89,90 D 100,00 C" }, { texto: "03/11 TARIFA 89,90 D" }] }], ls = [[1, 8990], [1, 8990], [2, 777]].map(([linha, valor], i) => lanc("" + i, "x", { linha, valor }));
  localizar(ls, paginas); assert.deepEqual(ls.map(l => l.linha), [1, 2, null]);
});

test("cupom casa com o extrato e não sai em dobro; recibo em dinheiro sai do caixa", () => {
  const ps = partidas(exemplo()); assert.equal(ps.length, 27); assert.equal(ps.filter(p => p.valor === 18740).length, 1);
  const r = ps.find(p => p.valor === 35000); assert.deepEqual([r.debito, r.credito], ["4.2.05", "1.1.01"]);
  assert.equal(ps.find(p => p.sentido === "C").debito, "1.1.02");
});
test("banco e caixa vêm do plano do escritório, não do exemplo", () => {
  const meu = lerPlano("10;Caixa geral\n11;Banco Sul\n12;Banco Norte\n50;Despesas\n60;Caixa Econômica conta");
  assert.deepEqual(contrapartidas(meu), { banco: "11", caixa: "10", cartao: "" }); assert.deepEqual(contrapartidas(meu, { banco: "12", caixa: "zz" }), { banco: "12", caixa: "10", cartao: "" });
  assert.deepEqual(contrapartidas([{ codigo: "1", nome: "Outra" }]), { banco: "", caixa: "", cartao: "" });
  const e = { docs: [{ ...doc("a", "extrato"), contaContabil: "60" }], plano: meu, lancs: [lanc("1", "a", { conta: "50" })] }; assert.equal(partidas(e)[0].credito, "60");
});
test("regra aprendida é aplicada só se a conta ainda existe", () => { const l = lanc("1", "a", { duvida: "?" }), k = chaveRegra(l); aplicarRegras([l], { [k]: "9.9.99" }, plano); assert.equal(l.conta, "4.2.01"); assert.equal(l.duvida, "?"); aplicarRegras([l], { [k]: "4.2.09" }, plano); assert.deepEqual([l.conta, l.duvida, l.regra], ["4.2.09", "", true]); });

test("resposta malformada da IA não derruba nada", () => {
  const d = { id: "d", paginas: [1] }, id = () => "x";
  for (const r of [null, [], "x", { lancamentos: "x" }, { lancamentos: [null, 3, {}] }, { emissor: {}, lancamentos: [] }]) normalizar(r, d, id);
  const [l] = normalizar({ lancamentos: [{ data: "2026-02-30", valor: "??", pagina: 99, sentido: "?" }] }, d, id).lancs;
  assert.deepEqual([l.data, l.valor, l.pagina], [null, null, 1]); assert.match(l.ilegivel, /entrada ou saída/);
});
test("3 mil respostas absurdas da IA: nada quebra e nada inválido chega à planilha", () => {
  let s = 7; const sorte = () => (s = s * 16807 % 2147483647) / 2147483647, um = a => a[Math.floor(sorte() * a.length)];
  const lixo = () => um([null, undefined, "", 0, -1, 1e30, NaN, true, [], {}, "abc", "12,50", "3%", "2026-13-45", "2026-11-03", "03/11/2026", "C", "saída", "<b>", "\u0000\ud800", "9".repeat(400), { a: 1 }, "4.2.01", "__proto__"]);
  const monte = nomes => Object.fromEntries(nomes.filter(() => sorte() < 0.85).map(n => [n, lixo()]));
  for (let i = 0; i < 3000; i++) {
    const lancamentos = Array.from({ length: 3 }, () => (sorte() < 0.1 ? lixo() : monte(["data", "valor", "sentido", "historico", "contraparte", "conta_codigo", "linha", "pagina", "duvida", "ilegivel", "saldo_apos"])));
    let n = 0; const o = normalizar({ ...monte(["tipo", "titular", "conta", "agencia", "inicio", "fim", "saldo_inicial", "saldo_final"]), lancamentos }, { ...doc("a", "extrato"), paginas: [{ linhas: [] }] }, () => "n" + n++);
    const e = { docs: [{ ...doc("a", o.tipo, o.meta), lidos: o.lancs.length }], lancs: o.lancs, plano, contas: {} };
    for (const l of o.lancs) { assert.ok(l.valor === null || (Number.isSafeInteger(l.valor) && l.valor >= 0)); assert.ok(["C", "D"].includes(l.sentido)); assert.ok(l.data === null || lerData(l.data) === l.data); assert.equal(typeof l.historico, "string"); }
    conferir(e); gerarLancamentos(e); gerarOFX(e, e.docs[0]); if (i % 20 === 0) gerarXLSX(e);
  }
});
test("resposta cortada aproveita os lançamentos inteiros", () => {
  const inteira = JSON.stringify({ tipo: "extrato", saldo_final: "1,00 C", lancamentos: [{ historico: 'Loja "}]" \\', valor: "1,00" }, { valor: "2,00" }, { valor: "3,00" }] });
  assert.equal(aproveitar("```json\n" + inteira.slice(0, -8)).lancamentos.length, 2);
  // cortada em qualquer ponto, nunca quebra nem inventa
  for (let i = 0; i <= inteira.length; i++) { const r = aproveitar(inteira.slice(0, i)); assert.ok(r === null || r.lancamentos.every(l => /^[123],00$/.test(l.valor))); }
  assert.equal(aproveitar("não consegui ler"), null); assert.equal(aproveitar(undefined), null);
});
test("partes de um documento longo se juntam", () => {
  const p = (saldo_inicial, saldo_final, conta, n) => normalizar({ tipo: "extrato", conta, saldo_inicial, saldo_final, lancamentos: Array(n).fill({}) }, { id: "d" }, () => "x");
  const r = juntarPartes([p("10,00", "15,00", "", 2), p("15,00", null, "123", 3), p(null, "20,00", "9", 1)]);
  assert.deepEqual([r.meta.saldoInicial, r.meta.saldoFinal, r.meta.conta, r.lancs.length], [1000, 2000, "123", 6]);
});

test("CSV e tabela não executam fórmula", () => { const e = exemplo(); e.lancs[0].historico = '=HYPERLINK("x");a'; assert.match(texto(gerarLancamentos(e)), /"'=HYPERLINK\(""x""\);a"/); assert.match(gerarTabela(e), /\t'=HYPERLINK/); });
test("formato padrão do arquivo de lançamentos não mudou", () => {
  const e = exemplo(), l = texto(gerarLancamentos(e)).split("\r\n"); assert.deepEqual([...gerarLancamentos(e).slice(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(l[0].replace("\ufeff", ""), "Data;Conta débito;Conta crédito;Valor;Histórico;Comprovante;Situação"); assert.equal(l[1], "03/11/2026;1.1.02;3.1.01;2.318,40;Vendas no cartão de débito;;Sem alerta"); assert.equal(l.length, 29);
});
test("formato montado para outro sistema", () => {
  const e = exemplo(); e.plano = lerPlano("1.1.02;Banco;12\n3.1.01;Receita, vendas;345\n1.1.01;Caixa");
  assert.deepEqual(e.plano[1], { codigo: "3.1.01", nome: "Receita, vendas", reduzido: "345" }); assert.deepEqual(lerPlano(escreverPlano(e.plano)), e.plano); assert.equal(lerPlano("4.2;Loja, 12")[0].nome, "Loja, 12");
  e.modelo = { colunas: [{ id: "fixo", fixo: "1" }, { id: "numero" }, { id: "data" }, { id: "debito" }, { id: "credito" }, { id: "valor" }, { id: "historico" }], cabecalho: false, separador: "|", data: "ddmmaaaa", decimal: "nenhum", codigo: "reduzido", letras: "ansi", extensao: "txt" };
  const bytes = gerarLancamentos(e), linha = Buffer.from(bytes).toString("latin1").split("\r\n")[0]; assert.equal(linha, "1|1|03112026|12|345|231840|Vendas no cartão de débito"); assert.ok(bytes.includes(0xe3));
  assert.ok(faltasDoModelo(partidas(e), lerModelo(e.modelo), [...e.plano, { codigo: "4.2.01", nome: "Aluguel" }]).some(c => c.nome === "Aluguel"));
  e.modelo = { ...e.modelo, separador: ",", decimal: ".", codigo: "numeros", colunas: [{ id: "valorSinal" }, { id: "conta" }, { id: "sentido" }] }; assert.match(texto(gerarLancamentos(e)), /^2318\.40,3101,E\r\n-3260\.00,4101,S/);
  e.modelo.decimal = ","; assert.match(texto(gerarLancamentos(e)), /^"2318,40",3101/);
});
test("modelo estragado volta ao padrão, e ANSI não perde letra", () => {
  for (const ruim of [null, 3, "x", [], { colunas: [{ id: "constructor" }], separador: "toString", data: 9 }]) assert.deepEqual(lerModelo(ruim), MODELO_PADRAO);
  assert.equal(Buffer.from(emBytes("Ação – “ç” ş 日", "ansi")).toString("hex"), "41e7e36f209620" + "93e794" + "2073203f");
});
test("conta o que foi corrigido depois da leitura", () => {
  const ler = () => { let n = 0; return normalizar({ tipo: "extrato", lancamentos: ["10,00", "20,00", "30,00", "40,00"].map(valor => ({ valor, data: "2026-11-03", sentido: "D", conta_codigo: "4.2.01" })) }, doc("a", "extrato"), () => "n" + n++); };
  const { lancs } = ler(), d = { ...doc("a", "extrato"), lidos: 4 }; assert.equal(descrever(contarCorrecoes(d, lancs)), ""); assert.equal(contarCorrecoes(d, lancs).intactos, 4);
  lancs[0].valor = 1100; lancs[0].conta = "4.2.02"; lancs[1].conta = "4.2.02"; const c = contarCorrecoes(d, [...lancs.slice(0, 3), lanc("novo", "a", { manual: true })]);
  assert.deepEqual(c, { lidos: 4, valores: 1, datas: 0, sentidos: 0, contas: 2, faltavam: 1, sobravam: 1, intactos: 1 }); assert.equal(descrever(c), "1 valor, 2 contas, 1 lançamento que faltava, 1 lançamento a mais");
  assert.equal(contarCorrecoes(doc("b", "extrato"), []), null); lancs[0].valor = 1000; assert.equal(contarCorrecoes(d, lancs).valores, 0);
});
test("lançamento dividido vira uma partida por conta e não muda o saldo nem o OFX", () => {
  const e = exemplo(), l = e.lancs.find(x => x.valor === 420000), ofx = gerarOFX(e, e.docs[0]), total = ps => ps.reduce((t, p) => t + p.valor, 0), antes = total(partidas(e));
  l.divisao = [{ conta: "4.3.02", valor: 8000 }, { conta: "4.2.09", valor: 1500 }]; const ps = partidas(e).filter(p => p.id === l.id);
  assert.deepEqual(ps.map(p => [p.debito, p.credito, p.valor]), [["4.2.01", "1.1.02", 410500], ["4.3.02", "1.1.02", 8000], ["4.2.09", "1.1.02", 1500]]);
  assert.equal(total(partidas(e)), antes); assert.equal(conferirSaldo(e.docs[0], e.lancs).fecha, true); assert.equal(gerarOFX(e, e.docs[0]), ofx); assert.deepEqual(curtos(e, l.id), []);
  assert.equal(totaisPorConta(e).find(c => c.conta === "4.3.02").saidas, 8000);
});
test("divisão que não fecha trava e sai inteira", () => {
  for (const divisao of [[{ conta: "", valor: 100 }], [{ conta: "4.3.02", valor: null }], [{ conta: "4.3.02", valor: 420000 }], [{ conta: "9.9", valor: 5 }]]) {
    const e = exemplo(), l = e.lancs.find(x => x.valor === 420000); Object.assign(l, { divisao, conferido: true });
    assert.deepEqual(curtos(e, l.id), ["Divisão incompleta"]); assert.equal(conferir(e).situacao.get(l.id).pendente, true); assert.equal(partesDe(l).reduce((t, p) => t + p.valor, 0), 420000);
  }
});
test("taxa já descontada: conta principal sobe para o valor cheio e o banco fica com o do extrato", () => {
  const e = exemplo(), l = e.lancs[0], ofx = gerarOFX(e, e.docs[0]), banco = () => partidas(e).reduce((t, p) => t + (p.debito === "1.1.02" ? p.valor : 0) - (p.credito === "1.1.02" ? p.valor : 0), 0), antes = banco();
  l.divisao = [{ conta: "4.3.01", pct: 3.4, contra: true, valor: null }]; recalcular(l); assert.equal(l.divisao[0].valor, 8160); assert.equal(restoDe(l), 240000);
  assert.deepEqual(partidas(e).filter(p => p.id === l.id).map(p => [p.debito, p.credito, p.valor, p.sentido]), [["1.1.02", "3.1.01", 240000, "C"], ["4.3.01", "1.1.02", 8160, "D"]]);
  assert.equal(banco(), antes); assert.equal(gerarOFX(e, e.docs[0]), ofx); assert.equal(conferirSaldo(e.docs[0], e.lancs).fecha, true); assert.deepEqual(curtos(e, l.id), []);
  const [ent, sai] = ["entradas", "saidas"].map(k => totaisPorConta(e).reduce((t, c) => t + c[k], 0)); assert.equal(ent - sai, antes - 35000, "o recibo em dinheiro sai do caixa");
});
test("boleto com desconto e porcentagens", () => {
  const e = exemplo(), l = e.lancs.find(x => x.valor === 420000); l.divisao = [{ conta: "3.1.02", valor: 20000, contra: true }]; assert.deepEqual(partesDe(l), [{ conta: "4.2.01", valor: 440000, sentido: "D" }, { conta: "3.1.02", valor: 20000, sentido: "C" }]);
  assert.deepEqual(["3%", "3,19 %", "2.5%", "0%", "100%", "3", "%", "-3%"].map(lerPorcento), [3, 3.19, 2.5, null, null, null, null, null]);
  l.divisao = [{ conta: "4.3.02", pct: 2, valor: null }]; recalcular(l); assert.equal(l.divisao[0].valor, 8400); l.divisao = [{ pct: 60, contra: true, valor: 1 }, { pct: 50, contra: true, valor: 1 }]; recalcular(l); assert.equal(l.divisao[0].valor, null);
  for (let valor = 1; valor < 3000; valor += 7) { const x = { sentido: "C", valor, divisao: [{ conta: "a", pct: 3.19, contra: true }, { conta: "b", pct: 1.5, contra: true }] }; recalcular(x); assert.equal(partesDe(x).reduce((t, p) => t + (p.sentido === "C" ? p.valor : -p.valor), 0), valor); }
});
test("divisão em porcentagem se repete, valor fixo não", () => {
  const a = { valor: 97000, sentido: "C", divisao: [{ conta: "4.3.01", pct: 3, contra: true, valor: 3000 }] }, b = { valor: 48500, sentido: "C" }; assert.ok(daParaRepetir(a)); repetirDivisao(a, b); assert.equal(b.divisao[0].valor, 1500); b.divisao[0].conta = "x"; assert.equal(a.divisao[0].conta, "4.3.01");
  delete a.divisao[0].pct; assert.equal(daParaRepetir(a), false);
});
test("comprovante ligado à mão vale com valor diferente, e um pagamento aceita vários", () => {
  const e = exemplo(), pago = e.lancs.find(x => x.valor === 300000), recibo = e.lancs.at(-1), quantas = partidas(e).length; recibo.par = pago.id;
  assert.equal(conferir(e).pares.get(recibo.id), pago.id); assert.equal(partidas(e).length, quantas - 1); assert.equal(partidas(e).find(p => p.id === pago.id).comprovante, "recibo-forno.jpg");
  e.docs.push(doc("r2", "recibo")); e.lancs.push(lanc("outro", "r2", { par: pago.id, valor: 1 })); assert.equal(partidas(e).find(p => p.id === pago.id).comprovante, "recibo-forno.jpg, r2.pdf");
  recibo.separado = true; assert.equal(conferir(e).pares.has(recibo.id), false); recibo.separado = false; recibo.par = "sumiu"; assert.equal(conferir(e).pares.has(recibo.id), false, "extrato relido: ligação antiga não derruba nada");
  recibo.par = e.lancs.find(x => x.sentido === "C").id; assert.equal(conferir(e).pares.has(recibo.id), false, "saída não casa com entrada");
});
test("OFX: soma confere, FITID é único e o que fica de fora é contado", () => {
  const e = exemplo(), o = gerarOFX(e, e.docs[0]), soma = [...o.matchAll(/<TRNAMT>(-?[\d.]+)/g)].reduce((s, m) => s + Math.round(m[1] * 100), 0), ids = [...o.matchAll(/<FITID>(\S+)/g)].map(m => m[1]);
  assert.equal(e.docs[0].meta.saldoInicial + soma, e.docs[0].meta.saldoFinal); assert.equal(new Set(ids).size, 26); assert.ok(/^[\x00-\x7f]*$/.test(o));
  e.lancs[0].valor = null; assert.equal(foraDoOFX(e, e.docs[0]), 1); assert.equal(gerarOFX({ ...e, lancs: [] }, e.docs[0]), null);
});
test("nome do arquivo sai do titular e do mês", () => { assert.equal(nomeBase(exemplo()), "padaria-trigo-bom-ltda-2026-11"); assert.equal(nomeBase({ docs: [] }), "lancamentos"); });

// SAIDA=pasta npm test grava os arquivos para abrir em outros programas
if (process.env.SAIDA) { const e = exemplo(); e.lancs[0].conta = ""; fs.writeFileSync(process.env.SAIDA + "/t.xlsx", gerarXLSX(e)); fs.writeFileSync(process.env.SAIDA + "/t.ofx", gerarOFX(e, e.docs[0])); }

// Lê as cores direto da folha de estilo, no tema claro e no escuro. Mínimos da WCAG 2.2: 4,5 para texto e 3 para borda de campo, foco e seleção.
test("contraste das cores nos dois temas", () => {
  const css = fs.readFileSync(new URL("../site/estilo.css", import.meta.url), "utf8"), cor = {}, cheia = c => (c.length === 4 ? "#" + [...c.slice(1)].map(x => x + x).join("") : c);
  for (const [, nome, a, b] of css.matchAll(/--(\w+): light-dark\((#\w+), (#\w+)\)/g)) cor[nome] = [cheia(a), cheia(b)];
  const luz = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  const razao = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const fundos = ["fundo", "claro", "avisoleve", "escolha"], pares = [...fundos.map(f => ["tinta", f, 4.5]), ...["fundo", "claro"].flatMap(f => [["sub", f, 4.5], ["marca", f, 4.5], ["erro", f, 4.5], ["bom", f, 4.5], ["borda", f, 3]]), ["marca", "avisoleve", 4.5], ["sobre", "marca", 4.5], ["noaviso", "aviso", 4.5]];
  for (const tema of [0, 1]) {
    for (const [a, b, minimo] of pares) { const r = razao(cor[a][tema], cor[b][tema]); assert.ok(r >= minimo, `${a} em ${b}, tema ${tema ? "escuro" : "claro"}: ${r.toFixed(2)}, mínimo ${minimo}`); }
    // A mesa usa sempre as cores do tema escuro
    for (const [a, minimo] of [["tinta", 4.5], ["sub", 4.5], ["marca", 4.5], ["erro", 4.5], ["bom", 4.5], ["borda", 3]]) assert.ok(razao(cor[a][1], cor.mesa[tema]) >= minimo, `${a} na mesa`);
  }
  const papel = [...css.matchAll(/^\.traco.*$/gm)].flatMap(([l]) => l.match(/background: (#\w{6})/g) || []).map(x => x.slice(12)); assert.ok(papel.length >= 6);
  for (const c of papel) assert.ok(razao("#14181c", c) >= 7, `texto do documento sob ${c}`);
});

test("em extrato escaneado, só sai da lista o que está sozinho entre dois saldos que batem", () => {
  const d = { ...doc("a", "extrato", { saldoInicial: 10000, saldoFinal: 4000, inicio: "2026-11-01", fim: "2026-11-30" }), temTexto: false };
  const monte = (...extras) => extras.map((x, i) => lanc("l" + i, "a", { linha: null, valor: 1000, contraparte: "Loja " + i, ...x }));
  const olhar = (lancs, meta) => { const e = { docs: [{ ...d, meta: { ...d.meta, ...meta } }], lancs, plano }; return lancs.filter(l => curtos(e, l.id).includes("Compare com a foto")).map(l => l.id).join(); };
  const certos = () => monte({ saldoApos: 9000 }, {}, { valor: 2000, saldoApos: 6000 }, { data: "2026-11-04", valor: 2000, saldoApos: 4000 });
  assert.equal(olhar(certos()), "l1,l2", "dois entre os saldos podem ter os valores trocados um pelo outro");
  let t = certos(); t[0].valor = 1001; assert.equal(olhar(t), "l0,l1,l2", "valor que não bate");
  t = certos(); t[0].sentido = "C"; assert.equal(olhar(t), "l0,l1,l2", "sentido trocado");
  t = certos(); t[3].data = "2026-11-02"; assert.equal(olhar(t), "l1,l2,l3", "data fora de ordem");
  t = certos(); t[3].data = "2026-12-02"; assert.equal(olhar(t), "l1,l2,l3", "data fora do período");
  t = certos(); t[0].ilegivel = "Centavos borrados."; assert.ok(curtos({ docs: [d], lancs: t, plano }, "l0").includes("Leitura incerta"), "a dúvida da leitura continua valendo");
  assert.equal(olhar(certos(), { saldoInicial: null }), "l0,l1,l2,l3", "sem saldo inicial nada é provado");
  assert.equal(provadosPeloSaldo(d, []).size, 0);
});
test("fatura de cartão fecha com o total anterior e o atual", () => {
  const f = doc("f", "extrato", { saldoInicial: lerSaldo("1.702,54 D"), saldoFinal: lerSaldo("R$ 85,24 D") });
  assert.equal(conferirSaldo(f, [lanc("a", "f", { valor: 170254, sentido: "C" }), lanc("b", "f", { valor: 10000 }), lanc("c", "f", { valor: 1476, sentido: "C" })]).fecha, true);
});

test("fatura de cartão: compra contra o cartão a pagar, e o pagamento conta uma vez só", () => {
  for (const [nome, serve] of [["Cartão de crédito a pagar", 1], ["Cartões a pagar", 1], ["Faturas de cartão", 1], ["Cartões a receber", 0], ["Taxa de cartão", 0], ["Vendas no cartão", 0]]) assert.equal(contrapartidas([{ codigo: "9", nome }]).cartao, serve ? "9" : "", nome);
  const lido = normalizar({ tipo: "fatura", saldo_inicial: "100,00 D", saldo_final: "30,00 D", lancamentos: [] }, doc("f", "x"), () => "n"); assert.deepEqual([lido.tipo, lido.cartao, juntarPartes([lido, lido]).cartao, lido.meta.saldoFinal], ["extrato", true, true, -3000]);
  const f = { ...doc("f", "extrato", { saldoInicial: -10000, saldoFinal: -3000, conta: "final 7731" }), cartao: true }, b = doc("b", "extrato");
  const pago = lanc("p", "f", { sentido: "C", valor: 10000, historico: "Pagamento da fatura anterior", contraparte: "", conta: "1.1.02" }), compra = lanc("c", "f", { valor: 5000, conta: "4.2.06" }), estorno = lanc("e", "f", { sentido: "C", valor: 2000, historico: "Estorno de software", conta: "4.2.06" });
  const saiu = extra => lanc("s", "b", { valor: 10000, historico: "Pagamento de cartão", conta: "2.1.06", data: "2026-11-04", ...extra }), contra = e => partidas(e).map(p => [p.id, p.debito, p.credito].join(" ")).sort();
  const so = { docs: [f], lancs: [pago, compra, estorno], plano }; assert.equal(conferirSaldo(f, so.lancs).fecha, true);
  assert.deepEqual(contra(so), ["c 4.2.06 2.1.06", "e 2.1.06 4.2.06", "p 2.1.06 1.1.02"]);
  const dois = { docs: [f, b], lancs: [pago, compra, estorno, saiu()], plano }; assert.deepEqual(contra(dois), ["c 4.2.06 2.1.06", "e 2.1.06 4.2.06", "s 2.1.06 1.1.02"]); assert.deepEqual(curtos(dois, "s"), []); assert.equal(conferirSaldo(f, dois.lancs).fecha, true);
  dois.lancs[3] = saiu({ conta: "2.1.01" }); assert.deepEqual(curtos(dois, "s"), ["Pagamento de fatura"]);
  dois.lancs[3] = saiu({ valor: 2000 }); assert.equal(conferir(dois).pares.size, 0, "estorno não casa com saída do banco");
  dois.lancs = [{ ...pago, separado: true }, saiu()]; assert.equal(conferir(dois).pares.size, 0);
  assert.match(gerarOFX(so, f), /<CREDITCARDMSGSRSV1><CCSTMTTRNRS>[^]*<CCACCTFROM><ACCTID>final 7731<\/CCACCTFROM>[^]*<BALAMT>-30\.00[^]*<\/CCSTMTRS><\/CCSTMTTRNRS><\/CREDITCARDMSGSRSV1>/); assert.doesNotMatch(gerarOFX(so, f), /BANKMSGS|CHECKING/); assert.match(gerarOFX(dois, b), /<BANKMSGSRSV1><STMTTRNRS>/);
});
