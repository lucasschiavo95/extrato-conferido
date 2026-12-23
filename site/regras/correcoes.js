// Conta o que a pessoa precisou mudar depois da leitura da IA. Mede correções feitas, não erros que ninguém viu.
export function contarCorrecoes(doc, lancs) {
  if (!Number.isInteger(doc.lidos)) return null; // exemplo pronto ou documento ainda não lido
  const meus = lancs.filter(l => l.doc === doc.id), daIA = meus.filter(l => l.lido), mexeu = (l, campo) => l[campo] !== l.lido[campo] || (campo === "conta" && !!l.divisao?.length), mudou = campo => daIA.filter(l => mexeu(l, campo)).length;
  return {
    lidos: doc.lidos, valores: mudou("valor"), datas: mudou("data"), sentidos: mudou("sentido"), contas: mudou("conta"),
    faltavam: meus.length - daIA.length, sobravam: doc.lidos - daIA.length,
    intactos: daIA.filter(l => !["valor", "data", "sentido", "conta"].some(c => mexeu(l, c))).length,
  };
}
const NOMES = [["valores", "valor", "valores"], ["datas", "data", "datas"], ["sentidos", "entrada ou saída trocada", "entradas ou saídas trocadas"], ["contas", "conta", "contas"], ["faltavam", "lançamento que faltava", "lançamentos que faltavam"], ["sobravam", "lançamento a mais", "lançamentos a mais"]];
export const descrever = c => NOMES.filter(([k]) => c[k]).map(([k, um, varios]) => `${c[k]} ${c[k] === 1 ? um : varios}`).join(", ");
