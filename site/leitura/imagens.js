// Guarda as páginas abertas para sobreviverem a recarregar. Vão cifradas para o IndexedDB e a chave fica só
// na aba (sessionStorage): sem a aba, o que sobrar no disco não abre. Se o navegador não deixar, segue sem guardar.
const VALIDADE = 12 * 36e5; // depois disso, o que outra aba deixou é apagado

const pedido = r => new Promise((ok, erro) => { r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); });
let banco;
const abrir = () => (banco ??= (() => {
  const r = indexedDB.open("extrato-conferido", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("paginas").createIndex("quando", "quando");
  return pedido(r);
})());
const loja = async modo => (await abrir()).transaction("paginas", modo).objectStore("paginas");

let chave;
async function pegarChave() {
  const salva = sessionStorage.getItem("ec.chave"), bytes = salva ? Uint8Array.from(atob(salva), c => c.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(32));
  if (!salva) sessionStorage.setItem("ec.chave", btoa(String.fromCharCode(...bytes)));
  return (chave ??= await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]));
}
const cifrar = async bytes => { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, dados: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await pegarChave(), bytes) }; };
const decifrar = async ({ iv, dados }) => crypto.subtle.decrypt({ name: "AES-GCM", iv }, await pegarChave(), dados);

export async function guardarPaginas(id, paginas) {
  try {
    const partes = [];
    for (const { blob, url, ...resto } of paginas) partes.push({ imagem: await cifrar(await blob.arrayBuffer()), resto: await cifrar(new TextEncoder().encode(JSON.stringify({ ...resto, tipo: blob.type }))) });
    await pedido((await loja("readwrite")).put({ quando: Date.now(), partes }, id));
  } catch (e) { console.info("Imagem não guardada:", e?.name); }
}
export async function buscarPaginas(id) {
  try {
    const achado = await pedido((await loja("readonly")).get(id)); if (!achado) return null;
    const paginas = [];
    for (const { imagem, resto } of achado.partes) {
      const { tipo, ...p } = JSON.parse(new TextDecoder().decode(await decifrar(resto))), blob = new Blob([await decifrar(imagem)], { type: tipo });
      paginas.push({ ...p, blob, url: URL.createObjectURL(blob) });
    }
    return paginas;
  } catch { return null; }
}
export async function limparAntigas() {
  try {
    const cursor = (await loja("readwrite")).index("quando").openCursor(IDBKeyRange.upperBound(Date.now() - VALIDADE));
    cursor.onsuccess = () => { const c = cursor.result; if (c) { c.delete(); c.continue(); } };
  } catch { /* nada guardado */ }
}

// Gira um quarto de volta à direita. A imagem girada é a que a IA lê depois.
export async function girar(pagina) {
  const img = new Image(); img.src = pagina.url; await img.decode();
  const k = Math.min(1, 2600 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalHeight * k), h = Math.round(img.naturalWidth * k);
  const tela = document.createElement("canvas"); tela.width = w; tela.height = h;
  const c = tela.getContext("2d"); c.translate(w, 0); c.rotate(Math.PI / 2); c.drawImage(img, 0, 0, h, w);
  const blob = await new Promise((ok, erro) => tela.toBlob(b => (b ? ok(b) : erro(new Error("canvas vazio"))), "image/jpeg", .92));
  return { ...pagina, blob, url: URL.createObjectURL(blob), w, h };
}
