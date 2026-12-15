import React, { useCallback, useEffect, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { BotaoAcao, Vazio } from '@/components/MenuAcoes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { api, dataBr, moeda } from '@/lib/api';
import { NovoReajuste } from './NovoReajuste';

interface Reajuste {
  id: number;
  indice: string;
  percentual: string;
  criado_em: string;
  desfeito_em: string | null;
  usuario: string | null;
  contratos: number;
  valor_anterior: string;
  valor_novo: string;
}
interface Item {
  contrato_id: number;
  cliente: string;
  valor_anterior: string;
  valor_novo: string;
}

export const pct = (v: string) => `${Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}%`;

/** Reajustes feitos; os contratos do selecionado ficam no rodapé */
export default function ReajustesPage() {
  const [novo, setNovo] = useState(false);
  const [selecionada, setSelecionada] = useState<number | null>(null);
  const [sucesso, setSucesso] = useState('');
  return (
    <>
      {novo ? (
        <NovoReajuste
          onVoltar={() => setNovo(false)}
          onAplicado={(id, contratos) => {
            setSelecionada(id);
            setNovo(false);
            setSucesso(`${contratos} contrato(s) reajustado(s).`);
          }}
        />
      ) : (
        <Historico selecionada={selecionada} setSelecionada={setSelecionada} onNovo={() => setNovo(true)} />
      )}
      {sucesso && <AvisoErro tom="sucesso" mensagem={sucesso} onFechar={() => setSucesso('')} />}
    </>
  );
}

function Historico({ selecionada, setSelecionada, onNovo }: { selecionada: number | null; setSelecionada: (id: number) => void; onNovo: () => void }) {
  const [linhas, setLinhas] = useState<Reajuste[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [itens, setItens] = useState<Item[]>([]);
  const [desfazer, setDesfazer] = useState<Reajuste | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    try {
      setLinhas(await api<Reajuste[]>('/api/reajustes'));
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);
  useEffect(() => void carregar(), [carregar]);
  useRefreshDaTela(carregar);

  useEffect(() => {
    setItens([]);
    if (selecionada === null) return;
    let vivo = true;
    api<Item[]>(`/api/reajustes/${selecionada}/itens`).then((i) => vivo && setItens(i)).catch((e) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [selecionada]);

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      <ListaCrm
        className="flex-1"
        id="reajustes"
        linhas={linhas}
        carregando={carregando}
        chave={(r) => r.id}
        selecionada={selecionada}
        onClique={(r) => setSelecionada(r.id)}
        onNovo={onNovo}
        rotuloNovo="Novo reajuste"
        vazio="Nenhum reajuste feito."
        colunas={[
          { key: 'criado_em', label: 'Data', alinhar: 'centro', largura: 100, render: (r) => dataBr(r.criado_em) },
          { key: 'indice', label: 'Índice', largura: 110 },
          { key: 'percentual', label: 'Percentual', alinhar: 'numero', largura: 90, render: (r) => pct(r.percentual) },
          { key: 'contratos', label: 'Contratos', alinhar: 'numero', largura: 85 },
          { key: 'valor_anterior', label: 'Valor anterior', alinhar: 'numero', largura: 120, render: (r) => moeda(r.valor_anterior) },
          { key: 'valor_novo', label: 'Valor novo', alinhar: 'numero', largura: 120, render: (r) => moeda(r.valor_novo) },
          { key: 'usuario', label: 'Usuário', largura: 180 },
          { key: 'desfeito_em', label: 'Desfeito em', alinhar: 'centro', largura: 100, render: (r) => dataBr(r.desfeito_em) },
        ]}
        acoes={(r) =>
          r.desfeito_em
            ? <Vazio icone={Undo2} titulo="Desfazer" />
            : <BotaoAcao icone={Undo2} titulo="Desfazer" descricao="Devolve o valor anterior aos contratos (pede confirmação)" tom="perigo" onClick={() => setDesfazer(r)} />
        }
      />
      {!!itens.length && (
        <div className="shrink-0 h-56 overflow-auto border-t-2 border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900">
          <table className="w-full text-xs border-separate border-spacing-0">
            <thead className="sticky top-0 bg-stone-50 dark:bg-stone-950 text-[10px] uppercase font-semibold text-stone-500 dark:text-stone-400">
              <tr>
                <th className="w-24 px-3 py-2 text-right border-b border-r border-stone-200 dark:border-stone-800">Contrato</th>
                <th className="px-3 py-2 text-left border-b border-r border-stone-200 dark:border-stone-800">Cliente</th>
                <th className="w-36 px-3 py-2 text-right border-b border-r border-stone-200 dark:border-stone-800">Valor anterior</th>
                <th className="w-36 px-3 py-2 text-right border-b border-stone-200 dark:border-stone-800">Valor novo</th>
              </tr>
            </thead>
            <tbody className="text-stone-800 dark:text-stone-200">
              {itens.map((i) => (
                <tr key={i.contrato_id}>
                  <td className="px-3 py-1.5 text-right border-b border-r border-stone-200 dark:border-stone-800">{i.contrato_id}</td>
                  <td className="px-3 py-1.5 border-b border-r border-stone-200 dark:border-stone-800">{i.cliente}</td>
                  <td className="px-3 py-1.5 text-right border-b border-r border-stone-200 dark:border-stone-800">{moeda(i.valor_anterior)}</td>
                  <td className="px-3 py-1.5 text-right border-b border-stone-200 dark:border-stone-800">{moeda(i.valor_novo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {desfazer && (
        <ConfirmDialog
          titulo="Desfazer reajuste"
          mensagem={`Devolver o valor anterior aos ${desfazer.contratos} contrato(s) do reajuste de ${pct(desfazer.percentual)} (${desfazer.indice}) de ${dataBr(desfazer.criado_em)}? Pré-notas já criadas não mudam.`}
          confirmar="Desfazer"
          onConfirmar={async () => {
            await api(`/api/reajustes/${desfazer.id}/desfazer`, 'POST', {});
            setDesfazer(null);
            await carregar();
          }}
          onCancelar={() => setDesfazer(null)}
        />
      )}
      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
    </div>
  );
}
