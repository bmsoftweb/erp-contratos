import { Router } from 'express';
import { masterPool as pool } from './db.js';
import { empresaDa, grupoDa } from './empresa.js';
import { dataIso, falha, rota } from './http.js';
import type { SessionData } from './session.js';

/** Contratos mensais (ctr_contratos), por filial. Excluir inativa: as pré-notas já geradas continuam apontando para ele. */

const inteiro = (v: unknown, campo: string, min: number, max: number): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : falha(`${campo}: de ${min} a ${max}.`);
};

async function lerContrato(b: any, s: SessionData) {
  const grupo = grupoDa(s);
  const [[pessoa]]: any = await pool.query('SELECT 1 FROM cad_pessoas WHERE id = ? AND grupo_id = ? AND date_delete IS NULL', [b?.pessoa_id ?? 0, grupo]);
  if (!pessoa) falha('Escolha o cliente.');
  const [[servico]]: any = await pool.query('SELECT 1 FROM cad_produtos WHERE id = ? AND grupo_id = ? AND servico = 1', [b?.servico_id ?? 0, grupo]);
  if (!servico) falha('Escolha o serviço.');

  const inicio = dataIso(b.data_inicio, 'Data de início');
  const fim = b.data_fim ? dataIso(b.data_fim, 'Data de fim') : null;
  if (fim && fim < inicio) falha('A data de fim é anterior à de início.');

  const valor = String(b.valor ?? '');
  if (!/^\d{1,13}(\.\d{1,2})?$/.test(valor) || !(Number(valor) > 0)) falha('Informe o valor.');
  const parcelas = inteiro(b.parcelas, 'Número de parcelas', 1, 60);
  if (Math.round(Number(valor) * 100) < parcelas) falha('Valor menor que um centavo por parcela.');

  const meses = [...new Set(String(b.meses ?? '').split(',').filter(Boolean).map((m) => inteiro(m, 'Mês', 1, 12)))].sort((x, y) => x - y);
  if (!meses.length) falha('Marque ao menos um mês para faturamento.');

  const serie = String(b.serie_nfs ?? '').trim();
  if (!/^\d{0,5}$/.test(serie)) falha('Série NFS: até 5 dígitos.');
  const sigla = String(b.sigla ?? '').trim().toUpperCase();
  if (sigla.length > 30) falha('Sigla: até 30 caracteres.');
  const obs = String(b.obs ?? '').trim();
  if (obs.length > 5000) falha('Observações: até 5.000 caracteres.');

  return {
    pessoa_id: Number(b.pessoa_id), servico_id: Number(b.servico_id), sigla: sigla || null, data_inicio: inicio, data_fim: fim, valor, parcelas,
    meses: meses.join(','), dia_vencimento: inteiro(b.dia_vencimento, 'Dia do vencimento', 1, 31), serie_nfs: serie || null,
    obs: obs || null, ativo: b.ativo === false || Number(b.ativo) === 0 ? 0 : 1,
  };
}

export function createContratosRouter() {
  const r = Router();

  r.get('/contratos', rota(async (_req, _res, s) => {
    const [linhas] = await pool.query(
      `SELECT c.id, c.pessoa_id, p.nome AS cliente, p.cpf_cnpj, c.servico_id, pr.nome AS servico, c.sigla, c.data_inicio, c.data_fim, c.valor, c.parcelas,
              c.meses, c.dia_vencimento, c.serie_nfs, c.obs, c.ativo,
              (SELECT DATE_FORMAT(MAX(r.criado_em), '%Y-%m-%d') FROM ctr_reajuste_itens i JOIN ctr_reajustes r ON r.id = i.reajuste_id
                WHERE i.contrato_id = c.id AND r.desfeito_em IS NULL) AS ultimo_reajuste
         FROM ctr_contratos c JOIN cad_pessoas p ON p.id = c.pessoa_id JOIN cad_produtos pr ON pr.id = c.servico_id
        WHERE c.empresa_id = ? ORDER BY p.nome, c.id`,
      [empresaDa(s)],
    );
    return linhas;
  }));

  r.post('/contratos', rota(async (req, _res, s) => {
    const [res]: any = await pool.query('INSERT INTO ctr_contratos SET ?', [{ ...(await lerContrato(req.body, s)), empresa_id: empresaDa(s), usuario_id: s.userId ?? null }]);
    return { id: res.insertId };
  }));

  r.patch('/contratos/:id', rota(async (req, _res, s) => {
    const [res]: any = await pool.query('UPDATE ctr_contratos SET ? WHERE id = ? AND empresa_id = ?', [await lerContrato(req.body, s), req.params.id, empresaDa(s)]);
    if (!res.affectedRows) falha('Contrato não encontrado.', 404);
    return { id: Number(req.params.id) };
  }));

  r.delete('/contratos/:id', rota(async (req, _res, s) => {
    const [res]: any = await pool.query('UPDATE ctr_contratos SET ativo = 0 WHERE id = ? AND empresa_id = ?', [req.params.id, empresaDa(s)]);
    if (!res.affectedRows) falha('Contrato não encontrado.', 404);
  }));

  return r;
}
