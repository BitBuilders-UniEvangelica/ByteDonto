import re

from flask import Blueprint, request, jsonify
from app.database import supabase, cliente_admin
from app import cache
from app.auth_utils import get_token, get_contexto, exigir_clinica, tratar_erro, PERMISSOES_PADRAO
from app.validators import numero_finito

supabase_admin = cliente_admin()

usuarios_bp = Blueprint("usuarios", __name__)

# PERMISSOES_PADRAO vem de app.auth_utils (fonte única de verdade do RBAC).

# Campos da equipe visíveis a membros que não são o proprietário (agenda e
# financeiro só precisam identificar o profissional). Permissões, percentual de
# repasse etc. ficam restritos ao Dono.
CAMPOS_EQUIPE_PUBLICOS = {"id", "nome", "papel", "cro", "ativo", "clinica_id"}
# O proprietário gerencia a equipe (permissões, % de repasse) e vê tudo da lista.
COLUNAS_EQUIPE_DONO = "id, clinica_id, nome, papel, cro, ativo, permissoes, percentual_repasse, created_at"
COLUNAS_EQUIPE_PUBLICAS = ", ".join(sorted(CAMPOS_EQUIPE_PUBLICOS))

# CRO no padrão "CRO-UF 12345": sigla do estado (2 letras) + 5 dígitos.
CRO_REGEX = re.compile(r"^CRO-[A-Z]{2} \d{5}$")
MSG_CRO_INVALIDO = "CRO inválido. Use o formato CRO-UF 12345 (ex.: CRO-GO 12345)"


def _normalizar_cro(valor):
    return valor.strip().upper() if isinstance(valor, str) else ""


def get_user_e_clinica(token):
    ctx = get_contexto(token)
    return ctx["user_id"], ctx["clinica_id"], ctx["papel"]


@usuarios_bp.route("/", methods=["GET"])
def listar_equipe():
    """Lista todos os membros da clínica do proprietário autenticado."""
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        ctx = get_contexto(token)
        clinica_id = exigir_clinica(ctx)

        # Só as colunas que cada papel pode ver (o banco nem lê permissões e
        # repasse para quem não é o proprietário).
        colunas = COLUNAS_EQUIPE_DONO if ctx.get("papel") == "Dono" else COLUNAS_EQUIPE_PUBLICAS

        def gerar():
            result = (
                supabase.table("usuarios")
                .select(colunas)
                .eq("clinica_id", clinica_id)
                .order("created_at")
                .execute()
            )
            membros = result.data or []
            if ctx.get("papel") != "Dono":
                membros = [
                    {k: v for k, v in m.items() if k in CAMPOS_EQUIPE_PUBLICOS}
                    for m in membros
                ]
            return membros, 200

        # Profissionais/equipe: lidos em quase toda tela (agenda, financeiro, estoque).
        return cache.responder("usuarios", ctx, gerar)
    except Exception as e:
        return tratar_erro(e)


@usuarios_bp.route("/criar", methods=["POST"])
def criar_membro():
    """
    Proprietário cria conta para um membro da equipe.
    Body: { nome, email, senha, papel }
    Papéis válidos: 'Especialista', 'Recepção'
    """
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        _, clinica_id, papel_solicitante = get_user_e_clinica(token)

        if papel_solicitante != "Dono":
            return jsonify({"error": "Apenas o proprietário pode criar membros"}), 403
        if not clinica_id:
            return jsonify({"error": "Cadastre ou ative uma clínica antes de criar membros"}), 403

        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify({"error": "Corpo da requisição inválido."}), 400

        def _texto(campo):
            valor = data.get(campo)
            return valor.strip() if isinstance(valor, str) else ""

        nome = _texto("nome")
        email = _texto("email")
        senha = _texto("senha")
        papel = _texto("papel")

        if not all([nome, email, senha, papel]):
            return jsonify({"error": "Nome, email, senha e papel são obrigatórios"}), 400

        if papel not in ["Especialista", "Recepção"]:
            return jsonify({"error": "Papel inválido. Use 'Especialista' ou 'Recepção'"}), 400

        if len(senha) < 8:
            return jsonify({"error": "A senha deve ter no mínimo 8 caracteres"}), 400

        # CRO é obrigatório para cirurgiões-dentistas (Especialista).
        cro = _normalizar_cro(data.get("cro")) if papel == "Especialista" else ""
        if papel == "Especialista" and not CRO_REGEX.match(cro):
            return jsonify({"error": MSG_CRO_INVALIDO}), 400

        # Cria o usuário no Supabase Auth usando a service role key
        auth_response = supabase_admin.auth.admin.create_user({
            "email": email,
            "password": senha,
            "email_confirm": True  # Confirma o email automaticamente
        })

        novo_usuario_id = auth_response.user.id

        # Cria o perfil na tabela usuarios vinculado à clínica.
        # 'ativo' não é enviado: a coluna tem default TRUE, então a criação
        # funciona mesmo se a migração 'ativo' ainda não tiver sido aplicada.
        perfil = {
            "id": novo_usuario_id,
            "clinica_id": clinica_id,
            "nome": nome,
            "papel": papel,
            "permissoes": PERMISSOES_PADRAO.get(papel, {}),
        }
        if cro:
            perfil["cro"] = cro

        # Degradação graciosa: se a coluna 'cro' ainda não existir (migração
        # não aplicada), insere sem ela em vez de quebrar o cadastro.
        try:
            supabase_admin.table("usuarios").insert(perfil).execute()
        except Exception as e:
            if "Could not find" in str(e) and "cro" in str(e):
                perfil.pop("cro", None)
                supabase_admin.table("usuarios").insert(perfil).execute()
            else:
                raise

        return jsonify({
            "message": f"Membro '{nome}' criado com sucesso",
            "id": novo_usuario_id,
            "nome": nome,
            "email": email,
            "papel": papel,
        }), 201

    except Exception as e:
        error_msg = str(e)
        if "already been registered" in error_msg or "already registered" in error_msg:
            return jsonify({"error": "Este e-mail já está cadastrado no sistema"}), 409
        return tratar_erro(e)


@usuarios_bp.route("/<usuario_id>", methods=["DELETE"])
def remover_membro(usuario_id):
    """
    Proprietário remove um membro da equipe.
    Deleta o perfil da tabela e o usuário do Auth.
    """
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        solicitante_id, clinica_id, papel_solicitante = get_user_e_clinica(token)

        if papel_solicitante != "Dono":
            return jsonify({"error": "Apenas o proprietário pode remover membros"}), 403

        if usuario_id == solicitante_id:
            return jsonify({"error": "Você não pode remover a si mesmo"}), 400

        # Verifica se o membro pertence à mesma clínica
        membro = supabase.table("usuarios").select("clinica_id, papel").eq("id", usuario_id).maybe_single().execute()
        if not (membro and membro.data) or membro.data["clinica_id"] != clinica_id:
            return jsonify({"error": "Membro não encontrado nesta clínica"}), 404

        if membro.data["papel"] == "Dono":
            return jsonify({"error": "Não é possível remover outro proprietário"}), 403

        # Remove o perfil da tabela usuarios
        supabase_admin.table("usuarios").delete().eq("id", usuario_id).execute()

        # Remove o usuário do Auth
        supabase_admin.auth.admin.delete_user(usuario_id)

        return jsonify({"message": "Membro removido com sucesso"}), 200

    except Exception as e:
        return tratar_erro(e)


@usuarios_bp.route("/<usuario_id>", methods=["PUT"])
def atualizar_membro(usuario_id):
    """Proprietário atualiza nome ou papel de um membro."""
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        _, clinica_id, papel_solicitante = get_user_e_clinica(token)

        if papel_solicitante != "Dono":
            return jsonify({"error": "Apenas o proprietário pode editar membros"}), 403

        membro = supabase.table("usuarios").select("clinica_id, papel").eq("id", usuario_id).maybe_single().execute()
        if not (membro and membro.data) or membro.data["clinica_id"] != clinica_id:
            return jsonify({"error": "Membro não encontrado nesta clínica"}), 404

        data = request.get_json(silent=True) or {}
        atualizacao = {}
        if "nome" in data:
            atualizacao["nome"] = data["nome"].strip()
        if "papel" in data and data["papel"] in ["Especialista", "Recepção"]:
            atualizacao["papel"] = data["papel"]
            # Trocar o papel troca o pacote de permissões: sem isso, quem era da
            # Recepção virava Especialista mantendo as permissões da Recepção.
            if data["papel"] != membro.data.get("papel"):
                atualizacao["permissoes"] = dict(PERMISSOES_PADRAO.get(data["papel"], {}))
        if "cro" in data:
            atualizacao["cro"] = _normalizar_cro(data.get("cro"))
        if "percentual_repasse" in data:
            try:
                pct = numero_finito(data["percentual_repasse"])
            except ValueError:
                return jsonify({"error": "Percentual de repasse deve ser um número."}), 400
            if pct < 0 or pct > 100:
                return jsonify({"error": "Percentual de repasse deve estar entre 0 e 100."}), 400
            atualizacao["percentual_repasse"] = pct
        if "ativo" in data:
            valor = data["ativo"]
            if isinstance(valor, bool):
                ativo = valor
            elif isinstance(valor, str):
                if valor.strip().lower() in ("true", "1"):
                    ativo = True
                elif valor.strip().lower() in ("false", "0"):
                    ativo = False
                else:
                    return jsonify({"error": "O campo 'ativo' deve ser um booleano"}), 400
            elif isinstance(valor, (int,)):
                ativo = bool(valor)
            else:
                return jsonify({"error": "O campo 'ativo' deve ser um booleano"}), 400

            if ativo is False and membro.data.get("papel") == "Dono":
                return jsonify({"error": "Não é possível desativar o acesso de um proprietário"}), 400
            atualizacao["ativo"] = ativo

        # CRO só faz sentido para Especialista (cirurgião-dentista). Se o papel
        # resultante não for Especialista, zera o CRO para não ficar dado órfão.
        papel_resultante = atualizacao.get("papel", membro.data.get("papel"))
        if papel_resultante != "Especialista":
            atualizacao["cro"] = None
        elif "cro" in atualizacao and not CRO_REGEX.match(atualizacao["cro"]):
            return jsonify({"error": MSG_CRO_INVALIDO}), 400

        if not atualizacao:
            return jsonify({"error": "Nenhum campo válido para atualizar"}), 400

        # Degradação graciosa caso a coluna 'cro' ainda não exista no banco.
        try:
            result = supabase_admin.table("usuarios").update(atualizacao).eq("id", usuario_id).execute()
        except Exception as e:
            if "Could not find" in str(e) and "cro" in str(e):
                atualizacao.pop("cro", None)
                if not atualizacao:
                    return jsonify({"error": "A coluna 'cro' ainda não existe. Rode migration_penteste.sql no Supabase."}), 400
                result = supabase_admin.table("usuarios").update(atualizacao).eq("id", usuario_id).execute()
            else:
                raise
        return jsonify(result.data[0]), 200

    except Exception as e:
        return tratar_erro(e)


@usuarios_bp.route("/<usuario_id>/senha", methods=["PUT"])
def redefinir_senha(usuario_id):
    """Proprietário redefine a senha de um membro da própria clínica.

    Só o Dono pode; o membro tem que ser da mesma clínica; não é permitido
    redefinir a senha de outro proprietário por aqui. A senha nova vai direto
    pro Supabase Auth (hash) — nunca guardamos senha em texto puro.
    """
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        _, clinica_id, papel_solicitante = get_user_e_clinica(token)

        if papel_solicitante != "Dono":
            return jsonify({"error": "Apenas o proprietário pode redefinir senhas"}), 403

        membro = supabase.table("usuarios").select("clinica_id, papel").eq("id", usuario_id).maybe_single().execute()
        if not (membro and membro.data) or membro.data["clinica_id"] != clinica_id:
            return jsonify({"error": "Membro não encontrado nesta clínica"}), 404

        if membro.data["papel"] == "Dono":
            return jsonify({"error": "Não é possível redefinir a senha de um proprietário por aqui"}), 403

        data = request.get_json(silent=True) or {}
        nova_senha = (data.get("senha") or "").strip()
        if len(nova_senha) < 8:
            return jsonify({"error": "A senha deve ter no mínimo 8 caracteres"}), 400

        supabase_admin.auth.admin.update_user_by_id(usuario_id, {"password": nova_senha})
        return jsonify({"message": "Senha redefinida com sucesso"}), 200

    except Exception as e:
        return tratar_erro(e)


@usuarios_bp.route("/<usuario_id>/permissoes", methods=["GET"])
def get_permissoes(usuario_id):
    """Retorna as permissões de um membro. Acessível pelo Dono."""
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        _, clinica_id, papel_solicitante = get_user_e_clinica(token)

        if papel_solicitante != "Dono":
            return jsonify({"error": "Apenas o proprietário pode ver permissões"}), 403

        membro = (
            supabase.table("usuarios")
            .select("id, nome, papel, permissoes")
            .eq("id", usuario_id)
            .eq("clinica_id", clinica_id)
            .maybe_single()
            .execute()
        )
        if not (membro and membro.data):
            return jsonify({"error": "Membro não encontrado"}), 404

        return jsonify(membro.data), 200

    except Exception as e:
        return tratar_erro(e)


@usuarios_bp.route("/<usuario_id>/permissoes", methods=["PATCH"])
def atualizar_permissoes(usuario_id):
    """
    Proprietário atualiza permissões individuais de um membro.
    Body: { "permissoes": { "ver_financeiro": true, ... } }
    Faz merge das chaves enviadas com as permissões existentes.
    """
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        _, clinica_id, papel_solicitante = get_user_e_clinica(token)

        if papel_solicitante != "Dono":
            return jsonify({"error": "Apenas o proprietário pode alterar permissões"}), 403

        membro = (
            supabase.table("usuarios")
            .select("clinica_id, papel, permissoes")
            .eq("id", usuario_id)
            .maybe_single()
            .execute()
        )
        if not (membro and membro.data) or membro.data["clinica_id"] != clinica_id:
            return jsonify({"error": "Membro não encontrado nesta clínica"}), 404

        if membro.data["papel"] == "Dono":
            return jsonify({"error": "Permissões do proprietário não podem ser alteradas"}), 403

        data = request.get_json(silent=True) or {}
        novas = data.get("permissoes")
        if not isinstance(novas, dict):
            return jsonify({"error": "Campo 'permissoes' deve ser um objeto"}), 400

        chaves_validas = set(PERMISSOES_PADRAO["Especialista"].keys())
        invalidas = set(novas.keys()) - chaves_validas
        if invalidas:
            return jsonify({"error": f"Permissões inválidas: {', '.join(invalidas)}"}), 400
        # Só true/false: o texto "false" seria lido como verdadeiro.
        nao_booleanas = sorted(k for k, v in novas.items() if not isinstance(v, bool))
        if nao_booleanas:
            return jsonify({"error": f"Valor inválido para: {', '.join(nao_booleanas)} (use true ou false)."}), 400

        permissoes_atuais = membro.data.get("permissoes") or {}
        permissoes_merged = {**permissoes_atuais, **novas}

        result = (
            supabase_admin.table("usuarios")
            .update({"permissoes": permissoes_merged})
            .eq("id", usuario_id)
            .execute()
        )
        return jsonify({"permissoes": result.data[0]["permissoes"]}), 200

    except Exception as e:
        return tratar_erro(e)
