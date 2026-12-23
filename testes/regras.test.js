import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { formatar, lerData, lerSaldo, lerSentido, lerValor } from "../site/regras/valores.js";
import { PLANO_EXEMPLO, aplicarRegras, chaveRegra, contrapartidas, lerPlano } from "../site/regras/plano.js";
import { conferir, conferirSaldo, localizar } from "../site/regras/conferencia.js";
import { aproveitar, juntarPartes, normalizar } from "../site/regras/resposta.js";
import { foraDoOFX, gerarCSV, gerarOFX, gerarTabela, gerarXLSX, nomeBase, partidas } from "../site/regras/exportacao.js";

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
const curtos = (e, id) => conferir(e).situacao.get(id).motivos.map(m => m.curto);

test("valores em formatos brasileiros e bagunçados", () => {
  const casos = [["1.234,56", 123456], ["R$ 187,40", 18740], ["1.234", 123400], ["12.5", 1250], ["1,234.56", 123456], ["350", 35000], ["1.234.567,89", 123456789], ["-89,90 D", 8990], [12.3, 1230], ["abc", null], ["", null], ["12,345", null]];
  for (const [texto, valor] of casos) assert.equal(lerValor(texto), valor, String(texto));
  assert.deepEqual(["1.200,00 D", "-5,00", "5,00 C", "(10,00)", "7,00-"].map(lerSaldo), [-120000, -500, 500, -1000, -700]);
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
  assert.deepEqual(contrapartidas(meu), { banco: "11", caixa: "10" }); assert.deepEqual(contrapartidas(meu, { banco: "12", caixa: "zz" }), { banco: "12", caixa: "10" });
  assert.deepEqual(contrapartidas([{ codigo: "1", nome: "Outra" }]), { banco: "", caixa: "" });
  const e = { docs: [{ ...doc("a", "extrato"), contaContabil: "60" }], plano: meu, lancs: [lanc("1", "a", { conta: "50" })] }; assert.equal(partidas(e)[0].credito, "60");
});
test("regra aprendida é aplicada só se a conta ainda existe", () => { const l = lanc("1", "a", { duvida: "?" }), k = chaveRegra(l); aplicarRegras([l], { [k]: "9.9.99" }, plano); assert.equal(l.conta, "4.2.01"); assert.equal(l.duvida, "?"); aplicarRegras([l], { [k]: "4.2.09" }, plano); assert.deepEqual([l.conta, l.duvida, l.regra], ["4.2.09", "", true]); });

test("resposta malformada da IA não derruba nada", () => {
  const d = { id: "d", paginas: [1] }, id = () => "x";
  for (const r of [null, [], "x", { lancamentos: "x" }, { lancamentos: [null, 3, {}] }, { emissor: {}, lancamentos: [] }]) normalizar(r, d, id);
  const [l] = normalizar({ lancamentos: [{ data: "2026-02-30", valor: "??", pagina: 99, sentido: "?" }] }, d, id).lancs;
  assert.deepEqual([l.data, l.valor, l.pagina], [null, null, 1]); assert.match(l.ilegivel, /entrada ou saída/);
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

test("CSV e tabela não executam fórmula", () => { const e = exemplo(); e.lancs[0].historico = '=HYPERLINK("x");a'; assert.match(gerarCSV(e), /"'=HYPERLINK\(""x""\);a"/); assert.match(gerarTabela(e), /\t'=HYPERLINK/); });
test("OFX: soma confere, FITID é único e o que fica de fora é contado", () => {
  const e = exemplo(), o = gerarOFX(e, e.docs[0]), soma = [...o.matchAll(/<TRNAMT>(-?[\d.]+)/g)].reduce((s, m) => s + Math.round(m[1] * 100), 0), ids = [...o.matchAll(/<FITID>(\S+)/g)].map(m => m[1]);
  assert.equal(e.docs[0].meta.saldoInicial + soma, e.docs[0].meta.saldoFinal); assert.equal(new Set(ids).size, 26); assert.ok(/^[\x00-\x7f]*$/.test(o));
  e.lancs[0].valor = null; assert.equal(foraDoOFX(e, e.docs[0]), 1); assert.equal(gerarOFX({ ...e, lancs: [] }, e.docs[0]), null);
});
test("nome do arquivo sai do titular e do mês", () => { assert.equal(nomeBase(exemplo()), "padaria-trigo-bom-ltda-2026-11"); assert.equal(nomeBase({ docs: [] }), "lancamentos"); });

// SAIDA=pasta npm test grava os arquivos para abrir em outros programas
if (process.env.SAIDA) { const e = exemplo(); e.lancs[0].conta = ""; fs.writeFileSync(process.env.SAIDA + "/t.xlsx", gerarXLSX(e)); fs.writeFileSync(process.env.SAIDA + "/t.ofx", gerarOFX(e, e.docs[0])); }
