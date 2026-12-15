import React, { useCallback, useEffect, useState } from 'react';
import { ListChecks, Trash2 } from 'lucide-react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { FormCrm, Campo, INPUT_CLASS } from '@/components/FormCrm';
import { BotaoAcao, Vazio } from '@/components/MenuAcoes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { api, dataBr, hojeIso, moeda } from '@/lib/api';
import { competenciaBr, MESES } from '@/lib/faturamento';
import { PreNotas } from './PreNotas';

interface Faturamento {
  id: number;
  nome: string;
  competencia: string;
  sigla: string | null;
  criado_em: string;
  notas: number;
  conferidas: number | string;
  geradas: number | string;
  valor: string;
}

export default function FaturamentosPage() {
  const [linhas, setLinhas] = useState<Faturamento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [selecionada, setSelecionada] = useState<number | null>(null);
  const [aberto, setAberto] = useState<number | null>(null);
  const [form, setForm] = useState<{ nome: string; competencia: string; sigla: string } | null>(null);
  const [siglas, setSiglas] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [excluir, setExcluir] = useState<Faturamento | null>(null);

  const carregar = useCallback(async () => {
    try {
      setLinhas(await api<Faturamento[]>('/api/faturamentos'));
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);
  // Também ao voltar das pré-notas: os totais mudaram lá
  useEffect(() => void (aberto === null && carregar()), [carregar, aberto]);

  const abrir = (id: number) => (setSelecionada(id), setAberto(id));

  const novo = async () => {
    setForm({ nome: '', competencia: `${hojeIso().slice(0, 7)}-01`, sigla: '' });
    try {
      const contratos = await api<{ sigla: string | null; ativo: number }[]>('/api/contratos');
      setSiglas([...new Set(contratos.filter((c) => c.ativo && c.sigla).map((c) => c.sigla!))].sort());
    } catch (e: any) {
      setErro(e.message);
    }
  };

  const salvar = async () => {
    setSalvando(true);
    setErro('');
    try {
      const { id } = await api<{ id: number }>('/api/faturamentos', 'POST', form);
      setForm(null);
      abrir(id);
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  };

  const confirmarExcluir = async () => {
    await api(`/api/faturamentos/${excluir!.id}`, 'DELETE');
    setExcluir(null);
    await carregar();
  };

  if (aberto !== null) return <PreNotas id={aberto} onVoltar={() => setAberto(null)} />;

  const ano = form ? Number(form.competencia.slice(0, 4)) : 0;
  const mes = form?.competencia.slice(5, 7) ?? '';
  const anoHoje = Number(hojeIso().slice(0, 4));

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      {form ? (
        <FormCrm id="faturamentos" onSubmit={(e) => (e.preventDefault(), salvar())} onCancel={() => setForm(null)} saving={salvando} rodape="Cria uma pré-nota por contrato que fatura no mês e ainda não foi faturado">
          <Campo rotulo="Nome" span={4}>
            <input autoFocus required maxLength={100} placeholder="Ex.: Faturar tudo da sigla SISTEMA1" value={form.nome} onFocus={(e) => e.target.select()} onChange={(e) => setForm({ ...form, nome: e.target.value })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Mês da competência">
            <select required value={mes} onChange={(e) => setForm({ ...form, competencia: `${ano}-${e.target.value}-01` })} className={INPUT_CLASS}>
              {MESES.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Ano">
            <select required value={ano} onChange={(e) => setForm({ ...form, competencia: `${e.target.value}-${mes}-01` })} className={INPUT_CLASS}>
              {[anoHoje - 1, anoHoje, anoHoje + 1].map((a) => <option key={a}>{a}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Sigla" span={2}>
            <select value={form.sigla} onChange={(e) => setForm({ ...form, sigla: e.target.value })} className={INPUT_CLASS}>
              <option value="">Todos os contratos</option>
              {siglas.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Campo>
        </FormCrm>
      ) : (
        <Lista {...{ linhas, carregando, carregar, selecionada, setSelecionada, novo, abrir, setExcluir }} />
      )}
      {excluir && (
        <ConfirmDialog
          titulo="Excluir faturamento"
          mensagem={`Excluir “${excluir.nome}” e as ${excluir.notas} pré-nota(s) dele? Os contratos ficam livres para faturar de novo em ${competenciaBr(excluir.competencia)}.`}
          onConfirmar={confirmarExcluir}
          onCancelar={() => setExcluir(null)}
        />
      )}
      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
    </div>
  );
}

/** Separada para o botão de recarregar do cabeçalho valer só enquanto a lista está na tela */
function Lista({ linhas, carregando, carregar, selecionada, setSelecionada, novo, abrir, setExcluir }: {
  linhas: Faturamento[]; carregando: boolean; carregar: () => void; selecionada: number | null;
  setSelecionada: (id: number) => void; novo: () => void; abrir: (id: number) => void; setExcluir: (f: Faturamento) => void;
}) {
  useRefreshDaTela(carregar);
  return (
    <ListaCrm
      className="flex-1"
      id="faturamentos"
      linhas={linhas}
      carregando={carregando}
      chave={(r) => r.id}
      selecionada={selecionada}
      onClique={(r) => setSelecionada(r.id)}
      onNovo={novo}
      rotuloNovo="Novo faturamento"
      onEditar={(r) => abrir(r.id)}
      vazio="Nenhum faturamento feito."
      colunas={[
        { key: 'nome', label: 'Nome', largura: 300 },
        { key: 'competencia', label: 'Competência', alinhar: 'centro', largura: 100, render: (r) => competenciaBr(r.competencia) },
        { key: 'sigla', label: 'Sigla', largura: 110, render: (r) => r.sigla ?? 'Todas' },
        { key: 'criado_em', label: 'Feito em', alinhar: 'centro', largura: 90, render: (r) => dataBr(r.criado_em) },
        { key: 'notas', label: 'Pré-notas', alinhar: 'numero', largura: 85 },
        { key: 'conferidas', label: 'OK', alinhar: 'numero', largura: 60 },
        { key: 'geradas', label: 'Geradas', alinhar: 'numero', largura: 75 },
        { key: 'valor', label: 'Valor', alinhar: 'numero', largura: 120, render: (r) => moeda(r.valor) },
      ]}
      acoes={(r) => (
        <>
          <BotaoAcao icone={ListChecks} titulo="Pré-notas" descricao="Conferir as pré-notas e gerar as notas no ERP" onClick={() => abrir(r.id)} />
          {Number(r.geradas) ? <Vazio icone={Trash2} titulo="Excluir" /> : <BotaoAcao icone={Trash2} titulo="Excluir" descricao="Exclui o faturamento e as pré-notas (pede confirmação)" tom="perigo" onClick={() => setExcluir(r)} />}
        </>
      )}
    />
  );
}
