"""NaN / Infinity não podem ser gravados: o banco (NUMERIC) aceita NaN, mas JSON
não tem NaN — um único lançamento assim derrubava /financeiro, /financeiro/resumo
e /dashboard/metricas da clínica inteira."""

import pytest

from apoio import auth, consultar

pytestmark = pytest.mark.rotas

NAO_FINITOS = ["NaN", "nan", "Infinity", "-Infinity", "inf", "1e999"]


@pytest.fixture
def clinica(cenario):
    dono = cenario.dono()
    return dono, cenario.paciente(dono)


def _corpo_bruto(valor_literal, paciente_id):
    # JSON "estendido" do Python: NaN/Infinity sem aspas no corpo.
    return f'{{"paciente_id": "{paciente_id}", "valor": {valor_literal}}}'


@pytest.mark.parametrize("valor", NAO_FINITOS)
def test_lancamento_com_valor_nao_finito_e_recusado(client, clinica, valor):
    dono, paciente = clinica
    r = client.post("/api/financeiro/", headers=auth(dono["token"]),
                    json={"paciente_id": paciente["id"], "valor": valor})
    assert r.status_code == 400, r.get_data(as_text=True)
    assert consultar("SELECT count(*) FROM faturamento")[0][0] == 0


@pytest.mark.parametrize("literal", ["NaN", "Infinity", "-Infinity"])
def test_literal_nan_no_json_e_recusado(client, clinica, literal):
    dono, paciente = clinica
    r = client.post("/api/financeiro/", headers={**auth(dono["token"]), "Content-Type": "application/json"},
                    data=_corpo_bruto(literal, paciente["id"]))
    assert r.status_code == 400, r.get_data(as_text=True)
    assert consultar("SELECT count(*) FROM faturamento")[0][0] == 0


def test_valor_acima_da_coluna_e_recusado(client, clinica):
    dono, paciente = clinica
    r = client.post("/api/financeiro/", headers=auth(dono["token"]),
                    json={"paciente_id": paciente["id"], "valor": 1e12})
    assert r.status_code == 400


def test_edicao_com_nan_e_recusada_e_telas_continuam_de_pe(client, clinica):
    dono, paciente = clinica
    h = auth(dono["token"])
    lanc = client.post("/api/financeiro/", headers=h, json={"paciente_id": paciente["id"], "valor": 100}).get_json()
    assert client.put(f"/api/financeiro/{lanc['id']}", headers=h, json={"valor": "NaN"}).status_code == 400
    for rota in ("/api/financeiro/", "/api/financeiro/resumo", "/api/dashboard/metricas"):
        assert client.get(rota, headers=h).status_code == 200, rota


def test_banco_recusa_nan_mesmo_por_fora_da_api(clinica):
    """Constraint no banco: protege também gravações diretas (SQL, RPC, scripts)."""
    import psycopg
    from apoio import executar
    dono, paciente = clinica
    with pytest.raises(psycopg.errors.CheckViolation):
        executar("INSERT INTO faturamento (clinica_id, paciente_id, valor) VALUES (%s, %s, 'NaN')",
                 [dono["clinica_id"], paciente["id"]])


@pytest.mark.parametrize("rota,corpo", [
    ("plano", {"quantidade": "NaN", "valor_unitario": 10}),
    ("plano", {"quantidade": 1, "valor_unitario": "Infinity"}),
])
def test_plano_recusa_nao_finitos(client, cenario, rota, corpo):
    dono = cenario.dono()
    espec = cenario.membro(dono, "Especialista")
    paciente = cenario.paciente(dono)
    r = client.post("/api/planos/", headers=auth(espec["token"]), json={
        "paciente_id": paciente["id"], "itens": [{"procedimento": "X", **corpo}]})
    assert r.status_code == 400, r.get_data(as_text=True)


@pytest.mark.parametrize("pct", ["NaN", "Infinity"])
def test_percentual_de_repasse_recusa_nao_finitos(client, cenario, pct):
    dono = cenario.dono()
    espec = cenario.membro(dono, "Especialista")
    r = client.put(f"/api/usuarios/{espec['id']}", headers=auth(dono["token"]), json={"percentual_repasse": pct})
    assert r.status_code == 400, r.get_data(as_text=True)
