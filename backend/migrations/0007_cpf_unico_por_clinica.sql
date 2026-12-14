-- 0007: CPF único por paciente dentro de cada clínica.
--
-- A API já recusa CPF repetido na mesma clínica (409, "cpf_duplicado"); este
-- índice é a última barreira, inclusive para dois cadastros enviados ao mesmo
-- tempo. Clínicas diferentes podem ter o mesmo paciente (mesmo CPF).
--
-- O índice compara só os dígitos (a API grava o CPF sem máscara, mas registros
-- antigos podem ter pontos/traço). CPF vazio ou nulo não entra na regra.
--
-- Se o banco JÁ tiver CPFs repetidos numa clínica, o índice não pode ser criado:
-- a migração não falha, só avisa (WARNING) com a quantidade. Resolva os
-- duplicados (mesclar/corrigir os cadastros) e rode esta migração de novo.
-- Idempotente.

DO $$
DECLARE
    v_duplicados INTEGER;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_indexes
                WHERE schemaname = 'public' AND indexname = 'pacientes_cpf_unico_por_clinica') THEN
        RETURN;
    END IF;

    SELECT count(*) INTO v_duplicados FROM (
        SELECT 1 FROM pacientes
         WHERE COALESCE(regexp_replace(cpf, '\D', '', 'g'), '') <> ''
         GROUP BY clinica_id, regexp_replace(cpf, '\D', '', 'g')
        HAVING count(*) > 1
    ) d;

    IF v_duplicados > 0 THEN
        RAISE WARNING 'pacientes: % CPF(s) repetido(s) na mesma clínica; índice único NÃO criado. '
                      'Corrija os cadastros duplicados e aplique a 0007 de novo.', v_duplicados;
        RETURN;
    END IF;

    CREATE UNIQUE INDEX pacientes_cpf_unico_por_clinica
        ON pacientes (clinica_id, (regexp_replace(cpf, '\D', '', 'g')))
     WHERE COALESCE(regexp_replace(cpf, '\D', '', 'g'), '') <> '';
END;
$$;
