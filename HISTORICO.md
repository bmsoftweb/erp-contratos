# Histórico de versões

Mais recente primeiro. PATCH a cada envio ao GitHub; MAJOR/MINOR só quando pedido.

## 0.1.0 — 2026-12-14

Primeiro envio.

- Contratos mensais: cliente, vigência, valor, parcelas, meses de faturamento, dia do vencimento, serviço, série, sigla e observações.
- Faturamento do mês: com nome, competência e sigla, cria uma pré-nota por contrato vigente; o mesmo contrato não é faturado duas vezes no mês.
- Pré-notas: conferência com OK por linha ou todas, parcelas no rodapé, recalcular pelo contrato.
- Gerar notas no ERP: NFS-e pelo erp-nfs e, depois de autorizada, conta a receber no erp-financ; gerar de novo retoma sem duplicar.
- Reajuste em lote por índice e percentual, com prévia, filtro por mês de aniversário e sigla, aviso de menos de 12 meses, histórico e desfazer.
- Banco: tabelas `ctr_*` e módulo `CTR` (`2026-12-14_contratos_tabelas.sql` e `2026-12-14_contratos_reajustes.sql`, em `../extras/`).
