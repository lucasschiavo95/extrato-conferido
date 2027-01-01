// Percorre a demo num navegador, com IA simulada e CSP parecida com a do claude.ai.
// Uso: NODE_PATH=$(npm root -g) node testes/tela.mjs [pasta para capturas]     SO="celular" roda só os cenários com esse nome
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");

const raiz = new URL("../site/", import.meta.url).pathname, dificeis = new URL("./arquivos/", import.meta.url).pathname, capturas = process.argv[2];
const EXTRATO = raiz + "exemplos/extrato-novembro.pdf", RECIBO = raiz + "exemplos/recibo-forno.jpg";
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".pdf": "application/pdf", ".jpg": "image/jpeg" };
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: blob:; connect-src 'self'; worker-src 'self' blob:";
const servidor = http.createServer((q, r) => {
  const nome = q.url === "/" ? "index.html" : decodeURIComponent(q.url);
  fs.readFile(path.join(raiz, nome), (e, b) => {
    if (e) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { "content-type": MIME[path.extname(nome)] || "text/plain", "content-security-policy": CSP }); r.end(b);
  });
}).listen(0);
const base = `http://localhost:${servidor.address().port}/`;
const preparada = JSON.parse(fs.readFileSync(raiz + "exemplos/leitura-preparada.json"));
const navegador = await chromium.launch();

// Roda dentro da página: um Claude de mentira que segue o contrato do claude.ai (confere o pedido, corta resposta longa,
// devolve erro com code e text). Erra de propósito a tarifa (98,90 em vez de 89,90) e responde "entrada"/"saída" em vez de C/D.
// Controles: falhar (código), demora, vazio, semImagens, recusaImagem, limite (letras que cabem numa resposta).
function claudeSimulado({ documentos }) {
  window.pedidos = []; window.salvos = [];
  const reais = c => (c / 100).toFixed(2).replace(".", ","), invalido = m => { throw { code: "invalid_request", message: m }; };
  const sample = async () => {};
  sample.limits = async () => ({ maxPromptBytes: 262144, ...(window.semImagens ? {} : { images: { maxCount: 5, maxInputBytes: 2e7, mediaTypes: ["image/jpeg", "image/png", "image/webp"] } }) });
  const responder = texto => {
    if (window.escaneado) return { tipo: "extrato", titular: "Loja", inicio: "2026-11-01", fim: "2026-11-30", saldo_inicial: "1.000,00 C", saldo_final: "400,00 C",
      lancamentos: [["01", "100,00"], ["01", "150,00"], ["01", "50,00", "Pode ser retirada."], ["01", "75,00", "", "625,00 C"], ["02", "125,00"], ["02", "100,00", "", "400,00 C"]].map(([d, valor, duvida, saldo_apos], i) => ({ pagina: 1, data: "2026-11-" + d, valor, sentido: "D", historico: "Compra " + i, contraparte: "Loja " + i, conta_codigo: "4.2.09", duvida, saldo_apos })) };
    if (window.longo) {
      const [, de, ate = de] = texto.match(/(?:a página|as páginas) (\d+)(?: a (\d+))?/).map(Number), fim = ate || de;
      if (window.longo.cai >= de && window.longo.cai <= fim) throw { code: "rate_limited", message: "muitas" };
      window.demora = window.longo.lento >= de && window.longo.lento <= fim ? 9000 : 0;
      return { tipo: "extrato", ...(de === 1 ? { titular: "Loja", inicio: "2026-11-01", fim: "2026-11-30", saldo_inicial: "1.000,00 C" } : {}), ...(fim === 25 ? { saldo_final: "675,00 C" } : {}), lancamentos: Array.from({ length: fim - de + 1 }, (_, i) => ({ pagina: de + i, data: `2026-11-${String(de + i).padStart(2, "0")}`, valor: `${de + i},00`, sentido: "D", historico: "Compra " + (de + i), conta_codigo: "4.2.09" })) };
    }
    if (window.fatura) return { tipo: "fatura", titular: "Padaria", conta: "final 7731", saldo_inicial: "3.260,00 D", saldo_final: "40,00 D", lancamentos: [{ pagina: 1, data: "2026-11-04", valor: "3.260,00", sentido: "C", historico: "Pagamento da fatura anterior", conta_codigo: "1.1.02" }, { pagina: 1, data: "2026-11-05", valor: "50,00", sentido: "D", historico: "Combustível", conta_codigo: "4.2.09" }, { pagina: 1, data: "2026-11-06", valor: "10,00", sentido: "C", historico: "Estorno", conta_codigo: "4.2.09" }] };
    if (window.vazio) return { tipo: "recibo", lancamentos: [] };
    if (/não tem texto/.test(texto)) { const l = documentos[2].lancamentos[0]; return { tipo: "recibo", lancamentos: [{ ...l, valor: reais(l.valor), sentido: "saída", conta_codigo: l.conta }] }; }
    const [, de, ate = de] = texto.match(/(?:a página|as páginas) (\d+)(?: a (\d+))?/);
    return {
      tipo: "extrato", titular: "Padaria Trigo Bom Ltda", conta: "12345-6", inicio: "2026-11-01", fim: "2026-11-30", saldo_inicial: de === "1" ? "18.432,77 C" : null, saldo_final: ate === "2" ? "25.413,49 C" : null,
      lancamentos: documentos[0].lancamentos.map((l, i) => ({ ...l, linha: 999, valor: i === 5 ? "98,90" : reais(l.valor), sentido: l.sentido === "C" ? "entrada" : "saída", conta_codigo: l.conta, saldo_apos: l.saldoApos && reais(l.saldoApos) + " C" })).filter(l => l.pagina >= de && l.pagina <= ate),
    };
  };
  sample.json = async (texto, o) => {
    window.pedidos.push({ texto, imagens: o.images?.length });
    if (typeof texto !== "string" || !texto.trim()) invalido("input"); if (new Blob([texto]).size > 262144) throw { code: "prompt_too_large" };
    if (!(o.signal instanceof AbortSignal)) invalido("signal"); if (o.cache !== false) invalido("cache");
    if (o.images) {
      if (window.semImagens) throw { code: "images_unavailable", message: "sem imagens" };
      if (![...o.images].every(b => b instanceof Blob)) invalido("images");
      if (window.recusaImagem || o.images.length > 5 || ![...o.images].every(b => /^image\/(jpeg|png|webp|gif)$/.test(b.type) && b.size && b.size < 2e7)) throw { code: "image_rejected", message: "imagem" };
    }
    if (window.falhar) throw { code: window.falhar, message: "motivo técnico" };
    const inteira = "```json\n" + JSON.stringify(responder(texto)) + "\n```", bruto = inteira.slice(0, window.limite || 1e9);
    o.onText({ text: bruto.slice(0, 400), delta: bruto.slice(0, 400) });
    await new Promise((ok, erro) => { const t = setTimeout(ok, window.demora || 60); o.signal.addEventListener("abort", () => { if (window.surdo) return; clearTimeout(t); erro({ code: "cancelled", message: "" }); }); });
    if (bruto !== inteira) throw { code: "invalid_json", message: "cut short", text: bruto };
    return JSON.parse(bruto.slice(bruto.indexOf("{"), bruto.lastIndexOf("}") + 1));
  };
  const downloads = { save: async f => { window.salvos.push(f.filename); window.ultimo = f.data; return { status: "saved" }; } };
  window.claude = { use: async n => ({ sample, downloads })[n] ?? null };
}

async function abrir({ largura = 1440, altura = 900, tema = "light", claude = true, toque = false, detalhes = false } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: largura, height: altura }, colorScheme: tema, hasTouch: toque });
  const p = await ctx.newPage(); p.erros = [];
  if (detalhes) await p.addInitScript(() => { try { localStorage.getItem("ec.detalhes") ?? localStorage.setItem("ec.detalhes", "true"); } catch { /* sem armazenamento */ } });
  p.on("pageerror", e => p.erros.push(e.message));
  p.on("console", m => { if (["error", "warning"].includes(m.type()) && !/fonts\.g|ERR_|Failed to load resource/.test(m.text())) p.erros.push(m.text()); });
  if (claude) await p.addInitScript(claudeSimulado, preparada);
  await p.goto(base); await pronto(p);
  return p;
}
const pronto = p => p.waitForFunction(() => document.querySelector(".pagina img")?.complete && document.querySelectorAll("[data-doc]").length === 3 && document.querySelector("#filtro-pend"));
const foto = async (p, nome) => { if (capturas) { await p.waitForTimeout(350); await p.screenshot({ path: `${capturas}/${nome}.png` }); } };
const pend = async p => Number(await p.textContent("#filtro-pend b"));
const titulo = p => p.textContent("#resumo h2"), aviso = p => p.textContent("#aviso span"), aberto = p => p.textContent("tr.aberto");
const espera = (p, seletor, trecho) => p.waitForFunction(([s, t]) => document.querySelector(s)?.textContent.includes(t), [seletor, trecho]);
const lido = p => espera(p, "#acaoDoc", "Lido pelo Claude");
const tab = p => p.keyboard.press("Tab");

// PDF mínimo: uma lista de [x, y, texto] por página
function montarPDF(paginas) {
  const objetos = ["<</Type/Catalog/Pages 2 0 R>>", `<</Type/Pages/Kids[${paginas.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}]/Count ${paginas.length}>>`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  paginas.forEach((textos, i) => {
    const corpo = textos.map(([x, y, t]) => `BT /F1 9 Tf 1 0 0 1 ${x} ${y} Tm (${t}) Tj ET`).join("\n");
    objetos.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`, `<</Length ${corpo.length}>>\nstream\n${corpo}\nendstream`);
  });
  let pdf = "%PDF-1.4\n"; const onde = objetos.map((o, i) => { const inicio = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return inicio; }), indice = pdf.length;
  return Buffer.from(pdf + `xref\n0 ${onde.length + 1}\n0000000000 65535 f \n${onde.map(n => String(n).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<</Size ${onde.length + 1}/Root 1 0 R>>\nstartxref\n${indice}\n%%EOF`);
}

const cenarios = {
  async "conferir, desfazer e apagar"() {
    const p = await abrir(); await foto(p, "01-inicio");
    assert.equal(await pend(p), 8); assert.match(await titulo(p), /fecha com o extrato/); assert.equal(await p.locator(".risco").count(), 1);
    await p.click("#b-ok"); assert.equal(await pend(p), 7);
    await p.click("#desfazer"); assert.equal(await pend(p), 8);
    // abrir uma linha do fim da lista deixa os botões à vista
    await p.click("#r-e2-0"); await p.waitForTimeout(50); const [botao, fim] = await p.evaluate(() => [document.querySelector("#b-ok").getBoundingClientRect().bottom, document.querySelector("#rol").getBoundingClientRect().bottom]); assert.ok(botao <= fim, "botões fora da vista");
    await p.click("#r-e0-5"); await p.click("#b-apagar"); assert.match(await titulo(p), /não fecha.*89,90/); await foto(p, "02-nao-fecha");
    await p.click("#aviso button"); assert.match(await titulo(p), /fecha com/);
    return p;
  },
  async "um clique basta depois de digitar"() {
    const p = await abrir({ detalhes: true }); await p.click("#r-e0-13");
    await p.fill("#f-historico", "Vendas de sexta"); await p.click("#b-ok"); assert.match(await p.textContent("#r-e0-13"), /Vendas de sexta.*Conferido/);
    const antes = await pend(p);
    await p.click("#r-e0-10"); await p.fill("#f-valor", "187,4"); await p.click("#b-ok"); assert.equal(await pend(p), antes - 1); assert.match(await titulo(p), /fecha com/);
    await p.click("#r-e0-1"); await p.fill("#f-valor", "3260,5"); await tab(p);
    await p.waitForFunction(() => document.activeElement.id === "f-saida"); await p.waitForFunction(() => document.querySelector("#f-valor").value === "3.260,50" && document.activeElement.id === "f-saida"); assert.match(await p.textContent(".editor"), /não aparece no texto/);
    await p.fill("#f-data", "31/11/2026"); await tab(p); await espera(p, "#aviso", "Data inválida"); await p.waitForFunction(() => document.querySelector("#f-data").value === "03/11/2026");
    return p;
  },
  async "só com o teclado"() {
    const p = await abrir();
    await p.keyboard.press("p"); assert.match(await aberto(p), /Marina/);
    await p.keyboard.press("c"); assert.match(await aberto(p), /Marcos/);
    await p.keyboard.press("ArrowDown"); assert.match(await aberto(p), /crédito/); await p.keyboard.press("ArrowUp");
    await p.click("#f-conta"); await p.keyboard.type("servic"); await foto(p, "03-busca-conta"); await p.keyboard.press("Enter");
    assert.match(await aberto(p), /Serviços de terceiros/); assert.match(await aviso(p), /Marcos A Ribeiro vai para/);
    await p.keyboard.press("Control+Enter"); await espera(p, "tr.aberto", "PDV");
    await p.keyboard.press("Control+z"); assert.match(await p.textContent("#r-e0-12"), /Serviços de terceiros/); assert.doesNotMatch(await p.textContent("#r-e0-12"), /Conferido/);
    await p.keyboard.press("Escape");
    return p;
  },
  async "comprovante casado e separado"() {
    const p = await abrir(); await p.click('[data-doc="e1"]'); assert.match(await titulo(p), /já está no extrato/); await foto(p, "04-cupom");
    await p.click("#r-e1-0"); await p.click("#b-separar"); assert.match(await titulo(p), /fora do extrato/);
    await p.click("#b-juntar"); assert.match(await titulo(p), /já está/);
    await p.click("#b-comprovante"); assert.match(await aberto(p), /CP Com Ltda/);
    return p;
  },
  async "leitura ao vivo pega o erro da IA"() {
    const p = await abrir({ detalhes: true }); p.errosEsperados = true; await p.click("[data-ler]"); await lido(p);
    assert.match(await titulo(p), /não fecha.*9,00/); assert.equal((await p.evaluate(() => window.pedidos[0])).imagens, 2); assert.match(await p.textContent(".equacao"), /39\.091,63/);
    assert.match(await aberto(p), /Tarifa do pacote/, "cai na primeira pendência do documento lido"); assert.match(await p.textContent(".editor"), /não aparece no texto/); await foto(p, "05-ia-errou");
    await p.fill("#f-valor", "89,90"); await tab(p); await espera(p, "#resumo h2", "fecha com");
    await p.evaluate(() => { window.falhar = "rate_limited"; }); await p.click("[data-ler]"); await espera(p, "#acaoDoc", "Muitas leituras seguidas"); assert.match(await titulo(p), /fecha com/);
    // leitura vazia não apaga o que já havia
    await p.evaluate(() => { window.falhar = ""; window.vazio = true; }); await p.click("[data-ler]"); await espera(p, "#acaoDoc", "não encontrou lançamentos"); assert.match(await titulo(p), /fecha com/);
    return p;
  },
  async "resposta cortada vira uma página por vez"() {
    const p = await abrir(); await p.evaluate(() => { window.limite = 5500; }); await p.click("[data-ler]"); await lido(p);
    assert.deepEqual(await p.evaluate(() => window.pedidos.map(x => x.imagens)), [2, 1, 1]); assert.equal(await p.locator('[data-doc="e0"]').count(), 1); assert.match(await p.textContent(".equacao"), /25\.413,49/); assert.match(await titulo(p), /9,00/);
    return p;
  },
  async "leitura pela metade avisa e não apaga a inteira"() {
    const p = await abrir(); p.errosEsperados = true; await p.evaluate(() => { window.limite = 2000; }); await p.click("[data-ler]"); await espera(p, "#acaoDoc", "Código: invalid_json"); assert.match(await titulo(p), /fecha com/); assert.equal(await p.locator("tr.l").count(), 28);
    await p.setInputFiles("#arquivo", EXTRATO); await espera(p, "#acaoDoc", "Faltam lançamentos"); const n = await p.locator("tr.l").count(); assert.ok(n > 2 && n < 26, `${n} aproveitados`); await foto(p, "17-incompleta");
    await p.click("#abreExportar"); assert.match(await p.textContent("#alertas"), /ficou incompleta/); await p.keyboard.press("Escape");
    await p.reload(); await espera(p, "#acaoDoc", "Faltam lançamentos");
    await p.click("[data-completei]"); await p.click("#abreExportar"); assert.doesNotMatch(await p.textContent("#alertas"), /incompleta/); await p.keyboard.press("Escape"); await p.click("#desfazer").catch(() => {});
    await p.setInputFiles("#arquivo", RECIBO); await lido(p); await p.click("[data-doc] >> nth=0"); assert.match(await p.textContent("#acaoDoc"), /Faltam lançamentos/);
    return p;
  },
  async "imagem recusada: PDF lê pelo texto, foto explica"() {
    const p = await abrir(); p.errosEsperados = true; await p.evaluate(() => { window.recusaImagem = true; }); await p.click("[data-ler]"); await lido(p);
    assert.deepEqual(await p.evaluate(() => window.pedidos.map(x => x.imagens ?? 0)), [2, 0]);
    await p.click('[data-doc="e2"]'); await p.click("[data-ler]"); await espera(p, "#acaoDoc", "Código: image_rejected"); assert.match(await titulo(p), /Pago fora/);
    await p.evaluate(() => { window.semImagens = true; }); await p.click("[data-ler]"); await espera(p, "#acaoDoc", "Código: images_unavailable");
    return p;
  },
  async "todo erro mostra o código"() {
    const p = await abrir(); p.errosEsperados = true;
    for (const c of ["not_granted", "upstream_error", "session_expired", "refused", "capability_removed"]) { await p.evaluate(c => { window.falhar = c; }, c); await p.click("[data-ler]"); await espera(p, "#acaoDoc", "Código: " + c); assert.doesNotMatch(await p.textContent("#acaoDoc"), /motivo técnico/); }
    await p.evaluate(() => { window.falhar = "invalid_request"; }); await p.click("[data-ler]"); await espera(p, "#acaoDoc", "invalid_request: motivo técnico"); await foto(p, "18-erro");
    await p.setViewportSize({ width: 390, height: 844 }); await foto(p, "19-erro-celular");
    return p;
  },
  async "sem Claude, a página diz por quê"() {
    const p = await abrir({ claude: false }); await espera(p, "#acaoDoc", "não funciona nesta visualização"); assert.equal(await p.locator("[data-ler]").count(), 0);
    return p;
  },
  async "digitar enquanto outra leitura termina"() {
    const p = await abrir({ detalhes: true }); await p.evaluate(() => { window.demora = 900; });
    await p.click('[data-doc="e2"]'); await p.click("[data-ler]"); await p.click('[data-doc="e0"]'); await p.click("#r-e0-0");
    await p.click("#f-historico"); await p.keyboard.press("End"); await p.keyboard.type(" lote 4417"); await espera(p, "#aviso", "1 lançamento lido");
    assert.match(await p.inputValue("#f-historico"), /lote 4417$/); assert.equal(await p.evaluate(() => document.activeElement.id), "f-historico");
    return p;
  },
  async "envio de vários arquivos, repetido e fila"() {
    const p = await abrir(); await p.evaluate(() => { window.demora = 700; });
    await p.setInputFiles("#arquivo", [EXTRATO, RECIBO, EXTRATO]); await espera(p, "#abas", "na fila");
    assert.equal(await p.locator("[data-doc]").count(), 2); assert.match(await aviso(p), /já está aberto/); await foto(p, "06-fila");
    await lido(p); await p.click("[data-doc] >> nth=1"); await lido(p); assert.match(await titulo(p), /fora do extrato/); assert.equal(await p.textContent("#cliente"), "Padaria Trigo Bom Ltda");
    await p.click("[data-tirar]"); assert.equal(await p.locator("[data-doc]").count(), 1); await p.click("#aviso button"); assert.equal(await p.locator("[data-doc]").count(), 2);
    await p.click("#volta"); await pronto(p); assert.equal(await pend(p), 8);
    return p;
  },
  async "parar uma leitura"() {
    const p = await abrir(); await p.evaluate(() => { window.demora = 9000; });
    await p.click("[data-ler]"); await p.click("[data-parar]"); await p.waitForSelector("[data-ler]"); assert.match(await titulo(p), /fecha com/);
    return p;
  },
  async "PDF de scanner e de 14 páginas"() {
    const p = await abrir({ claude: false });
    for (const f of ["scan-ccitt.pdf", "scan-jpx.pdf"]) {
      await p.setInputFiles("#arquivo", dificeis + f);
      await p.waitForFunction(n => document.querySelector('[data-doc][aria-pressed="true"]')?.title === n && document.querySelector(".pagina img")?.complete, f);
      const tinta = await p.evaluate(async () => {
        const i = document.querySelector(".pagina img"); await i.decode();
        const c = document.createElement("canvas"); c.width = 100; c.height = 140; const x = c.getContext("2d"); x.drawImage(i, 0, 0, 100, 140);
        return x.getImageData(0, 0, 100, 140).data.filter((v, k) => k % 4 === 0 && v < 200).length;
      });
      assert.ok(tinta > 300, `${f} abriu em branco (${tinta})`);
    }
    await p.setInputFiles("#arquivo", dificeis + "14pag.pdf"); await espera(p, "#abas", "14pag.pdf"); assert.equal(await p.locator(".pagina").count(), 14);
    return p;
  },
  async "recarregar não perde o trabalho"() {
    const p = await abrir({ detalhes: true }); await p.click("#b-ok"); await p.reload(); await pronto(p); assert.equal(await pend(p), 7);
    await p.setInputFiles("#arquivo", EXTRATO); await lido(p); await p.reload(); await p.waitForSelector(".pagina img"); assert.equal(await p.locator("tr.l").count(), 26);
    await p.waitForSelector(".pagina img"); assert.match(await p.locator(".pagina img").first().getAttribute("alt"), /extrato-novembro/); if (await p.locator("tr.aberto").count()) await p.keyboard.press("Escape");
    const antes = await pend(p); await p.click("#a-" + await p.locator("tr.l").first().getAttribute("data-id")); await p.fill("#f-valor", "10,00"); await tab(p); await espera(p, "tr.aberto", "10,00");
    assert.ok(await pend(p) <= antes + 2, "editar um valor sem a imagem não pode acusar todos");
    return p;
  },
  async "dados do extrato corrigem o saldo"() {
    const p = await abrir(); await p.click("#abreDados"); await foto(p, "07-dados");
    await p.fill("#d-fim", "abc"); await p.click("#salvaDados"); assert.match(await p.textContent("#erroDados"), /Saldo final inválido/);
    await p.fill("#d-fim", "25.000,00"); await p.click("#salvaDados"); assert.match(await titulo(p), /413,49/);
    await p.click("#abreDados"); await p.fill("#d-ini", ""); await p.fill("#d-fim", ""); await p.click("#salvaDados"); assert.match(await titulo(p), /Sem saldo/);
    return p;
  },
  async "plano próprio e exportação"() {
    const p = await abrir(); await p.click("#abrePlano"); await foto(p, "08-plano");
    await p.fill("#plano", "10;Caixa\n20;Itaim Banco\n30;Despesas gerais\n40;Vendas"); assert.match(await p.textContent("#planoQtd"), /4 contas/); assert.equal(await p.inputValue("#p-banco"), "");
    await p.click("#salvaPlano"); assert.match(await aviso(p), /sem conta/);
    await p.click("#abreExportar"); assert.match(await p.textContent("#alertas"), /conta do banco/); await foto(p, "09-exportar");
    await p.click("[data-plano]"); await p.click("#p-banco"); await p.click("#p-banco-lista li >> nth=1"); await p.click("#salvaPlano");
    await p.click("#abreExportar"); assert.doesNotMatch(await p.textContent("#alertas"), /conta do banco/);
    for (const b of ["xlsx", "csv", "zip"]) { if (!await p.isVisible("#" + b)) await p.click("#abreExportar"); await p.click("#" + b); await p.waitForSelector("#dExportar", { state: "hidden" }); }
    assert.deepEqual(await p.evaluate(() => window.salvos), ["xlsx", "csv", "zip"].map(x => "padaria-trigo-bom-ltda-2026-11." + x));
    return p;
  },
  async "conferir tudo até o fim"() {
    const p = await abrir(); for (let i = 0; i < 12 && await pend(p); i++) await p.keyboard.press("c");
    assert.equal(await pend(p), 0); await p.click("#filtro-pend"); await foto(p, "10-fim"); await p.click("[data-exportar]"); assert.ok(await p.isVisible("#tudoCerto"));
    return p;
  },
  // Os passos do roteiro de demonstração, na ordem. Se um botão mudar de nome, quebra aqui.
  async "demonstração completa, duas vezes seguidas"() {
    const p = await abrir();
    for (let vez = 1; vez <= 2; vez++) {
      assert.equal(await pend(p), 8); assert.equal(await p.isVisible("#volta"), false);
      await p.click("text=Aluguel de novembro"); assert.equal(await p.locator(".risco").count(), 1);
      await p.click("[data-doc] >> text=recibo-forno.jpg"); await p.click("text=Ler ao vivo com a IA"); await lido(p); assert.match(await titulo(p), /Pago fora do extrato/);
      await p.click("[data-doc] >> text=extrato-novembro.pdf"); await p.click("text=Tarifa do pacote de serviços"); await p.click("text=Apagar"); assert.match(await titulo(p), /não fecha: diferença de R\$ 89,90/);
      await p.click("#aviso >> text=Desfazer"); assert.match(await titulo(p), /fecha com o extrato/);
      await p.click("text=Assinatura do sistema de PDV >> nth=0"); assert.match(await p.textContent(".editor"), /cobrança em dobro/);
      await p.click("[data-doc] >> text=cupom-ferragens.jpg"); assert.match(await titulo(p), /já está no extrato/);
      await p.click("text=Pix Marcos A Ribeiro"); await p.click("#f-conta"); await p.keyboard.type("serv"); await p.keyboard.press("Enter"); assert.match(await aviso(p), /próximas leituras/);
      await p.click("text=Por conta"); assert.match(await p.textContent("tfoot"), /39\.091,63/); await p.click("header >> text=Exportar"); await p.click("text=Baixar .xlsx"); await p.waitForSelector("#dExportar", { state: "hidden" });
      if (vez === 1) await foto(p, "16-demonstracao");
      await p.click("text=Recomeçar exemplo"); await espera(p, "#aviso", "Exemplo do começo"); assert.match(await p.textContent("#r-e0-12"), /Retirada de sócios/); assert.equal(await p.evaluate(() => localStorage.getItem("ec.regras")), "{}");
    }
    return p;
  },
  async "recomeçar guarda as regras de outros documentos"() {
    const antes = await abrir(); await antes.evaluate(() => localStorage.setItem("ec.regras", JSON.stringify({ "D|fornecedor real": "4.2.09", "D|marcos a ribeiro": "4.2.07" })));
    const p = await antes.context().newPage(); p.erros = []; p.on("pageerror", e => p.erros.push(e.message)); await p.goto(base); await pronto(p); // outra aba: lembra as regras, não os lançamentos
    assert.match(await p.textContent("#r-e0-12"), /Serviços de terceiros/); await p.click("text=Recomeçar exemplo"); await espera(p, "#aviso", "Exemplo do começo"); assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem("ec.regras"))), { "D|fornecedor real": "4.2.09" });
    await p.click("#aviso >> text=Desfazer"); assert.match(await p.textContent("#r-e0-12"), /Serviços de terceiros/);
    return p;
  },
  async "sem lugar para guardar a imagem, os lançamentos continuam"() {
    const p = await abrir({ detalhes: true }); await p.addInitScript(() => { Object.defineProperty(window, "indexedDB", { get() { throw new DOMException("negado", "SecurityError"); } }); });
    await p.reload(); await pronto(p); await p.setInputFiles("#arquivo", EXTRATO); await lido(p); await p.reload(); await espera(p, "#papel", "não ficou guardada"); assert.equal(await p.locator("tr.l").count(), 26);
    // sem a imagem, editar um valor não pode acusar todos os outros
    if (await p.locator("tr.aberto").count()) await p.click("tr.aberto .abre");
    const antes = await pend(p); await p.click("tr.l .abre >> nth=0"); await p.fill("#f-valor", "10,00"); await tab(p); await espera(p, "tr.aberto", "10,00"); assert.ok(await pend(p) <= antes + 2);
    return p;
  },
  async "imagem guardada fica cifrada e só a própria aba abre"() {
    const p = await abrir(); await p.setInputFiles("#arquivo", RECIBO); await lido(p);
    await p.waitForFunction(async () => (await indexedDB.databases()).length); await p.waitForTimeout(300);
    const [qtd, jpeg] = await p.evaluate(() => new Promise(ok => { const r = indexedDB.open("extrato-conferido"); r.onsuccess = () => { const g = r.result.transaction("paginas").objectStore("paginas").getAll(); g.onsuccess = () => { const b = new Uint8Array(g.result[0].partes[0].imagem.dados); ok([g.result.length, b[0] === 0xff && b[1] === 0xd8]); }; }; }));
    assert.equal(qtd, 1); assert.equal(jpeg, false, "imagem legível no disco");
// outra aba com os mesmos lançamentos, mas sem a chave
    const sessao = await p.evaluate(() => sessionStorage.getItem("ec.sessao")), q = await p.context().newPage(); await q.goto(base + "estilo.css"); // mesma origem, sem a página rodando para regravar a sessão
    await q.evaluate(x => { sessionStorage.setItem("ec.sessao", x); }, sessao); await q.goto(base); await espera(q, "#papel", "não ficou guardada");
    return p;
  },
  async "girar a foto muda a tela e o que a IA recebe"() {
    const p = await abrir(); assert.equal(await p.isVisible("#girar"), false); await p.click('[data-doc="e2"]'); const forma = () => p.evaluate(() => { const i = document.querySelector(".pagina img"); return i.naturalWidth > i.naturalHeight; });
    assert.equal(await forma(), true); await p.click("#girar"); await p.waitForFunction(() => { const i = document.querySelector(".pagina img"); return i.complete && i.naturalWidth && i.naturalWidth < i.naturalHeight; }); await foto(p, "20-girada");
    await p.waitForTimeout(300); await p.reload(); await pronto(p); await p.click('[data-doc="e2"]'); await p.waitForFunction(() => { const i = document.querySelector(".pagina img"); return i?.complete && i.naturalWidth && i.naturalWidth < i.naturalHeight; });
    await p.click("[data-ler]"); await lido(p); return p;
  },
  async "colar um print abre como documento"() {
    const p = await abrir(), b64 = fs.readFileSync(RECIBO).toString("base64");
    await p.evaluate(async b => { const f = new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], "image.jpg", { type: "image/jpeg" }), dt = new DataTransfer(); dt.items.add(f); document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, b64);
    await lido(p); assert.match(await p.textContent("#abas"), /imagem colada/); return p;
  },
  async "visão por conta bate com a planilha e filtra a lista"() {
    const p = await abrir(); await p.click("#filtro-contas"); await foto(p, "21-por-conta");
    assert.match(await p.textContent("tfoot"), /39\.091,63.*32\.460,91/); assert.equal(await p.locator("#g-e0").count(), 0);
    await p.click("tr.l >> text=Manutenção e reparos"); assert.equal(await p.locator("tr.l").count(), 2, "cupom casado não conta de novo"); assert.match(await p.textContent("#tiraConta"), /Manutenção/); await foto(p, "22-conta-filtrada");
    await p.click("#tiraConta"); assert.equal(await p.locator("tr.l").count(), 28);
    await p.click("#filtro-contas"); await p.keyboard.press("ArrowDown"); await p.click("#proxima"); assert.match(await aberto(p), /CP Com/);
    return p;
  },
  async "lista separa os documentos"() {
    const p = await abrir(); assert.equal(await p.locator("tr.grupo").count(), 3); await p.click('[data-doc="e2"]'); await p.waitForTimeout(100);
    const [grupo, rol] = await p.evaluate(() => [document.querySelector("#g-e2").getBoundingClientRect(), document.querySelector("#rol").getBoundingClientRect()].map(r => [r.top, r.bottom])); assert.ok(grupo[0] >= rol[0] && grupo[1] <= rol[1], "título do documento à vista");
    return p;
  },
  async "monta o formato do sistema contábil"() {
    const p = await abrir(); await p.click("#abreExportar"); await p.click("#mudaFormato"); assert.match(await p.textContent("#fo-previa"), /^\ufeff?Data;Conta débito/); await foto(p, "23-formato");
    await p.click('[aria-label="Tirar Situação"]'); await p.click('[aria-label="Tirar Comprovante"]'); await p.click('[aria-label="Subir Valor"]'); assert.equal(await p.evaluate(() => document.activeElement.id), "fo-sobe-2");
    await p.selectOption("#fo-nova", "fixo"); await p.keyboard.type("LOTE1"); assert.match(await p.textContent("#fo-previa"), /LOTE1$/);
    await p.selectOption("#fo-separador", "|"); await p.selectOption("#fo-data", "ddmmaaaa"); await p.selectOption("#fo-letras", "ansi"); await p.selectOption("#fo-extensao", "txt"); await p.uncheck("#fo-cabecalho");
    await p.selectOption("#fo-codigo", "reduzido"); assert.match(await p.textContent("#fo-falta"), /Sem código reduzido/); await p.selectOption("#fo-codigo", "numeros"); assert.equal(await p.textContent("#fo-falta"), "");
    assert.equal((await p.textContent("#fo-previa")).split("\n")[0].trim(), "03112026|1102|2.318,40|3101|Vendas no cartão de débito|LOTE1"); await p.click("#fo-salva"); await p.waitForSelector("#dExportar[open]");
    assert.match(await p.textContent("#formatoAtual"), /Formato próprio: Data, Conta débito, Valor/); await p.click("text=Baixar .txt"); await p.waitForSelector("#dExportar", { state: "hidden" });
    const [nome, texto] = await p.evaluate(() => [window.salvos.at(-1), new TextDecoder("windows-1252").decode(window.ultimo)]); assert.match(nome, /\.txt$/); assert.match(texto, /^03112026\|1102\|2\.318,40\|3101\|Vendas no cartão de débito\|LOTE1\r\n/);
    await p.reload(); await pronto(p); await p.click("#abreExportar"); await p.click("#mudaFormato"); assert.match(await p.textContent("#fo-previa"), /LOTE1/); await p.click("#fo-padrao"); await p.click("#fo-salva"); await p.waitForSelector("#dExportar[open]"); assert.equal(await p.textContent("#csv"), "Baixar .csv");
    await p.click("#mudaFormato"); await p.setViewportSize({ width: 340, height: 640 }); await foto(p, "24-formato-celular");
    assert.ok(await p.evaluate(() => { const d = document.querySelector("#dFormato"); return d.scrollWidth <= d.clientWidth + 1; }), "janela rola de lado"); await p.keyboard.press("Escape"); await p.waitForSelector("#dExportar[open]");
    return p;
  },
  async "conta as correções feitas na leitura da IA"() {
    const p = await abrir({ detalhes: true }); await p.click("#abreExportar"); assert.equal(await p.isVisible("#correcoes"), false, "exemplo pronto não é medição"); await p.keyboard.press("Escape");
    await p.click("[data-ler]"); await lido(p); await p.click("#abreExportar"); assert.match(await p.textContent("#correcoes"), /leu 26 lançamentos\. Nenhuma correção até agora/); await p.keyboard.press("Escape");
    await p.fill("#f-valor", "89,90"); await tab(p); await espera(p, "#resumo h2", "fecha com"); await p.reload(); await pronto(p); await p.click("#abreExportar"); assert.match(await p.textContent("#correcoes"), /25 ficaram sem mudança\. Correções: 1 valor\. Ainda há pendentes/); await foto(p, "25-correcoes");
    return p;
  },
  async "orientação aparece na primeira visita e volta quando chamada"() {
    const p = await abrir({ largura: 1366, altura: 768 }); assert.ok(await p.isVisible("#guia")); await foto(p, "26-notebook");
    const [cabeca, motivo, ok, fim] = await p.evaluate(() => [document.querySelector("#rol thead").getBoundingClientRect().bottom, document.querySelector(".editor ul").getBoundingClientRect().top, document.querySelector("#b-ok").getBoundingClientRect().bottom, document.querySelector("#rol").getBoundingClientRect().bottom]); assert.ok(motivo >= cabeca && ok <= fim, `motivo e botão à vista num notebook: ${[cabeca, motivo, ok, fim]}`);
    await p.click("#r-e0-20"); await p.click("#guiaPendentes"); assert.match(await aberto(p), /CP Com/, "leva à primeira pendência");
    await p.click("#fechaGuia"); assert.equal(await p.isVisible("#guia"), false); await p.reload(); await pronto(p); assert.equal(await p.isVisible("#guia"), false);
    await p.click("#abreGuia"); assert.ok(await p.isVisible("#guia"));
    return p;
  },
  async "sem alerta não é contado como conferido"() {
    const p = await abrir(); const frase = () => p.textContent(".avanco p"); assert.equal(await frase(), "8 pendentes, 20 sem alerta");
    await p.click("#b-ok"); assert.equal(await frase(), "7 pendentes, 1 conferido, 20 sem alerta"); await p.click("#r-e0-0"); await p.click("#b-ok"); assert.equal(await frase(), "7 pendentes, 2 conferidos, 19 sem alerta");
    await p.click("#abreExportar"); assert.match(await p.textContent("#semAlerta"), /19 lançamentos sem alerta não foram revisados por ninguém/); await foto(p, "27-sem-alerta");
    return p;
  },
  async "celular começa pela lista e abre o documento com o lançamento"() {
    const p = await abrir({ largura: 390, altura: 844, toque: true }); assert.equal(await p.isVisible("#papel"), false); await foto(p, "28-celular-lista");
    const topo = await p.evaluate(() => document.querySelector("tr.l").getBoundingClientRect().top); assert.ok(topo < 720, `lista começa em ${topo}`); await p.click("#fechaGuia"); const sem = await p.evaluate(() => document.querySelector("tr.l").getBoundingClientRect().top); assert.ok(sem < 570, `sem a orientação, lista começa em ${sem}`);
    const caixa = await p.evaluate(() => { const [a, b] = ["#esconder", ".doc [data-ler]"].map(s => document.querySelector(s).getBoundingClientRect()); return [Math.abs(a.top + a.height / 2 - b.top - b.height / 2), a.right]; }); assert.ok(caixa[0] < 2 && caixa[1] <= 376, `botões ${caixa}`);
    await p.click("#proxima"); assert.ok(await p.isVisible("#papel")); assert.equal(await p.locator(".risco").count(), 1); await p.click("tr.aberto"); assert.equal(await p.locator("tr.aberto").count(), 0); assert.equal(await p.isVisible("#papel"), false);
    await p.click("#esconder"); assert.ok(await p.isVisible("#papel")); await p.click("#esconder"); await p.click("#proxima"); assert.equal(await p.isVisible("#papel"), false, "respeita quem escondeu");
    return p;
  },
  async "divide um lançamento em contas"() {
    const p = await abrir(); await p.click("#r-e0-7"); assert.match(await aberto(p), /Aluguel/); await p.click("#b-dividir"); assert.equal(await p.evaluate(() => document.activeElement.id), "f-parte-0"); assert.equal(await pend(p), 9);
    await p.keyboard.type("juros"); await p.keyboard.press("Enter"); await p.waitForFunction(() => document.activeElement.id === "f-vparte-0"); await p.keyboard.type("80"); await tab(p); await espera(p, "#resto", "4.120,00 em Aluguel"); assert.equal(await pend(p), 8);
    assert.match(await aberto(p), /Aluguel e mais 1 conta/); assert.match(await titulo(p), /fecha com/); await p.waitForTimeout(50); await foto(p, "29-dividido");
    await p.click("#b-parte"); await p.click("#b-ok"); assert.match(await aviso(p), /divisão incompleta/); assert.equal(await p.evaluate(() => document.activeElement.id), "f-parte-1"); await p.click("#b-tira-1"); assert.equal(await p.evaluate(() => document.activeElement.id), "b-parte");
    await p.fill("#f-vparte-0", "5000"); await tab(p); await espera(p, ".editor ul", "Tem que sobrar"); await p.click("#desfazer"); await p.click("#b-ok"); assert.match(await p.textContent("#r-e0-7"), /Conferido/);
    await p.click("#filtro-contas"); await p.click('tr[data-conta="4.3.02"]'); assert.match(await p.textContent("#rol"), /80,00 nesta conta/); await foto(p, "30-parte-na-conta");
    await p.reload(); await pronto(p); await p.click("#r-e0-7"); assert.equal(await p.inputValue("#f-vparte-0"), "80,00"); await p.setViewportSize({ width: 340, height: 740 }); await p.locator(".divisao").scrollIntoViewIfNeeded(); await foto(p, "31-dividido-celular");
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "rola de lado"); await p.click("#b-tira-0"); assert.ok(await p.isVisible("#b-dividir")); assert.equal(await p.isVisible(".divisao"), false);
    return p;
  },
  async "taxa de cartão em porcentagem, repetida nas vendas iguais"() {
    const p = await abrir({ detalhes: true }); await p.click("#r-e0-0"); await p.click("#b-dividir"); assert.ok(await p.isChecked("#f-contra-0"), "em entrada já vem como desconto"); await p.keyboard.type("tarifas"); await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.activeElement.id === "f-vparte-0"); await p.keyboard.type("3,4%"); await tab(p); await espera(p, "#resto", "Valor cheio de 2.400,00 em Receita de vendas"); assert.equal(await p.inputValue("#f-vparte-0"), "81,60"); assert.match(await titulo(p), /fecha com/); await p.waitForTimeout(50); await foto(p, "36-taxa");
    const frase = await p.textContent("#b-repetir"), n = Number(frase.match(/\d+/)[0]); assert.equal(n, 2, "só as outras vendas no débito: no crédito a taxa é outra"); await p.click("#b-repetir"); assert.match(await aviso(p), new RegExp(`repetida em ${n} lançamento`)); assert.equal(await p.locator("#b-repetir").count(), 0); assert.equal(await p.locator("td.col-c", { hasText: "e mais 1 conta" }).count(), n + 1); assert.equal(await p.locator("tr.l", { hasText: "cartão de crédito" }).filter({ hasText: "e mais 1 conta" }).count(), 0); assert.equal(await pend(p), 8);
    await p.fill("#f-valor", "4636,80"); await tab(p); await espera(p, "#resto", "4.800,00"); await p.click("#desfazer"); await espera(p, "#resto", "2.400,00");
    await p.click("#f-contra-0"); await espera(p, "#resto", "e o resto em"); assert.equal(await p.inputValue("#f-vparte-0"), "78,83"); await p.click("#f-contra-0"); await espera(p, "#resto", "2.400,00");
    await p.fill("#f-vparte-0", "300%"); await tab(p); await espera(p, "#aviso", "Valor inválido"); await espera(p, "#resto", "2.400,00"); await p.click("#desfazer"); await p.click("#desfazer"); await p.click("#desfazer"); assert.equal(await p.locator("td.col-c", { hasText: "e mais 1 conta" }).count(), 1, "desfaz a repetição de uma vez");
    await p.setViewportSize({ width: 340, height: 740 }); await p.locator(".divisao").scrollIntoViewIfNeeded(); await foto(p, "37-taxa-celular"); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "rola de lado");
    return p;
  },
  async "liga um comprovante à mão"() {
    const p = await abrir(); await p.click('[data-doc="e2"]'); assert.match(await titulo(p), /fora do extrato/); await p.click("#r-e2-0"); await p.click("#b-ligar"); assert.match(await p.textContent("#li-qual"), /recibo-forno\.jpg, de 14\/11\/2026, R\$ 350,00/); await foto(p, "32-ligar");
    await p.fill("#li-busca", "marcos"); assert.equal(await p.locator("[data-par]").count(), 1); assert.match(await p.textContent("#li-lista"), /Diferença de R\$ 2\.650,00/); await p.click("[data-par]"); assert.match(await titulo(p), /já está no extrato/); assert.match(await p.textContent("#resumo"), /Você ligou/);
    assert.match(await p.textContent(".editor"), /O comprovante é de R\$ 350,00 e o pagamento é de R\$ 3\.000,00/); await foto(p, "33-ligado"); assert.ok(await p.evaluate(() => document.querySelector("#b-ok").getBoundingClientRect().bottom <= document.querySelector("#rol").getBoundingClientRect().bottom), "botões à vista depois de ligar"); await p.click("#b-comprovante"); assert.match(await aberto(p), /Marcos/); assert.match(await p.textContent(".editor"), /recibo-forno\.jpg/);
    await p.reload(); await pronto(p); await p.click("#b-comprovante"); await p.click("#b-separar"); assert.match(await titulo(p), /fora do extrato/); await p.click("#aviso button"); assert.match(await titulo(p), /já está/);
    return p;
  },
  async "confere de uma vez os que não têm alerta"() {
    const p = await abrir(); const frase = () => p.textContent(".avanco p"); await p.click("#abreExportar"); await p.click("#semAlerta button"); assert.equal(await p.locator("tr.l").count(), 20); assert.match(await p.textContent("#tiraConta"), /Sem alerta/); await foto(p, "34-sem-alerta");
    await p.keyboard.press("ArrowDown"); await p.keyboard.press("c"); assert.equal(await p.locator("tr.l").count(), 19); assert.equal(await p.locator("tr.aberto").count(), 1, "segue para o próximo sem alerta");
    await p.fill("#busca", "vendas"); const n = await p.locator("tr.l").count(); assert.ok(n > 1 && n < 19); await p.click("#b-todos"); assert.match(await frase(), new RegExp(`8 pendentes, ${n + 1} conferidos`)); await p.click("#aviso button"); assert.match(await frase(), /8 pendentes, 1 conferido, 19/);
    await p.fill("#busca", ""); await p.locator("#b-todos").scrollIntoViewIfNeeded(); await foto(p, "35-marcar-todos"); await p.click("#b-todos"); assert.equal(await frase(), "8 pendentes, 20 conferidos"); await p.keyboard.press("Escape");
    await p.click("#filtro-todos"); assert.equal(await p.locator("#b-todos").count(), 0); assert.equal(await pend(p), 8, "pendente nunca entra");
    return p;
  },
  async "sessão estragada não deixa a página em branco"() {
    const p = await abrir({ detalhes: true }); const casos = [{ docs: [null, 5], lancs: [null, "x"] }, { docs: [{ id: "a", nome: "a.pdf", tipo: "extrato" }], lancs: [{ id: "1", doc: "a", valor: 1e99, data: 7, divisao: "abc" }, { id: "1", doc: "a" }], sel: "1" }];
    for (const [i, caso] of casos.entries()) { await p.goto(base + "estilo.css"); await p.evaluate(x => sessionStorage.setItem("ec.sessao", x), JSON.stringify(caso)); await p.goto(base); await p.waitForSelector("tr.l"); assert.equal(await p.locator("tr.l").count(), i ? 1 : 28); }
    assert.match(await aberto(p), /Sem histórico/); assert.match(await p.textContent(".editor"), /Não foi possível ler o valor/); await p.fill("#f-valor", "3%"); await tab(p); await espera(p, "#aviso", "Valor inválido"); await p.waitForFunction(() => document.querySelector("#f-valor").value === "");
    return p;
  },
  async "arquivo com nome trocado abre pelo conteúdo, e o que não serve explica"() {
    const p = await abrir(), manda = (name, mimeType, buffer) => p.setInputFiles("#arquivo", { name, mimeType, buffer });
    await manda("recibo.pdf", "application/pdf", fs.readFileSync(RECIBO)); await espera(p, "#abas", "recibo.pdf"); await lido(p); assert.equal(await p.locator(".pagina.foto, .pagina").count(), 1);
    await manda("extrato.jpg", "image/jpeg", fs.readFileSync(EXTRATO)); await espera(p, "#abas", "extrato.jpg"); await lido(p); assert.equal(await p.locator(".pagina").count(), 2);
    for (const [nome, tipo, bytes, frase] of [["iphone.heic", "", "ftypheic", "iphone.heic não serve. Use PDF"], ["vazio.pdf", "application/pdf", "", "corrompido"], ["nota.txt", "text/plain", "oi", "não serve"]]) { await manda(nome, tipo, Buffer.from(bytes)); await espera(p, "#aviso", frase); }
    assert.equal(await p.locator("[data-doc]").count(), 2);
    const grande = await p.evaluate(async () => { const c = document.createElement("canvas"); c.width = 6000; c.height = 3000; c.getContext("2d").fillRect(0, 0, 9, 9); const b = await new Promise(r => c.toBlob(r, "image/jpeg")); const { abrirArquivo } = await import("./leitura/arquivo.js"); const { paginas: [g] } = await abrirArquivo(b, "x.jpg"); return [g.w, g.h, g.blob.type]; }); assert.deepEqual(grande, [4000, 2000, "image/jpeg"]);
    return p;
  },
  async "colunas de débito e crédito continuam separadas no texto"() {
    const p = await abrir(), bytes = montarPDF([[[40, 700, "01"], [75, 700, "Saque"], [380, 700, "100,00"], [520, 700, "900,00"], [40, 680, "02"], [75, 680, "Saque"], [450, 680, "100,00"], [520, 680, "900,00"]]]);
    const t = await p.evaluate(async b => { const { abrirArquivo } = await import("./leitura/arquivo.js"); return (await abrirArquivo(new Blob([new Uint8Array(b)]), "x.pdf")).paginas[0].linhas.map(l => l.texto); }, [...bytes]);
    assert.equal(t.length, 2); const [debito, credito] = t.map(x => x.indexOf("100,00")); assert.ok(credito - debito > 8, t.join("|")); assert.deepEqual(t.map(x => x.split(/\s{3,}/).length), [4, 4]);
    return p;
  },
  async "PDF com senha pede a senha e não a guarda"() {
    const p = await abrir({ claude: false }), arquivo = dificeis + "senha.pdf", abas = () => p.locator("[data-doc]").count();
    await p.setInputFiles("#arquivo", arquivo); await p.waitForSelector("#dSenha[open]"); assert.equal(await p.textContent("#senhaDe"), "senha.pdf"); assert.equal(await p.evaluate(() => document.activeElement.id), "senha"); await foto(p, "45-senha");
    await p.keyboard.press("Enter"); assert.match(await p.textContent("#erroSenha"), /Digite a senha/);
    await p.fill("#senha", "errada"); await p.keyboard.press("Enter"); await espera(p, "#erroSenha", "Senha errada"); assert.equal(await p.inputValue("#senha"), "");
    await p.keyboard.press("Escape"); await espera(p, "#aviso span", "precisa da senha"); assert.equal(await abas(), 3);
    await p.setInputFiles("#arquivo", []); await p.setInputFiles("#arquivo", arquivo); await p.waitForSelector("#dSenha[open]"); await p.fill("#senha", "1234"); await p.click("#fSenha [type=submit]"); await espera(p, "#abas", "senha.pdf"); assert.equal(await p.locator(".pagina").count(), 2);
    assert.equal(await p.evaluate(() => document.querySelector("#senha").value + JSON.stringify([{ ...localStorage }, { ...sessionStorage }]).match(/"1234"|:1234\b/)), "null");
    return p;
  },
  async "clicar no documento abre o lançamento, e o papel mostra o estado"() {
    const p = await abrir(), n = c => p.locator(".traco" + c).count(); await p.click("#fechaGuia");
    assert.deepEqual([await n(""), await n(".falta"), await n(".feito")], [26, 6, 0]);
    const topo = () => p.evaluate(() => document.querySelector("#papel").scrollTop); await p.evaluate(() => { document.querySelector("#papel").style.scrollBehavior = "auto"; });
    await p.locator('.traco[data-lanc="e0-7"]').scrollIntoViewIfNeeded(); await p.waitForTimeout(300); const antes = await topo();
    await p.click('.traco[data-lanc="e0-7"]'); assert.match(await aberto(p), /Aluguel/); assert.equal(await topo(), antes, "o papel não foge do cursor"); assert.equal(await p.locator('.traco.aberta').getAttribute("data-lanc"), "e0-7");
    await p.click("#b-ok"); assert.deepEqual([await n(".falta"), await n(".feito")], [6, 1]); await foto(p, "48-papel"); await p.click("#desfazer"); assert.equal(await n(".feito"), 0);
    await p.click('[data-doc="e1"]'); assert.equal(await n(""), 0, "foto não tem linhas");
    return p;
  },
  async "no celular, o lançamento aberto cabe com o botão Está certo"() {
    const p = await abrir({ largura: 390, altura: 844 }); await p.click("#r-e0-7"); await p.waitForTimeout(400);
    const [papel, linha, fim] = await p.evaluate(() => [document.querySelector("#doc").getBoundingClientRect().bottom, document.querySelector("tr.aberto").getBoundingClientRect().top, document.querySelector("#b-ok").getBoundingClientRect().bottom]);
    assert.ok(linha >= papel - 1 && fim <= 844, `papel até ${papel}, linha em ${linha}, botão até ${fim}`); await foto(p, "50-celular-aberto");
    return p;
  },
  async "celular: toda pendência mostra o Está certo sem rolar, e o aviso não o cobre"() {
    const p = await abrir({ largura: 390, altura: 664 }); await p.click("#proxima");
    await p.click("#f-conta"); await p.keyboard.type("serv"); await p.keyboard.press("Enter"); await p.waitForTimeout(300); await foto(p, "51-celular-aviso");
    for (let i = 0; i < 8; i++) {
      await p.waitForTimeout(250);
      const [cobre, baixo] = await p.evaluate(() => { const r = document.querySelector("#b-ok").getBoundingClientRect(); return [document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.id, r.bottom]; });
      assert.equal(cobre, "b-ok", `pendência ${i + 1}, botão até ${baixo}`); if (i === 4) await foto(p, "52-celular-pendencia"); await p.click("#b-ok");
    }
    assert.match(await titulo(p), /fecha com o extrato/, "no fim, volta ao extrato"); await p.waitForTimeout(300); await foto(p, "53-celular-fim");
    return p;
  },
  async "em qualquer tamanho, o lançamento aberto mostra nome, motivo e botão"() {
    for (const [largura, altura] of [[1920, 1080], [1366, 768], [1100, 700], [1024, 640], [820, 1100], [720, 820], [390, 844], [360, 640]]) {
      const p = await abrir({ largura, altura }); if (largura <= 560) await p.click("#proxima"); await p.waitForTimeout(500);
      const fora = await p.evaluate(() => { const topo = Math.max(document.querySelector("#doc").getBoundingClientRect().bottom < innerHeight - 50 ? document.querySelector("#doc").getBoundingClientRect().bottom : 0, 0); return ["tr.aberto", ".editor ul", "#f-conta", "#b-ok"].filter(s => { const r = document.querySelector(s).getBoundingClientRect(), no = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top < topo - 1 || r.bottom > innerHeight + 1 || !document.querySelector(s).contains(no) && !no?.contains(document.querySelector(s)); }); });
      assert.deepEqual(fora, [], `${largura} x ${altura}`); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await foto(p, `55-${largura}`); if (largura !== 360) await p.context().close(); else return p;
    }
  },
  async "data, valor e histórico só abrem quando é preciso"() {
    const p = await abrir(); assert.equal(await p.locator("#f-valor").count(), 0); await p.click("#b-detalhes"); assert.equal(await p.evaluate(() => document.activeElement.id), "f-historico");
    await p.click("#b-ok"); assert.ok(await p.isVisible("#f-valor"), "quem abriu continua com eles"); await p.click("#b-detalhes"); assert.equal(await p.locator("#f-valor").count(), 0); assert.equal(await p.evaluate(() => document.activeElement.id), "b-detalhes");
    await p.click("#b-novo"); assert.equal(await p.evaluate(() => document.activeElement.id), "f-valor", "lançamento novo já abre com os campos"); assert.equal(await p.locator("#b-detalhes").count(), 0);
    return p;
  },
  async "com os campos abertos, o Está certo continua à vista"() {
    for (const altura of [768, 640]) { const p = await abrir({ detalhes: true, largura: 1366, altura }); await p.waitForTimeout(500);
      assert.equal(await p.evaluate(() => { const r = document.querySelector("#b-ok").getBoundingClientRect(); return document.elementFromPoint(r.left + 9, r.bottom - 3)?.id; }), "b-ok", `altura ${altura}`); await foto(p, "56-campos-" + altura); if (altura === 640) return p; await p.context().close(); }
  },
  async "corrigir o alerta não fecha os campos de quem está digitando"() {
    const p = await abrir(), id = await p.evaluate(() => document.querySelector("tr.aberto [id^=r-]")?.id || document.querySelector("tr.aberto").id); await p.click("#b-detalhes"); await p.fill("#f-data", "12/10/2026"); await p.keyboard.press("Tab"); await espera(p, ".editor ul", "Fora do período");
    await p.click("#r-e1-0"); await p.click("#b-detalhes"); assert.equal(await p.locator("#f-data").count(), 0);
    await p.click("#" + id); assert.ok(await p.isVisible("#f-data"), "alerta de data abre os campos");
    await p.fill("#f-data", "12/11/2026"); await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement.id), "f-valor"); return p;
  },
  async "o Desfazer do aviso só desfaz o que o aviso diz"() {
    const p = await abrir(); await p.click("#f-conta"); await p.keyboard.type("serv"); await p.keyboard.press("Enter"); assert.ok(await p.isVisible("#aviso"));
    await p.click("#b-ok"); assert.equal(await p.isVisible("#aviso"), false, "a ação seguinte aposenta o aviso");
    return p;
  },
  async "o trecho do documento aparece junto dos campos"() {
    const p = await abrir({ largura: 1366, altura: 768 }); assert.match(await p.getAttribute(".recorte", "aria-label"), /COMPRA CARTAO 4412.*187,40/);
    const r = await p.evaluate(() => { const c = document.querySelector(".recorte").getBoundingClientRect(); return [c.width, c.height]; }); assert.ok(r[0] > 600 && r[1] > 18 && r[1] < 60, r.join());
    await p.click("#r-e2-0"); assert.equal(await p.locator(".recorte").count(), 0, "foto não tem linha"); return p;
  },
  async "sem alerta leva à revisão, e a ajuda sai sozinha"() {
    const p = await abrir(); assert.ok(await p.isVisible("#guia")); await p.click("#b-ok"); assert.equal(await p.isVisible("#guia"), false);
    await p.click("#resumo [data-livres]"); assert.equal(await p.locator("tr.l").count(), 20); return p;
  },
  async "um botão forte por vez, e Exportar só no fim"() {
    const p = await abrir({ detalhes: true }), fortes = () => p.evaluate(() => [...document.querySelectorAll("header .forte, .lista .forte")].map(b => b.id).join());
    assert.equal(await fortes(), "b-ok"); await p.click("tr.aberto"); assert.equal(await fortes(), "proxima");
    for (let i = 0; i < 8; i++) { await p.click("#proxima"); await p.click("#b-ok"); }
    assert.equal(await pend(p), 0); assert.equal(await fortes(), "abreExportar"); await foto(p, "54-fim"); assert.ok(await p.evaluate(() => document.querySelector(".equacao").offsetHeight) < 60, "a conta do saldo fica numa linha");
    await p.click("#r-e0-7"); await p.fill("#f-valor", "4.300,00"); await tab(p); await espera(p, "#resumo h2", "não fecha"); assert.doesNotMatch(await fortes(), /abreExportar/);
    return p;
  },
  async "extrato escaneado confere o dia de uma vez"() {
    const p = await abrir(); await p.evaluate(() => { window.escaneado = true; }); await p.setInputFiles("#arquivo", dificeis + "scan-ccitt.pdf"); await lido(p); assert.equal(await pend(p), 6);
    assert.equal(await p.textContent("#b-dia"), "Os 3 de 01/11 estão certos"); await foto(p, "49-dia"); await p.click("#b-dia");
    assert.match(await aviso(p), /3 lançamentos de 01\/11 conferidos/); assert.equal(await pend(p), 3); assert.match(await aberto(p), /Compra 4/);
    await p.click("tr.l >> nth=2"); assert.match(await p.textContent(".editor"), /Pode ser retirada/, "quem tem dúvida de conta continua pendente"); assert.equal(await p.locator("#b-dia").count(), 0);
    await p.click("#desfazer"); assert.equal(await pend(p), 6);
    return p;
  },
  async "parar vale mesmo se o Claude não obedecer"() {
    const p = await abrir(); await p.evaluate(() => { window.surdo = true; window.demora = 1500; }); await p.setInputFiles("#arquivo", EXTRATO); await p.waitForSelector("[data-parar]"); assert.equal(await p.isVisible("#abreDados"), false); assert.equal(await p.locator(".espera").count(), 1);
    await p.click("[data-parar]"); await p.waitForSelector("[data-ler]", { timeout: 1000 }); await p.waitForTimeout(2000); assert.equal(await p.locator("tr.l").count(), 0); assert.equal(await p.locator("#andamento").count(), 0);
    await p.evaluate(() => { window.surdo = false; window.demora = 0; }); await p.click("[data-ler]"); await lido(p); assert.ok(await p.locator("tr.l").count() > 20);
    return p;
  },
  async "extrato longo que cai no meio continua de onde parou"() {
    const p = await abrir({ detalhes: true }); p.errosEsperados = true; const buffer = montarPDF(Array.from({ length: 25 }, (_, i) => [[40, 700, `Lancamento da pagina ${i + 1}`], [480, 700, `${i + 1},00`]]));
    const linhas = () => p.locator("tr.l").count(), pedidos = () => p.evaluate(() => window.pedidos.map(x => x.texto.match(/(?:a página|as páginas) (\d+)/)[1]).join());
    await p.evaluate(() => { window.longo = { cai: 10 }; }); await p.setInputFiles("#arquivo", { name: "longo.pdf", mimeType: "application/pdf", buffer }); await espera(p, "#acaoDoc", "Continuar da página 10");
    assert.equal(await linhas(), 9); assert.equal(await pedidos(), "1,4,7,10"); assert.match(await titulo(p), /incompleta/); assert.match(await p.textContent("#abas"), /incompleto/); assert.equal(await p.locator("#abreExportar.forte").count(), 0, "incompleto não está pronto para exportar"); await foto(p, "46-continuar"); await p.setViewportSize({ width: 390, height: 844 }); await foto(p, "47-continuar-celular"); await p.setViewportSize({ width: 1440, height: 900 });
    await p.click("#a-" + await p.evaluate(async () => (await import("./tela/estado.js")).E.lancs[4].id)); await p.fill("#f-historico", "Corrigido por mim"); await tab(p); await espera(p, "tbody", "Corrigido por mim");
    await p.reload(); await espera(p, "#acaoDoc", "Continuar da página 10"); await p.evaluate(() => { window.longo = { cai: 16 }; }); await p.click("[data-continuar]"); await espera(p, "#acaoDoc", "Continuar da página 16"); assert.equal(await linhas(), 15); assert.equal(await pedidos(), "10,13,16");
    assert.match(await p.evaluate(() => window.pedidos[0].texto), /Já lido nas páginas anteriores.*um extrato, período de 2026-11-01 a 2026-11-30, último lançamento em 2026-11-09/);
    // parar no meio guarda o que já veio
    await p.evaluate(() => { window.pedidos = []; window.longo = { lento: 19 }; }); await p.click("[data-continuar]"); await espera(p, "#andamento", "página 19 de 25"); await p.click("[data-parar]"); await espera(p, "#acaoDoc", "Você parou a leitura"); assert.equal(await linhas(), 18); assert.doesNotMatch(await p.textContent("#acaoDoc"), /Código/);
    await p.evaluate(() => { window.longo = {}; }); await p.click("[data-continuar]"); await espera(p, "#acaoDoc", "Lido pelo Claude"); assert.equal(await linhas(), 25); assert.match(await titulo(p), /fecha com o extrato/); assert.match(await p.textContent("tbody"), /Corrigido por mim/);
    assert.deepEqual(await p.evaluate(async () => { const { E } = await import("./tela/estado.js"); return [E.docs[0].lidos, E.lancs.map(l => l.valor / 100).join(), new Set(E.lancs.map(l => l.id)).size]; }), [25, Array.from({ length: 25 }, (_, i) => i + 1).join(), 25]);
    await p.setInputFiles("#arquivo", { name: "enorme.pdf", mimeType: "application/pdf", buffer: montarPDF(Array.from({ length: 31 }, () => [[40, 700, "x"]])) }); await espera(p, "#aviso span", "31 páginas"); assert.equal(await p.locator("[data-doc]").count(), 1);
    return p;
  },
  async "fatura de cartão usa a conta do cartão, e o pagamento conta uma vez só"() {
    const p = await abrir(); await p.setInputFiles("#arquivo", EXTRATO); await lido(p); await p.evaluate(() => { window.fatura = true; }); await p.setInputFiles("#arquivo", RECIBO); await espera(p, "#abreDados", "Dados da fatura");
    assert.match(await titulo(p), /A soma fecha com a fatura/); assert.equal(await p.textContent("#abreDados"), "Dados da fatura"); assert.match(await p.textContent("#resumo"), /Fatura anterior.*-3\.260,00.*Esta fatura.*-40,00/); assert.match(await p.textContent("#corpo, tbody"), /Já está no extrato/); await foto(p, "44-fatura");
    const contas = await p.evaluate(async () => { const { E } = await import("./tela/estado.js"), { partidas } = await import("./regras/exportacao.js"), ps = partidas(E); return [ps.filter(x => x.valor === 326000).length, ps.filter(x => x.valor === 5000 && x.historico === "Combustível").map(x => x.credito)]; }); assert.deepEqual(contas, [1, ["2.1.06"]]);
    await p.click("#abreDados"); assert.equal(await p.inputValue("#d-tipo"), "fatura"); assert.match(await p.inputValue("#d-banco"), /^2\.1\.06/); await p.selectOption("#d-tipo", "extrato"); assert.match(await p.inputValue("#d-banco"), /^1\.1\.02/); await p.selectOption("#d-tipo", "fatura"); await p.click("#salvaDados"); assert.match(await titulo(p), /fecha com a fatura/);
    await p.click("#abrePlano"); assert.match(await p.inputValue("#p-cartao"), /^2\.1\.06/); await p.fill("#plano", "1.1.01;Caixa\n1.1.02;Banco\n4.2.09;Outras despesas"); await p.click("#salvaPlano"); await p.evaluate(async () => { (await import("./tela/estado.js")).E.docs.forEach(d => delete d.contaContabil); }); await p.click("#abreExportar"); assert.match(await p.textContent("#alertas"), /conta do cartão a pagar/);
    return p;
  },
  async "sem documentos"() {
    const p = await abrir(); for (let i = 0; i < 3; i++) await p.click("[data-tirar]");
    await foto(p, "11-vazio"); await p.click("[data-exemplo]"); await pronto(p); assert.equal(await pend(p), 8);
    return p;
  },
  async "volume de 500 lançamentos"() {
    const p = await abrir(), ms = await p.evaluate(async () => {
      const { E, atualizar } = await import("./tela/estado.js"), modelo = E.lancs[0];
      for (let i = 0; i < 480; i++) E.lancs.push({ ...modelo, id: "v" + i, valor: i + 1, contraparte: "c" + i });
      const t = performance.now(); for (let i = 0; i < 5; i++) atualizar(); return (performance.now() - t) / 5;
    });
    assert.ok(ms < 100, `redesenho lento: ${ms.toFixed(0)} ms`);
    return p;
  },
};

const larguras = { "12-painel": { largura: 720 }, "13-celular": { largura: 390, altura: 844, toque: true }, "14-celular-pequeno": { largura: 340, altura: 640, toque: true }, "15-escuro": { tema: "dark" } };
for (const [nome, opcoes] of Object.entries(larguras)) cenarios["largura " + nome] = async () => {
  const p = await abrir(opcoes); await foto(p, nome);
  const cabe = async () => { const [a, b] = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(a <= b, `rola de lado: ${a} em ${b}`);
    const cortados = await p.evaluate(() => [...document.querySelectorAll("button")].filter(e => e.offsetParent && !e.closest(".abas") && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)); assert.deepEqual(cortados, [], "botão com texto cortado"); };
  await cabe(); if (!(opcoes.largura < 560)) assert.ok(await p.evaluate(() => Math.abs(document.querySelector("#proxima").getBoundingClientRect().top - document.querySelector("#busca").getBoundingClientRect().top) < 8), "barra em duas linhas");
  await p.click("#filtro-contas"); await cabe(); await foto(p, nome + "-contas"); await p.click("#proxima"); await cabe(); await foto(p, nome + "-aberto");
  if (opcoes.largura) {
    const [linha, doc] = await p.evaluate(() => [document.querySelector("tr.aberto").getBoundingClientRect().top, document.querySelector("#doc").getBoundingClientRect().bottom]);
    assert.ok(linha >= doc - 1, `linha escondida atrás do documento: ${linha} < ${doc}`);
    await p.click("#esconder"); assert.equal(await p.isVisible("#papel"), false);
  }
  return p;
};

const fila = Object.entries(cenarios).filter(([n]) => !process.env.SO || n.includes(process.env.SO));
let falhas = 0;
await Promise.all(Array.from({ length: 5 }, async () => { // cinco por vez, para não sufocar a máquina
  for (let c; (c = fila.shift());) {
    const [nome, rodar] = c; let limite;
    try {
      const p = await Promise.race([rodar(), new Promise((_, e) => { limite = setTimeout(() => e(new Error("passou de 12 s")), 12000); })]);
      if (!p.errosEsperados) assert.deepEqual(p.erros, [], "erros no console"); await p.context().close(); console.log("ok     ", nome);
    } catch (e) { falhas++; console.log("FALHOU ", nome, "\n        ", String(e.message).split("\n").slice(0, 8).join("\n         ")); }
    clearTimeout(limite);
  }
}));
await navegador.close(); servidor.close();
console.log(falhas ? `${falhas} com falha` : "tela ok");
process.exit(falhas ? 1 : 0);
