import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as n from "../site/nucleo.js";

const dados = JSON.parse(fs.readFileSync(new URL("../site/exemplos/leitura-preparada.json", import.meta.url)));
const montar = () => { let i = 0; const docs = [], lancs = []; for (const d of dados.documentos) { const id = "d" + docs.length; docs.push({ id, nome: d.arquivo, tipo: d.tipo, meta: d.meta, temTexto: d.tipo === "extrato" }); for (const l of d.lancamentos) lancs.push({ id: "l" + i++, doc: id, linha: d.tipo === "extrato" ? 1 : null, conferido: false, ...l }); } return { docs, lancs, plano: n.lerPlano(n.PLANO_EXEMPLO) }; };

test("valores em formatos brasileiros e bagunçados", () => {
  for (const [t, v] of [["1.234,56", 123456], ["R$ 187,40", 18740], ["1.234", 123400], ["12.5", 1250], ["1,234.56", 123456], ["350", 35000], ["1.234.567,89", 123456789], ["-89,90 D", 8990], [12.3, 1230], ["abc", null], ["", null], ["12,345", null]]) assert.equal(n.lerValor(t), v, String(t));
  assert.equal(n.lerSaldo("1.200,00 D"), -120000); assert.equal(n.lerSaldo("-5,00"), -500); assert.equal(n.lerSaldo("5,00 C"), 500);
  assert.equal(n.formatar(-123456), "-1.234,56"); assert.equal(n.formatar(5), "0,05");
});
test("datas inválidas viram nulo", () => { assert.equal(n.lerData("31/11/2026"), null); assert.equal(n.lerData("5/11/26"), "2026-11-05"); assert.equal(n.lerData("05/11"), null); });
test("o extrato de exemplo fecha ao centavo", () => { const e = montar(), s = n.conferirSaldo(e.docs[0], e.lancs); assert.equal(s.diferenca, 0); assert.equal(s.fecha, true); });
test("apagar um lançamento quebra o saldo e aponta a linha", () => { const e = montar(); e.lancs.splice(5, 1); const s = n.conferirSaldo(e.docs[0], e.lancs); assert.equal(s.fecha, false); assert.equal(s.quebra.id, "l6"); assert.equal(s.quebra.diferenca, -8990); });
test("dois erros que se anulam não passam", () => { const e = montar(); e.lancs[0].valor += 100; e.lancs[5].valor += 100; const s = n.conferirSaldo(e.docs[0], e.lancs); assert.equal(s.diferenca, 0); assert.equal(s.fecha, false); });
test("cupom casa com o extrato e não sai em dobro; recibo em dinheiro sai do caixa", () => {
  const e = montar(), p = n.partidas(e); assert.equal(p.length, 27); assert.equal(p.filter(x => x.valor === 18740).length, 1);
  const r = p.find(x => x.valor === 35000); assert.equal(r.credito, n.CONTA_CAIXA); assert.equal(r.debito, "4.2.05");
  const c = p.find(x => x.sentido === "C"); assert.equal(c.debito, n.CONTA_BANCO);
});
test("cobrança repetida vira pendência; conferir resolve", () => { const e = montar(), g = e.lancs.filter(l => l.valor === 14990); assert.ok(n.conferir(e).motivos.get(g[0].id).pendente); g[0].conferido = true; assert.ok(!n.conferir(e).motivos.get(g[0].id).pendente); });
test("conferido não libera lançamento sem conta ou sem valor", () => { const e = montar(); e.lancs[0].conta = ""; e.lancs[0].conferido = true; e.lancs[1].valor = null; e.lancs[1].conferido = true; const c = n.conferir(e); assert.ok(c.motivos.get("l0").pendente && c.motivos.get("l1").pendente); });
test("valor inventado pela IA perde a linha", () => {
  const pg = [{ linhas: [{ texto: "03/11 TARIFA 89,90 D 100,00 C" }, { texto: "03/11 TARIFA 89,90 D" }] }];
  const l = [{ pagina: 1, linha: 1, valor: 8990 }, { pagina: 1, linha: 1, valor: 8990 }, { pagina: 1, linha: 2, valor: 777 }]; n.localizar(l, pg);
  assert.deepEqual(l.map(x => x.linha), [1, 2, null]);
});
test("resposta malformada da IA não derruba nada", () => {
  for (const r of [null, [], { lancamentos: "x" }, { lancamentos: [null, 3, {}] }]) n.normalizar(r, { id: "d", paginas: [1] }, () => "x");
  const { lancs } = n.normalizar({ lancamentos: [{ data: "2026-02-30", valor: "??", pagina: 99 }] }, { id: "d", paginas: [1] }, () => "x"); assert.equal(lancs[0].data, null); assert.equal(lancs[0].valor, null); assert.equal(lancs[0].pagina, 1);
});
test("CSV não executa fórmula e escapa separador", () => { const e = montar(); e.lancs[0].historico = '=HYPERLINK("x");a'; assert.match(n.gerarCSV(e), /"'=HYPERLINK\(""x""\);a"/); });
test("OFX: soma confere e FITID é único", () => {
  const e = montar(), o = n.gerarOFX(e, e.docs[0]), v = [...o.matchAll(/<TRNAMT>(-?[\d.]+)/g)].reduce((s, m) => s + Math.round(m[1] * 100), 0), ids = [...o.matchAll(/<FITID>(\S+)/g)].map(m => m[1]);
  assert.equal(e.docs[0].meta.saldoInicial + v, e.docs[0].meta.saldoFinal); assert.equal(new Set(ids).size, 26); assert.ok(/^[\x00-\x7f]*$/.test(o));
});
if (process.env.SAIDA) { const e = montar(); fs.writeFileSync(process.env.SAIDA + "/t.xlsx", n.gerarXLSX(e)); fs.writeFileSync(process.env.SAIDA + "/t.ofx", n.gerarOFX(e, e.docs[0])); }
