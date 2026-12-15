/** Regras do faturamento mensal, usadas no servidor e na tela. Teste: npm test */

export const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/** "1,2,12" → [1, 2, 12] */
export const mesesDe = (csv: string): number[] => csv.split(',').filter(Boolean).map(Number);

/** Os 12 → "Todos"; senão "Jan, Fev, Dez" */
export const descreverMeses = (csv: string) => {
  const m = mesesDe(csv);
  return m.length === 12 ? 'Todos' : m.map((x) => MESES[x - 1]).join(', ');
};

/** "2026-12-01" → "12/2026" */
export const competenciaBr = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

const iso = (ano: number, mes0: number, dia: number) => {
  const d = new Date(ano, mes0, dia);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const ultimoDiaDoMes = (competencia: string) => iso(Number(competencia.slice(0, 4)), Number(competencia.slice(5, 7)), 0);

/** O dia do vencimento no mês; mês mais curto usa o último dia (31 → 28/02) */
const vencimentoNoMes = (ano: number, mes0: number, dia: number) => iso(ano, mes0, Math.min(dia, new Date(ano, mes0 + 1, 0).getDate()));

/**
 * Parcelas de uma nota: a primeira vence no dia do contrato, no mês faturado ou no primeiro mês seguinte em que o dia
 * ainda não passou; as outras, uma por mês. Valor dividido em centavos, com a sobra na última.
 */
export function gerarParcelas(valor: number, quantidade: number, dia: number, competencia: string, hoje: string) {
  const ano = Number(competencia.slice(0, 4));
  let mes0 = Number(competencia.slice(5, 7)) - 1;
  while (vencimentoNoMes(ano, mes0, dia) < hoje) mes0++;
  const cent = Math.round(valor * 100);
  const cada = Math.floor(cent / quantidade);
  return Array.from({ length: quantidade }, (_, i) => ({
    numero: i + 1,
    vencimento: vencimentoNoMes(ano, mes0 + i, dia),
    valor: (i === quantidade - 1 ? cent - cada * (quantidade - 1) : cada) / 100,
  }));
}

/** Data de competência da nota: hoje no mês corrente; no mês que já fechou, o último dia dele; null = mês que não começou */
export function dataCompetencia(competencia: string, hoje: string): string | null {
  if (competencia > hoje) return null;
  const fim = ultimoDiaDoMes(competencia);
  return fim < hoje ? fim : hoje;
}
