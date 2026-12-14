"""Convenção de horário da agenda (app/horarios.py)."""

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from app import horarios


@pytest.mark.parametrize("entrada,esperado", [
    ("2026-11-10T09:00:00", "2026-11-10T09:00:00"),     # sem fuso: horário de parede
    ("2026-11-10T09:00", "2026-11-10T09:00:00"),
    ("2026-11-10T09:00:00.123456", "2026-11-10T09:00:00"),
    ("2026-11-10T12:00:00Z", "2026-11-10T09:00:00"),    # UTC -> São Paulo (-03:00)
    ("2026-11-10T12:00:00+00:00", "2026-11-10T09:00:00"),
    ("2026-11-10T09:00:00-03:00", "2026-11-10T09:00:00"),
    ("2026-11-10T23:30:00-02:00", "2026-11-10T22:30:00"),
])
def test_normalizar_entrada(entrada, esperado):
    assert horarios.normalizar_entrada(entrada) == esperado


@pytest.mark.parametrize("entrada", [None, "", "  ", "amanhã", "2026-02-30T09:00", "10/11/2026 09:00"])
def test_entrada_invalida(entrada):
    with pytest.raises(ValueError):
        horarios.normalizar_entrada(entrada)


@pytest.mark.parametrize("valor,esperado", [
    ("2026-11-10T09:00:00+00:00", "2026-11-10T09:00:00"),   # como o banco devolve
    ("2026-11-10T09:00:00", "2026-11-10T09:00:00"),
    ("2026-11-10T06:00:00-03:00", "2026-11-10T09:00:00"),
    (None, None), ("", ""),
])
def test_para_saida_sem_fuso(valor, esperado):
    assert horarios.para_saida(valor) == esperado


def test_para_banco_e_ida_e_volta():
    gravado = horarios.para_banco(horarios.normalizar_entrada("2026-11-10T09:00"))
    assert gravado == "2026-11-10T09:00:00+00:00"
    assert horarios.para_saida(gravado) == "2026-11-10T09:00:00"


def test_hoje_e_no_fuso_da_clinica():
    assert horarios.hoje() == datetime.now(ZoneInfo("America/Sao_Paulo")).date()


# ---- coerência data x status ---------------------------------------------------

@pytest.fixture
def relogio(monkeypatch):
    from datetime import datetime
    monkeypatch.setattr(horarios, "agora", lambda: datetime(2026, 12, 13, 10, 0))


@pytest.mark.parametrize("momento", ["2026-12-13T10:00:00", "2026-12-13T10:01:00", "2027-01-01T08:00:00"])
def test_agendado_aceita_agora_e_futuro(relogio, momento):
    assert horarios.validar_momento(momento, "Agendado") == momento


@pytest.mark.parametrize("momento", ["2026-12-13T09:59:00", "2026-01-01T10:00:00", "1999-05-05T10:00:00"])
def test_agendado_recusa_passado(relogio, momento):
    with pytest.raises(ValueError, match="já passou"):
        horarios.validar_momento(momento, "Agendado")


@pytest.mark.parametrize("status", ["Finalizado", "Faltou"])
def test_realizado_aceita_passado_e_hoje(relogio, status):
    horarios.validar_momento("2026-01-01T10:00:00", status)
    horarios.validar_momento("2026-12-13T18:00:00", status)


@pytest.mark.parametrize("status", ["Finalizado", "Faltou"])
def test_realizado_recusa_dia_futuro(relogio, status):
    with pytest.raises(ValueError, match="futuro"):
        horarios.validar_momento("2026-12-14T09:00:00", status)


def test_cancelado_nao_tem_restricao(relogio):
    horarios.validar_momento("2020-01-01T09:00:00", "Cancelado")
    horarios.validar_momento("2030-01-01T09:00:00", "Cancelado")


# ---- Meses do financeiro no fuso da clínica -----------------------------------

@pytest.mark.parametrize("instante,esperado", [
    ("2026-04-01T02:30:00+00:00", "2026-03"),   # 23:30 de 31/03 em Brasília
    ("2026-04-01T03:00:00+00:00", "2026-04"),
    ("2026-04-01T02:30:00", "2026-03"),          # sem fuso = UTC (sessão do banco)
    ("2026-12-15T12:00:00Z", "2026-12"),
    (None, ""),
])
def test_mes_na_clinica(instante, esperado):
    assert horarios.mes_na_clinica(instante) == esperado


def test_inicio_do_mes_utc_e_proximo_mes():
    assert horarios.inicio_do_mes_utc("2026-04") == "2026-04-01T03:00:00+00:00"
    assert horarios.proximo_mes("2026-12") == "2027-01"
    assert horarios.proximo_mes("2026-04") == "2026-05"
