"""validators.numero_finito / validar_valor: NaN e Infinity nunca passam."""

import math

import pytest

from app.validators import VALOR_MAXIMO, numero_finito, validar_valor


@pytest.mark.parametrize("valor", ["NaN", "nan", "Infinity", "-inf", "1e999", float("nan"), math.inf,
                                   10 ** 400, None, "", "abc", True, False, [], {}])
def test_numero_finito_recusa(valor):
    with pytest.raises(ValueError):
        numero_finito(valor)


@pytest.mark.parametrize("valor,esperado", [("10", 10.0), (2.5, 2.5), (0, 0.0), ("-3", -3.0), (" 7 ", 7.0)])
def test_numero_finito_aceita(valor, esperado):
    assert numero_finito(valor) == esperado


@pytest.mark.parametrize("valor", ["NaN", "Infinity", 0, -1, VALOR_MAXIMO + 1])
def test_validar_valor_recusa(valor):
    with pytest.raises(ValueError):
        validar_valor(valor)


def test_validar_valor_aceita_limite():
    assert validar_valor(VALOR_MAXIMO) == VALOR_MAXIMO


# ---- Permissões: só o booleano True libera --------------------------------------

@pytest.mark.parametrize("valor,esperado", [
    (True, True), (False, False), ("false", False), ("true", False), (1, False), ("", False), (None, False),
])
def test_tem_permissao_so_aceita_booleano(valor, esperado):
    from app.auth_utils import tem_permissao
    ctx = {"papel": "Recepção", "permissoes": {"ver_financeiro": valor}}
    assert tem_permissao(ctx, "ver_financeiro") is esperado
