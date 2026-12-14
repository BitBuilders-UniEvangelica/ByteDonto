"""Bugs de regra que estavam abertos na main (questionário do professor).

Cada teste reproduz o defeito original e falharia sem a correção:
  * PUT da recepção apagava a anamnese registrada pelo dentista;
  * quantidade 1,5 no plano era cobrada como 1;
  * trocar o papel de um membro mantinha as permissões do papel antigo;
  * permissão gravada como o texto "false" valia como verdadeiro;
  * receita do mês contava pela data de criação, não do pagamento.
"""

from apoio import auth, consultar, executar
import pytest

pytestmark = pytest.mark.rotas


# ---- Anamnese: PUT parcial não apaga o que outra pessoa registrou -------------

def test_put_de_anamnese_mescla_em_vez_de_substituir(client, cenario):
    dono = cenario.dono()
    recep = cenario.membro(dono, "Recepção")
    pac = cenario.paciente(dono)

    # Dentista acrescenta uma informação clínica à anamnese.
    r = client.put(f"/api/pacientes/{pac['id']}", headers=auth(dono["token"]), json={
        "anamnese": {**pac["anamnese"], "obs_dentista": "Sangramento gengival na 36"},
    })
    assert r.status_code == 200, r.get_json()

    # Recepção corrige só as alergias, sem conhecer a chave do dentista.
    r = client.put(f"/api/pacientes/{pac['id']}", headers=auth(recep["token"]), json={
        "anamnese": {"alergias": "Dipirona"},
    })
    assert r.status_code == 200, r.get_json()

    anamnese = consultar("SELECT anamnese FROM pacientes WHERE id = %s", [pac["id"]])[0][0]
    assert anamnese["alergias"] == "Dipirona"
    assert anamnese["obs_dentista"] == "Sangramento gengival na 36"
    assert anamnese["medicacoes"] == "Nenhuma"


# ---- Plano: quantidade fracionária ---------------------------------------------

def _criar_plano(client, quem, paciente, quantidade):
    return client.post("/api/planos/", headers=auth(quem["token"]), json={
        "paciente_id": paciente["id"], "titulo": "Plano",
        "itens": [{"procedimento": "Restauração", "quantidade": quantidade, "valor_unitario": 100}],
    })


@pytest.mark.parametrize("quantidade", [1.5, "2.5", 0.1])
def test_quantidade_fracionaria_no_plano_e_recusada(client, cenario, quantidade):
    dono = cenario.dono()
    pac = cenario.paciente(dono)
    r = _criar_plano(client, dono, pac, quantidade)
    assert r.status_code == 400
    assert "inteiro" in r.get_json()["error"]


def test_quantidade_inteira_vinda_como_decimal_e_aceita(client, cenario):
    dono = cenario.dono()
    pac = cenario.paciente(dono)
    r = _criar_plano(client, dono, pac, 2.0)
    assert r.status_code == 201, r.get_json()
    plano = r.get_json()
    assert plano["itens"][0]["quantidade"] == 2
    assert float(plano["valor_total"]) == 200.0


# ---- Troca de papel troca as permissões ---------------------------------------

def test_trocar_papel_aplica_permissoes_do_novo_papel(client, cenario):
    dono = cenario.dono()
    recep = cenario.membro(dono, "Recepção")
    pac = cenario.paciente(dono)
    # Recepção não vê prontuário e vê o financeiro.
    assert client.get(f"/api/planos/?paciente_id={pac['id']}", headers=auth(recep["token"])).status_code == 403
    assert client.get("/api/financeiro/", headers=auth(recep["token"])).status_code == 200

    r = client.put(f"/api/usuarios/{recep['id']}", headers=auth(dono["token"]),
                   json={"papel": "Especialista", "cro": "CRO-GO 54321"})
    assert r.status_code == 200, r.get_json()

    # Agora vale o pacote do Especialista: prontuário sim, financeiro não.
    assert client.get(f"/api/planos/?paciente_id={pac['id']}", headers=auth(recep["token"])).status_code == 200
    assert client.get("/api/financeiro/", headers=auth(recep["token"])).status_code == 403


def test_salvar_mesmo_papel_nao_apaga_permissoes_personalizadas(client, cenario):
    dono = cenario.dono()
    espec = cenario.membro(dono, "Especialista")
    r = client.patch(f"/api/usuarios/{espec['id']}/permissoes", headers=auth(dono["token"]),
                     json={"permissoes": {"ver_financeiro": True}})
    assert r.status_code == 200, r.get_json()

    # Edita o nome reenviando o mesmo papel (o que a tela de equipe faz).
    r = client.put(f"/api/usuarios/{espec['id']}", headers=auth(dono["token"]),
                   json={"nome": "Novo Nome", "papel": "Especialista"})
    assert r.status_code == 200, r.get_json()
    assert client.get("/api/financeiro/", headers=auth(espec["token"])).status_code == 200


# ---- Permissão "false" em texto -----------------------------------------------

def test_patch_recusa_permissao_que_nao_e_booleana(client, cenario):
    dono = cenario.dono()
    recep = cenario.membro(dono, "Recepção")
    for valor in ("false", "true", 0, 1, None):
        r = client.patch(f"/api/usuarios/{recep['id']}/permissoes", headers=auth(dono["token"]),
                         json={"permissoes": {"ver_financeiro": valor}})
        assert r.status_code == 400, (valor, r.get_json())


def test_texto_false_gravado_no_banco_nao_concede_acesso(client, cenario):
    """Dado legado/manual: o JSON tem "false" (texto). Antes, bool("false") == True."""
    dono = cenario.dono()
    recep = cenario.membro(dono, "Recepção")
    executar(
        """UPDATE usuarios SET permissoes = permissoes || '{"ver_financeiro": "false"}'::jsonb WHERE id = %s""",
        [recep["id"]],
    )
    assert client.get("/api/financeiro/", headers=auth(recep["token"])).status_code == 403


# ---- Receita do mês pela data do pagamento -------------------------------------

def _lancar(client, dono, paciente, valor, status):
    r = client.post("/api/financeiro/", headers=auth(dono["token"]), json={
        "paciente_id": paciente["id"], "valor": valor, "status_pagamento": status,
    })
    assert r.status_code == 201, r.get_json()
    return r.get_json()


def _pago_em(lancamento_id):
    return consultar("SELECT pago_em FROM faturamento WHERE id = %s", [lancamento_id])[0][0]


def test_pago_em_acompanha_o_status(client, cenario):
    dono = cenario.dono()
    pac = cenario.paciente(dono)
    pago = _lancar(client, dono, pac, 100, "Pago")
    pendente = _lancar(client, dono, pac, 50, "Pendente")
    assert _pago_em(pago["id"]) is not None
    assert _pago_em(pendente["id"]) is None

    h = auth(dono["token"])
    assert client.put(f"/api/financeiro/{pendente['id']}", headers=h, json={"status_pagamento": "Pago"}).status_code == 200
    assert _pago_em(pendente["id"]) is not None

    # Editar outro campo de um lançamento pago não muda a data do pagamento.
    antes = _pago_em(pago["id"])
    assert client.put(f"/api/financeiro/{pago['id']}", headers=h, json={"descricao": "x"}).status_code == 200
    assert client.put(f"/api/financeiro/{pago['id']}", headers=h, json={"status_pagamento": "Pago"}).status_code == 200
    assert _pago_em(pago["id"]) == antes

    # Estornado (volta a pendente/cancelado): deixa de ter data de pagamento.
    assert client.put(f"/api/financeiro/{pago['id']}", headers=h, json={"status_pagamento": "Cancelado"}).status_code == 200
    assert _pago_em(pago["id"]) is None


def test_cobranca_antiga_paga_agora_entra_na_receita_deste_mes(client, cenario):
    """Lançada há 3 meses e paga hoje: é receita DESTE mês (painel, resumo e repasse)."""
    dono = cenario.dono()
    pac = cenario.paciente(dono)
    antiga = _lancar(client, dono, pac, 300, "Pendente")
    executar("UPDATE faturamento SET created_at = NOW() - INTERVAL '90 days' WHERE id = %s", [antiga["id"]])

    h = auth(dono["token"])
    assert client.put(f"/api/financeiro/{antiga['id']}", headers=h, json={"status_pagamento": "Pago"}).status_code == 200

    resumo = client.get("/api/financeiro/resumo", headers=h).get_json()
    assert resumo["pago_mes"] == 300.0
    metricas = client.get("/api/dashboard/metricas", headers=h).get_json()
    assert float(metricas["receita_mes"]) == 300.0


def test_pago_ha_meses_nao_entra_na_receita_deste_mes(client, cenario):
    """Criado hoje mas com pagamento registrado em outro mês: não é receita deste mês."""
    dono = cenario.dono()
    pac = cenario.paciente(dono)
    pago = _lancar(client, dono, pac, 80, "Pago")
    executar("UPDATE faturamento SET pago_em = NOW() - INTERVAL '90 days' WHERE id = %s", [pago["id"]])

    h = auth(dono["token"])
    assert client.get("/api/financeiro/resumo", headers=h).get_json()["pago_mes"] == 0.0
    assert float(client.get("/api/dashboard/metricas", headers=h).get_json()["receita_mes"]) == 0.0
