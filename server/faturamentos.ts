import { Router } from 'express';
import type { PoolConnection } from 'mysql2/promise';
import { competenciaBr, dataCompetencia, gerarParcelas, ultimoDiaDoMes } from '../lib/faturamento.js';
import { hojeSql, masterPool as pool, transacao } from './db.js';
import { empresaDa } from './empresa.js';
import { dataIso, ErroHttp, falha, rota } from './http.js';
import { conferirIntegracoes, criarTitulo, emitenteNfs, emitirNfs } from './integracoes.js';
import type { SessionData } from './session.js';

/**
 * Faturamento do mês: cria uma pré-nota por contrato que fatura na competência, o financeiro confere (ok) e cada uma
 * vira NFS-e no erp-nfs e, autorizada, título a receber no erp-financ.
 *
 *   aberta → emitindo → sem_financeiro (nota autorizada) → concluida
 *                     → rejeitada (corrigir e gerar de novo)
 *
 * Idempotente: a nota leva a referência CONTRATO-<pré-nota> e o título a origem avulsa/<pré-nota>. Gerar de novo
 * retoma de onde parou, sem duplicar.
 */

/** Sem nota nem envio em andamento: pode mudar, recalcular e excluir */
const EDITAVEL = "situacao IN ('aberta', 'rejeitada')";
const digitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');

const CAMPOS_CONTRATO = `c.id, c.pessoa_id, c.servico_id, c.valor, c.parcelas, c.dia_vencimento, c.serie_nfs, pr.nome AS servico
  FROM ctr_contratos c JOIN cad_produtos pr ON pr.id = c.servico_id`;

/** Colunas da pré-nota copiadas do contrato */
const doContrato = (c: any, competencia: string) => ({
  pessoa_id: c.pessoa_id, servico_id: c.servico_id, valor: c.valor, serie_nfs: c.serie_nfs,
  descricao: `${c.servico} - competência ${competenciaBr(competencia)}`.slice(0, 500),
});

async function gravarParcelas(c: PoolConnection, preNota: number, contrato: any, competencia: string, hoje: string) {
  const parcelas = gerarParcelas(Number(contrato.valor), Number(contrato.parcelas), Number(contrato.dia_vencimento), competencia, hoje);
  await c.query('INSERT INTO ctr_pre_nota_parcelas (pre_nota_id, numero, vencimento, valor) VALUES ?', [parcelas.map((p) => [preNota, p.numero, p.vencimento, p.valor])]);
}

async function criar(b: any, s: SessionData) {
  const empresa = empresaDa(s);
  const nome = String(b?.nome ?? '').trim();
  if (!nome) falha('Informe o nome do faturamento.');
  if (nome.length > 100) falha('Nome com mais de 100 caracteres.');
  const competencia = `${dataIso(b?.competencia, 'Competência').slice(0, 7)}-01`;
  const sigla = String(b?.sigla ?? '').trim() || null;

  return transacao(async (c) => {
    const [contratos]: any = await c.query(
      `SELECT ${CAMPOS_CONTRATO}
        WHERE c.empresa_id = ? AND c.ativo = 1 AND c.data_inicio <= ? AND (c.data_fim IS NULL OR c.data_fim >= ?)
          AND FIND_IN_SET(?, c.meses) ${sigla ? 'AND c.sigla = ?' : ''}
          AND NOT EXISTS (SELECT 1 FROM ctr_pre_notas n WHERE n.contrato_id = c.id AND n.competencia = ?)
        ORDER BY c.id`,
      [empresa, ultimoDiaDoMes(competencia), competencia, Number(competencia.slice(5, 7)), ...(sigla ? [sigla] : []), competencia],
    );
    if (!contratos.length) falha(`Nenhum contrato${sigla ? ` da sigla ${sigla}` : ''} a faturar em ${competenciaBr(competencia)}: confira a vigência, os meses marcados e se já não foram faturados.`);
    const hoje = await hojeSql(c);
    const [f]: any = await c.query('INSERT INTO ctr_faturamentos SET ?', [{ empresa_id: empresa, nome, competencia, sigla, usuario_id: s.userId ?? null }]);
    for (const ct of contratos) {
      const [n]: any = await c.query('INSERT INTO ctr_pre_notas SET ?', [{ ...doContrato(ct, competencia), faturamento_id: f.insertId, empresa_id: empresa, contrato_id: ct.id, competencia }]);
      await gravarParcelas(c, n.insertId, ct, competencia, hoje);
    }
    return { id: f.insertId, pre_notas: contratos.length };
  }).catch((e) => (e?.code === 'ER_DUP_ENTRY' ? falha('Outro usuário acabou de faturar estes contratos: recarregue a lista.', 409) : Promise.reject(e)));
}

/** O que o financeiro precisa saber antes de gerar (nada aqui impede a conferência) */
async function avisosDe(s: SessionData, preNotas: any[]): Promise<{ avisos: string[]; homologacao: boolean }> {
  try {
    conferirIntegracoes();
    const emitente = await emitenteNfs(Number(s.userId), empresaDa(s));
    const [[cfg]]: any = await pool.query('SELECT dados FROM nfs_config WHERE empresa_id = ?', [emitente.id]);
    const dados = typeof cfg?.dados === 'string' ? JSON.parse(cfg.dados) : cfg?.dados;
    // Padrões do erp-nfs sem configuração gravada: série 1 e homologação
    const serie = Number(dados?.emissao?.serie ?? 1);
    const diferentes = preNotas.filter((n) => n.serie_nfs && Number(n.serie_nfs) !== serie && !n.nfs_nota_id).length;
    return {
      avisos: diferentes ? [`${diferentes} pré-nota(s) com série diferente da configurada no erp-nfs: a nota sai na série ${serie}.`] : [],
      homologacao: Number(dados?.webservice?.ambiente ?? 2) !== 1,
    };
  } catch (e: any) {
    if (!(e instanceof ErroHttp)) throw e;
    return { avisos: [`Ainda não dá para gerar as notas: ${e.message}`], homologacao: false };
  }
}

async function detalhe(id: unknown, s: SessionData) {
  const [[f]]: any = await pool.query('SELECT id, nome, competencia, sigla FROM ctr_faturamentos WHERE id = ? AND empresa_id = ?', [id, empresaDa(s)]);
  if (!f) falha('Faturamento não encontrado.', 404);
  const [preNotas]: any = await pool.query(
    `SELECT n.id, n.contrato_id, p.nome AS cliente, p.cpf_cnpj, pr.nome AS servico, n.descricao, n.valor, n.serie_nfs, n.ok, n.situacao, n.motivo,
            n.nfs_nota_id, n.titulo_id, nf.numero_nfse, nf.serie AS serie_nota, nf.situacao AS situacao_nota, c.sigla
       FROM ctr_pre_notas n JOIN cad_pessoas p ON p.id = n.pessoa_id JOIN cad_produtos pr ON pr.id = n.servico_id
       JOIN ctr_contratos c ON c.id = n.contrato_id LEFT JOIN nfs_notas nf ON nf.id = n.nfs_nota_id
      WHERE n.faturamento_id = ? ORDER BY p.nome, n.id`,
    [f.id],
  );
  const [parcelas]: any = await pool.query(
    `SELECT pa.pre_nota_id, pa.numero, pa.vencimento, pa.valor FROM ctr_pre_nota_parcelas pa JOIN ctr_pre_notas n ON n.id = pa.pre_nota_id
      WHERE n.faturamento_id = ? ORDER BY pa.pre_nota_id, pa.numero`,
    [f.id],
  );
  const porNota = new Map<number, any[]>(preNotas.map((n: any) => [n.id, []]));
  for (const { pre_nota_id, ...p } of parcelas) porNota.get(pre_nota_id)?.push(p);
  return { ...f, ...(await avisosDe(s, preNotas)), pre_notas: preNotas.map((n: any) => ({ ...n, parcelas: porNota.get(n.id) })) };
}

/** Trava a pré-nota desta filial */
async function travar(c: PoolConnection, id: unknown, s: SessionData) {
  const [[n]]: any = await c.query('SELECT * FROM ctr_pre_notas WHERE id = ? AND empresa_id = ? FOR UPDATE', [id, empresaDa(s)]);
  return n ?? falha('Pré-nota não encontrada.', 404);
}
const exigirEditavel = (n: any) => {
  if (!['aberta', 'rejeitada'].includes(n.situacao)) falha(n.situacao === 'emitindo' ? 'Nota em emissão: gere de novo para consultar o resultado.' : 'A nota desta pré-nota já foi gerada.', 409);
};

/** Lê o contrato de novo (cliente, serviço, valor, série) e refaz os vencimentos a partir de hoje; volta a pedir o ok */
const recalcular = (id: unknown, s: SessionData) =>
  transacao(async (c) => {
    const n = await travar(c, id, s);
    exigirEditavel(n);
    const [[ct]]: any = await c.query(`SELECT ${CAMPOS_CONTRATO} WHERE c.id = ?`, [n.contrato_id]);
    await c.query('UPDATE ctr_pre_notas SET ? WHERE id = ?', [{ ...doContrato(ct, n.competencia), ok: 0, situacao: 'aberta', motivo: null }, n.id]);
    await c.query('DELETE FROM ctr_pre_nota_parcelas WHERE pre_nota_id = ?', [n.id]);
    await gravarParcelas(c, n.id, ct, n.competencia, await hojeSql(c));
  });

/** Excluir libera o contrato para ser faturado de novo no mês */
const excluir = (id: unknown, s: SessionData) =>
  transacao(async (c) => {
    const n = await travar(c, id, s);
    const [[nota]]: any = await c.query('SELECT situacao FROM nfs_notas WHERE id = ?', [n.nfs_nota_id]);
    if (nota?.situacao === 'cancelada') {
      const [[viva]]: any = await c.query("SELECT 1 FROM fin_receber_parcelas WHERE titulo_id = ? AND status <> 'cancelada' LIMIT 1", [n.titulo_id]);
      if (viva) falha('A nota foi cancelada, mas o título continua ativo: cancele-o no erp-financ antes de excluir.', 409);
    } else exigirEditavel(n);
    await c.query('DELETE FROM ctr_pre_notas WHERE id = ?', [n.id]);
  });

/** documento do POST /api/emitir do erp-nfs (mesmo formato do montarNFSe do erp-vendas) */
async function montarNFSe(c: PoolConnection, n: any, competencia: string) {
  const [[p]]: any = await c.query('SELECT * FROM cad_pessoas WHERE id = ?', [n.pessoa_id]);
  const [[sv]]: any = await c.query('SELECT nome, cserv_nacional, cserv_municipal, cnbs, aliquota_iss, iss_retido FROM cad_produtos WHERE id = ?', [n.servico_id]);
  if (!sv.cserv_nacional) falha(`${sv.nome}: sem código de serviço nacional. Preencha nos dados fiscais do serviço (erp-estoque).`);
  if (![11, 14].includes(digitos(p.cpf_cnpj).length)) falha(`${p.nome}: cliente sem CPF/CNPJ.`);
  const email = String(p.email_principal ?? '').split(/[;,]/)[0].trim(); // o XML aceita um só
  return {
    competencia,
    codigoServico: sv.cserv_nacional,
    codigoServicoMunicipal: sv.cserv_municipal || '000',
    ...(sv.cnbs && { codigoNBS: sv.cnbs }),
    descricao: n.descricao,
    valorServico: Number(n.valor),
    ...(sv.aliquota_iss != null && { aliquotaIss: Number(sv.aliquota_iss) }),
    issRetido: !!Number(sv.iss_retido),
    municipioPrestacao: '',
    informacoesComplementares: '',
    tomador: {
      documento: digitos(p.cpf_cnpj), nome: p.nome, ...(email && { email }),
      cep: digitos(p.cep), codigoMunicipio: digitos(p.cidade_ibge), logradouro: p.logradouro || '', numero: p.numero || 'SN', bairro: p.bairro || '',
    },
  };
}

/** A concluída não volta atrás: no duplo clique, a chamada que perde a corrida não apaga o resultado da outra */
const marcar = (id: number, dados: Record<string, unknown>) => pool.query("UPDATE ctr_pre_notas SET ? WHERE id = ? AND situacao <> 'concluida'", [dados, id]);

/** Emite a NFS-e (ou consulta a que ficou sem resposta). true = autorizada; false = ver situação e motivo */
async function emitir(n: any, documento: unknown, emitente: number, uid: number): Promise<boolean> {
  const referencia = `CONTRATO-${n.id}`;
  let r: Awaited<ReturnType<typeof emitirNfs>>;
  try {
    r = await emitirNfs(emitente, uid, referencia, documento);
  } catch (e: any) {
    // Não chegou lá: volta como estava. Sem resposta: fica "emitindo", e gerar de novo consulta a mesma referência
    if (e.codigo === 'nao_enviado') await marcar(n.id, { situacao: n.situacao });
    throw e;
  }
  const situacao = String(r.dados.situacao ?? '');
  if (r.status < 400 && situacao === 'autorizada') {
    const [[nota]]: any = await pool.query('SELECT id FROM nfs_notas WHERE empresa_id = ? AND referencia = ?', [emitente, referencia]);
    if (!nota) falha('Nota autorizada, mas não encontrada na nfs_notas deste banco: confira o NFS_URL.', 502);
    await marcar(n.id, { nfs_nota_id: nota.id, situacao: 'sem_financeiro', motivo: null });
    return true;
  }
  // 400/422: recusada antes do envio, pode corrigir. 409 (em processamento ou referência usada) e o resto: como estava
  const nova = [400, 422].includes(r.status) ? 'aberta' : r.status >= 400 ? n.situacao : situacao === 'rejeitada' ? 'rejeitada' : 'emitindo';
  const motivo = r.status >= 400 ? r.erro
    : situacao === 'rejeitada' ? [r.dados.codigoStatus, r.dados.motivo].filter(Boolean).join(' - ') || 'Rejeitada pela Sefin.'
      : 'A Sefin ainda não respondeu. Gere de novo em instantes para consultar.';
  await marcar(n.id, { situacao: nova, motivo: motivo.slice(0, 1000) });
  return false;
}

/** Conta a receber da nota autorizada, com as parcelas conferidas */
async function lancarTitulo(id: number, empresa: number) {
  const [[n]]: any = await pool.query(
    `SELECT n.*, nf.numero_nfse, DATE_FORMAT(nf.competencia, '%Y-%m-%d') AS competencia_nota, DATE_FORMAT(nf.data_emissao, '%Y-%m-%d') AS emissao
       FROM ctr_pre_notas n JOIN nfs_notas nf ON nf.id = n.nfs_nota_id WHERE n.id = ?`,
    [id],
  );
  const [parcelas]: any = await pool.query('SELECT numero, vencimento, valor FROM ctr_pre_nota_parcelas WHERE pre_nota_id = ? ORDER BY numero', [id]);
  const numero = String(n.numero_nfse ?? `PRE-${id}`);
  const r = await criarTitulo(empresa, {
    pessoa_id: n.pessoa_id, origem: 'avulsa', origem_id: id, numero_documento: numero, data_emissao: n.emissao, data_competencia: n.competencia_nota,
    valor_total: n.valor, historico: `NFS-e ${numero} - ${n.descricao}`.slice(0, 255),
    parcelas: parcelas.map((p: any) => ({ vencimento: p.vencimento, valor: p.valor, documento: `${numero}-${p.numero}/${parcelas.length}` })),
  });
  if (r.status >= 400) falha(`Financeiro: ${r.erro}`);
  await marcar(id, { titulo_id: r.dados.id, situacao: 'concluida', motivo: null });
}

/**
 * Gera uma pré-nota no ERP. Problema desta nota (cadastro, rejeição, recusa do financeiro) fica em `motivo` e volta 200,
 * para a tela seguir com as outras; serviço fora do ar volta 5xx, e a tela para.
 */
async function gerar(id: unknown, s: SessionData) {
  conferirIntegracoes();
  const empresa = empresaDa(s);
  const uid = Number(s.userId);
  const emitente = await emitenteNfs(uid, empresa);
  let preNota = 0;
  try {
    const { n, documento } = await transacao(async (c) => {
      const n = await travar(c, id, s);
      preNota = n.id;
      if (!Number(n.ok)) falha('Marque a pré-nota como OK antes de gerar.');
      if (n.nfs_nota_id) return { n, documento: null };
      const hoje = await hojeSql(c);
      const competencia = dataCompetencia(n.competencia, hoje) ?? falha(`A competência ${competenciaBr(n.competencia)} ainda não começou: a nota não pode ter competência futura.`);
      const [[p1]]: any = await c.query('SELECT MIN(vencimento) AS vencimento FROM ctr_pre_nota_parcelas WHERE pre_nota_id = ?', [n.id]);
      if (n.situacao !== 'emitindo' && p1.vencimento < hoje) falha('O primeiro vencimento já passou: use Recalcular e confira de novo.');
      const documento = await montarNFSe(c, n, competencia);
      await c.query("UPDATE ctr_pre_notas SET situacao = 'emitindo' WHERE id = ?", [n.id]);
      return { n, documento };
    });
    if (n.situacao !== 'concluida' && (!documento || (await emitir(n, documento, emitente.id, uid)))) await lancarTitulo(n.id, empresa);
  } catch (e: any) {
    if (!(e instanceof ErroHttp) || !preNota) throw e;
    await marcar(preNota, { motivo: e.message.slice(0, 1000) });
    if (e.status >= 500) throw e;
  }
  const [[fim]]: any = await pool.query('SELECT situacao, motivo FROM ctr_pre_notas WHERE id = ?', [preNota]);
  return fim;
}

export function createFaturamentosRouter() {
  const r = Router();

  r.get('/faturamentos', rota(async (_req, _res, s) => {
    const [linhas] = await pool.query(
      `SELECT f.id, f.nome, f.competencia, f.sigla, DATE_FORMAT(f.criado_em, '%Y-%m-%d') AS criado_em,
              COUNT(n.id) AS notas, COALESCE(SUM(n.ok), 0) AS conferidas, COALESCE(SUM(n.situacao = 'concluida'), 0) AS geradas, COALESCE(SUM(n.valor), 0) AS valor
         FROM ctr_faturamentos f LEFT JOIN ctr_pre_notas n ON n.faturamento_id = f.id
        WHERE f.empresa_id = ? GROUP BY f.id ORDER BY f.id DESC`,
      [empresaDa(s)],
    );
    return linhas;
  }));
  r.post('/faturamentos', rota((req, _res, s) => criar(req.body, s)));
  r.get('/faturamentos/:id', rota((req, _res, s) => detalhe(req.params.id, s)));

  r.delete('/faturamentos/:id', rota((req, _res, s) => transacao(async (c) => {
    const [[f]]: any = await c.query('SELECT id FROM ctr_faturamentos WHERE id = ? AND empresa_id = ? FOR UPDATE', [req.params.id, empresaDa(s)]);
    if (!f) falha('Faturamento não encontrado.', 404);
    const [presas]: any = await c.query(`SELECT id, (${EDITAVEL}) AS livre FROM ctr_pre_notas WHERE faturamento_id = ? FOR UPDATE`, [f.id]);
    const n = presas.filter((x: any) => !Number(x.livre)).length;
    if (n) falha(`${n} pré-nota(s) deste faturamento já foram para o ERP: ele não pode ser excluído.`, 409);
    await c.query('DELETE FROM ctr_faturamentos WHERE id = ?', [f.id]);
  })));

  // { ok }: marca ou desmarca todas as que ainda podem mudar
  r.post('/faturamentos/:id/ok', rota(async (req, _res, s) => {
    await pool.query(`UPDATE ctr_pre_notas SET ok = ? WHERE faturamento_id = ? AND empresa_id = ? AND ${EDITAVEL}`, [req.body?.ok === true ? 1 : 0, req.params.id, empresaDa(s)]);
  }));

  r.patch('/pre-notas/:id', rota(async (req, _res, s) => {
    const [u]: any = await pool.query(`UPDATE ctr_pre_notas SET ok = ? WHERE id = ? AND empresa_id = ? AND ${EDITAVEL}`, [req.body?.ok === true ? 1 : 0, req.params.id, empresaDa(s)]);
    if (!u.affectedRows) falha('Esta pré-nota não pode mais ser alterada: recarregue a tela.', 409);
  }));
  r.post('/pre-notas/:id/recalcular', rota((req, _res, s) => recalcular(req.params.id, s)));
  r.post('/pre-notas/:id/gerar', rota((req, _res, s) => gerar(req.params.id, s)));
  r.delete('/pre-notas/:id', rota((req, _res, s) => excluir(req.params.id, s)));

  return r;
}
