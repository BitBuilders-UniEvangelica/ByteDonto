-- ============================================================
-- 0004 — Colunas numéricas não aceitam NaN
-- ============================================================
-- O tipo NUMERIC/DECIMAL do PostgreSQL aceita o valor especial 'NaN', mas
-- JSON não tem NaN. Um único lançamento com valor NaN fazia /financeiro,
-- /financeiro/resumo e /dashboard/metricas devolverem JSON inválido, e a tela
-- quebrava para a clínica inteira. A API já recusa NaN/Infinity
-- (validators.numero_finito); esta migration fecha a porta também para
-- gravações por fora da API (SQL direto, RPC, scripts).
--
-- Para cada coluna:
--   1. linhas que já tenham NaN passam a 0 (NaN não carrega valor nenhum
--      a recuperar, e sem isso a constraint não poderia ser criada);
--   2. cria a CHECK (coluna <> 'NaN'). NULL continua permitido onde já era.
--   Se zerar violar outra regra da coluna (ex.: quantidade > 0), a CHECK é
--   criada NOT VALID (barra gravações novas) e um WARNING pede correção manual.
--
-- IDEMPOTENTE: pode rodar de novo sem efeito (constraint criada só se faltar).
-- ============================================================

DO $$
DECLARE
    alvo RECORD;
    nome_constraint TEXT;
BEGIN
    FOR alvo IN
        SELECT * FROM (VALUES
            ('faturamento',           'valor'),
            ('usuarios',              'percentual_repasse'),
            ('planos_tratamento',     'valor_total'),
            ('plano_itens',           'valor_unitario'),
            ('itens_estoque',         'estoque_minimo'),
            ('lotes_estoque',         'quantidade'),
            ('movimentacoes_estoque', 'quantidade'),
            ('movimentacoes_estoque', 'valor_unitario'),
            ('ciclos_esterilizacao',  'temperatura_c'),
            ('ciclos_esterilizacao',  'pressao_kgf_cm2')
        ) AS t(tabela, coluna)
    LOOP
        -- Pula colunas que não existam nesta base (migrations futuras/antigas).
        CONTINUE WHEN NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = alvo.tabela AND column_name = alvo.coluna
        );

        nome_constraint := alvo.tabela || '_' || alvo.coluna || '_finito';

        CONTINUE WHEN EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = nome_constraint AND conrelid = format('public.%I', alvo.tabela)::regclass
        );

        BEGIN
            EXECUTE format('UPDATE public.%I SET %I = 0 WHERE %I = ''NaN''::numeric',
                           alvo.tabela, alvo.coluna, alvo.coluna);
            EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%I <> ''NaN''::numeric)',
                           alvo.tabela, nome_constraint, alvo.coluna);
        EXCEPTION WHEN check_violation THEN
            -- Zerar violaria outra regra da coluna (ex.: quantidade > 0). Cria a
            -- constraint sem validar as linhas antigas: novas gravações já são
            -- barradas; as antigas precisam de correção manual.
            RAISE WARNING '%.%: há NaN que não pode virar 0; corrija manualmente.', alvo.tabela, alvo.coluna;
            EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%I <> ''NaN''::numeric) NOT VALID',
                           alvo.tabela, nome_constraint, alvo.coluna);
        END;
    END LOOP;
END $$;
