import React, { useCallback, useEffect, useState } from 'react';
import { CircleAlert, Loader2, RefreshCw, Send, Trash2 } from 'lucide-react';
import { useRefreshDaTela, useTelaFilha } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { BotaoAcao, Vazio } from '@/components/MenuAcoes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { Toggle } from '@/components/Toggle';
import { api, dataBr, docBr, moeda } from '@/lib/api';
import { competenciaBr } from '@/lib/faturamento';

interface PreNota {
  id: number;
  contrato_id: number;
  cliente: string;
  cpf_cnpj: string;
  servico: string;
  sigla: string | null;
  descricao: string;
  valor: string;
  serie_nfs: string | null;
  ok: number;
  situacao: 'aberta' | 'emitindo' | 'rejeitada' | 'sem_financeiro' | 'concluida';
  motivo: string | null;
  titulo_id: number | null;
  numero_nfse: number | null;
  serie_nota: number | null;
  situacao_nota: string | null;
  parcelas: { numero: number; vencimento: string; valor: string }[];
}
interface Detalhe {
  id: number;
  nome: string;
  competencia: string;
  sigla: string | null;
  avisos: string[];
  homologacao: boolean;
  pre_notas: PreNota[];
}

const CINZA = 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300';
const AMBAR = 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
const VERMELHO = 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300';
const SITUACAO: Record<PreNota['situacao'], [string, string]> = {
  aberta: ['Aberta', CINZA],
  emitindo: ['Sem resposta', AMBAR],
  rejeitada: ['Rejeitada', VERMELHO],
  sem_financeiro: ['Falta o financeiro', AMBAR],
  concluida: ['Gerada', 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'],
};

const editavel = (n: PreNota) => n.situacao === 'aberta' || n.situacao === 'rejeitada';
const cancelada = (n: PreNota) => n.situacao_nota === 'cancelada';
const soma = (notas: PreNota[]) => notas.reduce((s, n) => s + Math.round(Number(n.valor) * 100), 0) / 100;

/** Pré-notas de um faturamento: conferir, marcar OK e gerar NFS-e + financeiro. Parcelas da linha selecionada no rodapé */
export const PreNotas: React.FC<{ id: number; onVoltar: () => void }> = ({ id, onVoltar }) => {
  const [fat, setFat] = useState<Detalhe | null>(null);
  const [selecionada, setSelecionada] = useState<number | null>(null);
  const [erro, setErro] = useState('');
  const [resultado, setResultado] = useState<{ texto: string; tom: 'sucesso' | 'alerta' } | null>(null);
  const [excluir, setExcluir] = useState<PreNota | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [andamento, setAndamento] = useState<{ feitas: number; total: number } | null>(null);

  const carregar = useCallback(async () => {
    try {
      const d = await api<Detalhe>(`/api/faturamentos/${id}`);
      setFat(d);
      setSelecionada((s) => (d.pre_notas.some((n) => n.id === s) ? s : d.pre_notas[0]?.id ?? null));
    } catch (e: any) {
      setErro(e.message);
    }
  }, [id]);
  useEffect(() => void carregar(), [carregar]);
  useRefreshDaTela(carregar);
  useTelaFilha(fat ? `${fat.nome} (${competenciaBr(fat.competencia)})` : 'Pré-notas', 'Confira, marque OK e gere as notas no ERP', onVoltar);

  // Fechar a aba no meio da geração interrompe as que faltam (nada se perde, mas avisa)
  const gerando = !!andamento;
  useEffect(() => {
    if (!gerando) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [gerando]);

  const executar = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e: any) {
      setErro(e.message);
    }
    await carregar();
  };

  const notas = fat?.pre_notas ?? [];
  const aGerar = notas.filter((n) => Number(n.ok) && n.situacao !== 'concluida');
  const livres = notas.filter(editavel);
  const atual = notas.find((n) => n.id === selecionada);

  /** Uma por vez: o número da NFS-e sai em ordem, e o problema de uma não para as outras */
  const gerar = async () => {
    setConfirmar(false);
    setErro('');
    setResultado(null);
    let geradas = 0;
    let feitas = 0;
    try {
      for (const n of aGerar) {
        setAndamento({ feitas, total: aGerar.length });
        const r = await api<{ situacao: string }>(`/api/pre-notas/${n.id}/gerar`, 'POST', {});
        feitas++;
        if (r.situacao === 'concluida') geradas++;
      }
    } catch (e: any) {
      setErro(`Geração interrompida: ${e.message}`);
    }
    setAndamento(null);
    const pendentes = aGerar.length - geradas;
    setResultado(pendentes
      ? { texto: `${geradas} nota(s) gerada(s) e ${pendentes} pendente(s): veja o motivo no rodapé de cada uma.`, tom: 'alerta' }
      : { texto: `${geradas} nota(s) gerada(s) no ERP, com o financeiro.`, tom: 'sucesso' });
    await carregar();
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      {!!fat?.avisos.length && (
        <div className="shrink-0 px-4 py-2 text-xs border-b border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 space-y-1">
          {fat.avisos.map((a) => <p key={a} className="flex items-center gap-2"><CircleAlert className="w-4 h-4 shrink-0" />{a}</p>)}
        </div>
      )}
      <ListaCrm
        className="flex-1"
        id="pre_notas"
        linhas={notas}
        carregando={!fat}
        chave={(n) => n.id}
        selecionada={selecionada}
        onClique={(n) => setSelecionada(n.id)}
        vazio="Nenhuma pré-nota neste faturamento."
        barraExtra={
          <>
            <Toggle size="sm" label="Marcar todas" disabled={!livres.length || gerando} checked={!!livres.length && livres.every((n) => Number(n.ok))} onChange={(ok) => executar(() => api(`/api/faturamentos/${id}/ok`, 'POST', { ok }))} />
            <button
              type="button"
              onClick={() => setConfirmar(true)}
              disabled={!aGerar.length || gerando}
              title={aGerar.length ? 'Emite a NFS-e e lança o financeiro das pré-notas marcadas' : 'Marque OK em ao menos uma pré-nota'}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white px-3 h-[34px] rounded-lg text-xs font-semibold transition-all shadow-xs cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {andamento ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {andamento ? `Gerando ${andamento.feitas + 1} de ${andamento.total}…` : `Gerar notas no ERP (${aGerar.length})`}
            </button>
          </>
        }
        colunas={[
          { key: 'ok', label: 'OK', alinhar: 'centro', largura: 90, render: (n) => <Toggle size="sm" checked={!!Number(n.ok)} disabled={!editavel(n) || gerando} onChange={(ok) => executar(() => api(`/api/pre-notas/${n.id}`, 'PATCH', { ok }))} /> },
          { key: 'situacao', label: 'Situação', alinhar: 'centro', largura: 130, render: (n) => {
            const [texto, cor] = cancelada(n) ? ['Nota cancelada', VERMELHO] : SITUACAO[n.situacao];
            return <span title={n.motivo ?? undefined} className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${cor}`}>{texto}</span>;
          } },
          { key: 'cliente', label: 'Cliente', largura: 220 },
          { key: 'sigla', label: 'Sigla', largura: 90 },
          { key: 'servico', label: 'Serviço', largura: 180 },
          { key: 'valor', label: 'Valor', alinhar: 'numero', largura: 110, render: (n) => moeda(n.valor) },
          { key: 'parcelas', label: 'Parcelas', alinhar: 'numero', largura: 75, render: (n) => n.parcelas.length },
          { key: 'numero_nfse', label: 'NFS-e', alinhar: 'numero', largura: 80 },
          { key: 'titulo_id', label: 'Título', alinhar: 'numero', largura: 75 },
          { key: 'cpf_cnpj', label: 'CPF/CNPJ', largura: 140, render: (n) => docBr(n.cpf_cnpj) },
        ]}
        rodape={(k) => (k === 'valor' && notas.length ? moeda(soma(notas)) : null)}
        acoes={(n) => (
          <>
            {editavel(n) && !gerando ? <BotaoAcao icone={RefreshCw} titulo="Recalcular" descricao="Lê o contrato de novo e refaz os vencimentos a partir de hoje; desmarca o OK" onClick={() => executar(() => api(`/api/pre-notas/${n.id}/recalcular`, 'POST', {}))} /> : <Vazio icone={RefreshCw} titulo="Recalcular" />}
            {(editavel(n) || cancelada(n)) && !gerando ? <BotaoAcao icone={Trash2} titulo="Excluir" descricao="Tira a pré-nota do faturamento (pede confirmação)" tom="perigo" onClick={() => setExcluir(n)} /> : <Vazio icone={Trash2} titulo="Excluir" />}
          </>
        )}
      />

      {/* Rodapé: a pré-nota selecionada, com as parcelas */}
      {atual && (
        <div className="shrink-0 h-56 flex flex-col sm:flex-row border-t-2 border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-auto">
          <div className="sm:flex-1 p-4 text-xs space-y-1.5 min-w-0 text-stone-700 dark:text-stone-200">
            <p className="text-sm font-bold truncate">{atual.cliente}</p>
            <p><span className="text-stone-500 dark:text-stone-400">Descrição na nota:</span> {atual.descricao}</p>
            <p>
              <span className="text-stone-500 dark:text-stone-400">Contrato:</span> {atual.contrato_id}
              <span className="text-stone-500 dark:text-stone-400 ml-4">Série:</span> {atual.serie_nota ?? atual.serie_nfs ?? 'a do erp-nfs'}
              {atual.numero_nfse && <><span className="text-stone-500 dark:text-stone-400 ml-4">NFS-e:</span> {atual.numero_nfse}</>}
            </p>
            {atual.motivo && <p className="whitespace-pre-line font-medium text-rose-700 dark:text-rose-300">{atual.motivo}</p>}
          </div>
          <div className="sm:w-96 shrink-0 sm:overflow-auto sm:border-l border-stone-200 dark:border-stone-800">
            <table className="w-full text-xs border-separate border-spacing-0">
              <thead className="sticky top-0 bg-stone-50 dark:bg-stone-950 text-[10px] uppercase font-semibold text-stone-500 dark:text-stone-400">
                <tr>
                  <th className="px-3 py-2 text-right border-b border-r border-stone-200 dark:border-stone-800">Parcela</th>
                  <th className="px-3 py-2 text-center border-b border-r border-stone-200 dark:border-stone-800">Vencimento</th>
                  <th className="px-3 py-2 text-right border-b border-stone-200 dark:border-stone-800">Valor</th>
                </tr>
              </thead>
              <tbody className="text-stone-800 dark:text-stone-200">
                {atual.parcelas.map((p) => (
                  <tr key={p.numero}>
                    <td className="px-3 py-1.5 text-right border-b border-r border-stone-200 dark:border-stone-800">{p.numero}/{atual.parcelas.length}</td>
                    <td className="px-3 py-1.5 text-center border-b border-r border-stone-200 dark:border-stone-800">{dataBr(p.vencimento)}</td>
                    <td className="px-3 py-1.5 text-right border-b border-stone-200 dark:border-stone-800">{moeda(p.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {confirmar && (
        <ConfirmDialog
          titulo="Gerar notas no ERP"
          mensagem={`Emitir ${aGerar.length} NFS-e (${fat?.homologacao ? 'homologação, sem valor fiscal' : 'ambiente configurado no erp-nfs'}), total de R$ ${moeda(soma(aGerar))}, e lançar as parcelas no contas a receber?`}
          confirmar="Gerar notas"
          tom="normal"
          onConfirmar={() => void gerar()}
          onCancelar={() => setConfirmar(false)}
        />
      )}
      {excluir && (
        <ConfirmDialog
          titulo="Excluir pré-nota"
          mensagem={`Excluir a pré-nota de “${excluir.cliente}”? O contrato fica livre para ser faturado de novo neste mês.`}
          onConfirmar={async () => {
            await api(`/api/pre-notas/${excluir.id}`, 'DELETE');
            setExcluir(null);
            await carregar();
          }}
          onCancelar={() => setExcluir(null)}
        />
      )}
      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
      {resultado && <AvisoErro tom={resultado.tom} mensagem={resultado.texto} onFechar={() => setResultado(null)} />}
    </div>
  );
};
