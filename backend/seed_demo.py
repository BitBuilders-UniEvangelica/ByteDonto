"""
ByteDonto — Seed de dados de demonstração (SOMENTE ambiente local).

ATENÇÃO: cada execução APAGA TODOS OS DADOS do banco local (e os arquivos do
storage local) e recria a demonstração do zero. É o mesmo que
`init_db.py --reset`, sem a pergunta de confirmação.

O que é criado:
  - 1 proprietário dono de 2 clínicas:
      * "OdontoByte — Clínica Modelo": vazia (sem equipe, pacientes ou registros)
        e NÃO é a clínica ativa;
      * "Clínica Luz do Dia": a clínica ativa, com tudo abaixo.
  - Equipe da Luz do Dia: 7 membros (5 especialistas + 2 recepção), cada um com
    um conjunto de permissões e um percentual de repasse.
  - 100 pacientes; o primeiro com ficha e prontuário completos (anamnese,
    pressão, ASA, exames, odontograma, histórico de atendimentos e plano).
  - Agenda de HOJE com 8 consultas, uma em cada situação: Cancelado, Faltou,
    Aguardando, Concluído, Em Atendimento, Atrasado e Agendado (x2).
  - Estoque: 2 fornecedores e 20 itens (10 materiais + 10 insumos), 2 abaixo
    do mínimo e 5 com bastante saída (os "mais consumidos").
  - Financeiro: 50 lançamentos com procedimentos, formas de pagamento e status
    variados, espalhados pelos últimos 6 meses.

Segurança:
  - Só roda com APP_ENV=development (ou local) explícito, DATA_BACKEND=local e
    DATABASE_URL apontando para a própria máquina. Nunca no Railway/produção.
  - Nenhum e-mail ou senha fica no código: tudo vem de variáveis de ambiente
    (veja backend/.env.example, seção "Seed de demonstração"). Os membros extras
    da equipe usam o e-mail da conta-base com um número (ex.: espec.demo2@...)
    e a MESMA senha da conta-base do papel.
  - Não imprime senhas.

Como rodar (dentro de backend/):
    APP_ENV=development DATA_BACKEND=local venv/bin/python seed_demo.py
"""
import os
import random
import shutil
import sys
from datetime import date, datetime, timedelta, timezone

AMBIENTES_PERMITIDOS = {"development", "local"}
SENHA_MIN_SEED = 12

# Sorteios reproduzíveis: rodar de novo gera os mesmos nomes, CPFs e valores.
rng = random.Random(20261214)


class SeedBloqueado(RuntimeError):
    """O seed não pode rodar neste ambiente/configuração."""


def verificar_ambiente(env=None):
    """Bloqueia a execução fora de ambiente local. Default-deny."""
    env = os.environ if env is None else env
    if env.get("RAILWAY_ENVIRONMENT") or env.get("RAILWAY_ENVIRONMENT_NAME") or env.get("RAILWAY_PROJECT_ID"):
        raise SeedBloqueado("Ambiente Railway detectado — o seed de demonstração nunca roda em deploy.")
    app_env = (env.get("APP_ENV") or "").strip().lower()
    if app_env not in AMBIENTES_PERMITIDOS:
        raise SeedBloqueado(
            "O seed só roda com APP_ENV=development (ou local) definido explicitamente. "
            f"APP_ENV atual: {app_env or '(não definido)'}."
        )


def ler_configuracao(env=None):
    """Lê e valida as contas-base do seed a partir do ambiente."""
    env = os.environ if env is None else env
    contas = {}
    faltando = []
    for chave, papel in (("OWNER", "Dono"), ("RECEPCAO", "Recepção"), ("ESPECIALISTA", "Especialista")):
        email = (env.get(f"SEED_{chave}_EMAIL") or "").strip()
        senha = env.get(f"SEED_{chave}_PASSWORD") or ""
        if not email:
            faltando.append(f"SEED_{chave}_EMAIL")
        if not senha:
            faltando.append(f"SEED_{chave}_PASSWORD")
        elif len(senha) < SENHA_MIN_SEED:
            raise SeedBloqueado(f"SEED_{chave}_PASSWORD deve ter no mínimo {SENHA_MIN_SEED} caracteres.")
        if email and "@" not in email:
            raise SeedBloqueado(f"SEED_{chave}_EMAIL inválido.")
        contas[chave] = {"email": email, "senha": senha, "papel": papel}
    if faltando:
        raise SeedBloqueado("Variáveis ausentes: " + ", ".join(faltando) + ". Veja backend/.env.example.")
    emails = [c["email"].lower() for c in contas.values()]
    if len(set(emails)) != len(emails):
        raise SeedBloqueado("Os e-mails SEED_*_EMAIL precisam ser diferentes entre si.")
    contas["OWNER"]["nome"] = (env.get("SEED_OWNER_NOME") or "Proprietário Demo").strip()
    return contas


def email_numerado(email, n):
    """espec.demo@example.com, 2 -> espec.demo2@example.com"""
    local, dominio = email.split("@", 1)
    return f"{local}{n}@{dominio}"


admin = None  # cliente da camada de dados criado em main(), após as verificações


CNPJ_DEMO = "11222333000181"


def gerar_cnpj():
    """Gera um CNPJ válido (matriz 0001, dígitos verificadores corretos)."""
    base = [rng.randint(0, 9) for _ in range(8)] + [0, 0, 0, 1]

    def dv(nums):
        pesos = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2][-len(nums):]
        resto = sum(n * p for n, p in zip(nums, pesos)) % 11
        return 0 if resto < 2 else 11 - resto

    d1 = dv(base)
    d2 = dv(base + [d1])
    return "".join(map(str, base + [d1, d2]))


def gerar_cpf():
    """Gera um CPF válido (com dígitos verificadores corretos)."""
    base = [rng.randint(0, 9) for _ in range(9)]

    def dv(nums):
        peso = len(nums) + 1
        soma = sum(p * (peso - i) for i, p in enumerate(nums))
        resto = soma % 11
        return 0 if resto < 2 else 11 - resto

    d1 = dv(base)
    d2 = dv(base + [d1])
    return "".join(map(str, base + [d1, d2]))


def criar_conta(email, senha):
    """Cria a conta no Auth (o banco acabou de ser zerado) e devolve o id."""
    novo = admin.auth.admin.create_user({"email": email, "password": senha, "email_confirm": True})
    return novo.user.id


def iso(dt):
    """Horário de parede da clínica gravado como UTC (convenção da agenda, ver app/horarios.py)."""
    from app.horarios import para_banco
    return para_banco(dt.replace(tzinfo=None, second=0, microsecond=0).isoformat(timespec="seconds"))


def instante_utc(dt):
    """created_at / pago_em: instantes reais (UTC) a partir de um horário de parede da clínica."""
    from app.horarios import fuso
    return dt.replace(tzinfo=fuso()).astimezone(timezone.utc).isoformat()


# ---- Limpeza ---------------------------------------------------------------------

def zerar_banco():
    """Aplica schema + migrations (idempotente) e esvazia todas as tabelas do app e
    do auth local, além do storage de arquivos. Só no modo local."""
    import psycopg
    from psycopg import sql
    from config import Config, problemas_url_banco_local
    from init_db import aplicar_schema

    if (Config.DATA_BACKEND or "").strip().lower() != "local":
        raise SeedBloqueado("O seed apaga o banco inteiro: só roda com DATA_BACKEND=local.")
    problemas = problemas_url_banco_local(Config.DATABASE_URL)
    if problemas:
        raise SeedBloqueado("DATABASE_URL recusada: " + "; ".join(problemas))

    with psycopg.connect(Config.DATABASE_URL, autocommit=True) as conn:
        aplicar_schema(conn)  # garante as migrations mais novas (ex.: pago_em, Em Atendimento)
        tabelas = conn.execute(
            "SELECT schemaname, tablename FROM pg_tables WHERE schemaname IN ('public', 'auth')"
        ).fetchall()
        if tabelas:
            conn.execute(sql.SQL("TRUNCATE {} RESTART IDENTITY CASCADE").format(
                sql.SQL(", ").join(sql.Identifier(s, t) for s, t in tabelas)))
    if os.path.isdir(Config.STORAGE_DIR):
        shutil.rmtree(Config.STORAGE_DIR)
    # Se o seed rodar dentro do processo da API (testes), o cache de leituras também.
    from app import cache
    cache.limpar_tudo()


# ---- Dados fixos -------------------------------------------------------------------

CLINICA_LUZ = {
    "nome_fantasia": "Clínica Luz do Dia",
    "razao_social": "Luz do Dia Odontologia Integrada LTDA",
    "telefone": "6232104050",
    "resumo": "Odontologia integrada para toda a família: prevenção, estética, implantes e ortodontia.",
    "redes_sociais": {"instagram": "@clinicaluzdodia.demo", "site": "https://luzdodia.example.com"},
    "endereco": {"cep": "74150040", "rua": "Avenida T-4", "numero": "1200", "bairro": "Setor Bueno",
                 "cidade": "Goiânia", "estado": "GO", "pais": "Brasil"},
}

CLINICA_MODELO = {
    "nome_fantasia": "OdontoByte — Clínica Modelo",
    "razao_social": "OdontoByte Serviços Odontológicos LTDA",
    "telefone": "1133224455",
    "endereco": {"rua": "Av. Paulista", "numero": "1000", "cidade": "São Paulo", "estado": "SP", "pais": "Brasil"},
}

# Equipe da Luz do Dia. O 1º de cada papel usa a conta-base do .env.
#   (nome, papel, CRO, % repasse, ajustes sobre as permissões padrão do papel)
EQUIPE = [
    ("Dr. Bruno Especialista (Demo)", "Especialista", "CRO-GO 12345", 40,
     {"ver_financeiro": True}),                                   # sócio: vê o financeiro
    ("Dra. Carla Mendes", "Especialista", "CRO-GO 23456", 35, {}),  # padrão
    ("Dr. Diego Rocha", "Especialista", "CRO-GO 34567", 30,
     {"estoque": False}),                                         # não mexe no estoque
    ("Dra. Fernanda Lima", "Especialista", "CRO-GO 45678", 30,
     {"agendar_consultas": True, "editar_pacientes": True}),      # também agenda e edita cadastro
    ("Dr. Gustavo Prado", "Especialista", "CRO-GO 56789", 25,
     {"esterilizacao": False}),                                   # sem esterilização
    ("Ana Recepção (Demo)", "Recepção", None, 0, {}),             # padrão (vê financeiro)
    ("Bianca Souza", "Recepção", None, 0,
     {"ver_financeiro": False, "cancelar_consultas": False}),     # recepção júnior
]

NOMES_F = ["Ana", "Beatriz", "Camila", "Daniela", "Eduarda", "Fernanda", "Gabriela", "Helena", "Isabela",
           "Juliana", "Larissa", "Mariana", "Natália", "Patrícia", "Rafaela", "Sofia", "Tatiane", "Vitória"]
NOMES_M = ["André", "Bruno", "Carlos", "Diego", "Eduardo", "Felipe", "Gustavo", "Henrique", "Igor",
           "João", "Lucas", "Marcelo", "Nicolas", "Otávio", "Pedro", "Rafael", "Thiago", "Vinícius"]
SOBRENOMES = ["Almeida", "Barbosa", "Cardoso", "Castro", "Costa", "Dias", "Fernandes", "Gomes", "Lima",
              "Martins", "Melo", "Moreira", "Nunes", "Oliveira", "Pereira", "Ribeiro", "Rocha", "Santos",
              "Silva", "Souza", "Teixeira", "Vieira"]
BAIRROS = ["Setor Bueno", "Setor Marista", "Setor Oeste", "Jardim Goiás", "Setor Sul", "Vila Nova", "Setor Coimbra"]
RUAS = ["Rua T-27", "Rua 9", "Avenida Assis Chateaubriand", "Rua C-140", "Avenida Jamel Cecílio", "Rua 1129"]
ALERGIAS = ["Nega"] * 7 + ["Penicilina", "Dipirona", "Látex", "Iodo"]
CONDICOES = ["Nenhuma"] * 7 + ["Hipertensão controlada", "Diabetes tipo 2", "Asma leve", "Hipotireoidismo"]
MEDICACOES = ["Nenhuma"] * 7 + ["Losartana 50 mg", "Metformina 850 mg", "Levotiroxina 50 mcg", "Salbutamol (SOS)"]

# (procedimento, valor) — usados na agenda, no plano e no financeiro.
PROCEDIMENTOS = [
    ("Consulta de avaliação", 150.0), ("Profilaxia e raspagem", 220.0), ("Restauração em resina", 300.0),
    ("Tratamento de canal (molar)", 1100.0), ("Extração simples", 280.0), ("Clareamento a laser", 900.0),
    ("Aplicação de flúor", 90.0), ("Manutenção ortodôntica", 180.0), ("Coroa de porcelana", 1600.0),
    ("Implante unitário", 3200.0),
]
TIPOS_ATENDIMENTO = ["Avaliação", "Retorno", "Procedimento", "Emergência", "Manutenção"]
FORMAS = ["Pix", "Cartão Crédito", "Cartão Débito", "Dinheiro", "Convênio"]


# ---- Estoque de demonstração ------------------------------------------------------
# Fornecedores com contatos fictícios (domínio example.com, telefone 0000).
FORNECEDORES_DEMO = [
    {"nome": "Dental Sul Distribuidora (Demo)", "telefone": "1130000001", "email": "vendas.dentalsul@example.com"},
    {"nome": "OdontoMax Suprimentos (Demo)", "telefone": "1130000002", "email": "pedidos.odontomax@example.com"},
]

# (nome, categoria, unidade, estoque_minimo, entrada, saidas, fornecedor, localizacao, validade_meses)
#   entrada        -> quantidade da compra inicial (há ~40 dias)
#   saidas         -> lista de baixas por uso nos últimos 30 dias (soma = consumo)
#   validade_meses -> só para insumos (lote com validade); None = sem validade
# Perfil: 5 itens com muito consumo (top 5 de "mais consumidos"), 2 itens com
# saldo abaixo do mínimo (alerta), o resto com saldo folgado e pouco ou nenhum uso.
ITENS_DEMO = [
    # --- Materiais (10) ---
    ("Espelho clínico nº 5",            "Material", "un",     4,  20, [],                 0, "Armário 1 - Gaveta A", None),
    ("Sonda exploradora nº 5",          "Material", "un",     4,  18, [],                 0, "Armário 1 - Gaveta A", None),
    ("Pinça clínica",                   "Material", "un",     4,  16, [],                 0, "Armário 1 - Gaveta B", None),
    ("Cureta de Gracey 5/6",            "Material", "un",     2,  10, [],                 1, "Armário 1 - Gaveta B", None),
    ("Broca diamantada 1012",           "Material", "un",    10,  60, [6, 5, 4],          1, "Armário 2 - Gaveta A", None),
    ("Porta-agulha Mayo-Hegar",         "Material", "un",     2,   6, [],                 0, "Armário 1 - Gaveta C", None),
    ("Seringa carpule",                 "Material", "un",     3,  10, [],                 0, "Armário 1 - Gaveta C", None),
    ("Moldeira de alumínio (kit)",      "Material", "cx",     1,   4, [],                 1, "Armário 3",            None),
    ("Matriz metálica em rolo",         "Material", "rolo",   3,   2, [],                 1, "Armário 2 - Gaveta B", None),  # abaixo do mínimo
    ("Tira de lixa de poliéster",       "Material", "pct",    2,  12, [1],                1, "Armário 2 - Gaveta B", None),
    # --- Insumos (10) ---
    ("Luva de procedimento M",          "Insumo",   "par",   50, 400, [40, 35, 30, 30, 25], 0, "Almoxarifado",       12),
    ("Máscara descartável tripla",      "Insumo",   "un",    40, 300, [30, 25, 25, 20],     0, "Almoxarifado",       18),
    ("Sugador descartável",             "Insumo",   "un",    30, 200, [20, 18, 15, 12],     0, "Almoxarifado",       24),
    ("Anestésico lidocaína 2%",         "Insumo",   "ampola", 20, 100, [12, 10, 8, 6],      1, "Armário 4 - Refrigerado", 10),
    ("Resina composta A2",              "Insumo",   "seringa", 3,  15, [1],               1, "Armário 2 - Gaveta C", 14),
    ("Ácido fosfórico 37%",             "Insumo",   "seringa", 3,  10, [1],               1, "Armário 2 - Gaveta C", 12),
    ("Adesivo dentinário",              "Insumo",   "frasco",  2,   6, [],                1, "Armário 2 - Gaveta C", 12),
    ("Algodão em rolete",               "Insumo",   "pct",     5,  20, [2],               0, "Almoxarifado",       24),
    ("Hipoclorito de sódio 1%",         "Insumo",   "l",       3,   2, [],                0, "Armário 4",          8),   # abaixo do mínimo
    ("Fio de sutura seda 4-0",          "Insumo",   "cx",      2,   5, [],                1, "Armário 1 - Gaveta C", 20),
]


# ---- Etapas ------------------------------------------------------------------------

def _criar_clinicas(owner_id):
    luz = admin.table("clinicas").insert({**CLINICA_LUZ, "cnpj": gerar_cnpj(), "dono_id": owner_id}).execute().data[0]
    modelo = admin.table("clinicas").insert({**CLINICA_MODELO, "cnpj": CNPJ_DEMO, "dono_id": owner_id}).execute().data[0]
    return luz["id"], modelo["id"]


def _criar_equipe(contas, clinica_id, PERMISSOES_PADRAO):
    """Devolve ({'Especialista': [...], 'Recepção': [...]}, linhas para o resumo)."""
    base = {"Especialista": contas["ESPECIALISTA"], "Recepção": contas["RECEPCAO"]}
    contador = {"Especialista": 0, "Recepção": 0}
    por_papel = {"Especialista": [], "Recepção": []}
    resumo = []
    for nome, papel, cro, repasse, ajustes in EQUIPE:
        contador[papel] += 1
        n = contador[papel]
        conta = base[papel]
        email = conta["email"] if n == 1 else email_numerado(conta["email"], n)
        uid = criar_conta(email, conta["senha"])
        perfil = {
            "id": uid, "nome": nome, "papel": papel, "clinica_id": clinica_id,
            "permissoes": {**PERMISSOES_PADRAO[papel], **ajustes},
            "percentual_repasse": repasse,
        }
        if cro:
            perfil["cro"] = cro
        admin.table("usuarios").insert(perfil).execute()
        por_papel[papel].append({"id": uid, "nome": nome})
        resumo.append((papel, nome, email, f"SEED_{'ESPECIALISTA' if papel == 'Especialista' else 'RECEPCAO'}_PASSWORD"))
    return por_papel, resumo


def _paciente_completo(clinica_id, hoje):
    """Paciente nº 1: todos os campos da ficha e do prontuário preenchidos."""
    return {
        "clinica_id": clinica_id, "nome": "Maria Fernanda Souza", "cpf": gerar_cpf(), "rg": "5123456 SSP/GO",
        "data_nascimento": "1988-03-22", "genero": "Feminino", "telefone_whatsapp": "62991234567",
        "email": "maria.souza@example.com", "status": "Ativo",
        "endereco": {"cep": "74215010", "rua": "Rua T-37", "numero": "455", "bairro": "Setor Bueno",
                     "cidade": "Goiânia", "estado": "GO"},
        "anamnese": {
            # Identificação complementar
            "naturalidade": "Anápolis - GO", "nome_mae": "Helena Souza", "profissao": "Professora",
            # Saúde
            "alergias": "Penicilina (urticária)", "condicoes": "Hipertensão controlada",
            "medicacoes": "Losartana 50 mg 1x ao dia", "drogas": "Nega", "cirurgias": "Apendicectomia (2010)",
            "peso_kg": 68, "altura_cm": 165,
            "ultima_visita_dentista": (hoje - timedelta(days=400)).isoformat(),
            "historia_odontologica": "Bruxismo noturno; usa placa miorrelaxante. Sensibilidade em pré-molares.",
            "em_tratamento_medico": True, "tratamento_medico_qual": "Acompanhamento cardiológico semestral",
            "ja_internado": True, "internacao_motivo": "Apendicite (2010)",
            "reacao_anestesia": False, "reacao_anestesia_qual": "",
            "emergencia_nome": "Carlos Souza", "emergencia_telefone": "62997654321",
            # Ficha médica base (prontuário)
            "pressao_arterial_inicial": "130/85", "pressao_data": (hoje - timedelta(days=14)).isoformat(),
            "asa": "2",
            "exame_extraoral": "Sem alterações; ATM sem estalidos, leve hipertrofia de masseter.",
            "exame_intraoral": "Gengivite leve em região anteroinferior; desgaste incisal por bruxismo.",
        },
        "odontograma": {
            "16": {"status": "Hígido", "obs": "Restauração em resina (2023)", "faces": {"centro": "Restaurado"}},
            "26": {"status": "Hígido", "obs": "Cárie oclusal — plano de tratamento", "faces": {"centro": "Carie", "mesial": "Carie"}},
            "36": {"status": "Coroa", "obs": "Coroa de porcelana após canal"},
            "46": {"status": "Hígido", "obs": "Selante", "faces": {"centro": "Selante"}},
            "38": {"status": "Extração Indicada", "obs": "Siso semi-incluso"},
            "48": {"status": "Ausente", "obs": "Extraído em 2015"},
            "11": {"status": "Hígido", "obs": "Desgaste incisal", "faces": {"centro": "Restaurado"}},
        },
    }


def _criar_pacientes(clinica_id, hoje):
    cpfs = set()

    def cpf_unico():
        while True:
            c = gerar_cpf()
            if c not in cpfs:
                cpfs.add(c)
                return c

    primeiro = _paciente_completo(clinica_id, hoje)
    cpfs.add(primeiro["cpf"])
    linhas, nomes = [primeiro], {primeiro["nome"]}
    while len(linhas) < 100:
        feminino = rng.random() < 0.55
        nome = f"{rng.choice(NOMES_F if feminino else NOMES_M)} {rng.choice(SOBRENOMES)} {rng.choice(SOBRENOMES)}"
        if nome in nomes:
            continue
        nomes.add(nome)
        n = len(linhas)
        nascimento = date(rng.randint(1950, 2018), rng.randint(1, 12), rng.randint(1, 28))
        usuario_email = nome.split()[0].lower().translate(str.maketrans("áâãéêíóôõúç", "aaaeeiooouc"))
        linhas.append({
            "clinica_id": clinica_id, "nome": nome, "cpf": cpf_unico(),
            "data_nascimento": nascimento.isoformat(), "genero": "Feminino" if feminino else "Masculino",
            "telefone_whatsapp": f"629{rng.randint(80000000, 99999999)}",
            "email": f"{usuario_email}.{n}@example.com",
            "status": "Inativo" if n % 17 == 0 else "Ativo",
            "endereco": {"cep": f"74{rng.randint(100000, 999999)}", "rua": rng.choice(RUAS),
                         "numero": str(rng.randint(10, 2000)), "bairro": rng.choice(BAIRROS),
                         "cidade": "Goiânia", "estado": "GO"},
            "anamnese": {"alergias": rng.choice(ALERGIAS), "condicoes": rng.choice(CONDICOES),
                         "medicacoes": rng.choice(MEDICACOES),
                         "emergencia_nome": f"{rng.choice(NOMES_F + NOMES_M)} {nome.split()[-1]}",
                         "emergencia_telefone": f"629{rng.randint(80000000, 99999999)}"},
        })
    return admin.table("pacientes").insert(linhas).execute().data


def _historico_do_primeiro(clinica_id, paciente, especialistas, agora):
    """Atendimentos anteriores e plano de tratamento do paciente nº 1. Devolve os
    lançamentos financeiros gerados pelo plano (entram na conta dos 50)."""
    d = lambda dias, h: (agora - timedelta(days=dias)).replace(hour=h, minute=0)  # noqa: E731
    historico = [
        (d(120, 9), especialistas[0], "Avaliação", "Consulta de avaliação, radiografias periapicais.",
         "Paciente relata sensibilidade ao frio no 26. Indicado plano de tratamento."),
        (d(90, 14), especialistas[1], "Procedimento", "Profilaxia e raspagem supragengival.",
         "Boa resposta; orientada técnica de escovação e uso de fio dental."),
        (d(60, 10), especialistas[0], "Procedimento", "Tratamento de canal no 36 (sessão única).",
         "Sem intercorrências. Agendada coroa definitiva."),
        (d(30, 16), especialistas[3], "Procedimento", "Cimentação de coroa de porcelana no 36.",
         "Oclusão ajustada; paciente satisfeita."),
        (d(14, 11), especialistas[0], "Retorno", "Aferição de pressão e revisão.",
         "PA 130/85. Restauração do 26 agendada."),
    ]
    admin.table("atendimentos").insert([
        {"clinica_id": clinica_id, "paciente_id": paciente["id"], "dentista_id": dentista["id"],
         "data_agendada": iso(quando), "duracao_minutos": 60, "status": "Finalizado",
         "tipo_atendimento": tipo, "procedimentos_descritos": proc, "evolucao_clinica": evolucao,
         "queixa_principal": "Sensibilidade ao frio" if tipo == "Avaliação" else None}
        for quando, dentista, tipo, proc, evolucao in historico
    ]).execute()

    plano = admin.table("planos_tratamento").insert({
        "clinica_id": clinica_id, "paciente_id": paciente["id"], "dentista_id": especialistas[0]["id"],
        "titulo": "Reabilitação e controle de bruxismo", "status": "Em Andamento", "valor_total": 3900.00,
        "observacoes": "Paciente hipertensa controlada: aferir PA antes de anestesiar. Alergia a penicilina.",
    }).execute().data[0]
    itens = admin.table("plano_itens").insert([
        {"plano_id": plano["id"], "procedimento": "Tratamento de canal (molar)", "dente": "36",
         "quantidade": 1, "valor_unitario": 1100.00, "status": "Concluido", "ordem": 0},
        {"plano_id": plano["id"], "procedimento": "Coroa de porcelana", "dente": "36",
         "quantidade": 1, "valor_unitario": 1600.00, "status": "Concluido", "ordem": 1},
        {"plano_id": plano["id"], "procedimento": "Restauração em resina", "dente": "26",
         "quantidade": 1, "valor_unitario": 300.00, "status": "Pendente", "ordem": 2},
        {"plano_id": plano["id"], "procedimento": "Extração simples", "dente": "38",
         "quantidade": 1, "valor_unitario": 280.00, "status": "Pendente", "ordem": 3},
        {"plano_id": plano["id"], "procedimento": "Placa miorrelaxante", "dente": None,
         "quantidade": 1, "valor_unitario": 620.00, "status": "Pendente", "ordem": 4},
    ]).execute().data
    # Os dois itens concluídos geraram cobrança (como faz a API ao concluir um item).
    return [
        {"paciente_id": paciente["id"], "dentista": especialistas[0], "plano_item_id": itens[0]["id"],
         "descricao": "Tratamento de canal (molar) (dente 36)", "valor": 1100.00, "status": "Pago",
         "forma": "Cartão Crédito", "criado": d(60, 11)},
        {"paciente_id": paciente["id"], "dentista": especialistas[3], "plano_item_id": itens[1]["id"],
         "descricao": "Coroa de porcelana (dente 36)", "valor": 1600.00, "status": "Pendente",
         "forma": None, "criado": d(30, 17)},
    ]


def _agenda_de_hoje(clinica_id, pacientes, especialistas, agora):
    """8 consultas hoje, uma em cada situação. Horários relativos ao momento em que
    o seed roda, presos ao dia de hoje (rodando perto da meia-noite, algum horário
    pode encostar no início/fim do dia)."""
    inicio_dia = agora.replace(hour=0, minute=0)
    fim_dia = agora.replace(hour=23, minute=30)

    def horario(minutos):
        alvo = agora + timedelta(minutes=minutos)
        alvo = alvo.replace(minute=alvo.minute - alvo.minute % 5)
        return min(max(alvo, inicio_dia), fim_dia)

    # (status gravado, deslocamento em minutos, rótulo exibido)
    roteiro = [
        ("Finalizado", -180, "Concluído"),
        ("Cancelado", -150, "Cancelado"),
        ("Faltou", -120, "Faltou"),
        ("Agendado", -60, "Atrasado"),          # passou 30 min sem check-in: a tela mostra "Atrasado"
        ("Em Atendimento", -25, "Em Atendimento"),
        ("Aguardando", -10, "Aguardando"),
        ("Agendado", 60, "Agendado"),
        ("Agendado", 120, "Agendado"),
    ]
    escolhidos = rng.sample(pacientes[1:], len(roteiro))
    rotulos = []
    for i, ((status, minutos, rotulo), paciente) in enumerate(zip(roteiro, escolhidos)):
        proc, _ = rng.choice(PROCEDIMENTOS)
        base = {
            "clinica_id": clinica_id, "paciente_id": paciente["id"], "data_agendada": iso(horario(minutos)),
            "duracao_minutos": 30, "status": status, "tipo_atendimento": rng.choice(TIPOS_ATENDIMENTO),
            "queixa_principal": proc,
            "procedimentos_descritos": proc if status == "Finalizado" else None,
            "evolucao_clinica": "Procedimento realizado sem intercorrências." if status == "Finalizado" else None,
        }
        # Cada consulta com um especialista; se o horário colidir (perto da
        # meia-noite os horários se juntam), tenta o próximo profissional.
        for k in range(len(especialistas)):
            dentista = especialistas[(i + k) % len(especialistas)]
            try:
                admin.table("atendimentos").insert({**base, "dentista_id": dentista["id"]}).execute()
                break
            except Exception as e:
                if "CONFLITO_HORARIO" not in str(e):
                    raise
        else:
            admin.table("atendimentos").insert(base).execute()  # sem profissional não conflita
        rotulos.append(rotulo)
    return rotulos


def _financeiro(clinica_id, pacientes, especialistas, agora, do_plano):
    """50 lançamentos: os do plano do paciente nº 1 + avulsos variados."""
    lancamentos = list(do_plano)
    # Distribuição de status dos avulsos: maioria pago, alguns pendentes e cancelados.
    status_avulsos = ["Pago"] * 30 + ["Pendente"] * 12 + ["Cancelado"] * 6
    rng.shuffle(status_avulsos)
    for status in status_avulsos[: 50 - len(lancamentos)]:
        proc, valor = rng.choice(PROCEDIMENTOS)
        dente = rng.choice(["11", "14", "16", "21", "24", "26", "36", "37", "46", "47", None])
        criado = (agora - timedelta(days=rng.randint(0, 179))).replace(
            hour=rng.randint(8, 18), minute=rng.choice([0, 15, 30, 45]))
        lancamentos.append({
            "paciente_id": rng.choice(pacientes)["id"], "dentista": rng.choice(especialistas),
            "plano_item_id": None, "descricao": f"{proc} (dente {dente})" if dente else proc,
            "valor": valor, "status": status,
            "forma": rng.choice(FORMAS) if status != "Cancelado" or rng.random() < 0.5 else None,
            "criado": criado,
        })

    linhas = []
    for l in lancamentos:
        pago_em = None
        if l["status"] == "Pago":
            # Pago no mesmo dia ou alguns dias depois, nunca no futuro.
            pago = min(l["criado"] + timedelta(days=rng.choice([0, 0, 0, 1, 3, 7])), agora)
            pago_em = instante_utc(pago)
        linhas.append({
            "clinica_id": clinica_id, "paciente_id": l["paciente_id"],
            "dentista_responsavel": l["dentista"]["id"], "plano_item_id": l["plano_item_id"],
            "valor": l["valor"], "descricao": l["descricao"], "status_pagamento": l["status"],
            "forma_pagamento": l["forma"] if l["status"] == "Pago" else (l["forma"] if l["status"] == "Pendente" else None),
            "created_at": instante_utc(l["criado"]), "pago_em": pago_em,
        })
    # Pago sempre com forma de pagamento.
    for linha in linhas:
        if linha["status_pagamento"] == "Pago" and not linha["forma_pagamento"]:
            linha["forma_pagamento"] = "Pix"
    admin.table("faturamento").insert(linhas).execute()
    contagem = {s: sum(1 for x in linhas if x["status_pagamento"] == s) for s in ("Pago", "Pendente", "Cancelado")}
    return len(linhas), contagem


def _seed_estoque(clinica_id, owner_id, espec_id):
    hoje = date.today()

    fornecedores = []
    for f in FORNECEDORES_DEMO:
        novo = admin.table("fornecedores_estoque").insert({
            "clinica_id": clinica_id, "nome": f["nome"], "cnpj": gerar_cnpj(),
            "telefone": f["telefone"], "email": f["email"],
        }).execute().data[0]
        fornecedores.append(novo["id"])

    baixas = 0
    for n, (nome, categoria, unidade, minimo, entrada, saidas, forn_idx,
            local, validade_meses) in enumerate(ITENS_DEMO, start=1):
        fornecedor_id = fornecedores[forn_idx]
        item = admin.table("itens_estoque").insert({
            "clinica_id": clinica_id, "nome": nome, "categoria": categoria,
            "unidade": unidade, "estoque_minimo": minimo,
            "fornecedor_id": fornecedor_id, "localizacao": local,
        }).execute().data[0]

        # Compra inicial pela mesma função atômica da API (gera lote + movimentação).
        validade = (hoje + timedelta(days=30 * validade_meses)).isoformat() if validade_meses else None
        linha = admin.rpc("estoque_registrar_entrada", {
            "p_clinica_id": clinica_id, "p_item_id": item["id"], "p_quantidade": entrada,
            "p_data": (hoje - timedelta(days=40)).isoformat(),
            "p_lote": f"L{hoje:%y}{n:03d}" if validade else None,
            "p_validade": validade, "p_fornecedor_id": fornecedor_id,
            "p_registrado_por": owner_id, "p_motivo": "Compra / reposição",
            "p_nota_fiscal": f"NF-{1000 + n}", "p_valor_unitario": None,
        }).execute().data[0]
        lote_id = linha["lote"]["id"]

        # Baixas por uso espalhadas nos últimos 30 dias (entram no "mais consumidos").
        for k, qtd in enumerate(saidas):
            admin.rpc("estoque_registrar_saida", {
                "p_clinica_id": clinica_id, "p_item_id": item["id"], "p_lote_id": lote_id,
                "p_quantidade": qtd, "p_data": (hoje - timedelta(days=25 - k * 5)).isoformat(),
                "p_motivo": "Uso em procedimento", "p_responsavel_id": espec_id,
                "p_registrado_por": espec_id, "p_paciente_id": None,
                "p_procedimento": "Atendimento clínico", "p_observacao": None,
            }).execute()
            baixas += 1
    return len(ITENS_DEMO), baixas


# ---- Execução ----------------------------------------------------------------------

def main():
    global admin
    # Carrega o backend/.env antes das travas (sem sobrescrever variáveis já
    # exportadas no shell, que continuam tendo prioridade).
    from dotenv import load_dotenv
    load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))
    try:
        verificar_ambiente()
        contas = ler_configuracao()
    except SeedBloqueado as e:
        print(f"[seed bloqueado] {e}", file=sys.stderr)
        return 2

    # Imports tardios: só depois das travas de ambiente tocamos no banco.
    from config import Config, validar_config
    validar_config(Config)
    try:
        zerar_banco()
    except SeedBloqueado as e:
        print(f"[seed bloqueado] {e}", file=sys.stderr)
        return 2

    from app.database import cliente_admin
    from app.auth_utils import PERMISSOES_PADRAO
    admin = cliente_admin()
    rng.seed(20261214)
    _executar(contas, PERMISSOES_PADRAO)
    return 0


def _executar(contas, PERMISSOES_PADRAO):
    from app import horarios

    print("=" * 60)
    print("ByteDonto — Seed de demonstração")
    print("=" * 60)
    print("\n[0] Banco local zerado (dados e arquivos anteriores apagados).")

    agora = horarios.agora()
    hoje = agora.date()

    owner = contas["OWNER"]
    owner_id = criar_conta(owner["email"], owner["senha"])
    luz_id, _ = _criar_clinicas(owner_id)
    admin.table("usuarios").insert({
        "id": owner_id, "nome": owner["nome"], "papel": "Dono", "clinica_id": luz_id, "permissoes": {},
    }).execute()
    print(f"[1] Proprietário: {owner['email']}")
    print("[2] Clínicas: 'Clínica Luz do Dia' (ativa) e 'OdontoByte — Clínica Modelo' (vazia)")

    equipe, resumo_equipe = _criar_equipe(contas, luz_id, PERMISSOES_PADRAO)
    especialistas = equipe["Especialista"]
    print(f"[3] Equipe: {len(especialistas)} especialistas + {len(equipe['Recepção'])} recepção")

    pacientes = _criar_pacientes(luz_id, hoje)
    do_plano = _historico_do_primeiro(luz_id, pacientes[0], especialistas, agora)
    print(f"[4] Pacientes: {len(pacientes)} (o 1º, {pacientes[0]['nome']}, com ficha e prontuário completos)")

    rotulos = _agenda_de_hoje(luz_id, pacientes, especialistas, agora)
    print(f"[5] Agenda de hoje: {len(rotulos)} consultas — {', '.join(rotulos)}")

    itens, baixas = _seed_estoque(luz_id, owner_id, especialistas[0]["id"])
    print(f"[6] Estoque: {len(FORNECEDORES_DEMO)} fornecedores, {itens} itens, {baixas} saídas de uso "
          "(2 abaixo do mínimo)")

    total, contagem = _financeiro(luz_id, pacientes, especialistas, agora, do_plano)
    print(f"[7] Financeiro: {total} lançamentos — "
          + ", ".join(f"{n} {s.lower()}" for s, n in contagem.items()))

    print("\n" + "=" * 60)
    print("SEED CONCLUÍDO — contas de acesso")
    print("=" * 60)
    print(f"\n  PROPRIETÁRIO (Dono)\n    e-mail: {owner['email']}\n    senha : SEED_OWNER_PASSWORD")
    for papel, nome, email, var in resumo_equipe:
        print(f"\n  {papel.upper()} — {nome}\n    e-mail: {email}\n    senha : {var}")
    print()


if __name__ == "__main__":
    sys.exit(main())
