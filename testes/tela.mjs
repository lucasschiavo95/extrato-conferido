// Percorre a demo num navegador com uma IA simulada. Uso: node testes/tela.mjs [pasta para capturas]
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module"; import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const raiz = new URL("../site/", import.meta.url).pathname, saida = process.argv[2];
const mime = { html: "text/html", js: "text/javascript", json: "application/json", pdf: "application/pdf", jpg: "image/jpeg" };
const srv = http.createServer((q, r) => { const f = path.join(raiz, q.url === "/" ? "index.html" : decodeURIComponent(q.url.split("?")[0])); fs.readFile(f, (e, b) => e ? (r.writeHead(404), r.end()) : (r.writeHead(200, { "content-type": mime[f.split(".").pop()] || "text/plain" }), r.end(b))); }).listen(0);
const url = `http://localhost:${srv.address().port}/`, prep = JSON.parse(fs.readFileSync(raiz + "exemplos/leitura-preparada.json"));
const br = await chromium.launch(), erros = [];
const abrir = async (w, h, tema = "light") => {
  const p = await br.newPage({ viewport: { width: w, height: h }, colorScheme: tema }); p.on("pageerror", e => erros.push(e.message)); p.on("console", m => m.type() === "error" && !/fonts|ERR_|status of 404/.test(m.text()) && erros.push(m.text()));
  await p.addInitScript(d => {
    window.pedidos = []; window.salvos = [];
    const fmt = c => (c / 100).toFixed(2).replace(".", ",");
    const sample = async () => {}; sample.limits = async () => ({ images: { maxCount: 5 } });
    sample.json = async (t, o) => {
      window.pedidos.push({ t, n: o.images?.length }); if (window.falhar) throw { code: window.falhar };
      o.onText?.({ text: '"sentido" "sentido"', delta: "" }); await new Promise(r => setTimeout(r, 150));
      const e = d.documentos[0]; return { tipo: "extrato", conta: "12345-6", inicio: "2026-11-01", fim: "2026-11-30", saldo_inicial: "18.432,77 C", saldo_final: "25.413,49 C", lancamentos: e.lancamentos.map((l, i) => ({ ...l, linha: 999, valor: i === 5 ? "98,90" : fmt(l.valor), conta_codigo: l.conta, saldo_apos: l.saldoApos && fmt(l.saldoApos) + " C" })) };
    };
    window.claude = { use: async n => n === "sample" ? sample : n === "downloads" ? { save: async f => { window.salvos.push({ f: f.filename, n: f.data.length }); return { status: "saved" }; } } : null };
  }, prep);
  await p.goto(url); await p.waitForSelector(".pag img"); await p.waitForFunction(() => document.querySelector(".pag img")?.complete); await p.waitForTimeout(400); return p;
};
const foto = (p, n) => saida && p.screenshot({ path: `${saida}/${n}.png` });
const p = await abrir(1440, 900); await foto(p, "1-inicio");
const pend = async () => +(await p.textContent('[data-f="pend"]')).match(/\d+/)[0];
const n0 = await pend(); console.log("pendentes no início", n0);
assert.match(await p.textContent("#saldo h2"), /fecha com o extrato/); assert.equal(await p.locator(".risco").count(), 1);
await p.click("[data-ok]"); assert.equal(await pend(), n0 - 1);
await p.click("#desfazer"); assert.equal(await pend(), n0);
await p.click("#r-e0-5"); await p.click("[data-apagar]"); assert.match(await p.textContent("#saldo h2"), /não fecha.*89,90/); await foto(p, "2-nao-fecha");
await p.click("#desfazer"); assert.match(await p.textContent("#saldo h2"), /fecha com/);
await p.click("#r-e0-1"); await p.selectOption('[data-c="conta"]', "2.1.01"); assert.match(await p.textContent("#r-e0-19"), /Fornecedores/); await p.click("#desfazer");
await p.click('[data-doc="e1"]'); assert.match(await p.textContent("#saldo"), /já está no extrato/); await foto(p, "3-cupom");
await p.click('[data-doc="e0"]'); await p.click("[data-ler]"); await p.waitForSelector("text=Lido pelo Claude agora");
assert.match(await p.textContent("#saldo h2"), /não fecha/); // a IA simulada trocou 89,90 por 98,90
const t = await p.evaluate(() => window.pedidos[0]); assert.equal(t.n, 2); assert.match(t.t, /12\| .*|1\| /);
await p.click('[data-f="pend"]'); assert.match(await p.textContent("#rol"), /98,90/);
await p.fill("#busca", "tarifa"); await p.click("tr.l >> nth=0"); assert.match(await p.textContent(".ed"), /não aparece no texto/); await foto(p, "4-ia-errou");
await p.fill('[data-c="valor"]', "89,90"); await p.keyboard.press("Tab"); assert.match(await p.textContent("#saldo h2"), /fecha com/);
await p.evaluate(() => window.falhar = "rate_limited"); await p.click("[data-ler]"); await p.waitForSelector("text=Limite de uso atingido");
await p.evaluate(() => window.falhar = ""); await p.setInputFiles("#arquivo", raiz + "exemplos/extrato-novembro.pdf"); await p.waitForFunction(() => window.pedidos.length === 3); await p.waitForSelector("text=Lido pelo Claude agora");
assert.equal(await p.locator("[data-doc]").count(), 1); await p.fill("#busca", ""); await p.click("#abreExportar"); await foto(p, "5-exportar");
for (const b of ["#xlsx", "#csv", "#zip"]) { if (!await p.isVisible(b)) await p.click("#abreExportar"); await p.click(b); await p.waitForTimeout(100); }
console.log(await p.evaluate(() => window.salvos));
await p.click("#abrePlano"); await foto(p, "6-plano");
let guardas = 0; for (;;) { if (!guardas) await p.click("#dPlano [data-fecha]"); if (!await pend() || guardas++ > 80) break; await p.click("#proxima"); if (await p.isDisabled("[data-ok]")) break; await p.click("[data-ok]"); }
assert.equal(await pend(), 0); await foto(p, "7-tudo-conferido");
await Promise.all([[720, 900, "8-painel"], [390, 844, "9-celular"], [1440, 900, "10-escuro", "dark"]].map(async ([w, h, n, tm]) => { const q = await abrir(w, h, tm); await foto(q, n); const l = await q.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(l[0] <= l[1], "rola de lado em " + w + ": " + l); }));
assert.deepEqual(erros, []); console.log("tela ok"); await br.close(); srv.close();
