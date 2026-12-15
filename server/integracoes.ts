import crypto from 'crypto';
import { refBanco } from './banco.js';
import { masterPool as pool } from './db.js';
import { ErroHttp, falha } from './http.js';

/**
 * Chamadas ao erp-nfs (NFS-e) e ao erp-financ (conta a receber), no mesmo contrato do erp-vendas
 * (erp-vendas/doc/contrato-erp-nfe-nfs.md). As duas são idempotentes: repetir não gera outra nota nem outro título.
 */

/** As duas integrações configuradas? Conferido antes de emitir, para não sair nota que não vira título */
export function conferirIntegracoes() {
  const e = process.env;
  if (!e.NFS_URL || (e.NFS_SECRET ?? '').length < 32) falha('Integração com o erp-nfs não configurada (NFS_URL e NFS_SECRET no .env).', 503);
  if (!e.FINANC_URL || (e.FINANC_CHAVE_API ?? '').length < 32) falha('Integração com o erp-financ não configurada (FINANC_URL e FINANC_CHAVE_API no .env).', 503);
}

/** Emitente do erp-nfs para o usuário logado: ele só emite pela empresa do próprio usuário (como no erp-vendas) */
export async function emitenteNfs(uid: number, empresa: number): Promise<{ id: number }> {
  const [[e]]: any = await pool.query(
    `SELECT e.id FROM sys_usuarios u
       JOIN sys_empresas se ON se.id = u.empresa_id
       JOIN nfs_empresas e ON e.cnpj = se.cnpj COLLATE utf8mb4_unicode_ci
      WHERE u.id = ? AND se.id = ? AND u.ativo = 1 AND se.ativo = 1 AND e.ativo = 1 LIMIT 1`,
    [uid, empresa],
  );
  if (e) return e;
  const [[u]]: any = await pool.query('SELECT empresa_id FROM sys_usuarios WHERE id = ?', [uid]);
  return falha(
    Number(u?.empresa_id) !== empresa
      ? 'O erp-nfs só emite pela empresa do próprio usuário: entre com um usuário desta filial.'
      : 'Esta filial não está cadastrada (ou está inativa) como prestador no erp-nfs.',
  );
}

async function chamar(nome: string, url: string, headers: Record<string, string>, corpo: unknown, limiteMs: number) {
  let r: Response;
  try {
    r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(limiteMs) });
  } catch (e: any) {
    const fora = e?.cause?.code === 'ECONNREFUSED';
    throw new ErroHttp(504, fora ? `O ${nome} está fora do ar.` : `Sem resposta do ${nome} (${e?.message ?? e}).`, fora ? 'nao_enviado' : undefined);
  }
  const dados: any = await r.json().catch(() => ({}));
  if (r.status === 401) throw new ErroHttp(502, `O ${nome} recusou a autenticação: confira o segredo e o endereço dele no .env.`, 'nao_enviado');
  if (r.status >= 500) throw new ErroHttp(502, `Erro no ${nome}: ${dados.error ?? r.status}.`);
  const erros = Array.isArray(dados.errosSchema) ? dados.errosSchema.map((x: any) => `• ${typeof x === 'string' ? x : x?.mensagem ?? JSON.stringify(x)}`) : [];
  return { status: r.status, dados, erro: [dados.error || dados.motivo || `HTTP ${r.status}`, ...erros].join('\n') };
}

/** POST /api/emitir do erp-nfs com o token do usuário: base64url({uid, emp, exp}).hmac */
export function emitirNfs(emitente: number, uid: number, referencia: string, documento: unknown) {
  const corpo = Buffer.from(JSON.stringify({ uid: refBanco(uid), emp: emitente, exp: Date.now() + 5 * 60_000 })).toString('base64url');
  const token = `${corpo}.${crypto.createHmac('sha256', process.env.NFS_SECRET!).update(corpo).digest('base64url')}`;
  // 45 s: com os 10 do financeiro, cabe nos 60 s da função da Vercel
  return chamar('erp-nfs', `${process.env.NFS_URL!.replace(/\/+$/, '')}/api/emitir`, { Authorization: `Bearer ${token}` }, { referencia, documento }, 45_000);
}

/** Título a receber no erp-financ; a mesma origem_id devolve o que já existe */
export function criarTitulo(empresa: number, titulo: unknown) {
  return chamar('erp-financ', `${process.env.FINANC_URL!.replace(/\/+$/, '')}/api/financ/receber/titulos`,
    { Authorization: `Bearer ${process.env.FINANC_CHAVE_API}`, 'X-Empresa-Id': String(refBanco(empresa)) }, titulo, 10_000);
}
