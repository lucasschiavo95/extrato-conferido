// Um pagamento que vai para mais de uma conta, como boleto com juros. O lançamento continua um só, para o saldo,
// a linha no PDF e o OFX não mudarem. "divisao" guarda as outras partes; a conta principal fica com o resto.
const somar = partes => partes.reduce((t, p) => t + (p.valor || 0), 0);
export const restoDe = l => (l.valor == null ? null : l.valor - somar(l.divisao || []));

// Partes que vão para a contabilidade. Com valores que não fecham, sai inteiro na conta principal, para o total não mudar.
export function partesDe(l) {
  const outras = l.divisao || [], resto = restoDe(l);
  if (!outras.length || !(resto > 0) || outras.some(p => !p.valor)) return [{ conta: l.conta, valor: l.valor }];
  return [{ conta: l.conta, valor: resto }, ...outras.map(({ conta, valor }) => ({ conta, valor }))];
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
