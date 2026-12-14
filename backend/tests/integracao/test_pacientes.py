"""RF-001 e RF-003 — cadastro de pacientes e isolamento entre clínicas."""

from apoio import auth, gerar_cpf
import pytest

pytestmark = pytest.mark.rotas

ANAMNESE_OK = {"alergias": "Nega", "medicacoes": "Nenhuma", "condicoes": "Nenhuma"}


def _corpo(**extra):
    corpo = {
        "nome": "Paciente",
        "cpf": gerar_cpf(987654321),
        "telefone_whatsapp": "62999990000",
        "data_nascimento": "1990-05-10",
        "anamnese": dict(ANAMNESE_OK),
    }
    corpo.update(extra)
    return corpo


def test_cadastra_paciente_completo(client, cenario):
    dono = cenario.dono()
    r = client.post("/api/pacientes/", json=_corpo(), headers=auth(dono["token"]))
    assert r.status_code == 201
    assert r.get_json()["clinica_id"] == dono["clinica_id"]


def test_recusa_cpf_invalido(client, cenario):
    dono = cenario.dono()
    r = client.post("/api/pacientes/", json=_corpo(cpf="11111111111"), headers=auth(dono["token"]))
    assert r.status_code == 400


def test_exige_anamnese_minima(client, cenario):
    """Sem alergias/medicações/condições declaradas o cadastro é bloqueado."""
    dono = cenario.dono()
    r = client.post("/api/pacientes/", json=_corpo(anamnese={"alergias": "Nega"}),
                    headers=auth(dono["token"]))
    assert r.status_code == 400
    assert "Anamnese incompleta" in r.get_json()["error"]


def test_recusa_data_de_nascimento_no_futuro(client, cenario):
    dono = cenario.dono()
    r = client.post("/api/pacientes/", json=_corpo(data_nascimento="2999-01-01"),
                    headers=auth(dono["token"]))
    assert r.status_code == 400


def test_clinica_nao_ve_paciente_de_outra_clinica(client, cenario):
    dono_a = cenario.dono("Dono A")
    dono_b = cenario.dono("Dono B")
    paciente_a = cenario.paciente(dono_a)

    r = client.get(f"/api/pacientes/{paciente_a['id']}", headers=auth(dono_b["token"]))
    assert r.status_code == 404

    lista_b = client.get("/api/pacientes/", headers=auth(dono_b["token"])).get_json()
    assert paciente_a["id"] not in [p["id"] for p in lista_b["items"]]
    assert lista_b["total"] == 0


# ---- CPF único por clínica -------------------------------------------------------

def _mascarar(cpf):
    return f"{cpf[:3]}.{cpf[3:6]}.{cpf[6:9]}-{cpf[9:]}"


def _cadastrar(client, quem, cpf, nome="Paciente CPF"):
    return client.post("/api/pacientes/", headers=auth(quem["token"]), json={
        "nome": nome, "cpf": cpf, "telefone_whatsapp": "62999990000", "data_nascimento": "1990-05-10",
        "anamnese": {"alergias": "Nega", "medicacoes": "Nenhuma", "condicoes": "Nenhuma"},
    })


def test_cpf_repetido_na_mesma_clinica_e_recusado(client, cenario):
    from apoio import consultar
    dono = cenario.dono()
    cpf = gerar_cpf(987654321)
    assert _cadastrar(client, dono, cpf).status_code == 201
    for variante in (cpf, _mascarar(cpf)):  # com ou sem máscara é o mesmo CPF
        r = _cadastrar(client, dono, variante, nome="Outra Pessoa")
        assert r.status_code == 409, r.get_json()
        assert r.get_json()["codigo"] == "cpf_duplicado"
        assert "CPF" in r.get_json()["error"]
    assert consultar("SELECT count(*) FROM pacientes WHERE cpf = %s", [cpf])[0][0] == 1


def test_mesmo_cpf_em_clinicas_diferentes_e_permitido(client, cenario):
    cpf = gerar_cpf(987654322)
    assert _cadastrar(client, cenario.dono(), cpf).status_code == 201
    assert _cadastrar(client, cenario.dono(), cpf).status_code == 201


def test_edicao_nao_pode_usar_cpf_de_outro_paciente(client, cenario):
    dono = cenario.dono()
    a = _cadastrar(client, dono, gerar_cpf(987654323)).get_json()
    b = _cadastrar(client, dono, gerar_cpf(987654324), nome="Paciente B").get_json()
    h = auth(dono["token"])
    r = client.put(f"/api/pacientes/{b['id']}", headers=h, json={"cpf": a["cpf"]})
    assert r.status_code == 409 and r.get_json()["codigo"] == "cpf_duplicado"
    # Reenviar o próprio CPF (o formulário de edição manda tudo) continua funcionando.
    r = client.put(f"/api/pacientes/{b['id']}", headers=h, json={"cpf": b["cpf"], "nome": "Paciente B2"})
    assert r.status_code == 200, r.get_json()


def test_indice_do_banco_barra_cpf_repetido_mesmo_sem_a_api(client, cenario):
    """Última barreira (migration 0007): vale até para gravações por fora da API."""
    import psycopg
    from apoio import executar
    dono = cenario.dono()
    cpf = gerar_cpf(987654325)
    _cadastrar(client, dono, cpf)
    with pytest.raises(psycopg.errors.UniqueViolation):
        executar("INSERT INTO pacientes (clinica_id, nome, cpf) VALUES (%s, 'Direto', %s)",
                 [dono["clinica_id"], _mascarar(cpf)])


def test_cadastros_simultaneos_com_mesmo_cpf_so_um_passa(app, cenario):
    """Duas requisições ao mesmo tempo passam juntas pela checagem; o índice decide."""
    import threading
    dono = cenario.dono()
    cpf = gerar_cpf(987654326)
    barreira = threading.Barrier(2)
    resultados = []

    def enviar():
        with app.test_client() as c:
            barreira.wait()
            resultados.append(_cadastrar(c, dono, cpf).status_code)

    threads = [threading.Thread(target=enviar) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(resultados) == [201, 409]


# ---- Verificação antecipada (etapa "Dados & Contato" do formulário) ------------

def _disponivel(client, quem, cpf, ignorar=None):
    q = {"cpf": cpf, **({"ignorar": ignorar} if ignorar else {})}
    return client.get("/api/pacientes/cpf-disponivel", query_string=q, headers=auth(quem["token"]))


def test_cpf_disponivel_avisa_cpf_ja_cadastrado_na_clinica(client, cenario):
    dono = cenario.dono()
    cpf = gerar_cpf(987654330)
    r = _disponivel(client, dono, cpf)
    assert r.status_code == 200 and r.get_json()["disponivel"] is True
    paciente = _cadastrar(client, dono, cpf).get_json()
    for variante in (cpf, _mascarar(cpf)):
        r = _disponivel(client, dono, variante)
        assert r.status_code == 200
        assert r.get_json()["disponivel"] is False
        assert "CPF" in r.get_json()["error"]
    # Na edição, o próprio paciente não conta como duplicado.
    assert _disponivel(client, dono, cpf, ignorar=paciente["id"]).get_json()["disponivel"] is True
    # Outra clínica pode usar o mesmo CPF.
    assert _disponivel(client, cenario.dono(), cpf).get_json()["disponivel"] is True


def test_cpf_disponivel_valida_cpf_e_permissao(client, cenario):
    dono = cenario.dono()
    assert _disponivel(client, dono, "123").status_code == 400
    especialista = cenario.membro(dono, "Especialista")  # sem editar_pacientes por padrão
    assert _disponivel(client, especialista, gerar_cpf(987654331)).status_code == 403
    assert client.get("/api/pacientes/cpf-disponivel?cpf=1").status_code == 401
