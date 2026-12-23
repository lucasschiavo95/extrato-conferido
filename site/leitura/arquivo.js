// Abre PDF e foto no navegador e devolve páginas com imagem e linhas de texto.
export const MAX_PAGINAS = 12;
const LADO_MAXIMO = 1870; // pixels: nítido na tela e suficiente para a IA
export class ErroDeArquivo extends Error {} // mensagem pronta para mostrar

const lib = caminho => new URL(`../lib/${caminho}`, import.meta.url).href;
let pdfjs;
async function carregarPdfjs() {
  pdfjs ??= await import("../lib/pdf.min.js");
  pdfjs.GlobalWorkerOptions.workerSrc = lib("pdf.worker.min.js");
  return pdfjs;
}

export async function impressaoDigital(blob) {
  const h = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()).catch(() => null);
  return h && [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
}

// Junta os pedaços de texto do PDF em linhas, com a posição em % da página para destacar depois
function montarLinhas(itens, vp, util) {
  const pedacos = itens.filter(i => i.str?.trim()).map(i => {
    const [, , c, d, x, y] = util.transform(vp.transform, i.transform);
    return { texto: i.str.trim(), x, y, fim: x + i.width * vp.scale, altura: Math.hypot(c, d) || 10 };
  }).sort((a, b) => a.y - b.y || a.x - b.x);

  const linhas = [];
  for (const p of pedacos) {
    const l = linhas.at(-1);
    if (l && Math.abs(l.y - p.y) < Math.min(l.altura, p.altura) * .45) l.pedacos.push(p);
    else linhas.push({ y: p.y, altura: p.altura, pedacos: [p] });
  }
  const pct = (v, total) => +(v / total * 100).toFixed(2);
  return linhas.map(l => {
    l.pedacos.sort((a, b) => a.x - b.x);
    const x = l.pedacos[0].x, fim = Math.max(...l.pedacos.map(p => p.fim));
    return { texto: l.pedacos.map(p => p.texto).join("   "), x: pct(x, vp.width), y: pct(l.y - l.altura, vp.height), largura: pct(fim - x, vp.width), altura: pct(l.altura * 1.35, vp.height) };
  });
}

function emBranco(canvas) {
  const m = document.createElement("canvas"); m.width = 80; m.height = 110;
  const ctx = m.getContext("2d", { willReadFrequently: true }); ctx.drawImage(canvas, 0, 0, 80, 110);
  const px = ctx.getImageData(0, 0, 80, 110).data;
  for (let i = 0; i < px.length; i += 4) if (Math.min(px[i], px[i + 1], px[i + 2]) < 235) return false;
  return true;
}
const emJPEG = canvas => new Promise((ok, erro) => canvas.toBlob(b => (b ? ok(b) : erro(new Error("canvas vazio"))), "image/jpeg", .88));

async function abrirFoto(blob) {
  if (!/^image\/(jpeg|png|webp)$/.test(blob.type)) throw new ErroDeArquivo("use PDF, JPG, PNG ou WebP. Foto HEIC do iPhone precisa virar JPG antes.");
  const url = URL.createObjectURL(blob), img = new Image();
  img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new ErroDeArquivo("não abriu. A imagem pode estar corrompida."); }
  return { temTexto: false, paginas: [{ url, blob, w: img.naturalWidth, h: img.naturalHeight, linhas: [] }] };
}

async function abrirPDF(blob, aoAndar) {
  const js = await carregarPdfjs();
  // useWasm: false e wasmUrl juntos fazem o pdf.js decodificar scanner (CCITT, JBIG2, JPEG 2000) só com JavaScript
  const tarefa = js.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, useWasm: false, wasmUrl: lib("decodificadores/") });
  try {
    const pdf = await tarefa.promise.catch(e => { throw new ErroDeArquivo(e?.name === "PasswordException" ? "tem senha. Salve uma cópia sem senha e envie de novo." : "não abriu. O PDF pode estar corrompido."); });
    if (pdf.numPages > MAX_PAGINAS) throw new ErroDeArquivo(`tem ${pdf.numPages} páginas. A demo lê até ${MAX_PAGINAS} por arquivo.`);

    const paginas = [];
    let brancas = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      aoAndar(n, pdf.numPages);
      const pagina = await pdf.getPage(n), original = pagina.getViewport({ scale: 1 });
      const vp = pagina.getViewport({ scale: Math.min(2.2, LADO_MAXIMO / Math.max(original.width, original.height)) });
      const canvas = document.createElement("canvas"); canvas.width = vp.width; canvas.height = vp.height;
      await pagina.render({ canvasContext: canvas.getContext("2d"), canvas, viewport: vp }).promise;
      const linhas = montarLinhas((await pagina.getTextContent()).items, vp, js.Util);
      if (!linhas.length && emBranco(canvas)) brancas++;
      const jpeg = await emJPEG(canvas);
      paginas.push({ url: URL.createObjectURL(jpeg), blob: jpeg, w: canvas.width, h: canvas.height, linhas });
      canvas.width = 0; // devolve a memória, que no celular é pouca
    }
    if (brancas === paginas.length) { soltar(paginas); throw new ErroDeArquivo("abriu em branco. Tire uma foto ou captura de tela do documento e envie a imagem."); }
    return { paginas, temTexto: paginas.every(p => p.linhas.reduce((s, l) => s + l.texto.length, 0) > 40) };
  } finally { tarefa.destroy(); }
}

export const soltar = paginas => paginas?.forEach(p => URL.revokeObjectURL(p.url));
export const abrirArquivo = (blob, nome, aoAndar = () => {}) =>
  blob.type === "application/pdf" || /\.pdf$/i.test(nome) ? abrirPDF(blob, aoAndar) : abrirFoto(blob);
