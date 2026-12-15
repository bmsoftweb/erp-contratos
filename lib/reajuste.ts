/** Conta do reajuste, a mesma na prévia e no servidor. Teste: npm test */

export const INDICES = ['IGP-M', 'IPCA', 'INPC', 'Negociado', 'Outro'];

/** "1000.00" e "4.2600" (%) → "1042.60". Em inteiros (centavos e décimos de milésimo de %), arredondando meio centavo para cima */
export function reajustar(valor: string, percentual: string): string {
  const centavos = BigInt(Number(valor).toFixed(2).replace('.', ''));
  const pct = BigInt(Number(percentual || 0).toFixed(4).replace('.', ''));
  const novo = (centavos * (1_000_000n + pct) + 500_000n) / 1_000_000n;
  const s = novo.toString().padStart(3, '0');
  return `${s.slice(0, -2)}.${s.slice(-2)}`;
}

/** Já faz 12 meses do início ou do último reajuste? (Lei 10.192/2001, art. 2º, § 1º: reajuste em prazo menor é nulo) */
export const completouUmAno = (base: string, hoje: string) => `${Number(base.slice(0, 4)) + 1}${base.slice(4, 10)}` <= hoje;
