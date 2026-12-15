import assert from 'node:assert/strict';
import { dataCompetencia, descreverMeses, gerarParcelas } from './faturamento.js';

const venc = (...a: Parameters<typeof gerarParcelas>) => gerarParcelas(...a).map((p) => p.vencimento);

// Sobra de centavos na última e soma igual ao total
assert.deepEqual(gerarParcelas(1000, 3, 20, '2026-12-01', '2026-12-14').map((p) => p.valor), [333.33, 333.33, 333.34]);
assert.deepEqual(gerarParcelas(0.07, 2, 20, '2026-12-01', '2026-12-14').map((p) => p.valor), [0.03, 0.04]);
// Dia que não passou fica no mês; vira o ano nas seguintes; vencer hoje vale
assert.deepEqual(venc(1000, 3, 20, '2026-12-01', '2026-12-14'), ['2026-12-20', '2027-01-20', '2027-02-20']);
assert.deepEqual(venc(10, 1, 14, '2026-12-01', '2026-12-14'), ['2026-12-14']);
// Dia que já passou vai para o mês seguinte, também em competência antiga
assert.deepEqual(venc(10, 1, 10, '2026-12-01', '2026-12-14'), ['2027-01-10']);
assert.deepEqual(venc(10, 1, 10, '2026-09-01', '2026-12-14'), ['2027-01-10']);
// Dia 31 cai no último dia do mês mais curto e volta ao 31
assert.deepEqual(venc(10, 3, 31, '2027-01-01', '2027-01-05'), ['2027-01-31', '2027-02-28', '2027-03-31']);
assert.deepEqual(venc(10, 1, 31, '2028-02-01', '2028-02-29'), ['2028-02-29']);

assert.equal(dataCompetencia('2026-12-01', '2026-12-14'), '2026-12-14');
assert.equal(dataCompetencia('2026-11-01', '2026-12-14'), '2026-11-30');
assert.equal(dataCompetencia('2027-01-01', '2026-12-14'), null);
assert.equal(descreverMeses('1,2,3,4,5,6,7,8,9,10,11,12'), 'Todos');
assert.equal(descreverMeses('1,7'), 'Jan, Jul');
console.log('faturamento: ok');
