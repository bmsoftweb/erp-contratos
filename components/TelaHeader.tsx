
import React from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';

/** Cabeçalho da tela, igual ao do Romaneio: empresa • título, subtítulo e o botão de recarregar à direita */
export const TelaHeader: React.FC<{ titulo: string; subtitulo: string; empresaNome?: string; onRefresh?: () => void; mae?: { titulo: string; voltar: () => void } }> = ({ titulo, subtitulo, empresaNome, onRefresh, mae }) => (
  <header className="h-[var(--altura-topo)] shrink-0 z-20 bg-white dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800">
    <div className="h-full pl-14 pr-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100 leading-tight truncate">
          {empresaNome && (
            <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider mr-2 hidden sm:inline">{empresaNome} •</span>
          )}
          {mae && (
            <>
              <button type="button" onClick={mae.voltar} className="text-stone-500 dark:text-stone-400 hover:text-blue-600 dark:hover:text-blue-400 hover:underline cursor-pointer">{mae.titulo}</button>
              <span className="mx-1.5 text-stone-400 font-normal">&gt;</span>
            </>
          )}
          {titulo}
        </h2>
        <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate hidden sm:block">{subtitulo}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
      {mae && (
        <button type="button" onClick={mae.voltar} title={`Voltar para ${mae.titulo}`} className="flex items-center gap-1.5 px-3 h-[34px] rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer">
          <ArrowLeft className="w-4 h-4" /> Voltar
        </button>
      )}
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          title="Recarregar os dados desta tela"
          className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer shrink-0"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      )}
      </div>
    </div>
  </header>
);
