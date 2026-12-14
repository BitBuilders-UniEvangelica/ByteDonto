import json
import os

from flask import Flask, jsonify
from flask.json.provider import DefaultJSONProvider
from flask_cors import CORS
from werkzeug.middleware.proxy_fix import ProxyFix
from config import Config, validar_config
from app.extensions import limiter


def _recusar_constante(nome):
    raise ValueError(f"Valor numérico inválido no JSON: {nome}")


class JSONEstrito(DefaultJSONProvider):
    def loads(self, s, **kwargs):
        kwargs.setdefault("parse_constant", _recusar_constante)
        return json.loads(s, **kwargs)


def create_app():
    # Interrompe a inicialização se algum segredo obrigatório estiver ausente
    # ou inseguro. Precisa rodar ANTES de importar os blueprints, que criam os
    # clientes do Supabase no import.
    validar_config(Config)

    app = Flask(__name__)
    app.config.from_object(Config)
    # JSON de entrada estrito: NaN/Infinity não existem em JSON, mas o parser
    # do Python os aceita por padrão. Recusar aqui (corpo inválido -> 400)
    # evita que cheguem a qualquer rota.
    app.json = JSONEstrito(app)

    # Railway (e qualquer proxy reverso) entrega o IP real do cliente no
    # X-Forwarded-For. Sem isso, request.remote_addr seria sempre o IP do
    # proxy e o rate limiting por IP não funcionaria (todo mundo cairia no
    # mesmo balde).
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    allowed_origins = [
        origem.strip()
        for origem in os.getenv(
            "ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000"
        ).split(",")
        if origem.strip()
    ]
    CORS(app, resources={r"/api/*": {"origins": allowed_origins}})

    # Rate limiting global — mitiga força bruta e abuso da API. Limite padrão
    # generoso (não afeta uso normal); rotas sensíveis (login, registro) têm
    # limites mais estritos definidos localmente. Em produção sem REDIS_URL,
    # usa armazenamento em memória do próprio processo (suficiente para o
    # único worker do gunicorn configurado no Procfile/railway.json).
    app.config["RATELIMIT_STORAGE_URI"] = os.getenv("RATELIMIT_STORAGE_URI", "memory://")
    app.config["RATELIMIT_HEADERS_ENABLED"] = True
    app.config["RATELIMIT_DEFAULT"] = "300 per minute;3000 per hour"
    limiter.init_app(app)

    @app.errorhandler(429)
    def limite_excedido(e):
        return jsonify({
            "error": "Muitas requisições. Aguarde um instante e tente novamente."
        }), 429

    @app.errorhandler(413)
    def corpo_muito_grande(e):
        return jsonify({
            "error": "Arquivo muito grande. O tamanho máximo permitido é 10 MB."
        }), 413

    @app.errorhandler(500)
    def erro_interno(e):
        # Nunca devolve detalhes internos (stack trace, mensagem da exceção).
        return jsonify({"error": "Erro interno do servidor."}), 500

    # Cabeçalhos de segurança HTTP em todas as respostas (app/seguranca.py).
    from app.seguranca import registrar_cabecalhos
    registrar_cabecalhos(app)

    # Toda escrita invalida o cache das leituras que ela altera (app/cache.py).
    from app.cache import registrar_invalidacao
    registrar_invalidacao(app)

    # Registrar blueprints
    from app.auth.routes import auth_bp
    from app.pacientes.routes import pacientes_bp
    from app.consultas.routes import consultas_bp
    from app.clinicas.routes import clinicas_bp
    from app.usuarios.routes import usuarios_bp
    from app.financeiro.routes import financeiro_bp
    from app.dashboard.routes import dashboard_bp
    from app.planos.routes import planos_bp
    from app.imagens.routes import imagens_bp
    from app.estoque.routes import estoque_bp
    from app.esterilizacao.routes import esterilizacao_bp

    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(pacientes_bp, url_prefix="/api/pacientes")
    app.register_blueprint(consultas_bp, url_prefix="/api/consultas")
    app.register_blueprint(clinicas_bp, url_prefix="/api/clinicas")
    app.register_blueprint(usuarios_bp, url_prefix="/api/usuarios")
    app.register_blueprint(financeiro_bp, url_prefix="/api/financeiro")
    app.register_blueprint(dashboard_bp, url_prefix="/api/dashboard")
    app.register_blueprint(planos_bp, url_prefix="/api/planos")
    app.register_blueprint(imagens_bp, url_prefix="/api/imagens")
    app.register_blueprint(estoque_bp, url_prefix="/api/estoque")
    app.register_blueprint(esterilizacao_bp, url_prefix="/api/esterilizacao")

    if Config.DATA_BACKEND == "local":
        # Só no modo local: entrega os arquivos do storage em disco (links assinados).
        from app.storage_local import storage_bp
        app.register_blueprint(storage_bp, url_prefix="/api/storage")

    @app.route("/api/health")
    @limiter.exempt
    def health():
        resposta = {"status": "ok", "message": "ByteDonto API rodando"}
        if Config.DATA_BACKEND == "local":
            # Ajuda a conferir qual backend o frontend está usando (não exposto em produção).
            resposta["ambiente"] = "local (PostgreSQL local)"
        return resposta

    return app
