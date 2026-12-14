"""DELETE /api/clinicas/<id> — exclusão definitiva de uma clínica pelo dono."""
import uuid

import pytest

from tests.apoio import auth, consultar, executar


def _nova_clinica(client, dono, nome="Clínica B"):
    r = client.post("/api/clinicas/", headers=auth(dono["token"]), json={"nome": nome})
    assert r.status_code == 201, r.get_json()
    return r.get_json()["id"]


def _contar(tabela, clinica_id):
    return consultar(f"SELECT count(*) FROM {tabela} WHERE clinica_id = %s", (clinica_id,))[0][0]


@pytest.fixture
def clinica_cheia(client, cenario):
    """Clínica A com equipe, paciente, consulta, lançamento e auditoria; e uma B."""
    dono = cenario.dono()
    a = dono["clinica_id"]
    espec = cenario.membro(dono, "Especialista")
    recep = cenario.membro(dono, "Recepção")
    pac = cenario.paciente(dono)
    h = auth(dono["token"])
    r = client.post("/api/consultas/", headers=h, json={
        "paciente_id": pac["id"], "dentista_id": espec["id"], "data_agendada": "2026-05-04T10:00:00"})
    assert r.status_code == 201, r.get_json()
    r = client.post("/api/financeiro/", headers=h, json={"paciente_id": pac["id"], "valor": 80})
    assert r.status_code == 201, r.get_json()
    executar(
        "INSERT INTO auditoria_prontuario (clinica_id, paciente_id, usuario_id, tabela, registro_id, acao)"
        " VALUES (%s, %s, %s, 'pacientes', %s, 'UPDATE')",
        (a, pac["id"], espec["id"], pac["id"]),
    )
    b = _nova_clinica(client, dono)
    return {"dono": dono, "a": a, "b": b, "membros": [espec["id"], recep["id"]], "h": h}


def test_dono_exclui_clinica_ativa_e_tudo_dela_sai(client, clinica_cheia):
    c = clinica_cheia
    # Volta a clínica A para ativa: excluir a ativa precisa trocar para a B.
    assert client.put(f"/api/clinicas/{c['a']}/ativar", headers=c["h"]).status_code == 200

    r = client.delete(f"/api/clinicas/{c['a']}", headers=c["h"])
    assert r.status_code == 200, r.get_json()
    assert r.get_json()["clinica_ativa_id"] == c["b"]

    assert consultar("SELECT count(*) FROM clinicas WHERE id = %s", (c["a"],))[0][0] == 0
    for tabela in ("pacientes", "atendimentos", "faturamento", "auditoria_prontuario"):
        assert _contar(tabela, c["a"]) == 0, tabela
    # Equipe da clínica removida do perfil e do Auth; o dono continua, na B.
    for membro in c["membros"]:
        assert consultar("SELECT count(*) FROM usuarios WHERE id = %s", (membro,))[0][0] == 0
        assert consultar("SELECT count(*) FROM auth.users WHERE id = %s", (membro,))[0][0] == 0
    assert consultar("SELECT clinica_id FROM usuarios WHERE id = %s", (c["dono"]["id"],))[0][0] == uuid.UUID(c["b"])

    lista = client.get("/api/clinicas/", headers=c["h"]).get_json()
    assert [x["id"] for x in lista] == [c["b"]]
    assert lista[0]["ativa"] is True


def test_excluir_clinica_inativa_mantem_a_ativa(client, clinica_cheia):
    c = clinica_cheia  # a B é a ativa (recém-criada)
    r = client.delete(f"/api/clinicas/{c['a']}", headers=c["h"])
    assert r.status_code == 200, r.get_json()
    assert r.get_json()["clinica_ativa_id"] == c["b"]
    assert _contar("pacientes", c["a"]) == 0


def test_nao_exclui_a_unica_clinica(client, cenario):
    dono = cenario.dono()
    r = client.delete(f"/api/clinicas/{dono['clinica_id']}", headers=auth(dono["token"]))
    assert r.status_code == 409
    assert "única clínica" in r.get_json()["error"]
    assert consultar("SELECT count(*) FROM clinicas WHERE id = %s", (dono["clinica_id"],))[0][0] == 1


def test_so_o_dono_exclui(client, cenario):
    dono = cenario.dono()
    _nova_clinica(client, dono)
    membro = cenario.membro(dono, "Recepção")
    outro_dono = cenario.dono("Outro")
    _nova_clinica(client, outro_dono)
    alvo = dono["clinica_id"]

    for quem in (membro, outro_dono):
        r = client.delete(f"/api/clinicas/{alvo}", headers=auth(quem["token"]))
        assert r.status_code == 403, r.get_json()
    assert consultar("SELECT count(*) FROM clinicas WHERE id = %s", (alvo,))[0][0] == 1


def test_excluir_clinica_inexistente_e_sem_token(client, cenario):
    dono = cenario.dono()
    r = client.delete(f"/api/clinicas/{uuid.uuid4()}", headers=auth(dono["token"]))
    assert r.status_code == 404
    assert client.delete(f"/api/clinicas/{dono['clinica_id']}").status_code == 401
