import assert from 'node:assert/strict';
import { completouUmAno, reajustar } from './reajuste.js';

assert.equal(reajustar('1000.00', '4.2600'), '1042.60');
assert.equal(reajustar('1467.45', '4.2600'), '1529.96'); // 1.529,96337
assert.equal(reajustar('0.50', '1.0000'), '0.51'); // meio centavo sobe
assert.equal(reajustar('1.15', '100'), '2.30');
assert.equal(reajustar('9999999999999.99', '0.0001'), '10000009999999.99');
assert.equal(reajustar('10.00', ''), '10.00');

assert.equal(completouUmAno('2025-12-14', '2026-12-14'), true);
assert.equal(completouUmAno('2025-12-15', '2026-12-14'), false);
assert.equal(completouUmAno('2024-02-29', '2025-02-28'), false);
assert.equal(completouUmAno('2024-02-29', '2025-03-01'), true);
console.log('reajuste: ok');
