// Um pagamento que vai para mais de uma conta, como boleto com juros. O lançamento continua um só, para o saldo,
// a linha no PDF e o OFX não mudarem. "divisao" guarda as outras partes; a conta principal fica com o resto.
// Parte com "contra" foi descontada antes de o dinheiro passar pelo banco (taxa do cartão, desconto no boleto):
// a conta principal sobe para o valor cheio e a parte sai no sentido contrário. O banco fica com a diferença, que é o do extrato.
const somar = partes => partes.reduce((t, p) => t + (p.contra ? -1 : 1) * (p.valor || 0), 0);
export const restoDe = l => (l.valor == null ? null : l.valor - somar(l.divisao || []));

// Partes que vão para a contabilidade. Com valores que não fecham, sai inteiro na conta principal, para o total não mudar.
export function partesDe(l) {
  const outras = l.divisao || [], resto = restoDe(l), inverso = l.sentido === "D" ? "C" : "D";
  if (!outras.length || !(resto > 0) || outras.some(p => !p.valor)) return [{ conta: l.conta, valor: l.valor, sentido: l.sentido }];
  return [{ conta: l.conta, valor: resto, sentido: l.sentido }, ...outras.map(p => ({ conta: p.conta, valor: p.valor, sentido: p.contra ? inverso : l.sentido }))];
}

// O que falta para a divisão valer: qual parte (i), qual campo e a explicação
export function faltaNaDivisao(l, contas) {
  const outras = l.divisao || [];
  for (const [i, p] of outras.entries()) {
    if (!contas.has(p.conta)) return { i, campo: "conta", texto: "Falta escolher a conta de uma das partes." };
    if (!p.valor) return { i, campo: "valor", texto: "Falta o valor de uma das partes." };
  }
  if (outras.length && l.valor != null && restoDe(l) <= 0) return { i: outras.length - 1, campo: "valor", texto: "As partes somam o valor inteiro ou mais. Tem que sobrar algo na conta principal." };
  return null;
}

// "3%", "3,19 %" -> 3.19. Fora de 0 a 100 devolve nulo
export function lerPorcento(t) {
  const m = String(t).trim().match(/^(\d{1,2}(?:[.,]\d{1,4})?)\s*%$/), n = m && Number(m[1].replace(",", "."));
  return n > 0 ? n : null;
}
// Refaz em centavos as partes escritas em porcentagem. A taxa descontada incide sobre o valor cheio, não sobre o que caiu na conta.
export function recalcular(l) {
  const partes = l.divisao || [], taxas = partes.reduce((t, p) => t + (p.contra && p.pct ? p.pct : 0), 0);
  if (l.valor == null) return;
  const cheio = taxas < 100 ? l.valor / (1 - taxas / 100) : null;
  for (const p of partes) if (p.pct) p.valor = p.contra ? (cheio === null ? null : Math.round(cheio * p.pct / 100)) : Math.round(l.valor * p.pct / 100);
}
// Só porcentagem se repete em outro lançamento: valor fixo valeria só para este
export const daParaRepetir = l => !!l.divisao?.length && l.divisao.every(p => p.pct && p.conta && p.valor);
export function repetirDivisao(de, para) { para.divisao = de.divisao.map(p => ({ ...p })); recalcular(para); }
