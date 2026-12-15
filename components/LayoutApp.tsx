import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Sidebar from '@/components/Sidebar';
import { TelaHeader } from '@/components/TelaHeader';
import { RodapeSistema } from '@/components/RodapeSistema';

/**
 * Casca das telas logadas, como no Romaneio e no crmWeb: menu, cabeçalho e barra de status ficam aqui, uma vez só,
 * e não são refeitos ao trocar de opção. Cada tela desenha apenas o conteúdo; o título vem da rota.
 */

const TELAS: Record<string, { titulo: string; subtitulo: string; semCabecalho?: boolean }> = {
  '/contratos': { titulo: 'Contratos', subtitulo: 'Contratos mensais dos clientes: valor, meses de faturamento e vencimento' },
  '/faturamentos': { titulo: 'Faturamento', subtitulo: 'Pré-notas do mês: conferir, marcar OK e gerar as notas no ERP' },
  '/reajustes': { titulo: 'Reajuste', subtitulo: 'Reajuste em lote do valor dos contratos e histórico' },
};

/** O botão de recarregar do cabeçalho chama o que a tela ativa registrou */
const RefreshCtx = createContext<{ registrar: (fn: (() => void) | null) => void; setFilha: (f: TelaFilha | null) => void }>({ registrar: () => {}, setFilha: () => {} });

/** Tela aberta de dentro de outra: o cabeçalho mostra "Mãe > título", com a mãe clicável e o Voltar à direita */
interface TelaFilha { titulo: string; subtitulo: string; voltar: () => void }
export function useTelaFilha(titulo: string, subtitulo: string, voltar: () => void) {
  const { setFilha } = useContext(RefreshCtx);
  const ref = useRef(voltar);
  ref.current = voltar;
  useEffect(() => {
    setFilha({ titulo, subtitulo, voltar: () => ref.current() });
    return () => setFilha(null);
  }, [setFilha, titulo, subtitulo]);
}

/** A tela registra como se recarrega (o botão só aparece nas que registram) */
export function useRefreshDaTela(fn: () => void) {
  const { registrar } = useContext(RefreshCtx);
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    registrar(() => ref.current());
    return () => registrar(null);
  }, [registrar]);
}

export const LayoutApp: React.FC = () => {
  const { pathname } = useLocation();
  const [empresa, setEmpresa] = useState<string | undefined>();
  const [nome, setNome] = useState('');
  const [opcoes, setOpcoes] = useState<string[] | null>(null); // opções do menu liberadas pelo perfil (null = todas)
  const [refresh, setRefresh] = useState<(() => void) | null>(null);
  const [filha, setFilha] = useState<TelaFilha | null>(null);
  const registrar = useCallback((fn: (() => void) | null) => setRefresh(() => fn), []);

  const ctx = useMemo(() => ({ registrar, setFilha }), [registrar]);

  useEffect(() => {
    fetch('/api/user')
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => {
        if (!u) return;
        setNome(u.userName || '');
        setEmpresa(u.empresaNome);
        setOpcoes(u.opcoes ?? null);
      })
      .catch(() => {});
  }, []);

  const tela = TELAS[pathname] ?? { titulo: '', subtitulo: '' };
  // Opção do menu fora do perfil (endereço direto): vai para a primeira liberada; nenhuma = aviso no lugar da tela
  const raiz = '/' + pathname.split('/')[1];
  const primeira = opcoes ? Object.keys(TELAS).find((k) => opcoes.includes(k)) : undefined;
  if (opcoes && raiz in TELAS && !opcoes.includes(raiz) && primeira) return <Navigate to={primeira} replace />;
  const semOpcao = !!opcoes && !primeira;
  return (
    <RefreshCtx.Provider value={ctx}>
      <div className="min-h-screen bg-elegant-bg font-sans text-elegant-text">
        <Sidebar userName={nome || 'Admin'} opcoes={opcoes} />
        <div className="lg:ml-[var(--larg-menu)] h-screen flex flex-col min-w-0 overflow-hidden">
          {!tela.semCabecalho && <TelaHeader titulo={filha?.titulo ?? tela.titulo} subtitulo={filha?.subtitulo ?? tela.subtitulo} mae={filha ? { titulo: tela.titulo, voltar: filha.voltar } : undefined} empresaNome={empresa} onRefresh={refresh ?? undefined} />}
          <div className="flex-1 min-h-0 flex flex-col">
            {semOpcao ? <div className="p-8 text-sm text-stone-500">Nenhuma opção deste módulo liberada para o seu perfil.</div> : <Outlet />}
          </div>
          <RodapeSistema />
        </div>
      </div>
    </RefreshCtx.Provider>
  );
};
