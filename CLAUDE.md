# ERP-Contratos

@../../_claude/web.md

Contratos mensais do ERP BMsoft: contrato → faturamento do mês → pré-notas conferidas → NFS-e (erp-nfs) e conta a receber (erp-financ).
Modelo Vite + React + Express, copiado do erp-compras. Módulo `CTR` do `sys_modulos`, aberto pelo erp-master. Porta local **3019**.

## Estrutura
- `server.ts` sobe o Express local; `api/index.ts` serve a Vercel. Routers em `server/*.ts`, montados em `server/app.ts`.
- Telas em `app/`: `contratos` e `faturamentos` (as pré-notas são a `PreNotas.tsx`, aberta de dentro da lista; o cabeçalho
  "Faturamento > nome" vem do `useTelaFilha` do `LayoutApp`).
- `lib/faturamento.ts`: parcelas, vencimentos e competência (teste: `npm test`).
- Cópias idênticas, mudou num copie para os outros: `server/banco.ts` (todos os apps) e `server/pesquisaCatalogo.ts`
  (erp-vendas, erp-compras, erp-master).
- Cookie `bm_contratos_sessao`; preferências em `sys_usuarios.config_listas`, chave `contratos_listas`.

## Banco
- DDL só por script datado em `../extras/`, com o par `_reversao.sql`. Tabelas `ctr_*`, por `empresa_id`. Não usa a
  `crm_contratos` (contratos do erp-crm).
- A pré-nota é uma cópia do contrato: mudar o contrato não muda a pré-nota já feita (ação Recalcular). Única por contrato + mês.

## Regras
- `valor` do contrato é o de cada nota, dividido em `parcelas` (sobra de centavos na última). 1º vencimento: o dia do contrato
  no mês da competência, ou no próximo mês em que ainda não passou; dia 31 cai no último dia do mês.
- Competência da nota: hoje no mês corrente, o último dia em mês já fechado; mês futuro não emite.
- Geração (`server/faturamentos.ts`), uma pré-nota por requisição: NFS-e com a referência `CONTRATO-<pre_nota_id>`, e o título só depois
  de autorizada, com origem `avulsa` e `origem_id` = pré-nota. Os dois são idempotentes: gerar de novo retoma, sem duplicar.
- A `serie_nfs` do contrato é só informativa: a nota sai na série configurada no erp-nfs (a tela avisa quando difere).
- Reajuste em lote (`app/reajustes`, `server/reajustes.ts`, conta em `lib/reajuste.ts`): grava o valor novo no contrato e o histórico em
  `ctr_reajustes`/`ctr_reajuste_itens`. Desfazer só enquanto nenhum contrato do lote mudou de valor depois. Vêm marcados os contratos
  com 12 meses do início ou do último reajuste. Não mexe em pré-nota já criada.
- O erp-nfs só emite pela empresa do próprio usuário logado.
