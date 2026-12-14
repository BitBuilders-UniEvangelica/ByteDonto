from flask import Blueprint, request, jsonify
from app.database import supabase
from app import cache
from app.validators import campo_obrigatorio, validar_cnpj
from app.auth_utils import (
    get_token, get_contexto, exigir_papel, eh_dono_da_clinica, tratar_erro,
)

clinicas_bp = Blueprint("clinicas", __name__)

# Colunas da lista de clínicas (tela "Minhas clínicas").
COLUNAS_LISTA = "id, nome_fantasia, razao_social, cnpj, telefone"
# Sem 'telefone' (migration_atualizacoes.sql ainda não aplicada).
COLUNAS_LISTA_BASICAS = "id, nome_fantasia, razao_social, cnpj"


def _selecionar_clinicas(campo, valor):
    """Seleciona as colunas da lista; se 'telefone' ainda não existir no banco,
    refaz a consulta só com as colunas básicas em vez de quebrar."""
    def _exec(colunas):
        q = supabase.table("clinicas").select(colunas).eq(campo, valor)
        if campo == "dono_id":
            q = q.order("created_at")
        return q.execute().data or []

    try:
        return _exec(COLUNAS_LISTA)
    except Exception as e:
        if "Could not find" in str(e) or "telefone" in str(e):
            return _exec(COLUNAS_LISTA_BASICAS)
        raise

# Colunas reais da tabela 'clinicas' que o cliente pode gravar.
# Obs.: o frontend envia "nome" — ele é mapeado para "nome_fantasia" abaixo.
# 'resumo' e 'redes_sociais' dependem de migration_atualizacoes.sql; se ainda não
# existirem, gravar_clinica degrada para as colunas básicas em vez de quebrar.
COLUNAS_CLINICA = {
    "nome_fantasia", "razao_social", "cnpj", "telefone", "endereco",
    "resumo", "redes_sociais",
}

# Colunas garantidas mesmo sem a migração migration_atualizacoes.sql
COLUNAS_CLINICA_BASICAS = {"nome_fantasia", "razao_social", "cnpj"}


def gravar_clinica(operacao, payload, clinica_id=None):
    """
    Executa insert/update na tabela clinicas. Se as colunas telefone/endereco
    ainda não existirem (migração não aplicada), refaz a operação só com as
    colunas básicas em vez de quebrar.
    """
    def _exec(p):
        if operacao == "insert":
            return supabase.table("clinicas").insert(p).execute()
        return supabase.table("clinicas").update(p).eq("id", clinica_id).execute()

    try:
        return _exec(payload)
    except Exception as e:
        if "Could not find" in str(e):
            basico = {k: v for k, v in payload.items()
                      if k in COLUNAS_CLINICA_BASICAS or k == "dono_id"}
            return _exec(basico)
        raise

def get_user_id(token):
    """Resolve o id do usuário autenticado (401 se o token for inválido;
    403 se a conta estiver desativada)."""
    return get_contexto(token)["user_id"]


def get_user_clinica_id(token):
    """Resolve a clínica ATIVA do usuário autenticado (usuarios.clinica_id)."""
    user_id = get_user_id(token)
    perfil = supabase.table("usuarios").select("clinica_id").eq("id", user_id).maybe_single().execute()
    return perfil.data.get("clinica_id") if (perfil and perfil.data) else None


def pode_acessar_clinica(user_id, clinica_id):
    """
    Autoriza o usuário a ver/editar uma clínica se ele for o DONO dela
    (clinicas.dono_id) ou se for a sua clínica ativa (usuarios.clinica_id).
    Permite que o dono acesse qualquer uma das várias clínicas que possui,
    não apenas a ativa.
    """
    clinica = supabase.table("clinicas").select("dono_id").eq("id", clinica_id).maybe_single().execute()
    if clinica and clinica.data and clinica.data.get("dono_id") == user_id:
        return True
    perfil = supabase.table("usuarios").select("clinica_id").eq("id", user_id).maybe_single().execute()
    return bool(perfil and perfil.data and perfil.data.get("clinica_id") == clinica_id)

@clinicas_bp.route("/", methods=["POST"])
def criar_clinica():
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        ctx = get_contexto(token)
        # Só proprietários criam clínicas (a nova clínica vira a ativa do usuário).
        exigir_papel(ctx, "Dono")
        user_id = ctx["user_id"]

        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify({"error": "Corpo da requisição inválido."}), 400

        # O frontend envia "nome"; a coluna real da tabela é "nome_fantasia".
        if data.get("nome") and not data.get("nome_fantasia"):
            data["nome_fantasia"] = data["nome"]

        try:
            campo_obrigatorio(data.get("nome_fantasia"), "nome")
            if data.get("cnpj"):
                data["cnpj"] = validar_cnpj(data.get("cnpj"))
        except ValueError as e:
            return jsonify({"error": str(e)}), 400

        # 1. Monta o payload só com colunas reais e grava a clínica
        payload = {k: v for k, v in data.items() if k in COLUNAS_CLINICA}
        payload["dono_id"] = user_id

        result_clinica = gravar_clinica("insert", payload)
        nova_clinica_id = result_clinica.data[0]["id"]

        # 2. A clínica recém-criada vira a clínica ATIVA do dono. As clínicas
        #    anteriores continuam vinculadas via clinicas.dono_id (não se perdem).
        supabase.table("usuarios").update({"clinica_id": nova_clinica_id}).eq("id", user_id).execute()

        return jsonify(result_clinica.data[0]), 201
    except Exception as e:
        return tratar_erro(e)

@clinicas_bp.route("/", methods=["GET"])
def listar_clinicas():
    """
    Lista TODAS as clínicas do dono autenticado (clinicas.dono_id), não apenas
    a clínica ativa. Cada item recebe `ativa: true/false` indicando qual é a
    clínica ativa no momento (usuarios.clinica_id). Para um membro que não é
    dono de nenhuma clínica, retorna apenas a sua clínica ativa.
    """
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        user_id = get_user_id(token)

        perfil = supabase.table("usuarios").select("clinica_id").eq("id", user_id).maybe_single().execute()
        clinica_ativa_id = perfil.data.get("clinica_id") if (perfil and perfil.data) else None

        def gerar():
            # Clínicas que o usuário possui (é dono) — só o que a lista exibe;
            # endereço, redes sociais e resumo vêm de GET /clinicas/<id>.
            clinicas = _selecionar_clinicas("dono_id", user_id)

            # Membro sem clínicas próprias: cai de volta para a clínica ativa
            if not clinicas and clinica_ativa_id:
                clinicas = _selecionar_clinicas("id", clinica_ativa_id)

            for c in clinicas:
                c["nome"] = c.get("nome_fantasia")
                c["ativa"] = c.get("id") == clinica_ativa_id
            return clinicas, 200

        # Chave inclui a clínica ATIVA (muda ao trocar de clínica) e o usuário.
        return cache.responder("clinicas", {"clinica_id": clinica_ativa_id, "user_id": user_id}, gerar)
    except Exception as e:
        return tratar_erro(e)


@clinicas_bp.route("/<clinica_id>/ativar", methods=["PUT"])
def ativar_clinica(clinica_id):
    """Define a clínica indicada como a clínica ativa do dono autenticado."""
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        user_id = get_user_id(token)

        clinica = supabase.table("clinicas").select("dono_id").eq("id", clinica_id).maybe_single().execute()
        if not (clinica and clinica.data):
            return jsonify({"error": "Clínica não encontrada"}), 404
        if clinica.data.get("dono_id") != user_id:
            return jsonify({"error": "Você não é o dono desta clínica"}), 403

        supabase.table("usuarios").update({"clinica_id": clinica_id}).eq("id", user_id).execute()
        return jsonify({"ok": True, "clinica_id": clinica_id}), 200
    except Exception as e:
        return tratar_erro(e)


@clinicas_bp.route("/<clinica_id>", methods=["DELETE"])
def excluir_clinica(clinica_id):
    """
    Exclui DEFINITIVAMENTE uma clínica do dono autenticado.

    O banco apaga em cascata (ON DELETE CASCADE) pacientes, agenda, financeiro,
    planos, imagens, estoque e esterilização da clínica, além dos perfis da
    equipe. Antes disso:
      * recusa excluir a única clínica do dono (ele ficaria sem clínica);
      * se ela for a clínica ativa do dono, troca a ativa para outra dele —
        senão o perfil do próprio dono seria apagado junto;
      * apaga a auditoria do prontuário da clínica (não tem FK para clínica e
        referencia os perfis da equipe, o que travaria a exclusão).
    Depois remove do Auth as contas dos membros, como em "remover membro".
    """
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        user_id = get_user_id(token)

        clinica = supabase.table("clinicas").select("id, dono_id").eq("id", clinica_id).maybe_single().execute()
        if not (clinica and clinica.data):
            return jsonify({"error": "Clínica não encontrada"}), 404
        if clinica.data.get("dono_id") != user_id:
            return jsonify({"error": "Apenas o proprietário pode excluir esta clínica"}), 403

        outras = [
            c for c in _selecionar_clinicas("dono_id", user_id)
            if c.get("id") != clinica_id
        ]
        if not outras:
            return jsonify({
                "error": "Esta é a sua única clínica. Cadastre outra antes de excluí-la."
            }), 409

        perfil = supabase.table("usuarios").select("clinica_id").eq("id", user_id).maybe_single().execute()
        clinica_ativa_id = perfil.data.get("clinica_id") if (perfil and perfil.data) else None
        if clinica_ativa_id == clinica_id:
            clinica_ativa_id = outras[0]["id"]
            supabase.table("usuarios").update({"clinica_id": clinica_ativa_id}).eq("id", user_id).execute()

        membros = (
            supabase.table("usuarios").select("id").eq("clinica_id", clinica_id).execute().data or []
        )
        membros_ids = [m["id"] for m in membros if m.get("id") != user_id]

        supabase.table("auditoria_prontuario").delete().eq("clinica_id", clinica_id).execute()
        supabase.table("clinicas").delete().eq("id", clinica_id).eq("dono_id", user_id).execute()

        for membro_id in membros_ids:
            try:
                supabase.auth.admin.delete_user(membro_id)
            except Exception:
                # O perfil já saiu junto com a clínica; uma conta de Auth
                # órfã não impede o login de ninguém nem expõe dados.
                pass

        return jsonify({
            "message": "Clínica excluída com sucesso",
            "clinica_ativa_id": clinica_ativa_id,
        }), 200
    except Exception as e:
        return tratar_erro(e)


@clinicas_bp.route("/<clinica_id>", methods=["GET"])
def get_clinica(clinica_id):
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        user_id = get_user_id(token)
        if not pode_acessar_clinica(user_id, clinica_id):
            return jsonify({"error": "Você não tem permissão para acessar esta clínica"}), 403

        def gerar():
            result = supabase.table("clinicas").select("*").eq("id", clinica_id).maybe_single().execute()
            clinica = (result.data if result else None) or {}
            if not clinica:
                return {"error": "Clínica não encontrada"}, 404
            clinica["nome"] = clinica.get("nome_fantasia")
            return clinica, 200

        # A permissão já foi conferida acima; a chave inclui a clínica e o usuário.
        return cache.responder("clinicas", {"clinica_id": clinica_id, "user_id": user_id}, gerar)
    except Exception as e:
        return tratar_erro(e)

@clinicas_bp.route("/<clinica_id>", methods=["PUT"])
def atualizar_clinica(clinica_id):
    token = get_token(request)
    if not token:
        return jsonify({"error": "Não autorizado"}), 401

    try:
        user_id = get_user_id(token)
        # Editar dados cadastrais da clínica é exclusivo do proprietário dela.
        # Membros (Recepção/Especialista) podem apenas visualizar.
        if not eh_dono_da_clinica(user_id, clinica_id):
            return jsonify({"error": "Você não tem permissão para atualizar esta clínica"}), 403

        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify({"error": "Corpo da requisição inválido."}), 400

        # O frontend envia "nome"; a coluna real da tabela é "nome_fantasia".
        if data.get("nome") and not data.get("nome_fantasia"):
            data["nome_fantasia"] = data["nome"]

        # Mantém apenas as colunas reais da tabela
        payload = {k: v for k, v in data.items() if k in COLUNAS_CLINICA}

        if not payload:
            return jsonify({"error": "Nenhum campo válido para atualizar"}), 400

        try:
            if "nome_fantasia" in payload:
                campo_obrigatorio(payload.get("nome_fantasia"), "nome")
            if "cnpj" in payload and payload.get("cnpj"):
                payload["cnpj"] = validar_cnpj(payload.get("cnpj"))
        except ValueError as e:
            return jsonify({"error": str(e)}), 400

        result = gravar_clinica("update", payload, clinica_id)
        return jsonify(result.data), 200
    except Exception as e:
        return tratar_erro(e)
