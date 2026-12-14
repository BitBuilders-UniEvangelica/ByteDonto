"""seed_demo.py rodando de verdade no modo local (PostgreSQL de testes).

O seed ZERA o banco e recria a demonstração a cada execução."""

from collections import Counter
from datetime import datetime

import pytest

import seed_demo
from apoio import auth, consultar

pytestmark = pytest.mark.rotas

ENV_OK = {
    "APP_ENV": "development",
    "SEED_OWNER_EMAIL": "dono.demo@example.com", "SEED_OWNER_PASSWORD": "senha-dono-demo-1",
    "SEED_RECEPCAO_EMAIL": "recep.demo@example.com", "SEED_RECEPCAO_PASSWORD": "senha-recep-demo-1",
    "SEED_ESPECIALISTA_EMAIL": "espec.demo@example.com", "SEED_ESPECIALISTA_PASSWORD": "senha-espec-demo-1",
}
AGORA = datetime(2026, 6, 15, 14, 0)  # meio da tarde: a agenda de hoje cabe no dia


@pytest.fixture
def env_seed(monkeypatch):
    for k, v in ENV_OK.items():
        monkeypatch.setenv(k, v)
    from app import horarios
    monkeypatch.setattr(horarios, "agora", lambda: AGORA)


def _login(client, email, senha):
    r = client.post("/api/auth/login", json={"email": email, "password": senha})
    assert r.status_code == 200, r.get_json()
    return r.get_json()


def test_seed_cria_a_demonstracao_completa(client, env_seed, capsys):
    assert seed_demo.main() == 0
    saida = capsys.readouterr().out
    for k in ("SEED_OWNER_PASSWORD", "SEED_RECEPCAO_PASSWORD", "SEED_ESPECIALISTA_PASSWORD"):
        assert ENV_OK[k] not in saida, "o seed não pode imprimir senhas"

    # Clínicas: Luz do Dia é a ativa do dono; a Modelo existe e está vazia.
    clinicas = dict(consultar("SELECT nome_fantasia, id FROM clinicas"))
    assert set(clinicas) == {"Clínica Luz do Dia", "OdontoByte — Clínica Modelo"}
    luz, modelo = clinicas["Clínica Luz do Dia"], clinicas["OdontoByte — Clínica Modelo"]
    dono = _login(client, ENV_OK["SEED_OWNER_EMAIL"], ENV_OK["SEED_OWNER_PASSWORD"])
    assert dono["user"]["clinica_id"] == str(luz)
    for tabela in ("usuarios", "pacientes", "atendimentos", "faturamento", "itens_estoque"):
        assert consultar(f"SELECT count(*) FROM {tabela} WHERE clinica_id = %s", [modelo])[0][0] == 0, tabela

    # Equipe: 5 especialistas + 2 recepção, com permissões diferentes entre si.
    papeis = Counter(p for (p,) in consultar("SELECT papel FROM usuarios WHERE clinica_id = %s", [luz]))
    assert papeis == {"Dono": 1, "Especialista": 5, "Recepção": 2}
    permissoes = {str(p) for (p,) in consultar(
        "SELECT permissoes FROM usuarios WHERE clinica_id = %s AND papel <> 'Dono'", [luz])}
    assert len(permissoes) >= 5, "cada membro com seu conjunto de permissões"
    # Membros extras entram com a senha da conta-base do papel.
    extra = _login(client, "espec.demo2@example.com", ENV_OK["SEED_ESPECIALISTA_PASSWORD"])
    assert extra["user"]["papel"] == "Especialista"
    _login(client, "recep.demo2@example.com", ENV_OK["SEED_RECEPCAO_PASSWORD"])

    # Pacientes: 100; o primeiro com ficha e prontuário completos.
    assert consultar("SELECT count(*) FROM pacientes WHERE clinica_id = %s", [luz])[0][0] == 100
    h = auth(dono["access_token"])
    primeiro = client.get("/api/pacientes/?busca=Maria Fernanda Souza", headers=h).get_json()
    primeiro = primeiro["items"] if isinstance(primeiro, dict) else primeiro
    ficha = client.get(f"/api/pacientes/{primeiro[0]['id']}", headers=h).get_json()
    for campo in ("naturalidade", "nome_mae", "profissao", "pressao_arterial_inicial", "asa",
                  "exame_intraoral", "historia_odontologica", "emergencia_nome"):
        assert ficha["anamnese"].get(campo), campo
    assert len(ficha["odontograma"]) >= 5
    assert ficha["endereco"]["cep"]
    historico = client.get(f"/api/consultas/?paciente_id={ficha['id']}", headers=h).get_json()
    assert len(historico) >= 5
    assert client.get(f"/api/planos/?paciente_id={ficha['id']}", headers=h).get_json()

    # Agenda de hoje: 8 consultas, cada uma com um especialista e um status.
    hoje = client.get("/api/consultas/?data_inicio=2026-06-15&data_fim=2026-06-15", headers=h).get_json()
    assert len(hoje) == 8
    assert all(c["dentista_id"] for c in hoje)
    assert Counter(c["status"] for c in hoje) == {
        "Agendado": 3, "Cancelado": 1, "Faltou": 1, "Aguardando": 1, "Finalizado": 1, "Em Atendimento": 1,
    }
    agendados = sorted(c["data_agendada"][11:16] for c in hoje if c["status"] == "Agendado")
    assert agendados == ["13:00", "15:00", "16:00"], "um atrasado (1 h atrás) e dois no futuro"

    # Financeiro: 50 lançamentos com status e formas variados; pago sempre com data e forma.
    linhas = consultar("SELECT status_pagamento, forma_pagamento, pago_em FROM faturamento WHERE clinica_id = %s", [luz])
    assert len(linhas) == 50
    assert {s for s, _, _ in linhas} == {"Pago", "Pendente", "Cancelado"}
    assert len({f for s, f, _ in linhas if s == "Pago"}) >= 3
    assert all(f and p for s, f, p in linhas if s == "Pago")
    assert all(p is None for s, _, p in linhas if s != "Pago")

    # Estoque, visto pela API como a tela vê.
    assert consultar("SELECT count(*) FROM fornecedores_estoque")[0][0] == 2
    categorias = dict(consultar("SELECT categoria, count(*) FROM itens_estoque GROUP BY categoria"))
    assert categorias == {"Material": 10, "Insumo": 10}
    itens = client.get("/api/estoque/itens", headers=h).get_json()
    itens = itens.get("items", itens.get("itens")) if isinstance(itens, dict) else itens
    assert sorted(i["nome"] for i in itens if i["status"] != "Normal") == [
        "Hipoclorito de sódio 1%", "Matriz metálica em rolo"]
    top = client.get("/api/estoque/resumo", headers=h).get_json()["mais_consumidos"]
    assert [t["nome"] for t in top] == [
        "Luva de procedimento M", "Máscara descartável tripla", "Sugador descartável",
        "Anestésico lidocaína 2%", "Broca diamantada 1012",
    ]


def test_seed_zera_o_banco_e_recria_igual(client, cenario, env_seed):
    # Dados que existiam antes (outra clínica, criada pela API) somem.
    cenario.paciente(cenario.dono())
    assert seed_demo.main() == 0
    primeira = {
        t: consultar(f"SELECT count(*) FROM {t}")[0][0]
        for t in ("auth.users", "clinicas", "usuarios", "pacientes", "atendimentos", "faturamento",
                  "itens_estoque", "movimentacoes_estoque")
    }
    assert primeira["clinicas"] == 2 and primeira["auth.users"] == 8

    assert seed_demo.main() == 0
    segunda = {t: consultar(f"SELECT count(*) FROM {t}")[0][0] for t in primeira}
    assert segunda == primeira, "rodar de novo zera e recria a mesma demonstração"
    assert consultar("SELECT count(*) FROM pacientes WHERE nome = 'Maria Fernanda Souza'")[0][0] == 1


def test_seed_bloqueado_fora_do_ambiente_local_nao_toca_no_banco(client, cenario, monkeypatch, capsys):
    cenario.dono()
    monkeypatch.setenv("APP_ENV", "production")
    assert seed_demo.main() == 2
    assert "bloqueado" in capsys.readouterr().err
    assert consultar("SELECT count(*) FROM auth.users")[0][0] == 1


def test_limpeza_recusa_modo_supabase(client, cenario, monkeypatch):
    """Zerar o banco só existe no modo local: nunca num projeto Supabase."""
    from config import Config
    cenario.dono()
    monkeypatch.setattr(Config, "DATA_BACKEND", "supabase")
    with pytest.raises(seed_demo.SeedBloqueado):
        seed_demo.zerar_banco()
    assert consultar("SELECT count(*) FROM auth.users")[0][0] == 1
