-- 0005: data do pagamento no faturamento.
--
-- A "receita do mês" contava pela data de CRIAÇÃO do lançamento: uma cobrança
-- criada em março e paga em abril entrava na receita de março. A coluna pago_em
-- guarda quando o lançamento passou para 'Pago' e passa a ser a base da receita
-- (painel, tela Financeiro e repasses).
--
-- Lançamentos que já estão pagos não têm essa informação: recebem created_at,
-- que é exatamente o que o sistema usava até aqui (nada muda nos meses antigos).
-- Idempotente.

ALTER TABLE faturamento ADD COLUMN IF NOT EXISTS pago_em TIMESTAMPTZ;

UPDATE faturamento
   SET pago_em = created_at
 WHERE status_pagamento = 'Pago'
   AND pago_em IS NULL;

CREATE INDEX IF NOT EXISTS idx_faturamento_clinica_pago_em
    ON faturamento (clinica_id, pago_em)
 WHERE status_pagamento = 'Pago';
