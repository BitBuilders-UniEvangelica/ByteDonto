import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";
import { apiGetEquipe, apiCriarMembro, apiRemoverMembro, apiAtualizarMembro, apiAtualizarPermissoes, apiRedefinirSenha } from "../../../services/api";
import Section from "../../../components/section/SectionAuth";
import SideBar from "../../../components/bar/SideBar";
import { useOwnerSidebar } from "../../../hooks/useSidebar";
import { validarEmail, formatDate, maskCRO, validarCRO, CRO_PREFIXO } from "../../../utils/formatters";
import { ArrowLeft, CheckCircle2, UserPlus, AlertTriangle, Power, KeyRound, ShieldCheck, Pencil, Trash2 } from "lucide-react";
import { useFeedback } from "../../../hooks/useFeedback";
import MenuAcoes from "../../../components/menu/MenuAcoes";
import { BlocoCarregando, Banner, EstadoErro } from "../../../components/feedback/Feedback";
import "../../../styles/clinic.css";
import "../../../styles/Forms.css";
import "../../../styles/Table.css";

const PAPEIS = ["Especialista", "Recepção"];

const LABELS_PERMISSAO = {
    ver_pacientes:      "Ver pacientes",
    editar_pacientes:   "Editar pacientes",
    ver_prontuario:     "Ver prontuário",
    editar_prontuario:  "Editar prontuário",
    ver_agenda:         "Ver agenda",
    agendar_consultas:  "Agendar consultas",
    cancelar_consultas: "Cancelar consultas",
    ver_financeiro:     "Ver financeiro",
    estoque:            "Gerenciar estoque",
};

const PAPEL_LABEL = {
    Dono: { label: "Proprietário", bg: "var(--PrimaryColorsBack)", cor: "var(--PrimaryColorsTheme)" },
    Especialista: { label: "Especialista", bg: "var(--PrimaryColorsBack)", cor: "var(--PrimaryColors)" },
    "Recepção": { label: "Recepção", bg: "var(--SuccessBack)", cor: "var(--SuccessText)" },
};

const FORM_INICIAL = { nome: "", email: "", senha: "", papel: "Especialista", cro: CRO_PREFIXO };
// Erros da API ao criar membro -> campo a destacar.
const ERROS_MEMBRO = { email: /e-?mail|already|registered|cadastrad/i, senha: /senha|password/i, cro: /CRO/, nome: /nome/i };
const MSG_CRO_INVALIDO = "CRO inválido. Use o formato CRO-UF 12345 (ex.: CRO-GO 12345).";

/* Campo de CRO com o prefixo "CRO-" travado: o cursor não entra no prefixo
   e o Backspace não o apaga. O restante é mascarado por maskCRO. */
function CampoCRO({ id, value, onChange }) {
    const tam = CRO_PREFIXO.length;

    function prenderCursor(e) {
        const el = e.target;
        if (el.selectionStart < tam) {
            el.setSelectionRange(tam, Math.max(tam, el.selectionEnd));
        }
    }

    function aoTeclar(e) {
        const { selectionStart: ini, selectionEnd: fim } = e.target;
        if (e.key === "Backspace" && ini === fim && ini <= tam) e.preventDefault();
        if (e.key === "Delete" && fim < tam) e.preventDefault();
        if (e.key === "Home") {
            e.preventDefault();
            e.target.setSelectionRange(tam, tam);
        }
    }

    return (
        <input id={id} type="text" value={value || CRO_PREFIXO}
            onChange={e => onChange(maskCRO(e.target.value))}
            onKeyDown={aoTeclar} onSelect={prenderCursor} onFocus={prenderCursor}
            maxLength={12} autoComplete="off" placeholder="CRO-SP 12345" />
    );
}

function BindClinic() {
    const { token } = useAuth();
    const opc_bar = useOwnerSidebar("team");

    const [equipe, setEquipe] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState(null);
    const { toast, confirmar, erroCampo, erroDoServidor } = useFeedback();

    // Modal de criação
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState(FORM_INICIAL);
    const [enviando, setEnviando] = useState(false);
    const [formSucesso, setFormSucesso] = useState(null);

    // Modal de edição
    const [showEdit, setShowEdit] = useState(false);
    const [membroEditando, setMembroEditando] = useState(null);
    const [editForm, setEditForm] = useState({ nome: "", papel: "", percentual_repasse: 0, cro: "" });
    const [editEnviando, setEditEnviando] = useState(false);

    // Modal de permissões
    const [showPerm, setShowPerm] = useState(false);
    const [membroPermissoes, setMembroPermissoes] = useState(null);
    const [permForm, setPermForm] = useState({});
    const [permSalvando, setPermSalvando] = useState(false);
    const [permSucesso, setPermSucesso] = useState(false);

    // Modal de redefinir senha
    const [showSenha, setShowSenha] = useState(false);
    const [membroSenha, setMembroSenha] = useState(null);
    const [senhaForm, setSenhaForm] = useState({ senha: "", confirma: "" });
    const [senhaEnviando, setSenhaEnviando] = useState(false);
    const [senhaSucesso, setSenhaSucesso] = useState(false);

    // Confirmação de remoção
    const [removendoId, setRemovendoId] = useState(null);

    // Ativar / desativar membro
    const [statusId, setStatusId] = useState(null);

    const carregarEquipe = useCallback(async () => {
        setCarregando(true);
        setErro(null);
        try {
            const data = await apiGetEquipe(token);
            setEquipe(data);
        } catch (e) {
            setErro(e.message);
        } finally {
            setCarregando(false);
        }
    }, [token]);

    useEffect(() => {
        carregarEquipe();
    }, [carregarEquipe]);

    useEffect(() => {
        document.body.style.overflow = showForm || showEdit || showPerm ? "hidden" : "auto";
        return () => { document.body.style.overflow = "auto"; };
    }, [showForm, showEdit, showPerm]);

    // --- Criar membro ---
    function abrirForm() {
        setForm(FORM_INICIAL);
        setFormSucesso(null);
        setShowForm(true);
    }

    async function handleCriar(e) {
        e.preventDefault();
        setFormSucesso(null);

        if (!validarEmail(form.email)) {
            erroCampo("email", "E-mail inválido. Confira o endereço digitado.");
            return;
        }

        if (form.papel === "Especialista" && !validarCRO(form.cro)) {
            erroCampo("cro", MSG_CRO_INVALIDO);
            return;
        }

        setEnviando(true);
        try {
            const payload = { ...form, cro: form.papel === "Especialista" ? form.cro : "" };
            const novo = await apiCriarMembro(token, payload);
            setFormSucesso(`${novo.nome} adicionado com sucesso!`);
            setEquipe(prev => [...prev, { id: novo.id, nome: novo.nome, papel: novo.papel, created_at: new Date().toISOString() }]);
            toast({ tipo: "sucesso", titulo: "Membro adicionado", mensagem: `${novo.nome} já pode entrar no sistema.` });
            setTimeout(() => {
                setShowForm(false);
                setFormSucesso(null);
            }, 1500);
        } catch (e) {
            erroDoServidor(e.message, ERROS_MEMBRO, "Não foi possível adicionar o membro");
        } finally {
            setEnviando(false);
        }
    }

    // --- Editar membro ---
    function abrirEdit(membro) {
        setMembroEditando(membro);
        setEditForm({
            nome: membro.nome,
            papel: membro.papel,
            percentual_repasse: Number(membro.percentual_repasse || 0),
            cro: maskCRO(membro.cro),
        });
        setShowEdit(true);
    }

    async function handleEditar(e) {
        e.preventDefault();
        if (editForm.papel === "Especialista" && !validarCRO(editForm.cro)) {
            erroCampo("edit-cro", MSG_CRO_INVALIDO);
            return;
        }
        setEditEnviando(true);
        try {
            // CRO só vale para Especialista; ao mudar para outro papel, zera o CRO.
            const payload = { ...editForm };
            if (payload.papel !== "Especialista") payload.cro = null;
            const atualizado = await apiAtualizarMembro(token, membroEditando.id, payload);
            setEquipe(prev => prev.map(m => m.id === membroEditando.id ? { ...m, ...atualizado } : m));
            setShowEdit(false);
            toast({ tipo: "sucesso", titulo: "Alterações salvas", mensagem: `Dados de ${editForm.nome} atualizados.` });
        } catch (e) {
            erroDoServidor(e.message, { "edit-nome": /nome/i, "edit-cro": /CRO/, "edit-pct": /percentual|repasse/i }, "Não foi possível salvar as alterações");
        } finally {
            setEditEnviando(false);
        }
    }

    // --- Redefinir senha ---
    function abrirSenha(membro) {
        setMembroSenha(membro);
        setSenhaForm({ senha: "", confirma: "" });
        setSenhaSucesso(false);
        setShowSenha(true);
    }

    async function handleRedefinirSenha(e) {
        e.preventDefault();
        if (senhaForm.senha.length < 8) {
            erroCampo("nova-senha", "A senha deve ter no mínimo 8 caracteres.");
            return;
        }
        if (senhaForm.senha !== senhaForm.confirma) {
            erroCampo(["nova-senha", "confirma-senha"], "As senhas não conferem.");
            return;
        }
        setSenhaEnviando(true);
        try {
            await apiRedefinirSenha(token, membroSenha.id, senhaForm.senha);
            setSenhaSucesso(true);
            setSenhaForm({ senha: "", confirma: "" });
        } catch (err) {
            erroDoServidor(err.message, { "nova-senha": /senha/i }, "Não foi possível redefinir a senha");
        } finally {
            setSenhaEnviando(false);
        }
    }

    // --- Permissões ---
    function abrirPermissoes(membro) {
        setMembroPermissoes(membro);
        setPermForm(membro.permissoes || {});
        setPermSucesso(false);
        setShowPerm(true);
    }

    async function handleSalvarPermissoes(e) {
        e.preventDefault();
        setPermSalvando(true);
        try {
            const resultado = await apiAtualizarPermissoes(token, membroPermissoes.id, permForm);
            setEquipe(prev => prev.map(m =>
                m.id === membroPermissoes.id ? { ...m, permissoes: resultado.permissoes } : m
            ));
            setPermSucesso(true);
            toast({ tipo: "sucesso", titulo: "Permissões salvas", mensagem: `Acessos de ${membroPermissoes.nome} atualizados.` });
            setTimeout(() => setShowPerm(false), 1200);
        } catch (e) {
            toast({ tipo: "erro", titulo: "Não foi possível salvar as permissões", mensagem: e.message });
        } finally {
            setPermSalvando(false);
        }
    }

    // --- Ativar / desativar membro ---
    async function handleAlternarStatus(membro) {
        const atual = membro.ativo !== false;
        setStatusId(membro.id);
        try {
            const atualizado = await apiAtualizarMembro(token, membro.id, { ativo: !atual });
            setEquipe(prev => prev.map(m =>
                m.id === membro.id ? { ...m, ativo: atualizado.ativo ?? !atual } : m
            ));
            toast({ tipo: "sucesso", titulo: atual ? "Membro desativado" : "Membro ativado", mensagem: atual ? `${membro.nome} não consegue mais entrar no sistema.` : `${membro.nome} voltou a ter acesso.` });
        } catch (e) {
            console.error("Erro ao alterar status do membro", e);
            toast({ tipo: "erro", titulo: "Não foi possível alterar o status", mensagem: "Tente novamente em instantes. Se persistir, contate o suporte." });
        } finally {
            setStatusId(null);
        }
    }

    // --- Remover membro ---
    async function handleRemover(id) {
        const membro = equipe.find(m => m.id === id);
        const ok = await confirmar({
            titulo: "Remover membro?",
            mensagem: `${membro?.nome || "Este membro"} perderá o acesso ao sistema imediatamente. Esta ação não pode ser desfeita.`,
        });
        if (!ok) return;
        setRemovendoId(id);
        try {
            await apiRemoverMembro(token, id);
            setEquipe(prev => prev.filter(m => m.id !== id));
            toast({ tipo: "sucesso", titulo: "Membro removido", mensagem: `${membro?.nome || "O membro"} não tem mais acesso.` });
        } catch (e) {
            toast({ tipo: "erro", titulo: "Não foi possível remover o membro", mensagem: e.message });
        } finally {
            setRemovendoId(null);
        }
    }

    const membrosNaoDono = equipe.filter(m => m.papel !== "Dono");
    const dono = equipe.find(m => m.papel === "Dono");

    return (
        <>
            <Section type_styles="owner" />
            <SideBar opc={opc_bar} styles="owner" />

            {/* Modal — Criar membro */}
            {showForm && (
                <div className="forms-hover owner" style={{ display: "flex" }}>
                    <div className="forms-card">
                        <div style={{ marginBottom: "1.5rem" }}>
                            <h2 style={{ margin: 0, color: "var(--PrimaryColorsTheme)" }}>Adicionar Membro</h2>
                            <p className="text75" style={{ margin: "0.5rem 0 0 0", fontSize: "14px" }}>
                                Crie o acesso para um profissional da sua clínica.
                            </p>
                        </div>

                        {formSucesso ? (
                            <div style={{ textAlign: "center", padding: "2rem 0" }}>
                                <CheckCircle2 size={48} strokeWidth={2} color="var(--SuccessText)" />
                                <p style={{ fontWeight: 700, color: "var(--SuccessText)", marginTop: "0.75rem" }}>{formSucesso}</p>
                            </div>
                        ) : (
                            <form onSubmit={handleCriar}>
                                <div className="field">
                                    <label htmlFor="nome">Nome completo *</label>
                                    <input id="nome" type="text" required value={form.nome}
                                        onChange={e => setForm(p => ({ ...p, nome: e.target.value }))} />
                                </div>
                                <div className="field">
                                    <label htmlFor="email">E-mail *</label>
                                    <input id="email" type="email" required value={form.email}
                                        onChange={e => setForm(p => ({ ...p, email: e.target.value }))} />
                                </div>
                                <div className="field">
                                    <label htmlFor="senha">Senha de acesso *</label>
                                    <input id="senha" type="password" required minLength={8} value={form.senha}
                                        onChange={e => setForm(p => ({ ...p, senha: e.target.value }))}
                                        placeholder="Mínimo 8 caracteres" />
                                </div>
                                <div className="field">
                                    <label htmlFor="papel">Nível de acesso *</label>
                                    <select id="papel" required value={form.papel}
                                        onChange={e => setForm(p => ({ ...p, papel: e.target.value }))}>
                                        {PAPEIS.map(p => (
                                            <option key={p} value={p}>{p === "Recepção" ? "Recepção / Atendimento" : p}</option>
                                        ))}
                                    </select>
                                </div>
                                {form.papel === "Especialista" && (
                                    <div className="field">
                                        <label htmlFor="cro">CRO (Registro no Conselho) *</label>
                                        <CampoCRO id="cro" value={form.cro}
                                            onChange={cro => setForm(p => ({ ...p, cro }))} />
                                        <p style={{ fontSize: "12px", color: "var(--TextColor75)", margin: "6px 0 0 0" }}>
                                            Obrigatório para cirurgiões-dentistas. Aparece no prontuário e nas prescrições.
                                        </p>
                                    </div>
                                )}
                                <div style={{ display: "flex", justifyContent: "flex-end", gap: "1rem", marginTop: "2rem" }}>
                                    <button type="button" className="submit"
                                        style={{ background: "var(--LineColor)", color: "var(--TextColor)", boxShadow: "none" }}
                                        onClick={() => setShowForm(false)} disabled={enviando}>
                                        Cancelar
                                    </button>
                                    <button type="submit" className="submit" disabled={enviando}>
                                        {enviando ? "Criando..." : "Criar Acesso"}
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}

            {/* Modal — Editar membro */}
            {showEdit && membroEditando && (
                <div className="forms-hover owner" style={{ display: "flex" }}>
                    <div className="forms-card">
                        <div style={{ marginBottom: "1.5rem" }}>
                            <h2 style={{ margin: 0, color: "var(--PrimaryColorsTheme)" }}>Editar Membro</h2>
                            <p className="text75" style={{ margin: "0.5rem 0 0 0", fontSize: "14px" }}>
                                Altere o nome ou o nível de acesso de {membroEditando.nome}.
                            </p>
                        </div>
                        <form onSubmit={handleEditar}>
                            <div className="field">
                                <label htmlFor="edit-nome">Nome completo *</label>
                                <input id="edit-nome" type="text" required value={editForm.nome}
                                    onChange={e => setEditForm(p => ({ ...p, nome: e.target.value }))} />
                            </div>
                            <div className="field">
                                <label htmlFor="edit-papel">Nível de acesso *</label>
                                <select id="edit-papel" required value={editForm.papel}
                                    onChange={e => setEditForm(p => ({ ...p, papel: e.target.value }))}>
                                    {PAPEIS.map(p => (
                                        <option key={p} value={p}>{p === "Recepção" ? "Recepção / Atendimento" : p}</option>
                                    ))}
                                </select>
                            </div>
                            {editForm.papel === "Especialista" && (
                                <div className="field">
                                    <label htmlFor="edit-cro">CRO (Registro no Conselho) *</label>
                                    <CampoCRO id="edit-cro" value={editForm.cro}
                                        onChange={cro => setEditForm(p => ({ ...p, cro }))} />
                                </div>
                            )}
                            {editForm.papel === "Especialista" && (
                                <div className="field">
                                    <label htmlFor="edit-pct">Percentual de repasse (%)</label>
                                    <input
                                        id="edit-pct"
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="0.5"
                                        value={editForm.percentual_repasse}
                                        onChange={e => setEditForm(p => ({ ...p, percentual_repasse: e.target.value }))}
                                    />
                                    <p style={{ fontSize: "12px", color: "var(--TextColor75)", margin: "6px 0 0 0" }}>
                                        Quanto este dentista recebe sobre o valor dos procedimentos pagos por seus pacientes.
                                    </p>
                                </div>
                            )}
                            <div style={{ display: "flex", justifyContent: "flex-end", gap: "1rem", marginTop: "2rem" }}>
                                <button type="button" className="submit"
                                    style={{ background: "var(--LineColor)", color: "var(--TextColor)", boxShadow: "none" }}
                                    onClick={() => setShowEdit(false)} disabled={editEnviando}>
                                    Cancelar
                                </button>
                                <button type="submit" className="submit" disabled={editEnviando}>
                                    {editEnviando ? "Salvando..." : "Salvar"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal — Redefinir senha */}
            {showSenha && membroSenha && (
                <div className="forms-hover owner" style={{ display: "flex" }}>
                    <div className="forms-card" style={{ maxWidth: "440px", width: "100%" }}>
                        <div style={{ marginBottom: "1.5rem" }}>
                            <h2 style={{ margin: 0, color: "var(--PrimaryColorsTheme)" }}>Redefinir Senha</h2>
                            <p className="text75" style={{ margin: "0.5rem 0 0 0", fontSize: "14px" }}>
                                Defina uma nova senha de acesso para <strong>{membroSenha.nome}</strong>.
                            </p>
                        </div>

                        {senhaSucesso ? (
                            <div style={{ textAlign: "center", padding: "1.5rem 0" }}>
                                <CheckCircle2 size={48} strokeWidth={2} color="var(--SuccessText)" />
                                <p style={{ margin: "1rem 0 0 0", fontWeight: 600 }}>Senha redefinida com sucesso.</p>
                                <p className="text75" style={{ margin: "0.5rem 0 0 0", fontSize: "13px" }}>
                                    Informe a nova senha ao membro. Ela já vale no próximo login.
                                </p>
                                <button type="button" className="submit" style={{ marginTop: "1.5rem" }} onClick={() => setShowSenha(false)}>
                                    Fechar
                                </button>
                            </div>
                        ) : (
                            <form onSubmit={handleRedefinirSenha}>
                                <div className="field">
                                    <label htmlFor="nova-senha">Nova senha *</label>
                                    <input id="nova-senha" type="password" required minLength={8} value={senhaForm.senha}
                                        onChange={e => setSenhaForm(p => ({ ...p, senha: e.target.value }))}
                                        placeholder="Mínimo 8 caracteres" />
                                </div>
                                <div className="field">
                                    <label htmlFor="confirma-senha">Confirmar nova senha *</label>
                                    <input id="confirma-senha" type="password" required value={senhaForm.confirma}
                                        onChange={e => setSenhaForm(p => ({ ...p, confirma: e.target.value }))}
                                        placeholder="Repita a nova senha" />
                                </div>
                                <div style={{ display: "flex", justifyContent: "flex-end", gap: "1rem", marginTop: "2rem" }}>
                                    <button type="button" className="submit"
                                        style={{ background: "var(--LineColor)", color: "var(--TextColor)", boxShadow: "none" }}
                                        onClick={() => setShowSenha(false)} disabled={senhaEnviando}>
                                        Cancelar
                                    </button>
                                    <button type="submit" className="submit" disabled={senhaEnviando}>
                                        {senhaEnviando ? "Salvando..." : "Redefinir Senha"}
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}

            {/* Modal — Permissões */}
            {showPerm && membroPermissoes && (
                <div className="forms-hover owner" style={{ display: "flex" }}>
                    <div className="forms-card" style={{ maxWidth: "480px", width: "100%" }}>
                        <div style={{ marginBottom: "1.5rem" }}>
                            <h2 style={{ margin: 0, color: "var(--PrimaryColorsTheme)" }}>Permissões</h2>
                            <p className="text75" style={{ margin: "0.5rem 0 0 0", fontSize: "14px" }}>
                                Defina o que <strong>{membroPermissoes.nome}</strong> pode acessar.
                            </p>
                        </div>

                        {permSucesso ? (
                            <div style={{ textAlign: "center", padding: "2rem 0" }}>
                                <CheckCircle2 size={48} strokeWidth={2} color="var(--SuccessText)" />
                                <p style={{ fontWeight: 700, color: "var(--SuccessText)", marginTop: "0.75rem" }}>Permissões salvas!</p>
                            </div>
                        ) : (
                            <form onSubmit={handleSalvarPermissoes}>

                                <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "1.5rem" }}>
                                    {Object.entries(LABELS_PERMISSAO).map(([chave, label]) => (
                                        <label key={chave} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", background: "var(--BackColor)", border: "1px solid var(--LineColor)", borderRadius: "8px", cursor: "pointer", gap: "1rem" }}>
                                            <span style={{ fontSize: "14px", fontWeight: 500 }}>{label}</span>
                                            <div
                                                onClick={() => setPermForm(p => ({ ...p, [chave]: !p[chave] }))}
                                                style={{
                                                    width: "42px", height: "24px", borderRadius: "12px", flexShrink: 0,
                                                    background: permForm[chave] ? "var(--PrimaryColorsTheme)" : "var(--LineColor)",
                                                    position: "relative", cursor: "pointer", transition: "background 0.2s",
                                                }}>
                                                <div style={{
                                                    position: "absolute", top: "3px",
                                                    left: permForm[chave] ? "21px" : "3px",
                                                    width: "18px", height: "18px", borderRadius: "50%",
                                                    background: "#fff", transition: "left 0.2s", boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                                                }} />
                                            </div>
                                        </label>
                                    ))}
                                </div>

                                <div style={{ display: "flex", justifyContent: "flex-end", gap: "1rem" }}>
                                    <button type="button" className="submit"
                                        style={{ background: "var(--LineColor)", color: "var(--TextColor)", boxShadow: "none" }}
                                        onClick={() => setShowPerm(false)} disabled={permSalvando}>
                                        Cancelar
                                    </button>
                                    <button type="submit" className="submit" disabled={permSalvando}>
                                        {permSalvando ? "Salvando..." : "Salvar Permissões"}
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}

            <main className="mainBar owner register">
                <p>
                    <Link className="text75" to="/owner/clinic" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                        <ArrowLeft size={16} strokeWidth={2} /> Voltar para Clínicas
                    </Link>
                </p>

                <div className="camp-clinic camp-register">
                    <div className="page-header" style={{ alignItems: "center", marginBottom: "2em" }}>
                        <div>
                            <h1 style={{ margin: '0 0 0.5rem 0', color: 'var(--PrimaryColorsTheme)', fontSize: '28px' }}>Equipe da Clínica</h1>
                            <p className="text75 page-header-desc">Gerencie os acessos dos profissionais. Você define o login e o nível de permissão de cada membro.</p>
                        </div>
                        <button className="submit" onClick={abrirForm} style={{ background: 'var(--PrimaryColorsTheme)', color: 'white', padding: '12px 24px', borderRadius: '12px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem', boxShadow: 'var(--shadow-sm)', border: 'none', cursor: 'pointer' }}>
                            <UserPlus size={18} strokeWidth={2} /> Adicionar Membro
                        </button>
                    </div>

                    {carregando ? (
                        <BlocoCarregando texto="Carregando equipe..." />
                    ) : erro ? (
                        <>
                            <Banner texto="Não foi possível carregar a equipe. Verifique sua conexão com a internet." onTentarNovamente={carregarEquipe} />
                            <EstadoErro
                                mensagem="Não conseguimos carregar os membros da equipe. Verifique sua internet e tente novamente."
                                onAcao={carregarEquipe}
                            />
                        </>
                    ) : (
                        <>
                            {/* Card do Proprietário */}
                            {dono && (
                                <div style={{ marginBottom: "2rem" }}>
                                    <p className="text75" style={{ marginBottom: "0.75rem", fontWeight: 700, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.05em" }}>Proprietário</p>
                                    <div className="table-row grid-owner" style={{ background: "var(--PrimaryColorsBack)", borderRadius: "10px", padding: "14px 16px" }}>
                                        <div>
                                            <p style={{ fontWeight: 700 }}>{dono.nome}</p>
                                        </div>
                                        <span style={{ background: "var(--ThemeColor)", color: "var(--PrimaryColorsTheme)", padding: "4px 10px", borderRadius: "6px", fontSize: "12px", fontWeight: 700, alignSelf: "center", width: "fit-content" }}>
                                            Proprietário
                                        </span>
                                        <p className="hide-mobile" style={{ fontSize: "12px", color: "var(--TextColor75)", alignSelf: "center" }}>Acesso total</p>
                                    </div>
                                </div>
                            )}

                            {/* Tabela da equipe */}
                            <p className="text75" style={{ marginBottom: "0.75rem", fontWeight: 700, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                                Membros ({membrosNaoDono.length})
                            </p>

                            {membrosNaoDono.length === 0 ? (
                                <div style={{ textAlign: "center", padding: "3rem 1rem", border: "2px dashed var(--LineColor)", borderRadius: "12px" }}>
                                    <p style={{ fontWeight: 700, fontSize: "16px" }}>Nenhum membro adicionado</p>
                                    <p className="text75" style={{ marginTop: "0.5rem" }}>
                                        Clique em "Adicionar Membro" para criar o acesso de um especialista ou recepcionista.
                                    </p>
                                </div>
                            ) : (
                                <div className="table">
                                    <div className="table-header grid-team">
                                        <p className="text75">Nome</p>
                                        <p className="text75">Nível de Acesso</p>
                                        <p className="text75 hide-mobile">Status</p>
                                        <p className="text75 hide-mobile">Adicionado em</p>
                                        <p className="text75" style={{ textAlign: "right" }}>Ações</p>
                                    </div>

                                    <div className="table-body">
                                        {membrosNaoDono.map(membro => {
                                            const config = PAPEL_LABEL[membro.papel] || { label: membro.papel, bg: "var(--BackColor)", cor: "var(--TextColor75)" };
                                            const dataFormatada = formatDate(membro.created_at);
                                            const ativo = membro.ativo !== false;
                                            return (
                                                <div className="table-row grid-team" key={membro.id}>
                                                    <div>
                                                        <p style={{ fontWeight: 600 }}>{membro.nome}</p>
                                                        {membro.papel === "Especialista" && membro.cro && (
                                                            <span style={{ fontSize: "12px", color: "var(--TextColor75)" }}>{membro.cro}</span>
                                                        )}
                                                    </div>
                                                    <span style={{ background: config.bg, color: config.cor, padding: "4px 10px", borderRadius: "6px", fontSize: "12px", fontWeight: 700, alignSelf: "center", width: "fit-content" }}>
                                                        {config.label}
                                                    </span>
                                                    <span className="hide-mobile" style={{
                                                        background: ativo ? "var(--SuccessBack)" : "var(--DangerBack)",
                                                        color: ativo ? "var(--SuccessText)" : "var(--DangerText)",
                                                        padding: "4px 10px", borderRadius: "6px", fontSize: "12px", fontWeight: 700,
                                                        alignSelf: "center", width: "fit-content",
                                                    }}>
                                                        {ativo ? "Ativo" : "Inativo"}
                                                    </span>
                                                    <p className="text75 hide-mobile" style={{ fontSize: "13px", alignSelf: "center" }}>{dataFormatada}</p>
                                                    <div style={{ display: "flex", justifyContent: "flex-end", alignSelf: "center" }}>
                                                        <MenuAcoes
                                                            rotulo={`Ações de ${membro.nome}`}
                                                            itens={[
                                                                {
                                                                    label: statusId === membro.id ? "Aguarde..." : (ativo ? "Desativar" : "Ativar"),
                                                                    Icon: Power,
                                                                    cor: ativo ? "var(--WarningText)" : "var(--SuccessText)",
                                                                    onClick: () => handleAlternarStatus(membro),
                                                                    disabled: statusId === membro.id,
                                                                },
                                                                { label: "Redefinir senha", Icon: KeyRound, onClick: () => abrirSenha(membro) },
                                                                { label: "Permissões", Icon: ShieldCheck, onClick: () => abrirPermissoes(membro) },
                                                                { label: "Editar", Icon: Pencil, onClick: () => abrirEdit(membro) },
                                                                {
                                                                    label: removendoId === membro.id ? "Removendo..." : "Remover",
                                                                    Icon: Trash2,
                                                                    cor: "var(--DangerText)",
                                                                    onClick: () => handleRemover(membro.id),
                                                                    disabled: removendoId === membro.id,
                                                                },
                                                            ]}
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </main>
        </>
    );
}

export default BindClinic;
