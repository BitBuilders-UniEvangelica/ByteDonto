/* IMPORTS */
import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";
import { apiGetEquipe, apiCriarConsulta, apiGetConsultas, apiAtualizarConsulta } from "../../../services/api";
import { useBuscaPacientes } from "../../../hooks/useBuscaPacientes";
import Section from "../../../components/section/SectionAuth";
import SideBar from "../../../components/bar/SideBar";
import Card from "../../../components/card/CardInfo";
import { formatCPF, hojeLocal, horaLocal, dataValida, momentoNoPassado } from "../../../utils/formatters";
import { useReceptionSidebar } from "../../../hooks/useSidebar";
import { useRotas } from "../../../hooks/useRotas";
import { X, Check, Plus, CalendarPlus, UserPlus, Search, CalendarDays, UserCheck, Clock, UserX, Users, ChevronLeft, ChevronRight, Stethoscope, CircleCheckBig, Undo2 } from "lucide-react";
import { useFeedback } from "../../../hooks/useFeedback";
import { Banner, BlocoCarregando } from "../../../components/feedback/Feedback";
import MenuAcoes from "../../../components/menu/MenuAcoes";
import SeletorAbas from "../../../components/abas/SeletorAbas";
import { useMedia } from "../../../hooks/useMedia";

const FORM_INICIAL = {
    paciente_id: "",
    dentista_id: "",
    tipo: "",
    data: "",
    hora: "",
    motivo: "",
};

/* Tokens de cor por status da consulta */
const STATUS_TOKENS = {
    "Agendado": { back: "var(--WarningBack)", text: "var(--WarningText)" },
    "Atrasado": { back: "#FFEDD5", text: "#C2410C" },
    "Aguardando": { back: "var(--PrimaryColorsBack)", text: "var(--PrimaryColorsTheme)" },
    "Em Atendimento": { back: "var(--PrimaryColorsTheme)", text: "#FFFFFF" },
    "Finalizado": { back: "var(--SuccessBack)", text: "var(--SuccessText)" },
    "Cancelado": { back: "var(--DangerBack)", text: "var(--DangerText)" },
    "Faltou": { back: "var(--BackColor)", text: "var(--TextColor75)" },
};
/* Na agenda o atendimento encerrado aparece como "Concluído". */
const ROTULO_STATUS = { "Finalizado": "Concluído" };

function StatusPill({ status }) {
    const tk = STATUS_TOKENS[status] || { back: "var(--BackColor)", text: "var(--TextColor75)" };
    return (
        <span style={{ background: tk.back, color: tk.text, padding: '3px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>
            {ROTULO_STATUS[status] || status || "—"}
        </span>
    );
}

/* Agendado que não fez check-in: passou 30 min do horário -> "Atrasado";
   passou 12 h -> "Faltou". O Atrasado é só exibição (calculado a cada
   meio minuto); a falta o servidor grava de verdade ao listar a agenda, e a
   tela já mostra "Faltou" enquanto a próxima recarga não chega. */
const MINUTOS_ATRASO = 30;
const HORAS_FALTA = 12;

function statusExibido(c, agoraMs) {
    const status = c.status || "Agendado";
    if (status !== "Agendado" || !c.data_agendada) return status;
    // data_agendada vem sem fuso (horário de parede): new Date() lê como local.
    const passou = agoraMs - new Date(c.data_agendada).getTime();
    if (passou > HORAS_FALTA * 60 * 60 * 1000) return "Faltou";
    if (passou > MINUTOS_ATRASO * 60 * 1000) return "Atrasado";
    return status;
}

const NA_SALA = new Set(["Aguardando", "Em Atendimento"]);

/* Em telas de celular (mesmo limite que esconde a barra lateral), a Agenda e
   a Sala de Espera ficam espremidas lado a lado; então passam a ser exibidas
   uma por vez, escolhidas pelo seletor "Agenda | Espera". Em telas maiores
   (computador) os dois quadros continuam lado a lado. */
const MEDIA_CELULAR = "(max-width: 768px)";

/* "Hoje" pelo calendário local (o UTC já vira o dia seguinte às 21h no Brasil). */
const hojeISO = hojeLocal;
/* O servidor devolve só as consultas do dia pedido. */
const filtroDia = (dia) => ({ data_inicio: dia, data_fim: dia });

/* Soma (ou subtrai) dias a uma data AAAA-MM-DD, pelo calendário local. */
function somarDias(dia, n) {
    const [a, m, d] = dia.split("-").map(Number);
    const dt = new Date(a, m - 1, d + n);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

/* "Hoje", "Amanhã", "Ontem" ou "sexta-feira, 18/12/2026". */
function rotuloDia(dia) {
    const hoje = hojeISO();
    if (dia === hoje) return "Hoje";
    if (dia === somarDias(hoje, 1)) return "Amanhã";
    if (dia === somarDias(hoje, -1)) return "Ontem";
    const [a, m, d] = dia.split("-").map(Number);
    const semana = new Date(a, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long" });
    return `${semana}, ${dia.split("-").reverse().join("/")}`;
}

const estiloBotaoDia = {
    width: '32px', height: '32px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    background: 'var(--ThemeColor)', color: 'var(--TextColor75)', border: '1px solid var(--LineColor)', borderRadius: '8px', cursor: 'pointer', fontFamily: 'inherit',
};

/* MAIN COMPONENT */
function ReceptionDashboard() {
    const { token } = useAuth();

    const [especialistas, setEspecialistas] = useState([]);
    // Agenda do dia escolhido no calendário; a Sala de Espera é sempre de hoje.
    const [diaSelecionado, setDiaSelecionado] = useState(hojeISO);
    const [consultas, setConsultas] = useState([]);
    const [consultasDeHoje, setConsultasDeHoje] = useState([]);
    const [carregandoDia, setCarregandoDia] = useState(false);
    const location = useLocation();

    // Agendamento modal
    const [showAgendamento, setShowAgendamento] = useState(false);
    const [agForm, setAgForm] = useState(FORM_INICIAL);
    const [agEnviando, setAgEnviando] = useState(false);
    const [agSucesso, setAgSucesso] = useState(false);

    // Autocomplete no modal
    const [searchName, setSearchName] = useState("");
    const [selectedPatient, setSelectedPatient] = useState(null);

    // Busca rápida
    const [quickSearch, setQuickSearch] = useState("");

    // Ações de status na agenda
    const [carregando, setCarregando] = useState(true);
    const [erroCarregar, setErroCarregar] = useState(false);
    const { toast, erroCampo, erroDoServidor } = useFeedback();
    const [atualizandoId, setAtualizandoId] = useState(null);
    // Relógio da tela: reavalia "Atrasado"/"Faltou" sem precisar recarregar.
    const [agoraMs, setAgoraMs] = useState(() => Date.now());

    const opc_bar = useReceptionSidebar("dashboard");
    const { estilo, rota } = useRotas();

    // Seletor Agenda | Espera (só aparece quando falta espaço)
    const modoAbas = useMedia(MEDIA_CELULAR);
    const [abaAtiva, setAbaAtiva] = useState("agenda");

    const mostrarAgenda = !modoAbas || abaAtiva === "agenda";
    const mostrarEspera = !modoAbas || abaAtiva === "espera";

    // Entrar na Agenda pelo menu lateral (mesmo já estando nela) volta o
    // calendário para hoje: cada clique gera uma navegação nova (location.key).
    useEffect(() => { setDiaSelecionado(hojeISO()); }, [location.key]);

    function carregar() {
        setCarregando(true);
        setErroCarregar(false);
        const falhou = () => { setErroCarregar(true); return []; };
        Promise.all([
            apiGetEquipe(token).catch(falhou),
            apiGetConsultas(token, filtroDia(hojeISO())).catch(falhou),
        ]).then(([e, c]) => {
            setEspecialistas(e.filter(m => m.papel === "Especialista"));
            setConsultasDeHoje(c);
        }).finally(() => setCarregando(false));
    }

    useEffect(carregar, [token]);

    // A cada 30 s atualiza o relógio; a cada minuto busca a agenda de novo
    // (pega check-ins feitos em outro computador e as faltas gravadas pelo servidor).
    useEffect(() => {
        let tique = 0;
        const id = setInterval(() => {
            setAgoraMs(Date.now());
            tique += 1;
            if (tique % 2 === 0) recarregarConsultas();
        }, 30 * 1000);
        return () => clearInterval(id);
    }, [token, diaSelecionado]); // eslint-disable-line react-hooks/exhaustive-deps

    // Consultas do dia selecionado (hoje reaproveita a lista da Sala de Espera).
    useEffect(() => {
        if (diaSelecionado === hojeISO()) return;
        let ativo = true;
        setCarregandoDia(true);
        apiGetConsultas(token, filtroDia(diaSelecionado))
            .then(c => { if (ativo) setConsultas(c); })
            .catch(() => { if (ativo) { setConsultas([]); toast({ tipo: "erro", titulo: "Não foi possível carregar a agenda do dia" }); } })
            .finally(() => { if (ativo) setCarregandoDia(false); });
        return () => { ativo = false; };
    }, [token, diaSelecionado]); // eslint-disable-line react-hooks/exhaustive-deps

    async function recarregarConsultas() {
        try {
            const hoje = hojeISO();
            const [deHoje, doDia] = await Promise.all([
                apiGetConsultas(token, filtroDia(hoje)),
                diaSelecionado === hoje ? null : apiGetConsultas(token, filtroDia(diaSelecionado)),
            ]);
            setConsultasDeHoje(deHoje);
            if (doDia) setConsultas(doDia);
        } catch {
            /* mantém a lista atual se a recarga falhar */
        }
    }

    async function alterarStatus(id, novoStatus) {
        setAtualizandoId(id);
        const nome = [...consultas, ...consultasDeHoje].find(c => c.id === id)?.pacientes?.nome || "O paciente";
        const MENSAGENS = {
            Aguardando: { titulo: "Paciente na Sala de Espera", mensagem: `${nome} está aguardando atendimento.` },
            "Em Atendimento": { titulo: "Atendimento iniciado", mensagem: `${nome} está em atendimento.` },
            Finalizado: { titulo: "Atendimento concluído", mensagem: `${nome} saiu da Sala de Espera.` },
            Faltou: { titulo: "Falta registrada", mensagem: `${nome} foi marcado como falta.` },
            Cancelado: { titulo: "Consulta cancelada", mensagem: `A consulta de ${nome} foi cancelada.` },
        };
        try {
            await apiAtualizarConsulta(token, id, { status: novoStatus });
            await recarregarConsultas();
            toast({ tipo: "sucesso", ...(MENSAGENS[novoStatus] || { titulo: "Status atualizado" }) });
        } catch {
            toast({ tipo: "erro", titulo: "Não foi possível atualizar o status", mensagem: "Tente novamente em instantes ou contate o suporte." });
        } finally {
            setAtualizandoId(null);
        }
    }

    // Autocomplete: a busca (nome, CPF ou telefone) é feita no servidor.
    const sugestoesAgendamento = useBuscaPacientes(token, selectedPatient ? "" : searchName);
    const sugestoesRapidas = useBuscaPacientes(token, quickSearch);
    const filteredPatients = searchName.length > 1 && !selectedPatient ? sugestoesAgendamento : [];
    const filteredQuick = quickSearch.length > 1 ? sugestoesRapidas : [];

    function abrirModal() {
        setAgForm(FORM_INICIAL);
        setSearchName("");
        setSelectedPatient(null);
        setAgSucesso(false);
        setShowAgendamento(true);
    }

    async function handleAgendar(e) {
        e.preventDefault();
        if (!selectedPatient) {
            erroCampo("ag-paciente", "Busque e selecione um paciente cadastrado na lista.");
            return;
        }
        if (!dataValida(agForm.data) || !agForm.hora) {
            erroCampo(["ag-data", "ag-hora"], "Informe uma data e um horário válidos.");
            return;
        }
        if (momentoNoPassado(agForm.data, agForm.hora)) {
            erroCampo(["ag-data", "ag-hora"], "Não é possível agendar para uma data ou horário que já passou.");
            return;
        }
        setAgEnviando(true);
        try {
            const data_agendada = `${agForm.data}T${agForm.hora}:00`;
            const nova = await apiCriarConsulta(token, {
                paciente_id: selectedPatient.id,
                dentista_id: agForm.dentista_id || null,
                tipo_atendimento: agForm.tipo,
                data_agendada,
                queixa_principal: agForm.motivo,
            });
            // Leva o calendário para o dia da nova consulta, para ela aparecer na lista.
            if (agForm.data === hojeISO()) setConsultasDeHoje(prev => [nova, ...prev]);
            else if (agForm.data === diaSelecionado) setConsultas(prev => [nova, ...prev]);
            setDiaSelecionado(agForm.data);
            setAgSucesso(true);
            toast({ tipo: "sucesso", titulo: "Consulta agendada", mensagem: `${selectedPatient.nome} · ${agForm.data.split("-").reverse().join("/")} às ${agForm.hora}` });
            setTimeout(() => setShowAgendamento(false), 1500);
        } catch (err) {
            erroDoServidor(err.message, { "ag-data": /data|horário|passou|conflito|ocupad/i, "ag-paciente": /paciente/i, "ag-dentista": /profissional|dentista/i }, "Não foi possível agendar");
        } finally {
            setAgEnviando(false);
        }
    }

    const hoje = hojeISO();
    const ehHoje = diaSelecionado === hoje;
    const ordenarPorHorario = (lista, dia) => lista
        .filter(c => c.data_agendada?.startsWith(dia))
        .sort((a, b) => (a.data_agendada || "").localeCompare(b.data_agendada || ""));
    const consultasDoDia = ordenarPorHorario(ehHoje ? consultasDeHoje : consultas, diaSelecionado);
    // Sala de Espera: quem está em atendimento no topo (destacado); depois a fila
    // de quem aguarda, pela ordem do horário marcado. Quem volta de "Em
    // Atendimento" para "Aguardando" retoma o lugar do seu horário na fila.
    const naSala = ordenarPorHorario(consultasDeHoje, hoje).filter(c => NA_SALA.has(c.status));
    const emAtendimento = naSala.filter(c => c.status === "Em Atendimento");
    const aguardando = naSala.filter(c => c.status === "Aguardando");
    const salaDeEspera = [...emAtendimento, ...aguardando];
    const carregandoAgenda = carregando || (!ehHoje && carregandoDia);

    return (
        <>
            <Section type_styles={estilo} />
            <SideBar opc={opc_bar} styles={estilo} />

            <main className={`mainBar ${estilo}`} style={{ position: 'relative' }}>

                {/* ---------- MODAL DE AGENDAMENTO ---------- */}
                {showAgendamento && (
                    <div className="modal-overlay">
                        <div className="modal-caixa" style={{ background: 'white', padding: '2.5rem', borderRadius: '16px', width: '100%', maxWidth: '750px', boxShadow: 'var(--shadow-sm)', animation: 'fadeIn 0.2s', border: '1px solid var(--LineColor)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '2rem' }}>
                                <div>
                                    <span style={{ background: 'var(--PrimaryColorsBack)', color: 'var(--PrimaryColorsTheme)', padding: '6px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 700, marginBottom: '12px', display: 'inline-block', letterSpacing: '0.04em' }}>NOVO EVENTO</span>
                                    <h2 style={{ color: 'var(--TextColor)', margin: 0, fontSize: '26px' }}>Agendar Consulta</h2>
                                    <p style={{ color: 'var(--TextColor75)', margin: '6px 0 0 0' }}>Selecione paciente, profissional e horário.</p>
                                </div>
                            </div>

                            {agSucesso ? (
                                <div style={{ textAlign: 'center', padding: '2rem 0' }}>
                                    <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'var(--SuccessBack)', color: 'var(--SuccessText)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem' }}>
                                        <Check size={32} strokeWidth={2.5} />
                                    </div>
                                    <p style={{ fontWeight: 700, color: 'var(--SuccessText)', fontSize: '18px' }}>Consulta agendada com sucesso!</p>
                                </div>
                            ) : (
                                <form onSubmit={handleAgendar} className="forms-section" style={{ padding: 0 }}>
                                    <div className="field" style={{ marginBottom: '1rem', position: 'relative' }}>
                                        <label htmlFor="ag-paciente">Buscar Paciente Cadastrado *</label>
                                        <input
                                            id="ag-paciente" required
                                            type="text"
                                            placeholder="Digite Nome, CPF ou Telefone..."
                                            style={{ width: '100%' }}
                                            value={selectedPatient ? selectedPatient.nome : searchName}
                                            onChange={e => { setSearchName(e.target.value); setSelectedPatient(null); }}
                                        />
                                        {filteredPatients.length > 0 && (
                                            <ul style={{ position: 'absolute', top: '100%', left: 0, width: '100%', background: 'white', border: '1px solid var(--LineColor)', borderRadius: '12px', listStyle: 'none', padding: '0.5rem', margin: '4px 0 0 0', boxShadow: '0 10px 25px rgba(0,0,0,0.15)', zIndex: 10, maxHeight: '200px', overflowY: 'auto' }}>
                                                {filteredPatients.map(p => (
                                                    <li key={p.id} onClick={() => { setSelectedPatient(p); setSearchName(""); }}
                                                        style={{ padding: '12px', borderRadius: '8px', cursor: 'pointer', borderBottom: '1px solid var(--LineColor)' }}>
                                                        <p style={{ fontWeight: 700, margin: 0, color: 'var(--PrimaryColorsTheme)' }}>{p.nome}</p>
                                                        <span style={{ fontSize: '12px', color: 'var(--TextColor75)' }}>CPF: {formatCPF(p.cpf)}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                        <Link to={rota("patient/register")} style={{ color: 'var(--PrimaryColorsTheme)', fontSize: '13px', marginTop: '12px', display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 700 }}>
                                            <UserPlus size={14} strokeWidth={2.5} /> Paciente não encontrado? (Cadastrar)
                                        </Link>
                                    </div>

                                    <div className="flex-inpus">
                                        <div className="field">
                                            <label>Especialista Alocado</label>
                                            <select id="ag-dentista" style={{ width: '100%' }} value={agForm.dentista_id}
                                                onChange={e => setAgForm(p => ({ ...p, dentista_id: e.target.value }))}>
                                                <option value="">Selecione...</option>
                                                {especialistas.map(e => (
                                                    <option key={e.id} value={e.id}>{e.nome}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="field">
                                            <label>Tipo de Atendimento</label>
                                            <select style={{ width: '100%' }} value={agForm.tipo}
                                                onChange={e => setAgForm(p => ({ ...p, tipo: e.target.value }))}>
                                                <option value="">Selecione...</option>
                                                <option value="Primeira Avaliação">Primeira Avaliação</option>
                                                <option value="Retorno">Retorno</option>
                                                <option value="Procedimento">Procedimento/Cirurgia</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="flex-inpus">
                                        <div className="field">
                                            <label htmlFor="ag-data">Data *</label>
                                            <input id="ag-data" type="date" required style={{ width: '100%' }} value={agForm.data} min={hojeLocal()}
                                                onChange={e => setAgForm(p => ({ ...p, data: e.target.value }))} />
                                        </div>
                                        <div className="field">
                                            <label htmlFor="ag-hora">Horário *</label>
                                            <input id="ag-hora" type="time" required style={{ width: '100%' }} value={agForm.hora}
                                                min={agForm.data === hojeLocal() ? horaLocal() : undefined}
                                                onChange={e => setAgForm(p => ({ ...p, hora: e.target.value }))} />
                                        </div>
                                    </div>

                                    <div className="field" style={{ marginBottom: '0' }}>
                                        <label>Queixa Principal</label>
                                        <input type="text" placeholder="Ex: dor ao mastigar, sangramento na gengiva, manutenção do aparelho..." style={{ width: '100%' }}
                                            value={agForm.motivo} onChange={e => setAgForm(p => ({ ...p, motivo: e.target.value }))} />
                                    </div>

                                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', borderTop: '1px solid var(--LineColor)', paddingTop: '1.5rem', marginTop: '2rem' }}>
                                        <button type="button" onClick={() => setShowAgendamento(false)} className="submit"
                                            style={{ padding: '14px 24px', background: 'var(--BackColor)', color: 'var(--TextColor)', border: '1px solid var(--LineColor)', boxShadow: 'none' }}
                                            disabled={agEnviando}>Cancelar</button>
                                        <button type="submit" className="submit" style={{ padding: '14px 36px', background: 'var(--PrimaryColorsTheme)', boxShadow: 'none' }}
                                            disabled={agEnviando}>{agEnviando ? "Agendando..." : "Confirmar na Agenda"}</button>
                                    </div>
                                </form>
                            )}
                        </div>
                    </div>
                )}
                {/* ------------------------------------------------ */}

                <div className="page-header" style={{ marginBottom: "2rem" }}>
                    <div>
                        <h1 style={{ margin: '0 0 0.5rem 0', color: 'var(--PrimaryColorsTheme)', fontSize: '28px' }}>Atendimento e Recepção</h1>
                        <p className="text75 page-header-desc">Gerencie os agendamentos e controle os pacientes na sala de espera.</p>
                    </div>
                    <button onClick={abrirModal} style={{ background: 'var(--PrimaryColorsTheme)', color: 'white', padding: '12px 24px', borderRadius: '12px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem', boxShadow: 'var(--shadow-sm)', border: 'none', cursor: 'pointer' }}>
                        <CalendarPlus size={18} strokeWidth={2.5} /> Agendar Nova Consulta
                    </button>
                </div>

                {erroCarregar && (
                    <Banner
                        texto="Não foi possível carregar a agenda. Verifique sua conexão com a internet."
                        onTentarNovamente={carregar}
                    />
                )}

                {/* BUSCA RÁPIDA */}
                <div className="camp-clinic camp-register" style={{ marginBottom: "2rem", padding: "1.5rem 2.5rem" }}>
                    <div className="quick-search-row">
                        <div className="field" style={{ flex: 1, margin: 0, position: 'relative' }}>
                            <label style={{ color: 'var(--PrimaryColorsTheme)' }}>Busca Rápida de Paciente</label>
                            <input type="text" placeholder="Digite o nome, CPF ou Telefone..." style={{ margin: 0, width: '100%', maxWidth: 'none' }}
                                value={quickSearch} onChange={e => setQuickSearch(e.target.value)} />
                            <Search size={16} strokeWidth={2} style={{ position: 'absolute', right: '14px', bottom: '14px', color: 'var(--TextColor75)', pointerEvents: 'none' }} />
                            {filteredQuick.length > 0 && (
                                <ul style={{ position: 'absolute', top: '100%', left: 0, width: '100%', background: 'white', border: '1px solid var(--LineColor)', borderRadius: '12px', listStyle: 'none', padding: '0.5rem', margin: '4px 0 0 0', boxShadow: '0 10px 25px rgba(0,0,0,0.15)', zIndex: 10 }}>
                                    {filteredQuick.map(p => (
                                        <li key={p.id} onClick={() => setQuickSearch(p.nome)}
                                            style={{ padding: '12px', borderRadius: '8px', cursor: 'pointer', borderBottom: '1px solid var(--LineColor)' }}>
                                            <p style={{ fontWeight: 700, margin: 0, color: 'var(--PrimaryColorsTheme)' }}>{p.nome}</p>
                                            <span style={{ fontSize: '12px', color: 'var(--TextColor75)' }}>CPF: {formatCPF(p.cpf)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                        <Link to={rota("patients")} className="submit" style={{ padding: '16px 32px', textAlign: 'center' }}>Acessar Ficha</Link>
                    </div>
                </div>

                {/* SELETOR AGENDA | ESPERA */}
                {modoAbas && (
                    <div style={{ marginBottom: '1rem' }}>
                        <SeletorAbas
                            rotulo="Alternar entre agenda e sala de espera"
                            ativa={abaAtiva}
                            onMudar={setAbaAtiva}
                            abas={[
                                { id: "agenda", label: "Agenda", Icon: CalendarDays, total: consultasDoDia.length },
                                { id: "espera", label: "Espera", Icon: Users, total: salaDeEspera.length },
                            ]}
                        />
                    </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: modoAbas ? '1fr' : '2fr 1fr', gap: '2rem' }}>
                    {/* AGENDA GERAL */}
                    {mostrarAgenda && (
                    <div className="camp-clinic" style={{ padding: '2.5rem' }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginBottom: "1.5rem" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: '0.6rem' }}>
                                <CalendarDays size={20} strokeWidth={2} style={{ color: 'var(--PrimaryColorsTheme)' }} />
                                <h2 style={{ margin: 0 }}>Agenda</h2>
                                <span style={{ background: 'var(--PrimaryColorsBack)', color: 'var(--PrimaryColorsTheme)', padding: '2px 10px', borderRadius: '999px', fontWeight: 700, fontSize: '13px' }}>{consultasDoDia.length}</span>
                            </div>

                            {/* CALENDÁRIO: escolhe o dia exibido na agenda */}
                            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                <button type="button" onClick={() => setDiaSelecionado(d => somarDias(d, -1))}
                                    aria-label="Dia anterior" title="Dia anterior" style={estiloBotaoDia}>
                                    <ChevronLeft size={16} strokeWidth={2} />
                                </button>
                                <input type="date" aria-label="Dia da agenda" value={diaSelecionado}
                                    onChange={e => { if (dataValida(e.target.value)) setDiaSelecionado(e.target.value); }}
                                    style={{ padding: '6px 10px', border: '1px solid var(--LineColor)', borderRadius: '8px', fontSize: '13px', fontFamily: 'inherit', color: 'var(--TextColor)', background: 'var(--ThemeColor)' }} />
                                <button type="button" onClick={() => setDiaSelecionado(d => somarDias(d, 1))}
                                    aria-label="Próximo dia" title="Próximo dia" style={estiloBotaoDia}>
                                    <ChevronRight size={16} strokeWidth={2} />
                                </button>
                                {!ehHoje && (
                                    <button type="button" onClick={() => setDiaSelecionado(hojeISO())}
                                        style={{ ...estiloBotaoDia, width: 'auto', padding: '0 12px', fontSize: '13px', fontWeight: 700, color: 'var(--PrimaryColorsTheme)' }}>
                                        Hoje
                                    </button>
                                )}
                            </div>
                        </div>
                        <p className="text75" style={{ margin: '-0.75rem 0 1.25rem', fontSize: '13px', textTransform: ehHoje ? 'none' : 'capitalize' }}>
                            {ehHoje ? `Hoje, ${hoje.split("-").reverse().join("/")}` : rotuloDia(diaSelecionado)}
                        </p>

                        {carregandoAgenda ? (
                            <BlocoCarregando texto="Carregando agenda..." />
                        ) : consultasDoDia.length === 0 ? (
                            <p className="text75" style={{ textAlign: 'center', padding: '2rem' }}>
                                {ehHoje ? "Nenhum agendamento para hoje." : "Nenhum agendamento para este dia."}
                            </p>
                        ) : (
                            <div className="table">
                                <div className="table-header" style={{ gridTemplateColumns: '0.8fr 1.6fr 1.4fr 1.2fr 1fr 0.5fr' }}>
                                    <p className="text75">Horário</p>
                                    <p className="text75">Paciente</p>
                                    <p className="text75">Especialista</p>
                                    <p className="text75">Tipo</p>
                                    <p className="text75">Status</p>
                                    <p className="text75" style={{ textAlign: 'right' }}>Ações</p>
                                </div>
                                <div className="table-body">
                                    {consultasDoDia.map(c => {
                                        // Check-in só no próprio dia; falta só quando o dia já chegou;
                                        // cancelar só o que ainda não passou.
                                        // "Atrasado" continua sendo um Agendado: aceita check-in.
                                        const exibido = statusExibido(c, agoraMs);
                                        const agendado = c.status === "Agendado" || !c.status;
                                        const naSalaAgora = NA_SALA.has(c.status);
                                        const podeCheckin = agendado && ehHoje && exibido !== "Faltou";
                                        const podeFaltou = agendado && diaSelecionado <= hoje;
                                        const podeIniciar = c.status === "Aguardando";
                                        const podeVoltarFila = c.status === "Em Atendimento";
                                        const podeConcluir = naSalaAgora;
                                        const podeCancelar = (agendado && diaSelecionado >= hoje && exibido !== "Faltou") || naSalaAgora;
                                        const ocupado = atualizandoId === c.id;
                                        const temAcoes = podeCheckin || podeFaltou || podeIniciar || podeVoltarFila || podeConcluir || podeCancelar;
                                        return (
                                            <div key={c.id} className="table-row" style={{ gridTemplateColumns: '0.8fr 1.6fr 1.4fr 1.2fr 1fr 0.5fr', alignItems: 'center' }}>
                                                <p style={{ fontWeight: 600 }}>{c.data_agendada?.slice(11, 16) || "—"}</p>
                                                <p style={{ fontWeight: 500 }}>{c.pacientes?.nome || "—"}</p>
                                                <p className="text75">{c.dentista?.nome || "—"}</p>
                                                <p className="text75">{c.tipo_atendimento || "—"}</p>
                                                <p><StatusPill status={exibido} /></p>
                                                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
                                                    {temAcoes ? (
                                                        <MenuAcoes
                                                            rotulo={`Ações da consulta de ${c.pacientes?.nome || "paciente"}`}
                                                            itens={[
                                                                podeCheckin && {
                                                                    label: "Check-in", Icon: UserCheck, cor: "var(--PrimaryColorsTheme)",
                                                                    disabled: ocupado, onClick: () => alterarStatus(c.id, "Aguardando"),
                                                                },
                                                                podeIniciar && {
                                                                    label: "Iniciar atendimento", Icon: Stethoscope, cor: "var(--PrimaryColorsTheme)",
                                                                    disabled: ocupado, onClick: () => alterarStatus(c.id, "Em Atendimento"),
                                                                },
                                                                podeConcluir && {
                                                                    label: "Concluir atendimento", Icon: CircleCheckBig, cor: "var(--SuccessText)",
                                                                    disabled: ocupado, onClick: () => alterarStatus(c.id, "Finalizado"),
                                                                },
                                                                podeVoltarFila && {
                                                                    label: "Voltar para a espera", Icon: Undo2,
                                                                    disabled: ocupado, onClick: () => alterarStatus(c.id, "Aguardando"),
                                                                },
                                                                podeFaltou && {
                                                                    label: "Marcar falta", Icon: UserX, cor: "var(--WarningText)",
                                                                    disabled: ocupado, onClick: () => alterarStatus(c.id, "Faltou"),
                                                                },
                                                                podeCancelar && {
                                                                    label: "Cancelar consulta", Icon: X, cor: "var(--DangerText)",
                                                                    disabled: ocupado, onClick: () => alterarStatus(c.id, "Cancelado"),
                                                                },
                                                            ].filter(Boolean)}
                                                        />
                                                    ) : (
                                                        <span className="text75" style={{ fontSize: '12px', width: '34px', textAlign: 'center' }}>—</span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                    )}

                    {/* SALA DE ESPERA */}
                    {mostrarEspera && (
                    <div className="camp-clinic" style={{ padding: '2.5rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                <Users size={20} strokeWidth={2} style={{ color: 'var(--PrimaryColorsTheme)' }} />
                                <h2 style={{ margin: '0', color: 'var(--PrimaryColorsTheme)' }}>Sala de Espera</h2>
                            </div>
                            <span style={{ background: 'var(--PrimaryColorsBack)', color: 'var(--PrimaryColorsTheme)', padding: '2px 10px', borderRadius: '999px', fontWeight: 700, fontSize: '13px' }}>{salaDeEspera.length}</span>
                        </div>

                        {carregando ? (
                            <BlocoCarregando />
                        ) : salaDeEspera.length === 0 ? (
                            <p className="text75" style={{ textAlign: 'center', padding: '2rem 0' }}>
                                Nenhum paciente aguardando no momento.
                            </p>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                {salaDeEspera.map(c => {
                                    const atendendo = c.status === "Em Atendimento";
                                    const posicao = aguardando.indexOf(c) + 1;
                                    return (
                                    <div key={c.id} style={{
                                        background: atendendo ? 'var(--PrimaryColorsBack)' : 'white',
                                        border: atendendo ? '1px solid var(--PrimaryColorsTheme)' : '1px solid var(--LineColor)',
                                        borderLeft: atendendo ? '4px solid var(--PrimaryColorsTheme)' : '1px solid var(--LineColor)',
                                        borderRadius: '12px', padding: '1rem 1.25rem', boxShadow: 'var(--shadow-sm)',
                                    }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                                            <p style={{ fontWeight: 700, margin: 0, color: 'var(--TextColor)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                {!atendendo && (
                                                    <span title={`${posicao}º da fila`} style={{ minWidth: '24px', height: '24px', borderRadius: '999px', background: 'var(--BackColor)', color: 'var(--TextColor75)', fontSize: '12px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                                                        {posicao}º
                                                    </span>
                                                )}
                                                {c.pacientes?.nome || "—"}
                                            </p>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--PrimaryColorsTheme)', fontWeight: 700, fontSize: '13px', whiteSpace: 'nowrap' }}>
                                                <Clock size={14} strokeWidth={2.2} /> {c.data_agendada?.slice(11, 16) || "—"}
                                            </span>
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginTop: '6px', flexWrap: 'wrap' }}>
                                            <p className="text75" style={{ margin: 0, fontSize: '13px' }}>
                                                {c.tipo_atendimento || "Atendimento"}{c.dentista?.nome ? ` · ${c.dentista.nome}` : ""}
                                            </p>
                                            {atendendo ? (
                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'var(--PrimaryColorsTheme)', color: '#FFFFFF', padding: '2px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                                    <Stethoscope size={13} strokeWidth={2.2} /> Em atendimento
                                                </span>
                                            ) : (
                                                <span style={{ color: 'var(--TextColor75)', fontSize: '12px', fontWeight: 600 }}>Aguardando</span>
                                            )}
                                        </div>
                                    </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                    )}
                </div>

            </main>
        </>
    );
}

export default ReceptionDashboard;
