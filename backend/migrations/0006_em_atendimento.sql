-- 0006: status "Em Atendimento" na agenda.
--
-- Fluxo da recepção:
--   Agendado -> Aguardando (check-in) -> Em Atendimento -> Finalizado (concluído)
--   Em Atendimento pode voltar para Aguardando (paciente volta à fila).
--   Cancelado / Faltou continuam disponíveis; Finalizado, Cancelado e Faltou
--   são finais.
--
-- "Atrasado" NÃO é status gravado: é como a tela exibe um Agendado cujo
-- horário passou de 30 min. Depois de 12 h sem check-in a API grava 'Faltou'.
--
-- Recria a CHECK de status e a função do trigger (mesma da 0002, só com as
-- transições novas). Idempotente.

ALTER TABLE atendimentos DROP CONSTRAINT IF EXISTS atendimentos_status_check;
ALTER TABLE atendimentos ADD CONSTRAINT atendimentos_status_check
  CHECK (status IN ('Agendado', 'Aguardando', 'Em Atendimento', 'Cancelado', 'Finalizado', 'Faltou'));

CREATE OR REPLACE FUNCTION public.atendimentos_validar()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_fim TIMESTAMPTZ;
    v_conflito RECORD;
    v_bloqueia BOOLEAN := COALESCE(NEW.status, 'Agendado') <> 'Cancelado';
    v_mudou_agenda BOOLEAN := FALSE;
    v_verificar BOOLEAN := FALSE;
    v_finais CONSTANT TEXT[] := ARRAY['Finalizado', 'Cancelado', 'Faltou'];
BEGIN
    -- Duração: só valida quando é gravada/alterada (dados antigos não travam
    -- edições de outros campos, como a evolução clínica).
    IF NEW.duracao_minutos IS NOT NULL AND (NEW.duracao_minutos < 5 OR NEW.duracao_minutos > 480) THEN
        IF TG_OP = 'INSERT' THEN
            RAISE EXCEPTION 'DURACAO_INVALIDA' USING ERRCODE = 'check_violation';
        ELSIF NEW.duracao_minutos IS DISTINCT FROM OLD.duracao_minutos THEN
            RAISE EXCEPTION 'DURACAO_INVALIDA' USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NEW.clinica_id IS DISTINCT FROM OLD.clinica_id THEN
            RAISE EXCEPTION 'ATENDIMENTO_IMUTAVEL|clinica';
        END IF;
        IF NEW.paciente_id IS DISTINCT FROM OLD.paciente_id THEN
            RAISE EXCEPTION 'ATENDIMENTO_IMUTAVEL|paciente';
        END IF;

        v_mudou_agenda := NEW.data_agendada IS DISTINCT FROM OLD.data_agendada
            OR COALESCE(NEW.duracao_minutos, 30) IS DISTINCT FROM COALESCE(OLD.duracao_minutos, 30)
            OR NEW.dentista_id IS DISTINCT FROM OLD.dentista_id;

        IF COALESCE(OLD.status, 'Agendado') = ANY (v_finais) AND v_mudou_agenda THEN
            RAISE EXCEPTION 'ATENDIMENTO_ENCERRADO|%', OLD.status;
        END IF;

        IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
               (COALESCE(OLD.status, 'Agendado') = 'Agendado'
                    AND NEW.status IN ('Aguardando', 'Faltou', 'Cancelado', 'Finalizado'))
            OR (OLD.status = 'Aguardando'
                    AND NEW.status IN ('Em Atendimento', 'Finalizado', 'Cancelado', 'Faltou'))
            OR (OLD.status = 'Em Atendimento'
                    AND NEW.status IN ('Aguardando', 'Finalizado', 'Cancelado'))
        ) THEN
            RAISE EXCEPTION 'TRANSICAO_INVALIDA|%|%', OLD.status, NEW.status;
        END IF;

        v_verificar := v_bloqueia AND NEW.dentista_id IS NOT NULL AND v_mudou_agenda;
    ELSE
        v_verificar := v_bloqueia AND NEW.dentista_id IS NOT NULL;
    END IF;

    IF NOT v_verificar AND NOT (TG_OP = 'INSERT' AND v_bloqueia) THEN
        RETURN NEW;
    END IF;

    -- Serializa as gravações de agenda da clínica (até o fim da transação).
    PERFORM pg_advisory_xact_lock(hashtextextended('bytedonto:agenda:' || NEW.clinica_id::text, 0));

    IF v_verificar THEN
        v_fim := NEW.data_agendada + make_interval(mins => COALESCE(NEW.duracao_minutos, 30));
        SELECT a.data_agendada AS inicio,
               a.data_agendada + make_interval(mins => COALESCE(a.duracao_minutos, 30)) AS fim
          INTO v_conflito
          FROM atendimentos a
         WHERE a.clinica_id = NEW.clinica_id
           AND a.dentista_id = NEW.dentista_id
           AND a.id IS DISTINCT FROM NEW.id
           AND COALESCE(a.status, 'Agendado') <> 'Cancelado'
           AND a.data_agendada < v_fim
           AND a.data_agendada + make_interval(mins => COALESCE(a.duracao_minutos, 30)) > NEW.data_agendada
         ORDER BY a.data_agendada
         LIMIT 1;
        IF FOUND THEN
            RAISE EXCEPTION 'CONFLITO_HORARIO|%|%',
                to_char(v_conflito.inicio AT TIME ZONE 'UTC', 'DD/MM/YYYY HH24:MI'),
                to_char(v_conflito.fim AT TIME ZONE 'UTC', 'HH24:MI')
                USING ERRCODE = 'exclusion_violation';
        END IF;
    END IF;

    IF TG_OP = 'INSERT' AND v_bloqueia AND EXISTS (
        SELECT 1 FROM atendimentos a
         WHERE a.clinica_id = NEW.clinica_id
           AND a.paciente_id = NEW.paciente_id
           AND a.data_agendada = NEW.data_agendada
           AND COALESCE(a.status, 'Agendado') <> 'Cancelado'
    ) THEN
        RAISE EXCEPTION 'AGENDAMENTO_DUPLICADO' USING ERRCODE = 'unique_violation';
    END IF;

    RETURN NEW;
END;
$$;
