import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { useRefreshDaTela, useTelaFilha } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { Campo, INPUT_CLASS } from '@/components/FormCrm';
import { NumberField } from '@/components/NumberField';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { Toggle } from '@/components/Toggle';
import { api, dataBr, hojeIso, moeda } from '@/lib/api';
import { MESES } from '@/lib/faturamento';
import { completouUmAno, INDICES, reajustar } from '@/lib/reajuste';

interface Contrato {
  id: number;
  cliente: string;
  servico: string;
  sigla: string | null;
  data_inicio: string;
  data_fim: string | null;
  ultimo_reajuste: string | null;
  valor: string;
  ativo: number;
}

const apto = (c: Contrato) => completouUmAno(c.ultimo_reajuste ?? c.data_inicio, hojeIso());
const soma = (valores: string[]) => valores.reduce((s, v) => s + Math.round(Number(v) * 100), 0) / 100;

/** Escolhe índice, percentual e contratos, mostra o valor de antes e depois e aplica */
export const NovoReajuste: React.FC<{ onVoltar: () => void; onAplicado: (id: number, contratos: number) => void }> = ({ onVoltar, onAplicado }) => {
  const [contratos, setContratos] = useState<Contrato[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [indice, setIndice] = useState(INDICES[0]);
  const [percentual, setPercentual] = useState('');
  const [sigla, setSigla] = useState('');
  const [mes, setMes] = useState(hojeIso().slice(5, 7));
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [confirmar, setConfirmar] = useState(false);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    try {
      const hoje = hojeIso();
      setContratos((await api<Contrato[]>('/api/contratos')).filter((c) => c.ativo && (!c.data_fim || c.data_fim >= hoje)));
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);
  useEffect(() => void carregar(), [carregar]);
  useRefreshDaTela(carregar);
  useTelaFilha('Novo reajuste', 'Confira o valor novo e aplique nos contratos marcados', onVoltar);

  const visiveis = useMemo(() => contratos.filter((c) => (!sigla || c.sigla === sigla) && (!mes || c.data_inicio.slice(5, 7) === mes)), [contratos, sigla, mes]);
  // Filtro novo (ou lista recarregada): vêm marcados os que já completaram 12 meses
  useEffect(() => setMarcados(new Set(visiveis.filter(apto).map((c) => c.id))), [visiveis]);

  const siglas = [...new Set(contratos.flatMap((c) => c.sigla ?? []))].sort();
  const linhas = visiveis.map((c) => ({ ...c, novo: reajustar(c.valor, percentual) }));
  const escolhidos = linhas.filter((c) => marcados.has(c.id));
  const cedo = escolhidos.filter((c) => !apto(c)).length;
  const pode = escolhidos.length > 0 && Number(percentual) > 0;

  const alternar = (id: number, v: boolean) =>
    setMarcados((m) => {
      const n = new Set(m);
      if (v) n.add(id);
      else n.delete(id);
      return n;
    });

  const aplicar = async () => {
    try {
      const r = await api<{ id: number; contratos: number }>('/api/reajustes', 'POST', { indice, percentual, contratos: escolhidos.map((c) => ({ id: c.id, valor: c.valor })) });
      onAplicado(r.id, r.contratos);
    } catch (e: any) {
      setConfirmar(false);
      setErro(e.message);
      if (e.codigo === 'mudou') await carregar();
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      <div className="shrink-0 px-4 py-3 grid grid-cols-2 lg:grid-cols-4 gap-4 border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900">
        <Campo rotulo="Índice">
          <select required value={indice} onChange={(e) => setIndice(e.target.value)} className={INPUT_CLASS}>
            {INDICES.map((i) => <option key={i}>{i}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Percentual (%)">
          <NumberField autoFocus required scale={4} value={percentual} onChange={setPercentual} className={INPUT_CLASS} />
        </Campo>
        <Campo rotulo="Mês de aniversário">
          <select value={mes} onChange={(e) => setMes(e.target.value)} className={INPUT_CLASS}>
            <option value="">Todos os meses</option>
            {MESES.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Sigla">
          <select value={sigla} onChange={(e) => setSigla(e.target.value)} className={INPUT_CLASS}>
            <option value="">Todas</option>
            {siglas.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Campo>
      </div>
      <ListaCrm
        className="flex-1"
        id="reajuste_contratos"
        linhas={linhas}
        carregando={carregando}
        chave={(c) => c.id}
        buscar={false}
        vazio="Nenhum contrato ativo com este filtro."
        barraExtra={
          <>
            <Toggle size="sm" label="Marcar todos" disabled={!linhas.length} checked={!!linhas.length && escolhidos.length === linhas.length} onChange={(v) => setMarcados(new Set(v ? linhas.map((c) => c.id) : []))} />
            <button
              type="button"
              onClick={() => setConfirmar(true)}
              disabled={!pode}
              title={pode ? 'Grava o valor novo nos contratos marcados' : 'Informe o percentual e marque ao menos um contrato'}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white px-3 h-[34px] rounded-lg text-xs font-semibold transition-all shadow-xs cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Aplicar reajuste ({escolhidos.length})
            </button>
          </>
        }
        colunas={[
          { key: 'marcado', label: 'Reajustar', alinhar: 'centro', largura: 95, render: (c) => <Toggle size="sm" checked={marcados.has(c.id)} onChange={(v) => alternar(c.id, v)} /> },
          { key: 'id', label: 'Contrato', alinhar: 'numero', largura: 75 },
          { key: 'cliente', label: 'Cliente', largura: 190 },
          { key: 'sigla', label: 'Sigla', largura: 90 },
          { key: 'servico', label: 'Serviço', largura: 130 },
          { key: 'data_inicio', label: 'Início', alinhar: 'centro', largura: 100, render: (c) => dataBr(c.data_inicio) },
          { key: 'ultimo_reajuste', label: 'Último reajuste', alinhar: 'centro', largura: 115, render: (c) => dataBr(c.ultimo_reajuste) },
          { key: 'valor', label: 'Valor atual', alinhar: 'numero', largura: 105, render: (c) => moeda(c.valor) },
          { key: 'novo', label: 'Valor novo', alinhar: 'numero', largura: 105, render: (c) => (marcados.has(c.id) ? <b>{moeda(c.novo)}</b> : '') },
          { key: 'prazo', label: 'Prazo', alinhar: 'centro', largura: 120, render: (c) => (apto(c) ? '' : <span title="Menos de 12 meses do início ou do último reajuste" className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">Menos de 1 ano</span>) },
        ]}
        rodape={(k) => (!escolhidos.length ? null : k === 'valor' ? moeda(soma(escolhidos.map((c) => c.valor))) : k === 'novo' ? moeda(soma(escolhidos.map((c) => c.novo))) : null)}
      />
      {confirmar && (
        <ConfirmDialog
          titulo="Aplicar reajuste"
          mensagem={
            <>
              Reajustar {escolhidos.length} contrato(s) em {Number(percentual).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}% ({indice})? O total passa de R$ {moeda(soma(escolhidos.map((c) => c.valor)))} para R$ {moeda(soma(escolhidos.map((c) => c.novo)))}. Pré-notas já criadas não mudam.
              {cedo > 0 && <span className="block mt-2 font-semibold text-amber-700 dark:text-amber-400">Com menos de 12 meses do início ou do último reajuste: {cedo} contrato(s).</span>}
            </>
          }
          confirmar="Aplicar"
          tom="normal"
          onConfirmar={aplicar}
          onCancelar={() => setConfirmar(false)}
        />
      )}
      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
    </div>
  );
};
