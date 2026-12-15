import { Router } from 'express';
import { INDICES, reajustar } from '../lib/reajuste.js';
import { masterPool as pool, transacao } from './db.js';
import { empresaDa } from './empresa.js';
import { falha, rota } from './http.js';
import type { SessionData } from './session.js';

/**
 * Reajuste em lote do valor dos contratos, com histórico (ctr_reajustes). Pré-nota já criada é cópia do contrato e não muda:
 * a ação Recalcular dela traz o valor novo.
 */

async function aplicar(b: any, s: SessionData) {
  const empresa = empresaDa(s);
  const indice = String(b?.indice ?? '');
  if (!INDICES.includes(indice)) falha('Escolha o índice.');
  const percentual = String(b?.percentual ?? '');
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(percentual) || !(Number(percentual) > 0) || Number(percentual) > 100) falha('Percentual: maior que 0 e até 100.');
  // { id, valor }: o valor que a pessoa viu na prévia
  const pedidos = new Map<number, number>((Array.isArray(b?.contratos) ? b.contratos : []).map((c: any) => [Number(c?.id), Number(c?.valor)]));
  if (!pedidos.size) falha('Marque ao menos um contrato.');

  return transacao(async (c) => {
    const [contratos]: any = await c.query('SELECT id, valor FROM ctr_contratos WHERE id IN (?) AND empresa_id = ? AND ativo = 1 ORDER BY id FOR UPDATE', [[...pedidos.keys()], empresa]);
    if (contratos.length !== pedidos.size || contratos.some((x: any) => Number(x.valor) !== pedidos.get(x.id)))
      falha('Algum contrato mudou depois que a lista foi aberta. Ela foi recarregada: confira e aplique de novo.', 409, 'mudou');
    const novos = contratos.map((x: any) => ({ ...x, novo: reajustar(x.valor, percentual) }));
    if (novos.some((x: any) => Number(x.novo) > 9_999_999_999_999.99)) falha('O valor reajustado de um contrato passa do limite.');
    const [r]: any = await c.query('INSERT INTO ctr_reajustes SET ?', [{ empresa_id: empresa, indice, percentual, usuario_id: s.userId ?? null }]);
    await c.query('INSERT INTO ctr_reajuste_itens (reajuste_id, contrato_id, valor_anterior, valor_novo) VALUES ?', [novos.map((x: any) => [r.insertId, x.id, x.valor, x.novo])]);
    // O item recém-gravado é a fonte: contrato e histórico nunca divergem
    await c.query('UPDATE ctr_contratos c JOIN ctr_reajuste_itens i ON i.contrato_id = c.id SET c.valor = i.valor_novo WHERE i.reajuste_id = ?', [r.insertId]);
    return { id: r.insertId, contratos: novos.length };
  });
}

/** Devolve os valores anteriores; recusa se algum contrato mudou de valor depois (edição ou outro reajuste) */
const desfazer = (id: unknown, s: SessionData) =>
  transacao(async (c) => {
    const [[r]]: any = await c.query('SELECT id, desfeito_em FROM ctr_reajustes WHERE id = ? AND empresa_id = ? FOR UPDATE', [id, empresaDa(s)]);
    if (!r) falha('Reajuste não encontrado.', 404);
    if (r.desfeito_em) falha('Este reajuste já foi desfeito.', 409);
    const [itens]: any = await c.query(
      'SELECT c.id, c.valor, i.valor_novo FROM ctr_reajuste_itens i JOIN ctr_contratos c ON c.id = i.contrato_id WHERE i.reajuste_id = ? ORDER BY c.id FOR UPDATE',
      [r.id],
    );
    const mudados = itens.filter((x: any) => x.valor !== x.valor_novo).map((x: any) => x.id);
    if (mudados.length) falha(`Não dá para desfazer: o valor mudou depois deste reajuste no(s) contrato(s) ${mudados.slice(0, 10).join(', ')}${mudados.length > 10 ? '…' : ''}.`, 409);
    await c.query('UPDATE ctr_contratos c JOIN ctr_reajuste_itens i ON i.contrato_id = c.id SET c.valor = i.valor_anterior WHERE i.reajuste_id = ?', [r.id]);
    await c.query('UPDATE ctr_reajustes SET desfeito_em = NOW() WHERE id = ?', [r.id]);
  });

export function createReajustesRouter() {
  const r = Router();

  r.get('/reajustes', rota(async (_req, _res, s) => {
    const [linhas] = await pool.query(
      `SELECT r.id, r.indice, r.percentual, DATE_FORMAT(r.criado_em, '%Y-%m-%d') AS criado_em, DATE_FORMAT(r.desfeito_em, '%Y-%m-%d') AS desfeito_em, u.login AS usuario,
              COUNT(i.id) AS contratos, SUM(i.valor_anterior) AS valor_anterior, SUM(i.valor_novo) AS valor_novo
         FROM ctr_reajustes r JOIN ctr_reajuste_itens i ON i.reajuste_id = r.id LEFT JOIN sys_usuarios u ON u.id = r.usuario_id
        WHERE r.empresa_id = ? GROUP BY r.id ORDER BY r.id DESC`,
      [empresaDa(s)],
    );
    return linhas;
  }));

  r.get('/reajustes/:id/itens', rota(async (req, _res, s) => {
    const [linhas] = await pool.query(
      `SELECT i.contrato_id, p.nome AS cliente, i.valor_anterior, i.valor_novo
         FROM ctr_reajuste_itens i JOIN ctr_reajustes r ON r.id = i.reajuste_id JOIN ctr_contratos c ON c.id = i.contrato_id JOIN cad_pessoas p ON p.id = c.pessoa_id
        WHERE r.id = ? AND r.empresa_id = ? ORDER BY p.nome, i.contrato_id`,
      [req.params.id, empresaDa(s)],
    );
    return linhas;
  }));

  r.post('/reajustes', rota((req, _res, s) => aplicar(req.body, s)));
  r.post('/reajustes/:id/desfazer', rota((req, _res, s) => desfazer(req.params.id, s)));

  return r;
}
