/* IMPORTS */
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { apiRegistro } from "../../services/api";
import { validarEmail } from "../../utils/formatters";
import { useFeedback } from "../../hooks/useFeedback";
import '../../styles/Auth.css';

/* MAIN COMPONENT */
function CadastroPage() {
    const navigate = useNavigate();
    const { erroCampo, erroDoServidor } = useFeedback();
    const [form, setForm] = useState({
        nome: "",
        email: "",
        password: "",
        confirmPassword: "",
    });
    const [success, setSuccess] = useState("");
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showPasswordConfirm, setShowPasswordConfirm] = useState(false);

    function handleChange(e) {
        setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    }

    async function handleSubmit(e) {
        e.preventDefault();
        setSuccess("");

        if (!validarEmail(form.email)) {
            erroCampo("email", "E-mail inválido. Confira o endereço digitado.");
            return;
        }

        if (form.password.length < 8) {
            erroCampo("password", "A senha deve ter no mínimo 8 caracteres.");
            return;
        }

        if (form.password !== form.confirmPassword) {
            erroCampo(["password", "confirmPassword"], "As senhas não coincidem.");
            return;
        }

        setLoading(true);
        try {
            await apiRegistro(form.nome, form.email, form.password);
            setSuccess("Conta criada com sucesso! Redirecionando para o login...");
            setTimeout(() => navigate("/login"), 2000);
        } catch (err) {
            erroDoServidor(err.message || "Erro ao cadastrar.", { email: /e-?mail|cadastrad|existe|registered/i, password: /senha|password/i, nome: /nome/i }, "Não foi possível criar a conta");
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="auth-wrapper owner">
            <div className="auth-card">

                {/* HEADER */}
                <div className="auth-header">
                    <h1 className="auth-card-logo">BYTE DONTO</h1>
                    <p>Comece a gerenciar a sua clínica hoje.</p>
                </div>

                <div className="auth-badge">NOVO PROPRIETÁRIO</div>

                {/* FORM */}
                <form onSubmit={handleSubmit} className="auth-form">
                    <div className="field">
                        <label htmlFor="nome">Nome Completo</label>
                        <input
                            id="nome"
                            name="nome"
                            type="text"
                            placeholder="Dr. Nome Sobrenome"
                            value={form.nome}
                            onChange={handleChange}
                            required
                        />
                    </div>

                    <div className="field">
                        <label htmlFor="email">E-mail Corporativo</label>
                        <input
                            id="email"
                            name="email"
                            type="email"
                            placeholder="clinica@email.com"
                            value={form.email}
                            onChange={handleChange}
                            required
                        />
                    </div>

                    <div className="field">
                        <label htmlFor="password">Criar Senha</label>
                        <input
                            id="password"
                            name="password"
                            type={showPassword ? "text" : "password"}
                            placeholder="Mínimo de 8 caracteres"
                            value={form.password}
                            onChange={handleChange}
                            required
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                            title={showPassword ? "Ocultar senha" : "Mostrar senha"}
                            style={{
                                position: "absolute", top: "56%", right: "50px", transform: "translateY(-50%)",
                                background: "none", border: "none", cursor: "pointer", padding: 0,
                                display: "flex", alignItems: "center", color: "var(--TextColor75)",
                            }}
                        >
                            {showPassword ? <EyeOff size={18} strokeWidth={2} /> : <Eye size={18} strokeWidth={2} />}
                        </button>
                    </div>

                    <div className="field">
                        <label htmlFor="confirmPassword">Confirmar Senha</label>
                        <input
                            id="confirmPassword"
                            name="confirmPassword"
                            type={showPasswordConfirm ? "text" : "password"}
                            placeholder="Repita a senha"
                            value={form.confirmPassword}
                            onChange={handleChange}
                            required
                        />
                        <button
                            type="button"
                            onClick={() => setShowPasswordConfirm((v) => !v)}
                            aria-label={showPasswordConfirm ? "Ocultar senha" : "Mostrar senha"}
                            title={showPasswordConfirm ? "Ocultar senha" : "Mostrar senha"}
                            style={{
                                position: "absolute", top: "70%", right: "50px", transform: "translateY(-50%)",
                                background: "none", border: "none", cursor: "pointer", padding: 0,
                                display: "flex", alignItems: "center", color: "var(--TextColor75)",
                            }}
                        >
                            {showPasswordConfirm ? <EyeOff size={18} strokeWidth={2} /> : <Eye size={18} strokeWidth={2} />}
                        </button>
                    </div>

                    {success && (
                        <p style={{
                            color: "var(--SuccessText)",
                            fontSize: "13px",
                            textAlign: "center",
                            padding: "10px",
                            backgroundColor: "var(--SuccessBack)",
                            borderRadius: "var(--radius-sm)",
                            border: "1px solid var(--LineColor)",
                            fontWeight: "500"
                        }}>
                            {success}
                        </p>
                    )}

                    <button
                        type="submit"
                        className="auth-submit"
                        disabled={loading}
                    >
                        {loading ? "CADASTRANDO..." : "CRIAR CONTA AGORA"}
                    </button>
                </form>

                {/* FOOTER */}
                <div className="auth-footer">
                    <p className="text75">
                        Já tem uma conta?{" "}
                        <Link to="/login">Fazer login</Link>
                    </p>
                    <p style={{marginTop: "8px"}}><Link to="/" style={{display: "inline-flex", alignItems: "center", gap: "4px"}}><ArrowLeft size={14} strokeWidth={2.5} /> Voltar para o início</Link></p>
                </div>
            </div>
        </div>
    );
}

/* STANDARD EXPORT */
export default CadastroPage;
