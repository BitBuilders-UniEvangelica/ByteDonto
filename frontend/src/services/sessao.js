/* Sessão expirada (HTTP 401).

   O token do Supabase vence; antes, toda chamada passava a falhar com
   "Não autorizado" e a pessoa ficava presa numa tela de erro. Este interceptor
   observa TODAS as respostas do fetch (as funções de api.js e os fetch diretos
   dos componentes): se uma chamada autenticada para a API voltar 401, apaga o
   token e avisa o AuthProvider (evento), que limpa a sessão e navega para o
   login; a tela de login mostra o aviso "Sessão expirada". */

const ROTAS_PUBLICAS = ["/", "/login", "/cadastro"];
export const CHAVE_SESSAO_EXPIRADA = "bytedonto:sessao-expirada";
export const EVENTO_SESSAO_EXPIRADA = "bytedonto:sessao-expirada";

let instalado = false;
let redirecionando = false;

function temAutorizacao(input, init) {
    const headers = init?.headers ?? (input instanceof Request ? input.headers : null);
    if (!headers) return false;
    return new Headers(headers).has("Authorization");
}

function ehDaApi(input) {
    const url = typeof input === "string" ? input : input?.url ?? String(input);
    return url.includes("/api/") && !url.includes("/api/auth/login");
}

export function instalarInterceptorSessao() {
    if (instalado || typeof window === "undefined") return;
    instalado = true;

    const fetchOriginal = window.fetch.bind(window);
    window.fetch = async (input, init) => {
        const resposta = await fetchOriginal(input, init);
        if (resposta.status === 401 && temAutorizacao(input, init) && ehDaApi(input)) {
            sessaoExpirou();
        }
        return resposta;
    };
}

function sessaoExpirou() {
    localStorage.removeItem("token");
    // Em página pública (landing, login, cadastro) só limpa o token.
    if (ROTAS_PUBLICAS.includes(window.location.pathname) || redirecionando) return;
    redirecionando = true;
    // Marca antes de avisar: a tela de login pode montar por outro caminho
    // (ex.: a rota protegida redirecionar sozinha) e ainda assim ler o aviso.
    sessionStorage.setItem(CHAVE_SESSAO_EXPIRADA, "1");
    window.dispatchEvent(new Event(EVENTO_SESSAO_EXPIRADA));
}

/* Chamado depois do login: uma próxima expiração volta a redirecionar. */
export function sessaoRenovada() {
    redirecionando = false;
}
