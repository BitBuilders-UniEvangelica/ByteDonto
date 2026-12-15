/* IMPORTS */
import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";
import { apiGetConsultas, apiAtualizarConsulta } from "../../../services/api";
import Section from "../../../components/section/SectionAuth";
import SideBar from "../../../components/bar/SideBar";
import { useSpecialistSidebar } from "../../../hooks/useSidebar";
import { useRotas } from "../../../hooks/useRotas";
import { CalendarDays, Users, Clock, Stethoscope, CircleCheckBig, FileText } from "lucide-react";
import { useFeedback } from "../../../hooks/useFeedback";
import { Banner, BlocoCarregando } from "../../../components/feedback/Feedback";
import MenuAcoes from "../../../components/menu/MenuAcoes";
import SeletorAbas from "../../../components/abas/SeletorAbas";
import CardsMetricas from "../../../components/metricas/CardsMetricas";
import ModalEstoque from "../../../components/estoque/ModalEstoque";
import StatusPill from "../../../components/agenda/StatusPill";
import NavegadorDia from "../../../components/agenda/NavegadorDia";
import { useMedia } from "../../../hooks/useMedia";
import { statusExibido, NA_SALA, MEDIA_CELULAR, hojeISO, filtroDia, rotuloDia, ordenarPorHorario } from "../../../utils/agenda";
import "../../../styles/Estoque.css";

/* Painel do especialista: mesmo desenho do painel da recepção/dono (cards de
   números, Agenda + Sala de Espera lado a lado, seletor de abas no celular),
   mas só com as consultas DELE e as ações do dentista: chamar o paciente da
   sala, encerrar o atendimento (com a evolução no prontuário) e abrir o
   prontuário. Check-in, falta e cancelamento ficam com a recepção. */

const PODE_ENCERRAR = new Set(["Agendado", "Aguardando", "Em Atendimento"]);

const estiloBotaoCartao = {
    display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', minHeight: 0,
    borderRadius: '8px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
};

/* MAIN COMPONENT */
function SpecialistDashboard() {
    const { token, user } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const { rota } = useRotas();
    const opc_bar = useSpecialistSidebar("agenda");
    const { toast, erroCampo, erroDoServidor } = useFeedback();

    // Agenda do dia escolhido no calendário; a Sala de Espera é sempre de hoje.
    const [diaSelecionado, setDiaSelecionado] = useState(hojeISO);
    const [consultas, setConsultas] = useState([]);
    const [consultasDeHoje, setConsultasDeHoje] = useState([]);
    const [carregandoDia, setCarregandoDia] = useState(false);
    const [carregando, setCarregando] = useState(true);
    const [erroCarregar, setErroCarregar] = useState(false);
    const [atualizandoId, setAtualizandoId] = useState(null);
    const [agoraMs, setAgoraMs] = useState(() => Date.now());

    // Seletor Agenda | Espera (só no celular)
    const modoAbas = useMedia(MEDIA_CELULAR);
    const [abaAtiva, setAbaAtiva] = useState("agenda");
    const mostrarAgenda = !modoAbas || abaAtiva === "agenda";
    const mostrarEspera = !modoAbas || abaAtiva === "espera";

    // Modal "Encerrar atendimento"
    const [consultaAtiva, setConsultaAtiva] = useState(null);
    const [procedimentos, setProcedimentos] = useState("");
    const [evolucao, setEvolucao] = useState("");
    const [salvandoEncerrar, setSalvandoEncerrar] = useState(false);

    // Só as consultas em que ele é o profissional responsável.
    const minhas = (lista) => lista.filter(c => c.dentista_id === user?.id);

    // Entrar pelo menu lateral (mesmo já estando aqui) volta o calendário para hoje.
    useEffect(() => { setDiaSelecionado(hojeISO()); }, [location.key]);

    function carregar() {
        if (!token) return;
        setCarregando(true);
        setErroCarregar(false);
        apiGetConsultas(token, filtroDia(hojeISO()))
            .then(c => setConsultasDeHoje(Array.isArray(c) ? c : []))
            .catch(() => setErroCarregar(true))
            .finally(() => setCarregando(false));
    }

    useEffect(carregar, [token]);

    // A cada 30 s atualiza o relógio; a cada minuto busca a agenda de novo
    // (pega check-ins feitos pela recepção em outro computador).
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
            .then(c => { if (ativo) setConsultas(Array.isArray(c) ? c : []); })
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

    async function chamarPaciente(c) {
        setAtualizandoId(c.id);
        try {
            await apiAtualizarConsulta(token, c.id, { status: "Em Atendimento" });
            await recarregarConsultas();
            toast({ tipo: "sucesso", titulo: "Atendimento iniciado", mensagem: `${c.pacientes?.nome || "O paciente"} está em atendimento.` });
        } catch (err) {
            toast({ tipo: "erro", titulo: "Não foi possível iniciar o atendimento", mensagem: err.message });
        } finally {
            setAtualizandoId(null);
        }
    }

    function abrirEncerrar(c) {
        setConsultaAtiva(c);
        setProcedimentos(c.procedimentos_descritos || "");
        setEvolucao(c.evolucao_clinica || "");
    }

    async function salvarEncerramento() {
        if (!consultaAtiva) return;
        const faltando = [!procedimentos.trim() && "enc-procedimentos", !evolucao.trim() && "enc-evolucao"].filter(Boolean);
        if (faltando.length) {
            erroCampo(faltando, "Preencha os procedimentos realizados e a evolução clínica para encerrar o atendimento.", "Campos obrigatórios");
            return;
        }
        const nome = consultaAtiva.pacientes?.nome || "o paciente";
        setSalvandoEncerrar(true);
        try {
            await apiAtualizarConsulta(token, consultaAtiva.id, {
                procedimentos_descritos: procedimentos,
                evolucao_clinica: evolucao,
                status: "Finalizado",
            });
            setConsultaAtiva(null);
            await recarregarConsultas();
            toast({ tipo: "sucesso", titulo: "Atendimento encerrado", mensagem: `A evolução de ${nome} foi salva no prontuário.` });
        } catch (err) {
            erroDoServidor(err.message || "Não foi possível salvar o atendimento.", { "enc-evolucao": /evolu/i, "enc-procedimentos": /procedimento/i }, "Não foi possível encerrar o atendimento");
        } finally {
            setSalvandoEncerrar(false);
        }
    }

    const abrirProntuario = (c) => navigate(rota(`patient/record?id=${c.paciente_id}`));

    const hoje = hojeISO();
    const ehHoje = diaSelecionado === hoje;
    const minhasDeHoje = ordenarPorHorario(minhas(consultasDeHoje), hoje);
    const consultasDoDia = ehHoje ? minhasDeHoje : ordenarPorHorario(minhas(consultas), diaSelecionado);
    const emAtendimento = minhasDeHoje.filter(c => c.status === "Em Atendimento");
    const aguardando = minhasDeHoje.filter(c => c.status === "Aguardando");
    const salaDeEspera = [...emAtendimento, ...aguardando];
    const carregandoAgenda = carregando || (!ehHoje && carregandoDia);

    const ativasHoje = minhasDeHoje.filter(c => c.status !== "Cancelado");
    const concluidasHoje = minhasDeHoje.filter(c => c.status === "Finalizado").length;
    const restantesHoje = minhasDeHoje.filter(c => c.status === "Agendado" || NA_SALA.has(c.status)).length;

    const itensMetricas = [
        { chave: "hoje", rotulo: "Minhas consultas hoje", rotuloCurto: "Hoje", Icon: CalendarDays, valor: ativasHoje.length },
        { chave: "espera", rotulo: "Na sala de espera", rotuloCurto: "Na espera", Icon: Users, valor: aguardando.length, tom: aguardando.length > 0 ? "alerta" : undefined },
        { chave: "concluidas", rotulo: "Concluídas hoje", rotuloCurto: "Concluídas", Icon: CircleCheckBig, valor: concluidasHoje, tom: "sucesso" },
        { chave: "restantes", rotulo: "Ainda a atender", rotuloCurto: "A atender", Icon: Clock, valor: restantesHoje },
    ];

    function acoesDa(c) {
        const exibido = statusExibido(c, agoraMs);
        const status = c.status || "Agendado";
        const ocupado = atualizandoId === c.id;
        const podeChamar = ehHoje && status === "Aguardando";
        const podeEncerrar = PODE_ENCERRAR.has(status) && diaSelecionado <= hoje && exibido !== "Faltou";
        return (
            <MenuAcoes
                rotulo={`Ações da consulta de ${c.pacientes?.nome || "paciente"}`}
                itens={[
                    podeChamar && {
                        label: "Iniciar atendimento", Icon: Stethoscope, cor: "var(--PrimaryColorsTheme)",
                        disabled: ocupado, onClick: () => chamarPaciente(c),
                    },
                    podeEncerrar && {
                        label: "Encerrar atendimento", Icon: CircleCheckBig, cor: "var(--SuccessText)",
                        disabled: ocupado, onClick: () => abrirEncerrar(c),
                    },
                    c.paciente_id && { label: "Abrir prontuário", Icon: FileText, onClick: () => abrirProntuario(c) },
                ].filter(Boolean)}
            />
        );
    }

    const primeiroNome = (user?.perfil?.nome || user?.nome || "").split(" ")[0];

    return (
        <>
            <Section type_styles="specialist" />
            <SideBar opc={opc_bar} styles="specialist" />

            <main className="mainBar specialist" style={{ position: "relative" }}>

                {/* ---------- MODAL ENCERRAR ATENDIMENTO ---------- */}
                {consultaAtiva && (
                    <ModalEstoque
                        titulo="Encerrar atendimento"
                        subtitulo={`Paciente: ${consultaAtiva.pacientes?.nome || "—"}${consultaAtiva.queixa_principal ? ` · Queixa: ${consultaAtiva.queixa_principal}` : ""}`}
                        onCancelar={() => setConsultaAtiva(null)}
                        onSalvar={salvarEncerramento}
                        textoSalvar="Salvar no Prontuário"
                        salvando={salvandoEncerrar}
                        largura={620}
                    >
                        <div className="est-form-grid">
                            <div className="field inteiro">
                                <label htmlFor="enc-procedimentos">Procedimentos realizados *</label>
                                <input
                                    id="enc-procedimentos"
                                    placeholder="Ex.: Avaliação de rotina, limpeza (profilaxia)..."
                                    value={procedimentos}
                                    onChange={e => setProcedimentos(e.target.value)}
                                />
                            </div>
                            <div className="field inteiro">
                                <label htmlFor="enc-evolucao">Evolução clínica *</label>
                                <textarea
                                    id="enc-evolucao"
                                    rows="4"
                                    placeholder="Descreva o que foi feito, materiais usados e observações clínicas..."
                                    value={evolucao}
                                    onChange={e => setEvolucao(e.target.value)}
                                />
                            </div>
                        </div>
                    </ModalEstoque>
                )}

                <div className="page-header" style={{ marginBottom: "2rem" }}>
                    <div>
                        <h1 style={{ margin: '0 0 0.5rem 0', color: 'var(--PrimaryColorsTheme)', fontSize: '28px' }}>
                            {primeiroNome ? `Olá, ${primeiroNome}` : "Painel do Especialista"}
                        </h1>
                        <p className="text75 page-header-desc">Acompanhe sua agenda, chame os pacientes da sala de espera e registre os atendimentos.</p>
                    </div>
                </div>

                {erroCarregar && (
                    <Banner
                        texto="Não foi possível carregar a agenda. Verifique sua conexão com a internet."
                        onTentarNovamente={carregar}
                    />
                )}

                <div style={{ marginBottom: "2rem" }}>
                    <CardsMetricas carregando={carregando} itens={itensMetricas} />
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
                    {/* MINHA AGENDA */}
                    {mostrarAgenda && (
                    <div className="camp-clinic agenda-card">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginBottom: "1.5rem" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: '0.6rem' }}>
                                <CalendarDays size={20} strokeWidth={2} style={{ color: 'var(--PrimaryColorsTheme)' }} />
                                <h2 style={{ margin: 0 }}>Minha Agenda</h2>
                                <span style={{ background: 'var(--PrimaryColorsBack)', color: 'var(--PrimaryColorsTheme)', padding: '2px 10px', borderRadius: '999px', fontWeight: 700, fontSize: '13px' }}>{consultasDoDia.length}</span>
                            </div>
                            <NavegadorDia dia={diaSelecionado} onMudar={setDiaSelecionado} />
                        </div>
                        <p className="text75" style={{ margin: '-0.75rem 0 1.25rem', fontSize: '13px', textTransform: ehHoje ? 'none' : 'capitalize' }}>
                            {ehHoje ? `Hoje, ${hoje.split("-").reverse().join("/")}` : rotuloDia(diaSelecionado)}
                        </p>

                        {carregandoAgenda ? (
                            <BlocoCarregando texto="Carregando agenda..." />
                        ) : consultasDoDia.length === 0 ? (
                            <p className="text75" style={{ textAlign: 'center', padding: '2rem' }}>
                                {ehHoje ? "Você não tem consultas hoje." : "Você não tem consultas neste dia."}
                            </p>
                        ) : (
                            <div className={modoAbas ? "agenda-lista" : "table"}>
                                {!modoAbas && (
                                <div className="table-header" style={{ gridTemplateColumns: '0.7fr 1.8fr 1.3fr 1.1fr 0.5fr' }}>
                                    <p className="text75">Horário</p>
                                    <p className="text75">Paciente</p>
                                    <p className="text75">Tipo</p>
                                    <p className="text75">Status</p>
                                    <p className="text75" style={{ textAlign: 'right' }}>Ações</p>
                                </div>
                                )}
                                <div className={modoAbas ? undefined : "table-body"}>
                                    {consultasDoDia.map(c => {
                                        const exibido = statusExibido(c, agoraMs);
                                        if (modoAbas) {
                                            return (
                                                <div key={c.id} className="agenda-item">
                                                    <span className="agenda-item-hora">{c.data_agendada?.slice(11, 16) || "—"}</span>
                                                    <div className="agenda-item-texto">
                                                        <strong>{c.pacientes?.nome || "—"}</strong>
                                                        <small>{[c.tipo_atendimento, c.queixa_principal].filter(Boolean).join(" · ") || "Atendimento"}</small>
                                                        <StatusPill status={exibido} />
                                                    </div>
                                                    <div className="agenda-item-acoes">{acoesDa(c)}</div>
                                                </div>
                                            );
                                        }
                                        return (
                                            <div key={c.id} className="table-row" style={{ gridTemplateColumns: '0.7fr 1.8fr 1.3fr 1.1fr 0.5fr', alignItems: 'center' }}>
                                                <p style={{ fontWeight: 600 }}>{c.data_agendada?.slice(11, 16) || "—"}</p>
                                                <div style={{ minWidth: 0 }}>
                                                    <p style={{ fontWeight: 500, margin: 0 }}>{c.pacientes?.nome || "—"}</p>
                                                    {c.queixa_principal && (
                                                        <p className="text75" style={{ margin: '2px 0 0', fontSize: '12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={c.queixa_principal}>
                                                            {c.queixa_principal}
                                                        </p>
                                                    )}
                                                </div>
                                                <p className="text75">{c.tipo_atendimento || "—"}</p>
                                                <p><StatusPill status={exibido} /></p>
                                                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
                                                    {acoesDa(c)}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                    )}

                    {/* SALA DE ESPERA (só os pacientes dele) */}
                    {mostrarEspera && (
                    <div className="camp-clinic agenda-card">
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
                                Nenhum paciente seu aguardando no momento.
                            </p>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                {salaDeEspera.map(c => {
                                    const atendendo = c.status === "Em Atendimento";
                                    const posicao = aguardando.indexOf(c) + 1;
                                    const ocupado = atualizandoId === c.id;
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
                                        <p className="text75" style={{ margin: '6px 0 0', fontSize: '13px' }}>
                                            {[c.tipo_atendimento || "Atendimento", c.queixa_principal].filter(Boolean).join(" · ")}
                                        </p>
                                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '10px', flexWrap: 'wrap' }}>
                                            <button type="button" onClick={() => abrirProntuario(c)}
                                                style={{ ...estiloBotaoCartao, background: 'var(--ThemeColor)', color: 'var(--TextColor)', border: '1px solid var(--LineColor)' }}>
                                                <FileText size={14} strokeWidth={2.2} /> Prontuário
                                            </button>
                                            {atendendo ? (
                                                <button type="button" onClick={() => abrirEncerrar(c)} disabled={ocupado}
                                                    style={{ ...estiloBotaoCartao, background: 'var(--SuccessText)', color: '#FFFFFF', border: '1px solid var(--SuccessText)' }}>
                                                    <CircleCheckBig size={14} strokeWidth={2.2} /> Encerrar
                                                </button>
                                            ) : (
                                                <button type="button" onClick={() => chamarPaciente(c)} disabled={ocupado}
                                                    style={{ ...estiloBotaoCartao, background: 'var(--PrimaryColorsTheme)', color: '#FFFFFF', border: '1px solid var(--PrimaryColorsTheme)' }}>
                                                    <Stethoscope size={14} strokeWidth={2.2} /> {ocupado ? "Chamando..." : "Chamar"}
                                                </button>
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

export default SpecialistDashboard;
