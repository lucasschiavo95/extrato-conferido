// Leitura e escrita de dinheiro e datas. Valores são sempre inteiros em centavos.

const MAXIMO = 1e13; // cem bilhões de reais: acima disso é erro de leitura
const caber = centavos => (centavos < MAXIMO ? centavos : null);

// Só aceita o que é inteiro um valor. "3%", "12abc" ou uma data não podem virar dinheiro calados.
export function lerValor(texto) {
  if (typeof texto === "number") return Number.isFinite(texto) ? caber(Math.round(Math.abs(texto) * 100)) : null;
  const t = String(texto ?? "").replace(/r\$|\bbrl\b|\breais\b/i, "").replace(/\s/g, "");
  if (!/^[-−+(]*[\d.,]*\d[\d.,]*[-−)]*(c|d|cr|db)?$/i.test(t)) return null;
  const s = t.replace(/[^\d.,]/g, "");

  const virgula = s.lastIndexOf(","), ponto = s.lastIndexOf(".");
  let corte = -1; // posição do separador decimal
  if (virgula >= 0 && ponto >= 0) corte = Math.max(virgula, ponto);
  else if (virgula >= 0) corte = s.indexOf(",") === virgula ? virgula : -1;
  // "1.234" é mil duzentos e trinta e quatro; "12.5" é doze e meio
  else if (ponto >= 0 && s.indexOf(".") === ponto && s.length - ponto - 1 !== 3) corte = ponto;

  const inteiro = (corte < 0 ? s : s.slice(0, corte)).replace(/\D/g, "") || "0";
  const decimal = corte < 0 ? "" : s.slice(corte + 1).replace(/\D/g, "");
  if (decimal.length > 2) return null;
  return caber(Number(inteiro) * 100 + Number(decimal.padEnd(2, "0")));
}

// Saldo pode ser negativo: "-1.200,00", "1.200,00 D", "(1.200,00)" ou "1.200,00-"
export function lerSaldo(texto) {
  const valor = lerValor(texto);
  if (valor === null) return null;
  const limpo = String(texto).replace(/r\$/i, "");
  return /^\s*[-(]|-\s*$|\bD\s*$/i.test(limpo) ? -valor : valor;
}

export function formatar(centavos) {
  if (centavos == null) return "";
  const abs = Math.abs(centavos);
  const inteiro = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, ".");
  return `${centavos < 0 ? "-" : ""}${inteiro},${String(abs % 100).padStart(2, "0")}`;
}

// "C" para dinheiro que entra, "D" para dinheiro que sai, null se não der para saber
export function lerSentido(texto) {
  const s = semAcento(texto).trim().toLowerCase();
  if (/^(c|cr|credito|credit|entrada|recebimento|recebido|\+)$/.test(s)) return "C";
  if (/^(d|db|debito|debit|saida|pagamento|pago|-|−)$/.test(s)) return "D";
  return null;
}

// Aceita AAAA-MM-DD e DD/MM/AAAA. Data que não existe no calendário vira null.
export function lerData(texto) {
  const s = String(texto ?? "").trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const br = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})$/);
  if (!iso && !br) return null;
  const [ano, mes, dia] = iso ? iso.slice(1).map(Number) : [Number(br[3]) + (br[3].length === 2 ? 2000 : 0), Number(br[2]), Number(br[1])];
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  const existe = d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
  return existe ? d.toISOString().slice(0, 10) : null;
}

export const dataBR = iso => (iso ? iso.split("-").reverse().join("/") : "");
export const diasEntre = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
export const semAcento = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
