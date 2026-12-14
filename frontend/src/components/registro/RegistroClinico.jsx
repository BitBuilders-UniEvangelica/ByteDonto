import { useState, useEffect } from "react";
import { Plus } from "lucide-react";
import { useFeedback } from "../../hooks/useFeedback";
import { Banner, BlocoCarregando } from "../feedback/Feedback";
import ModalEstoque from "../estoque/ModalEstoque";
import "../../styles/Estoque.css";
import { hojeLocal, horaLocal, dataValida, momentoNoPassado } from "../../utils/formatters";

const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");

const STATUS_BADGE = {
    "Agendado":   { bg: "var(--PrimaryColorsBack)", color: "var(--PrimaryColorsTheme)", label: "Agendado" },
    "Finalizado": { bg: "var(--SuccessBack)", color: "var(--SuccessText)", label: "Finalizado" },
    "Cancelado":  { bg: "var(--DangerBack)", color: "var(--DangerText)", label: "Cancelado" },
    "Faltou":     { bg: "var(--BackColor)", color: "var(--TextColor75)", label: "Faltou" },
};

const TIPOS_ATENDIMENTO = ["Avaliação", "Retorno", "Procedimento", "Emergência", "Manutenção"];

function formatarData(dataString) {
    if (!dataString) return "";
    try {
        const d = new Date(dataString);
        return d.toLocaleDateString("pt-BR", {
            day: "2-digit",
            month: "long",
            year: "numeric",
        });
    } catch {
        return dataString;
    }
}

function formatarHora(dataString) {
    if (!dataString) return "";
    try {
        const d = new Date(dataString);
        return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    } catch {
        return "";
    }
}

function BadgeStatus({ status }) {
    const config = STATUS_BADGE[status] || { bg: "var(--BackColor)", color: "var(--TextColor75)", label: status || "—" };
    return (
        <span style={{
            background: config.bg,
            color: config.color,
            padding: "3px 10px",
            borderRadius: "999px",
            fontSize: "12px",
            fontWeight: 700,
            whiteSpace: "nowrap",
        }}>
            {config.label}
        </span>
    );
}

function CardConsulta({ consulta, onEvolucaoChange }) {
    const [evolucao, setEvolucao] = useState(consulta.evolucao_clinica || "");
    const [editando, setEditando] = useState(false);

    return (
        <div style={{
            background: "var(--ThemeColor)",
            border: "1px solid var(--LineColor)",
            borderRadius: "var(--radius-md)",
            padding: "1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.75rem",
            position: "relative",
            boxShadow: "var(--shadow-sm)",
        }}>
            {/* Linha de tempo */}
            <div style={{ position: "absolute", left: "-19px", top: "20px", width: "10px", height: "10px", borderRadius: "50%", background: "var(--PrimaryColorsTheme)", border: "2px solid var(--ThemeColor)", outline: "2px solid var(--PrimaryColorsTheme)" }} />

            {/* Cabeçalho */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.5rem", flexWrap: "wrap" }}>
                <div>
                    <span style={{ fontSize: "13px", color: "var(--TextColor75)" }}>
                        {formatarData(consulta.data_agendada)}
                        {formatarHora(consulta.data_agendada) ? ` às ${formatarHora(consulta.data_agendada)}` : ""}
                    </span>
                    <h4 style={{ margin: "2px 0 0 0", fontSize: "16px", color: "var(--TextColor)", fontWeight: 700 }}>
                        {consulta.tipo_atendimento || "Atendimento"}
                    </h4>
                    {consulta.dentista?.nome && (
                        <span style={{ fontSize: "12px", color: "var(--TextColor75)" }}>
                            Dr(a). {consulta.dentista.nome}
                        </span>
                    )}
                </div>
                <BadgeStatus status={consulta.status} />
            </div>

            {/* Procedimentos */}
            {consulta.procedimentos_descritos && (
                <div>
                    <p style={{ margin: "0 0 4px 0", fontSize: "12px", fontWeight: 700, color: "var(--TextColor75)", textTransform: "uppercase", letterSpacing: "0.4px" }}>
                        Procedimentos
                    </p>
                    <p style={{ margin: 0, fontSize: "14px", color: "var(--TextColor)" }}>
                        {consulta.procedimentos_descritos}
                    </p>
                </div>
            )}

            {/* Evolução clínica — editável inline */}
            <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                    <p style={{ margin: 0, fontSize: "12px", fontWeight: 700, color: "var(--TextColor75)", textTransform: "uppercase", letterSpacing: "0.4px" }}>
                        Evolução Clínica
                    </p>
                    {!editando && (
                        <button
                            onClick={() => setEditando(true)}
                            style={{ background: "none", border: "none", cursor: "pointer", fontSize: "12px", color: "var(--PrimaryColorsTheme)", fontWeight: 600, padding: 0 }}
                        >
                            Editar
                        </button>
                    )}
                </div>
                {editando ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        <textarea
                            value={evolucao}
                            onChange={e => setEvolucao(e.target.value)}
                            rows={3}
                            placeholder="Descrição da evolução clínica..."
                            style={{
                                width: "100%",
                                padding: "8px 10px",
                                borderRadius: "var(--radius-sm)",
                                border: "1px solid var(--LineColor)",
                                fontSize: "14px",
                                resize: "vertical",
                                fontFamily: "inherit",
                                boxSizing: "border-box",
                            }}
                        />
                        <div style={{ display: "flex", gap: "8px" }}>
                            <button
                                onClick={() => { onEvolucaoChange(consulta.id, evolucao); setEditando(false); }}
                                style={{ padding: "6px 14px", background: "var(--PrimaryColorsTheme)", color: "white", border: "none", borderRadius: "var(--radius-sm)", fontSize: "13px", fontWeight: 700, cursor: "pointer" }}
                            >
                                Salvar
                            </button>
                            <button
                                onClick={() => { setEvolucao(consulta.evolucao_clinica || ""); setEditando(false); }}
                                style={{ padding: "6px 14px", background: "transparent", color: "var(--TextColor75)", border: "1px solid var(--LineColor)", borderRadius: "var(--radius-sm)", fontSize: "13px", cursor: "pointer" }}
                            >
                                Cancelar
                            </button>
                        </div>
                    </div>
                ) : (
                    <p style={{ margin: 0, fontSize: "14px", color: evolucao ? "var(--TextColor)" : "var(--TextColor75)", fontStyle: evolucao ? "normal" : "italic" }}>
                        {evolucao || "Nenhuma evolução registrada."}
                    </p>
                )}
            </div>
        </div>
    );
}

/* Calculado na hora de abrir o formulário (não no carregamento do módulo),
   senão "hoje" ficaria parado no dia/horário em que a página foi aberta. */
const formInicial = () => ({
    data: hojeLocal(),
    hora: horaLocal(),
    tipo_atendimento: "Avaliação",
    procedimentos_descritos: "",
    evolucao_clinica: "",
    status: "Agendado",
});

/* Mesma regra do backend: agendamento não fica no passado; atendimento
   finalizado ou falta não fica em dia futuro. Retorna a mensagem ou null. */
function erroDataDoRegistro({ data, hora, status }) {
    if (!dataValida(data)) return "Informe uma data válida.";
    if (status === "Agendado") {
        if (!hora) return "Informe o horário do agendamento.";
        if (momentoNoPassado(data, hora)) return "Não é possível agendar para uma data ou horário que já passou.";
    }
    if ((status === "Finalizado" || status === "Faltou") && data > hojeLocal()) {
        return `Um atendimento com status '${status}' não pode ter data no futuro.`;
    }
    return null;
}

/* Limites do calendário conforme o status escolhido. */
function limitesData(status) {
    if (status === "Agendado") return { min: hojeLocal() };
    if (status === "Finalizado" || status === "Faltou") return { max: hojeLocal() };
    return {};
}

export default function RegistroClinico({ pacienteId, token }) {
    const [consultas, setConsultas] = useState([]);
    const [loading, setLoading] = useState(true);
    const [erro, setErro] = useState(null);
    const [tentativa, setTentativa] = useState(0);
    const { toast, erroCampo, erroDoServidor } = useFeedback();
    const [mostrarForm, setMostrarForm] = useState(false);
    const [form, setForm] = useState(formInicial);
    const [salvando, setSalvando] = useState(false);

    useEffect(() => {
        if (!pacienteId) { setLoading(false); return; }
        setLoading(true);
        setErro(null);

        fetch(`${API_URL}/api/consultas/?paciente_id=${pacienteId}`, {
            headers: { Authorization: `Bearer ${token}` },
        })
            .then(res => res.json().then(data => ({ ok: res.ok, data })))
            .then(({ ok, data }) => {
                if (!ok) throw new Error(data.error || "Erro ao buscar consultas");
                // Ordena da mais recente para a mais antiga
                const ordenadas = [...(Array.isArray(data) ? data : [])].sort((a, b) => {
                    return new Date(b.data_agendada) - new Date(a.data_agendada);
                });
                setConsultas(ordenadas);
            })
            .catch(err => setErro(err.message))
            .finally(() => setLoading(false));
    }, [pacienteId, token, tentativa]);

    function handleEvolucaoChange(consultaId, novaEvolucao) {
        setConsultas(prev =>
            prev.map(c => c.id === consultaId ? { ...c, evolucao_clinica: novaEvolucao } : c)
        );
        // Persiste no backend silenciosamente
        fetch(`${API_URL}/api/consultas/${consultaId}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ evolucao_clinica: novaEvolucao }),
        })
            .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); })
            .catch(err => {
                console.warn("Erro ao salvar evolucao:", err);
                toast({ tipo: "erro", titulo: "A evolução não foi salva", mensagem: "Verifique sua conexão e edite novamente." });
            });
    }

    function abrirForm() { setForm(formInicial()); setMostrarForm(true); }
    function fecharForm() { setMostrarForm(false); setForm(formInicial()); }

    async function salvarRegistro() {
        const erroData = erroDataDoRegistro(form);
        if (erroData) {
            erroCampo(/horário/i.test(erroData) && !/data válida/i.test(erroData) ? ["reg-data", "reg-hora"] : "reg-data", erroData);
            return;
        }
        setSalvando(true);

        const dataAgendada = form.hora ? `${form.data}T${form.hora}:00` : `${form.data}T00:00:00`;

        const body = {
            paciente_id: pacienteId,
            data_agendada: dataAgendada,
            tipo_atendimento: form.tipo_atendimento,
            procedimentos_descritos: form.procedimentos_descritos,
            evolucao_clinica: form.evolucao_clinica,
            status: form.status,
        };

        try {
            const res = await fetch(`${API_URL}/api/consultas/`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify(body),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Erro ao salvar registro");

            // Adiciona no topo (mais recente)
            setConsultas(prev => [data, ...prev]);
            setForm(formInicial());
            setMostrarForm(false);
            toast({ tipo: "sucesso", titulo: "Registro clínico salvo", mensagem: `${form.tipo_atendimento} · ${form.data.split("-").reverse().join("/")}` });
        } catch (err) {
            erroDoServidor(err.message, { "reg-data": /data|horário|passou|futuro/i }, "Não foi possível salvar o registro");
        } finally {
            setSalvando(false);
        }
    }

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
            {/* Botao de adicionar */}
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                    onClick={abrirForm}
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "10px 20px",
                        background: "var(--PrimaryColorsTheme)",
                        color: "white",
                        border: "none",
                        borderRadius: "var(--radius-md)",
                        fontWeight: 700,
                        fontSize: "14px",
                        cursor: "pointer",
                    }}
                >
                    <Plus size={16} strokeWidth={2.5} /> Adicionar Registro Clínico
                </button>
            </div>

            {/* Formulário em modal, no mesmo padrão dos demais formulários do sistema */}
            {mostrarForm && (
                <ModalEstoque
                    titulo="Novo Registro Clínico"
                    subtitulo="Registre um atendimento na linha do tempo do paciente."
                    onCancelar={fecharForm}
                    onSalvar={salvarRegistro}
                    textoSalvar="Salvar Registro"
                    salvando={salvando}
                >
                    <div className="est-form-grid">
                        <div className="field">
                            <label htmlFor="reg-data">Data *</label>
                            <input
                                id="reg-data"
                                type="date"
                                {...limitesData(form.status)}
                                value={form.data}
                                onChange={e => setForm(p => ({ ...p, data: e.target.value }))}
                                required
                            />
                        </div>
                        <div className="field">
                            <label htmlFor="reg-hora">Horário{form.status === "Agendado" ? " *" : ""}</label>
                            <input
                                id="reg-hora"
                                type="time"
                                value={form.hora}
                                onChange={e => setForm(p => ({ ...p, hora: e.target.value }))}
                                required={form.status === "Agendado"}
                            />
                        </div>
                        <div className="field">
                            <label htmlFor="reg-status">Status</label>
                            <select
                                id="reg-status"
                                value={form.status}
                                onChange={e => setForm(p => ({ ...p, status: e.target.value }))}
                            >
                                {Object.keys(STATUS_BADGE).map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                        </div>
                        <div className="field">
                            <label htmlFor="reg-tipo">Tipo de Atendimento</label>
                            <select
                                id="reg-tipo"
                                value={form.tipo_atendimento}
                                onChange={e => setForm(p => ({ ...p, tipo_atendimento: e.target.value }))}
                            >
                                {TIPOS_ATENDIMENTO.map(t => <option key={t} value={t}>{t}</option>)}
                            </select>
                        </div>
                        <div className="field inteiro">
                            <label htmlFor="reg-procedimentos">Procedimentos Realizados</label>
                            <textarea
                                id="reg-procedimentos"
                                value={form.procedimentos_descritos}
                                onChange={e => setForm(p => ({ ...p, procedimentos_descritos: e.target.value }))}
                                rows={2}
                                placeholder="Descreva os procedimentos realizados..."
                            />
                        </div>
                        <div className="field inteiro">
                            <label htmlFor="reg-evolucao">Evolução Clínica / Observações</label>
                            <textarea
                                id="reg-evolucao"
                                value={form.evolucao_clinica}
                                onChange={e => setForm(p => ({ ...p, evolucao_clinica: e.target.value }))}
                                rows={3}
                                placeholder="Evolução clínica, resposta ao tratamento, observações..."
                            />
                        </div>
                    </div>
                </ModalEstoque>
            )}

            {/* Timeline */}
            {loading && (
                <BlocoCarregando texto="Carregando histórico..." />
            )}

            {erro && !loading && (
                <Banner
                    texto="Não foi possível carregar os registros clínicos. Verifique sua conexão."
                    onTentarNovamente={() => setTentativa(t => t + 1)}
                />
            )}

            {!loading && !erro && consultas.length === 0 && (
                <p style={{ color: "var(--TextColor75)", fontSize: "14px", fontStyle: "italic" }}>
                    Nenhum registro clínico encontrado para este paciente.
                </p>
            )}

            {!loading && !erro && consultas.length > 0 && (
                <div style={{ position: "relative", paddingLeft: "28px", display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                    {/* Linha vertical da timeline */}
                    <div style={{ position: "absolute", left: "15px", top: "20px", bottom: "20px", width: "2px", background: "var(--LineColor)", borderRadius: "1px" }} />

                    {consultas.map(consulta => (
                        <CardConsulta
                            key={consulta.id || Math.random()}
                            consulta={consulta}
                            onEvolucaoChange={handleEvolucaoChange}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
