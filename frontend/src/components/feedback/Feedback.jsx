/* Componentes de feedback do sistema (Figma: "Propostas de melhoria").
   Substituem alert()/confirm() do navegador e os erros silenciosos:
   toast, banner, spinner, bloco carregando, estado de erro e modal de confirmação. */
import { useCallback, useEffect, useRef, useState } from "react";
import { CircleCheck, CircleX, TriangleAlert, Info, X, WifiOff, Trash2, LoaderCircle } from "lucide-react";
import { FeedbackContext } from "../../hooks/useFeedback";
import "../../styles/Feedback.css";

const ICONES_TOAST = { sucesso: CircleCheck, erro: CircleX, aviso: TriangleAlert, info: Info };
const ICONES_BANNER = { conexao: WifiOff, aviso: TriangleAlert, info: Info };
const DURACAO_TOAST_MS = 5000;

/* ---- Campos com erro ----------------------------------------------------
   Padrão do sistema: todo erro aparece como card no canto da tela (toast) e o
   campo culpado fica com borda vermelha (aria-invalid="true", estilo em
   Feedback.css). A marca some sozinha quando a pessoa edita o campo. */

/* Texto do rótulo de um campo, para citar na mensagem ("Nome completo"). */
function rotuloDoCampo(el) {
    const texto = el.labels?.[0]?.textContent
        || el.getAttribute("aria-label")
        || el.closest(".field")?.querySelector("label")?.textContent
        || el.getAttribute("placeholder")
        || el.name
        || "campo";
    return texto.replace(/\*/g, "").replace(/\(.*?obrigat.*?\)/i, "").trim();
}

function marcarCampo(el) {
    el.setAttribute("aria-invalid", "true");
    el.dataset.erroAuto = "1";
}

/* Aceita id, name, elemento ou lista deles. */
function resolverCampos(alvos) {
    return [].concat(alvos || []).map(a => {
        if (!a) return null;
        if (typeof a !== "string") return a;
        return document.getElementById(a) || document.querySelector(`[name="${a}"]`);
    }).filter(Boolean);
}

/* PROVIDER — fica em volta das rotas e expõe toast() e confirmar(). */
export function FeedbackProvider({ children }) {
    const [toasts, setToasts] = useState([]);
    const [confirmacao, setConfirmacao] = useState(null);
    const proximoId = useRef(0);

    const fecharToast = useCallback((id) => {
        setToasts(lista => lista.filter(t => t.id !== id));
    }, []);

    const toast = useCallback(({ tipo = "sucesso", titulo, mensagem }) => {
        const id = ++proximoId.current;
        setToasts(lista => [...lista, { id, tipo, titulo, mensagem }]);
        setTimeout(() => fecharToast(id), DURACAO_TOAST_MS);
    }, [fecharToast]);

    // Devolve uma Promise<boolean>, como o confirm() nativo, mas com o modal do sistema.
    const confirmar = useCallback(({ titulo, mensagem, acao = "Remover" }) => (
        new Promise(resolve => setConfirmacao({ titulo, mensagem, acao, resolve }))
    ), []);

    /* Erro de validação de uma tela: marca o(s) campo(s) em vermelho, leva o
       foco ao primeiro e mostra o card de erro. */
    const erroCampo = useCallback((alvos, mensagem, titulo = "Confira os campos destacados") => {
        const campos = resolverCampos(alvos);
        campos.forEach(marcarCampo);
        campos[0]?.focus({ preventScroll: false });
        toast({ tipo: "erro", titulo, mensagem });
    }, [toast]);

    /* Erro devolvido pela API. Tenta achar o campo a destacar: primeiro pelo
       mapa { idDoCampo: /padrão na mensagem/ } da tela; depois pelo nome entre
       aspas que o backend costuma citar ("O campo 'nome' é obrigatório").
       Sem campo identificado, mostra só o card. */
    const erroDoServidor = useCallback((mensagem, mapa = {}, titulo = "Não foi possível salvar") => {
        const texto = String(mensagem || "Tente novamente em instantes.");
        let alvo = Object.keys(mapa).find(id => mapa[id].test(texto) && resolverCampos(id).length);
        if (!alvo) {
            const citado = texto.match(/['"]([a-z_]+)['"]/i)?.[1];
            if (citado && resolverCampos(citado).length) alvo = citado;
        }
        if (alvo) erroCampo(alvo, texto, titulo);
        else toast({ tipo: "erro", titulo, mensagem: texto });
    }, [erroCampo, toast]);

    /* Campos "required" do HTML: em vez do balão nativo do navegador
       ("Preencha este campo"), o campo fica vermelho e o aviso vira um card. */
    useEffect(() => {
        let invalidos = [];
        let agendado = null;

        function aoInvalidar(e) {
            const el = e.target;
            if (!el.matches?.("input, select, textarea")) return;
            e.preventDefault();
            marcarCampo(el);
            invalidos.push(el);
            if (agendado) return;
            agendado = setTimeout(() => {
                const vazios = invalidos.filter(c => c.validity.valueMissing);
                const outros = invalidos.filter(c => !c.validity.valueMissing);
                const partes = [];
                if (vazios.length) partes.push(`Preencha: ${[...new Set(vazios.map(rotuloDoCampo))].join(", ")}.`);
                outros.forEach(c => partes.push(`${rotuloDoCampo(c)}: ${c.validationMessage}`));
                invalidos[0]?.focus();
                toast({ tipo: "erro", titulo: vazios.length ? "Campos obrigatórios" : "Confira os campos destacados", mensagem: partes.join(" ") });
                invalidos = [];
                agendado = null;
            }, 0);
        }

        function aoEditar(e) {
            const el = e.target;
            if (el?.dataset?.erroAuto) {
                el.removeAttribute("aria-invalid");
                delete el.dataset.erroAuto;
            }
        }

        document.addEventListener("invalid", aoInvalidar, true);
        document.addEventListener("input", aoEditar, true);
        document.addEventListener("change", aoEditar, true);
        document.addEventListener("pointerdown", aoEditar, true);
        return () => {
            clearTimeout(agendado);
            document.removeEventListener("invalid", aoInvalidar, true);
            document.removeEventListener("input", aoEditar, true);
            document.removeEventListener("change", aoEditar, true);
            document.removeEventListener("pointerdown", aoEditar, true);
        };
    }, [toast]);

    function responder(valor) {
        confirmacao?.resolve(valor);
        setConfirmacao(null);
    }

    return (
        <FeedbackContext.Provider value={{ toast, confirmar, erroCampo, erroDoServidor }}>
            {children}
            <div className="toast-area" role="status" aria-live="polite">
                {toasts.map(t => (
                    <Toast key={t.id} {...t} onFechar={() => fecharToast(t.id)} />
                ))}
            </div>
            {confirmacao && (
                <ModalConfirmacao
                    titulo={confirmacao.titulo}
                    mensagem={confirmacao.mensagem}
                    acao={confirmacao.acao}
                    onCancelar={() => responder(false)}
                    onConfirmar={() => responder(true)}
                />
            )}
        </FeedbackContext.Provider>
    );
}

/* TOAST — canto superior direito, some em 5s. */
export function Toast({ tipo = "sucesso", titulo, mensagem, onFechar }) {
    const Icone = ICONES_TOAST[tipo] || Info;
    return (
        <div className={`toast toast-${tipo}`}>
            <span className="toast-faixa" />
            <span className="toast-icone"><Icone size={18} strokeWidth={2} /></span>
            <div className="toast-texto">
                <p className="toast-titulo">{titulo}</p>
                {mensagem && <p className="toast-mensagem">{mensagem}</p>}
            </div>
            <button type="button" className="toast-fechar" onClick={onFechar} aria-label="Fechar">
                <X size={16} strokeWidth={2} />
            </button>
        </div>
    );
}

/* BANNER — aviso persistente (ex.: falha ao carregar), exibido como card no
   canto inferior direito da tela, com o botão "Tentar novamente".
   tipo: "conexao" | "aviso" | "info". */
export function Banner({ tipo = "conexao", texto, onTentarNovamente }) {
    const Icone = ICONES_BANNER[tipo] || Info;
    const [fechado, setFechado] = useState(false);
    if (fechado) return null;
    return (
        <div className={`banner banner-${tipo}`} role="alert">
            <span className="toast-faixa" />
            <span className="banner-icone"><Icone size={18} strokeWidth={2} /></span>
            <div className="banner-corpo">
                <p className="banner-texto">{texto}</p>
                {onTentarNovamente && (
                    <button type="button" className="btn-feedback btn-feedback-secundario banner-botao" onClick={onTentarNovamente}>
                        Tentar novamente
                    </button>
                )}
            </div>
            <button type="button" className="toast-fechar" onClick={() => setFechado(true)} aria-label="Fechar">
                <X size={16} strokeWidth={2} />
            </button>
        </div>
    );
}

export function Spinner({ tamanho = 40 }) {
    return <LoaderCircle className="spinner" size={tamanho} strokeWidth={2} aria-hidden="true" />;
}

export function BlocoCarregando({ texto = "Carregando..." }) {
    return (
        <div className="bloco-carregando">
            <Spinner />
            <p>{texto}</p>
        </div>
    );
}

/* ESTADO DE ERRO — "conexao" (ícone), "404" (número) ou "nao-encontrado" (só texto). */
export function EstadoErro({ tipo = "conexao", titulo, mensagem, textoBotao, onAcao }) {
    const ehConexao = tipo === "conexao";
    return (
        <div className="estado-erro">
            {ehConexao && <span className="estado-erro-icone"><WifiOff size={32} strokeWidth={2} /></span>}
            {tipo === "404" && <p className="estado-erro-codigo">404</p>}
            <div className="estado-erro-textos">
                <p className="estado-erro-titulo">{titulo || (ehConexao ? "Sem conexão com o servidor" : "Página não encontrada")}</p>
                {mensagem && <p className="estado-erro-mensagem">{mensagem}</p>}
            </div>
            {onAcao && (
                <button type="button" className="btn-feedback btn-feedback-primario" onClick={onAcao}>
                    {textoBotao || "Tentar novamente"}
                </button>
            )}
        </div>
    );
}

/* MODAL DE CONFIRMAÇÃO (exclusão) */
export function ModalConfirmacao({ titulo, mensagem, acao = "Remover", onCancelar, onConfirmar }) {
    useEffect(() => {
        const onKey = (e) => { if (e.key === "Escape") onCancelar(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onCancelar]);

    return (
        <div className="confirmacao-fundo" onClick={onCancelar}>
            <div className="confirmacao" role="alertdialog" aria-modal="true" onClick={e => e.stopPropagation()}>
                <span className="confirmacao-icone"><Trash2 size={22} strokeWidth={2} /></span>
                <div className="confirmacao-textos">
                    <p className="confirmacao-titulo">{titulo}</p>
                    <p className="confirmacao-mensagem">{mensagem || "Esta ação não pode ser desfeita."}</p>
                </div>
                <div className="confirmacao-acoes">
                    <button type="button" className="btn-feedback btn-feedback-secundario" onClick={onCancelar}>Cancelar</button>
                    <button type="button" className="btn-feedback btn-feedback-destrutivo" onClick={onConfirmar} autoFocus>{acao}</button>
                </div>
            </div>
        </div>
    );
}

/* Mensagem de erro embaixo de um campo de formulário. */
export function ErroCampo({ children }) {
    if (!children) return null;
    return (
        <p className="erro-campo">
            <CircleX size={14} strokeWidth={2} />
            {children}
        </p>
    );
}
