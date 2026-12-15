import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { FormCrm, Campo, INPUT_CLASS } from '@/components/FormCrm';
import { CampoPesquisa } from '@/components/CampoPesquisa';
import { PesquisaCatalogo } from '@/components/PesquisaCatalogo';
import { NumberField } from '@/components/NumberField';
import { DateField } from '@/components/DateField';
import { BotaoAcao, Vazio } from '@/components/MenuAcoes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { Toggle } from '@/components/Toggle';
import { api, dataBr, hojeIso, moeda } from '@/lib/api';
import { descreverMeses, MESES, mesesDe } from '@/lib/faturamento';

interface Contrato {
  id?: number;
  pessoa_id: number | null;
  cliente: string;
  servico_id: number | null;
  servico: string;
  sigla: string | null;
  data_inicio: string;
  data_fim: string | null;
  valor: string;
  parcelas: string | number;
  meses: string;
  dia_vencimento: string | number;
  serie_nfs: string | null;
  obs: string | null;
  ativo: number | boolean;
}

const TODOS = MESES.map((_, i) => i + 1).join(',');
const novo = (): Contrato => ({
  pessoa_id: null, cliente: '', servico_id: null, servico: '', sigla: '', data_inicio: hojeIso(), data_fim: null, valor: '', parcelas: 1,
  meses: TODOS, dia_vencimento: '', serie_nfs: '', obs: '', ativo: true,
});

export default function ContratosPage() {
  const [linhas, setLinhas] = useState<Contrato[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [selecionada, setSelecionada] = useState<number | null>(null);
  const [form, setForm] = useState<Contrato | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState('');
  const [erro, setErro] = useState('');
  const [excluir, setExcluir] = useState<Contrato | null>(null);
  const [pesquisa, setPesquisa] = useState<'clientes' | 'produtos' | null>(null);

  const carregar = useCallback(async () => {
    try {
      setLinhas(await api<Contrato[]>('/api/contratos'));
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);
  useEffect(() => void carregar(), [carregar]);
  useRefreshDaTela(carregar);

  const muda = (dados: Partial<Contrato>) => setForm((f) => (f ? { ...f, ...dados } : f));
  const abrir = (c: Contrato) => (setErroForm(''), setForm({ ...c }));
  const sel = (e: React.FocusEvent<HTMLInputElement>) => e.target.select();

  const salvar = async () => {
    if (!form) return;
    setSalvando(true);
    setErroForm('');
    try {
      const { id } = await api<{ id: number }>(form.id ? `/api/contratos/${form.id}` : '/api/contratos', form.id ? 'PATCH' : 'POST', form);
      await carregar();
      setSelecionada(id);
      setForm(null);
    } catch (e: any) {
      setErroForm(e.message);
    } finally {
      setSalvando(false);
    }
  };

  const confirmarExcluir = async () => {
    await api(`/api/contratos/${excluir!.id}`, 'DELETE');
    setExcluir(null);
    await carregar();
  };

  const marcados = form ? mesesDe(form.meses) : [];

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      {form ? (
        <FormCrm
          id="contratos"
          onSubmit={(e) => (e.preventDefault(), salvar())}
          onCancel={() => setForm(null)}
          saving={salvando}
          erro={erroForm}
          onFecharErro={() => setErroForm('')}
          rodape={form.id ? `Contrato #${form.id}` : 'Inclusão'}
        >
          <Campo rotulo="Cliente" span={2}>
            <CampoPesquisa autoFocus={!form.id} obrigatorio texto={form.cliente} vazio="Escolher o cliente…" onAbrir={() => setPesquisa('clientes')} />
          </Campo>
          <Campo rotulo="Serviço" span={2}>
            <CampoPesquisa obrigatorio texto={form.servico_id ? `${form.servico_id} - ${form.servico}` : ''} vazio="Escolher o serviço…" onAbrir={() => setPesquisa('produtos')} />
          </Campo>
          <Campo rotulo="Sigla" dica="Para faturar um grupo de contratos de uma vez, ex.: SISTEMA1">
            <input maxLength={30} value={form.sigla ?? ''} onFocus={sel} onChange={(e) => muda({ sigla: e.target.value.toUpperCase() })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Data início">
            <DateField required value={form.data_inicio} onChange={(v) => muda({ data_inicio: v })} />
          </Campo>
          <Campo rotulo="Data fim" dica="Vazia = sem prazo">
            <DateField value={form.data_fim ?? ''} onChange={(v) => muda({ data_fim: v || null })} />
          </Campo>
          <Campo rotulo="Dia do vencimento" dica="31 = último dia nos meses mais curtos">
            <NumberField required value={form.dia_vencimento} onChange={(v) => muda({ dia_vencimento: v })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Valor" dica="De cada faturamento (de cada nota)">
            <NumberField required scale={2} value={form.valor} onChange={(v) => muda({ valor: v })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Nr. parcelas" dica="Em quantas vezes cada nota é cobrada">
            <NumberField required value={form.parcelas} onChange={(v) => muda({ parcelas: v })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Série NFS" dica="A nota sai na série configurada no erp-nfs">
            <input inputMode="numeric" maxLength={5} value={form.serie_nfs ?? ''} onFocus={sel} onChange={(e) => muda({ serie_nfs: e.target.value.replace(/\D/g, '') })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Ativo">
            <Toggle checked={!!Number(form.ativo)} onChange={(v) => muda({ ativo: v })} />
          </Campo>
          <Campo rotulo="Meses de faturamento" span={4}>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 py-1">
              <Toggle size="sm" label="Todos" checked={marcados.length === 12} onChange={(v) => muda({ meses: v ? TODOS : '' })} />
              {MESES.map((m, i) => (
                <Toggle key={m} size="sm" label={m} checked={marcados.includes(i + 1)} onChange={(v) => muda({ meses: (v ? [...marcados, i + 1].sort((a, b) => a - b) : marcados.filter((x) => x !== i + 1)).join(',') })} />
              ))}
            </div>
          </Campo>
          <Campo rotulo="Observações" span={4} dica="Uso interno: não sai na nota">
            <textarea rows={4} maxLength={5000} value={form.obs ?? ''} onChange={(e) => muda({ obs: e.target.value })} className={INPUT_CLASS} />
          </Campo>
        </FormCrm>
      ) : (
        <ListaCrm
          className="flex-1"
          id="contratos"
          linhas={linhas}
          carregando={carregando}
          chave={(r) => r.id!}
          selecionada={selecionada}
          onClique={(r) => setSelecionada(r.id!)}
          onNovo={() => abrir(novo())}
          onEditar={abrir}
          vazio="Nenhum contrato cadastrado."
          colunas={[
            { key: 'id', label: 'Contrato', alinhar: 'numero', largura: 75 },
            { key: 'cliente', label: 'Cliente', largura: 220 },
            { key: 'sigla', label: 'Sigla', largura: 100 },
            { key: 'servico', label: 'Serviço', largura: 200 },
            { key: 'valor', label: 'Valor', alinhar: 'numero', largura: 100, render: (r) => moeda(r.valor) },
            { key: 'parcelas', label: 'Parcelas', alinhar: 'numero', largura: 75 },
            { key: 'meses', label: 'Meses', largura: 130, render: (r) => descreverMeses(r.meses) },
            { key: 'dia_vencimento', label: 'Dia venc.', alinhar: 'numero', largura: 85 },
            { key: 'data_inicio', label: 'Início', alinhar: 'centro', largura: 100, render: (r) => dataBr(r.data_inicio) },
            { key: 'data_fim', label: 'Fim', alinhar: 'centro', largura: 100, render: (r) => dataBr(r.data_fim) },
            { key: 'serie_nfs', label: 'Série NFS', alinhar: 'numero', largura: 75 },
            { key: 'ativo', label: 'Ativo', alinhar: 'centro', largura: 60, render: (r) => (Number(r.ativo) ? 'Sim' : 'Não') },
          ]}
          acoes={(r) => (
            <>
              <BotaoAcao icone={Pencil} titulo="Editar" descricao="Abre o contrato para edição" onClick={() => abrir(r)} />
              {Number(r.ativo) ? <BotaoAcao icone={Trash2} titulo="Excluir" descricao="Inativa o contrato (pede confirmação)" tom="perigo" onClick={() => setExcluir(r)} /> : <Vazio icone={Trash2} titulo="Excluir" />}
            </>
          )}
        />
      )}
      {pesquisa === 'clientes' && (
        <PesquisaCatalogo tipo="clientes" titulo="Pesquisar cliente" onFechar={() => setPesquisa(null)} onEscolher={(p) => (muda({ pessoa_id: Number(p.id), cliente: p.nome }), setPesquisa(null))} />
      )}
      {pesquisa === 'produtos' && (
        <PesquisaCatalogo tipo="produtos" titulo="Pesquisar serviço" filtros="servico=1" onFechar={() => setPesquisa(null)} onEscolher={(p) => (muda({ servico_id: Number(p.id), servico: p.nome }), setPesquisa(null))} />
      )}
      {excluir && (
        <ConfirmDialog
          titulo="Excluir contrato"
          mensagem={`Excluir o contrato ${excluir.id} de “${excluir.cliente}”? Ele fica inativo e não entra nos próximos faturamentos; os já feitos continuam.`}
          onConfirmar={confirmarExcluir}
          onCancelar={() => setExcluir(null)}
        />
      )}
      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
    </div>
  );
}
