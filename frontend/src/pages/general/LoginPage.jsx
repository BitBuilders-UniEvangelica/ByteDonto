/* IMPORTS */
import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiLogin, apiMe } from "../../services/api";
import { supabase } from "../../services/supabaseClient";
import { CHAVE_SESSAO_EXPIRADA } from "../../services/sessao";
import { rotaInicial } from "../../utils/rotas";
import { useFeedback } from "../../hooks/useFeedback";
import '../../styles/Auth.css';

/* MAIN COMPONENT */
function LoginPage() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const { login } = useAuth();
    const navigate = useNavigate();
    const { toast, erroCampo } = useFeedback();

    /* Cada papel entra no próprio prefixo (/owner, /specialist, /reception),
       na primeira tela que tem permissão. Sem perfil ainda → área do Dono. */
    const routBasedOnRole = (userData) => {
        const perfil = userData?.perfil;
        navigate(perfil?.papel ? rotaInicial(perfil) : "/owner/clinic");
    };

    /* Veio de uma sessão que expirou (401 em alguma chamada). */
    useEffect(() => {
        if (sessionStorage.getItem(CHAVE_SESSAO_EXPIRADA)) {
            sessionStorage.removeItem(CHAVE_SESSAO_EXPIRADA);
            toast({ tipo: "erro", titulo: "Sessão expirada", mensagem: "Faça login novamente para continuar." });
        }
    }, [toast]);

    /* Detecta retorno do OAuth do Google */
    useEffect(() => {
        if (!supabase) return;
        supabase.auth.getSession().then(({ data: { session } }) => {
            if (session) {
                apiMe(session.access_token)
                    .then((perfil) => {
                        login(session.access_token, perfil);
                        routBasedOnRole(perfil);
                    })
                    .catch(() => { });
            }
        });
    }, []);

    /* Login com email/senha via Flask */
    async function handleSubmit(e) {
        e.preventDefault();
        setLoading(true);

        try {
            const { access_token } = await apiLogin(email, password);
            const perfil = await apiMe(access_token);
            login(access_token, perfil);
            routBasedOnRole(perfil);
        } catch (err) {
            erroCampo(["email", "password"], err.message || "E-mail ou senha incorretos.", "Não foi possível entrar");
        } finally {
            setLoading(false);
        }
    }

    async function handleGoogleLogin() {
        if (!supabase) {
            toast({ tipo: "erro", titulo: "Login com Google indisponível", mensagem: "O Supabase não está configurado neste ambiente. Entre com e-mail e senha." });
            return;
        }
        try {
            setGoogleLoading(true);
            const { error } = await supabase.auth.signInWithOAuth({
                provider: "google",
                options: { 
                    redirectTo: window.location.origin + "/login",
                    queryParams: {
                        prompt: 'select_account'
                    }
                },
            });
            if (error) {
                toast({ tipo: "erro", titulo: "Não foi possível entrar com o Google", mensagem: error.message || "Tente novamente em instantes." });
                setGoogleLoading(false);
            }
        } catch (err) {
            toast({ tipo: "erro", titulo: "Não foi possível entrar com o Google", mensagem: err.message || "Erro inesperado ao conectar com o Google." });
            setGoogleLoading(false);
        }
    }

    return (
        <div className="auth-wrapper owner">
            <div className="auth-card">
                
                {/* HEADER */}
                <div className="auth-header">
                    <h1 className="auth-card-logo">BYTE DONTO</h1>
                    <p>Acesse seu painel administrativo.</p>
                </div>

                {/* GOOGLE BUTTON */}
                <button
                    className="btn-google"
                    onClick={handleGoogleLogin}
                    disabled={googleLoading}
                >
                    <svg width="18" height="18" viewBox="0 0 48 48" style={{ flexShrink: 0 }}>
                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                    {googleLoading ? "Redirecionando..." : "Entrar com Google"}
                </button>

                {/* DIVIDER */}
                <div className="auth-divider">ou usar email</div>

                {/* FORM EMAIL/SENHA */}
                <form onSubmit={handleSubmit} className="auth-form">
                    <div className="field">
                        <label htmlFor="email">E-mail Corporativo</label>
                        <input
                            id="email"
                            type="email"
                            placeholder="seu@email.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                        />
                    </div>

                    <div className="field">
                        <label htmlFor="password">Senha</label>
                        <div style={{ position: "relative" }}>
                            <input
                                id="password"
                                type={showPassword ? "text" : "password"}
                                placeholder="••••••••"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                style={{ width: "100%", paddingRight: "44px" }}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                                title={showPassword ? "Ocultar senha" : "Mostrar senha"}
                                style={{
                                    position: "absolute", top: "50%", right: "12px", transform: "translateY(-50%)",
                                    background: "none", border: "none", cursor: "pointer", padding: 0,
                                    display: "flex", alignItems: "center", color: "var(--TextColor75)",
                                }}
                            >
                                {showPassword ? <EyeOff size={18} strokeWidth={2} /> : <Eye size={18} strokeWidth={2} />}
                            </button>
                        </div>
                    </div>


                    <button
                        type="submit"
                        className="auth-submit"
                        disabled={loading}
                    >
                        {loading ? "ENTRANDO..." : "FAZER LOGIN"}
                    </button>
                </form>

                {/* FOOTER */}
                <div className="auth-footer">
                    <p className="text75">
                        Não possui cadastro?{" "}
                        <Link to="/cadastro">Criar conta</Link>
                    </p>
                    <p style={{marginTop: "8px"}}><Link to="/" style={{display: "inline-flex", alignItems: "center", gap: "4px"}}><ArrowLeft size={14} strokeWidth={2.5} /> Voltar para o início</Link></p>
                </div>
            </div>
        </div>
    );
}

/* STANDARD EXPORT */
export default LoginPage;
