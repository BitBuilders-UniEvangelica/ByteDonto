import { useState, useEffect } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";
import {
    apiGetPaciente,
    apiGetConsultas,
} from "../../../services/api";
import Section from "../../../components/section/SectionAuth";
import SideBar from "../../../components/bar/SideBar";
import { useReceptionSidebar } from "../../../hooks/useSidebar";
import { useRotas } from "../../../hooks/useRotas";
import { usePermissao } from "../../../hooks/usePermissao";
import FinanceiroPaciente from "../../../components/financeiro/FinanceiroPaciente";
import GaleriaImagens from "../../../components/imagens/GaleriaImagens";
import TermoConsentimento from "../../../components/consentimento/TermoConsentimento";
import { UserRound, AlertTriangle, Pencil, Stethoscope } from "lucide-react";
import { BlocoCarregando, EstadoErro } from "../../../components/feedback/Feedback";
import "../../../styles/clinic.css";
import "../../../styles/Forms.css";
import { formatCPF, formatPhone, formatDate, idadeLabel } from "../../../utils/formatters";

export default function ViewPatient() {
    const { token } = useAuth();
    const [searchParams] = useSearchParams();
    const pacienteId = searchParams.get("id");
    
    const [paciente, setPaciente] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState("historico");

    // Histórico — timeline de atendimentos
    const [atendimentos, setAtendimentos] = useState([]);

    // Menu da recepção
    const opc_bar = useReceptionSidebar("patients");
    const { estilo, rota } = useRotas();
    const navigate = useNavigate();

    // Acesso ao prontuário clínico (odontograma, plano de tratamento).
    // Disponível para o Dono e para quem tiver a permissão "ver_prontuario".
    const podeVerProntuario = usePermissao("ver_prontuario");
    const podeEditarPaciente = usePermissao("editar_pacientes");
    const podeVerFinanceiro = usePermissao("ver_financeiro");

    useEffect(() => {
        if (!pacienteId) {
            setLoading(false);
            return;
        }

        const fetchPaciente = async () => {
            try {
                const data = await apiGetPaciente(token, pacienteId);
                setPaciente(data);
            } catch (error) {
                console.error("Erro ao buscar paciente", error);
            } finally {
                setLoading(false);
            }
        };

        fetchPaciente();
    }, [pacienteId, token]);

    const carregarAtendimentos = async () => {
        if (!pacienteId) return;
        try {
            // Só os atendimentos deste paciente (filtrados no servidor).
            const data = await apiGetConsultas(token, { paciente_id: pacienteId });
            const lista = Array.isArray(data) ? data : [];
            const doPaciente = lista
                .filter(c => String(c.paciente_id) === String(pacienteId))
                .sort((a, b) => new Date(b.data_agendada) - new Date(a.data_agendada));
            setAtendimentos(doPaciente);
        } catch (error) {
            console.error("Erro ao buscar atendimentos", error);
        }
    };

    // Carrega dados conforme a aba ativa
    useEffect(() => {
        if (!pacienteId) return;
        if (activeTab === "historico") carregarAtendimentos();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab, pacienteId, token]);

    if (loading) {
        return (
            <>
                <Section type_styles={estilo} />
                <SideBar opc={opc_bar} styles={estilo} />
                <main className={`mainBar ${estilo}`}><BlocoCarregando texto="Carregando ficha do paciente..." /></main>
            </>
        );
    }

    if (!paciente) {
        return (
            <>
                <Section type_styles={estilo} />
                <SideBar opc={opc_bar} styles={estilo} />
                <main className={`mainBar ${estilo}`}>
                    <EstadoErro
                        tipo="nao-encontrado"
                        titulo="Paciente não encontrado"
                        mensagem="Este paciente pode ter sido removido ou o link está incorreto."
                        textoBotao="Voltar para Pacientes"
                        onAcao={() => navigate(rota("patients"))}
                    />
                </main>
            </>
        );
    }

    // Extrair JSONB Anamnese (Fallback para vazio se não existir)
    const anamnese = paciente.anamnese || {};

    return (
        <>
            <Section type_styles={estilo} />
            <SideBar opc={opc_bar} styles={estilo} />
            
            <main className={`mainBar ${estilo}`}>
                {/* CABEÇALHO DO PRONTUÁRIO */}
                <div className="pv-hero" style={{background: 'var(--PrimaryColorsTheme)', borderRadius: '16px', color: 'white', marginBottom: '2rem', boxShadow: 'var(--shadow-sm)'}}>
                    <div className="pv-hero-avatar" style={{borderRadius: '50%', background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>
                        <UserRound size={40} strokeWidth={1.8} color="white" />
                    </div>
                    <div className="pv-hero-info">
                        <div className="pv-hero-nome">
                            <h1 style={{margin: '0', color: 'white'}}>{paciente.nome}</h1>
                            <span style={{background: 'rgba(255,255,255,0.18)', padding: '4px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 600}}>{paciente.status}</span>
                        </div>
                        <div className="pv-hero-dados" style={{marginTop: '0.75rem', fontFamily: 'var(--font-secondary)'}}>
                            <span style={{fontSize: '13px', fontWeight: 500}}><strong style={{opacity: 0.75, fontWeight: 700}}>CPF:</strong> {formatCPF(paciente.cpf)}</span>
                            <span style={{fontSize: '13px', fontWeight: 500}}><strong style={{opacity: 0.75, fontWeight: 700}}>Nascimento:</strong> {formatDate(paciente.data_nascimento)}{idadeLabel(paciente.data_nascimento)}</span>
                            <span style={{fontSize: '13px', fontWeight: 500}}><strong style={{opacity: 0.75, fontWeight: 700}}>WhatsApp:</strong> {formatPhone(paciente.telefone_whatsapp)}</span>
                        </div>
                    </div>
                    <div className="pv-hero-acoes">
                        {podeVerProntuario && (
                            <Link
                                to={rota(`patient/record?id=${pacienteId}`)}
                                style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.35)', color: 'white', padding: '10px 18px', borderRadius: '999px', fontSize: '14px', fontWeight: 700, textDecoration: 'none'}}
                            >
                                <Stethoscope size={16} strokeWidth={2.2} /> Prontuário Clínico
                            </Link>
                        )}
                        {podeEditarPaciente && (
                        <Link
                            to={rota(`patient/register?id=${pacienteId}`)}
                            style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', background: 'white', color: 'var(--PrimaryColorsTheme)', padding: '10px 18px', borderRadius: '999px', fontSize: '14px', fontWeight: 700, textDecoration: 'none', boxShadow: 'var(--shadow-sm)'}}
                        >
                            <Pencil size={16} strokeWidth={2.2} /> Editar Paciente
                        </Link>
                        )}
                    </div>
                </div>

                {/* CONTROLE DE ABAS */}
                <ul className="tabs-bar" style={{marginBottom: '2rem'}}>
                    <li className={activeTab === "historico" ? "select" : ""} onClick={() => setActiveTab("historico")}>Histórico & Odontograma</li>
                    <li className={activeTab === "anamnese" ? "select" : ""} onClick={() => setActiveTab("anamnese")}>Anamnese (Ficha Médica)</li>
                    <li className={activeTab === "termos" ? "select" : ""} onClick={() => setActiveTab("termos")}>Termos de Consentimento</li>
                    <li className={activeTab === "arquivos" ? "select" : ""} onClick={() => setActiveTab("arquivos")}>Arquivos & Imagens</li>
                    {podeVerFinanceiro && <li className={activeTab === "financeiro" ? "select" : ""} onClick={() => setActiveTab("financeiro")}>Financeiro e Cobranças</li>}
                </ul>

                {/* ABA 1: HISTÓRICO CLINICO */}
                {activeTab === "historico" && (
                    <div className="forms-section" style={{animation: 'fadeIn 0.3s', padding: 0}}>
                        <div className="pv-grid pv-grid-historico">
                            {/* LINHA DO TEMPO */}
                            <div>
                                <h3 style={{color: 'var(--PrimaryColorsTheme)', margin: '0 0 1.5rem 0'}}>Timeline de Atendimentos</h3>
                                {atendimentos.length === 0 ? (
                                    <p style={{color: 'var(--TextColor75)'}}>Nenhum atendimento registrado ainda.</p>
                                ) : (
                                    atendimentos.map((c) => {
                                        const cor = c.status === "Finalizado" ? "var(--SuccessText)"
                                            : c.status === "Cancelado" ? "var(--DangerText)"
                                            : "var(--PrimaryColors)";
                                        return (
                                            <div key={c.id} style={{borderLeft: `4px solid ${cor}`, paddingLeft: '1rem', marginBottom: '1rem'}}>
                                                <p style={{margin: '0 0 4px 0', fontWeight: 700}}>
                                                    {c.tipo_atendimento || "Atendimento"} — {c.status || "Agendado"}
                                                </p>
                                                <p style={{margin: 0, color: 'var(--TextColor75)', fontSize: '13px'}}>
                                                    {formatDate(c.data_agendada)}
                                                </p>
                                                {c.evolucao_clinica ? (
                                                    <p style={{margin: '4px 0 0 0', fontSize: '13px'}}>{c.evolucao_clinica}</p>
                                                ) : null}
                                            </div>
                                        );
                                    })
                                )}
                            </div>

                            {/* ALERTAS */}
                            <div>
                                <h3 style={{color: 'var(--PrimaryColorsTheme)', margin: '0 0 1.5rem 0'}}>Alertas Médicos</h3>
                                {anamnese.alergias ? (
                                    <div style={{background: 'var(--DangerBack)', border: '1px solid var(--DangerText)', padding: '1rem', borderRadius: '12px', marginBottom: '1rem', color: 'var(--DangerText)'}}>
                                        <strong style={{display: 'flex', alignItems: 'center', gap: '6px'}}><AlertTriangle size={16} strokeWidth={2} /> Alergia Medicamentosa</strong>
                                        <p style={{margin: '4px 0 0 0', fontSize: '14px'}}>{anamnese.alergias}</p>
                                    </div>
                                ) : null}

                                {anamnese.condicoes ? (
                                    <div style={{background: 'var(--WarningBack)', border: '1px solid var(--WarningText)', padding: '1rem', borderRadius: '12px', color: 'var(--WarningText)'}}>
                                        <strong style={{display: 'flex', alignItems: 'center', gap: '6px'}}><AlertTriangle size={16} strokeWidth={2} /> Condição Sistêmica</strong>
                                        <p style={{margin: '4px 0 0 0', fontSize: '14px'}}>{anamnese.condicoes}</p>
                                    </div>
                                ) : null}

                                {(!anamnese.alergias && !anamnese.condicoes) && (
                                    <p style={{fontSize: '13px', color: 'var(--TextColor75)'}}>Nenhum alerta crítico reportado na anamnese inicial.</p>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* ABA 2: ANAMNESE COMPLETA (Dinâmica via JSONB) */}
                {activeTab === "anamnese" && (
                    <div className="forms-section" style={{animation: 'fadeIn 0.3s'}}>
                        <h3 style={{color: 'var(--PrimaryColorsTheme)', margin: '0 0 1.5rem 0'}}>Registro Sistêmico</h3>
                        <div className="pv-grid pv-grid-2">
                            <div>
                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Condições Sistêmicas (Doenças)?</p>
                                <p style={{margin: '0 0 24px 0'}}>{anamnese.condicoes || "Negado."}</p>

                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Medicações em Uso Contínuo?</p>
                                <p style={{margin: '0 0 24px 0'}}>{anamnese.medicacoes || "Nega uso."}</p>
                                
                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Uso de Drogas, Fumo ou Álcool?</p>
                                <p style={{margin: '0 0 24px 0'}}>{anamnese.drogas || "Nenhum."}</p>
                            </div>
                            <div>
                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Alergias a Medicamentos/Outros?</p>
                                <p style={{margin: '0 0 24px 0', color: anamnese.alergias ? 'var(--DangerText)' : 'inherit', fontWeight: anamnese.alergias ? 700 : 400}}>{anamnese.alergias || "Nega alergias conhecidas."}</p>

                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Cirurgias e Hemorragias Anteriores?</p>
                                <p style={{margin: '0 0 24px 0'}}>{anamnese.cirurgias || "Nenhuma relatada."}</p>

                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Contato de Emergência</p>
                                <p style={{margin: '0 0 24px 0'}}>{anamnese.emergencia_nome ? `${anamnese.emergencia_nome} (${formatPhone(anamnese.emergencia_telefone)})` : "-"}</p>
                            </div>
                        </div>

                        <h3 style={{color: 'var(--PrimaryColorsTheme)', margin: '1rem 0 1.5rem 0'}}>Dados Pessoais & Histórico</h3>
                        <div className="pv-grid pv-grid-2">
                            <div>
                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Naturalidade</p>
                                <p style={{margin: '0 0 24px 0'}}>{anamnese.naturalidade || "-"}</p>

                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Nome da Mãe</p>
                                <p style={{margin: '0 0 24px 0'}}>{anamnese.nome_mae || "-"}</p>

                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Profissão</p>
                                <p style={{margin: '0 0 24px 0'}}>{anamnese.profissao || "-"}</p>

                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Peso / Altura</p>
                                <p style={{margin: '0 0 24px 0'}}>
                                    {anamnese.peso_kg ? `${anamnese.peso_kg} kg` : "-"}
                                    {anamnese.altura_cm ? ` · ${anamnese.altura_cm} cm` : ""}
                                </p>
                            </div>
                            <div>
                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Última Visita ao Dentista</p>
                                <p style={{margin: '0 0 24px 0'}}>{anamnese.ultima_visita_dentista || "-"}</p>

                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Em Tratamento Médico?</p>
                                <p style={{margin: '0 0 24px 0'}}>{anamnese.em_tratamento_medico ? `Sim — ${anamnese.tratamento_medico_qual || "não especificado"}` : "Não"}</p>

                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Já foi Internado?</p>
                                <p style={{margin: '0 0 24px 0'}}>{anamnese.ja_internado ? `Sim — ${anamnese.internacao_motivo || "motivo não informado"}` : "Não"}</p>

                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: anamnese.reacao_anestesia ? 'var(--DangerText)' : 'var(--TextColor75)'}}>Reação a Anestesia Odontológica?</p>
                                <p style={{margin: '0 0 24px 0', color: anamnese.reacao_anestesia ? 'var(--DangerText)' : 'inherit', fontWeight: anamnese.reacao_anestesia ? 700 : 400}}>{anamnese.reacao_anestesia ? `Sim — ${anamnese.reacao_anestesia_qual || "reação não especificada"}` : "Nega"}</p>
                            </div>
                        </div>

                        {anamnese.historia_odontologica && (
                            <div style={{marginTop: '1rem'}}>
                                <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>História Odontológica</p>
                                <p style={{margin: 0}}>{anamnese.historia_odontologica}</p>
                            </div>
                        )}
                    </div>
                )}

                {/* ABA TERMOS: LGPD + Procedimento */}
                {activeTab === "termos" && (
                    <div className="forms-section" style={{animation: 'fadeIn 0.3s'}}>
                        <TermoConsentimento paciente={paciente} token={token} onArquivado={() => setActiveTab("arquivos")} />
                    </div>
                )}

                {/* ABA 3: ARQUIVOS (Laudos, Raio-X) */}
                {activeTab === "arquivos" && (
                    <div className="forms-section" style={{animation: 'fadeIn 0.3s'}}>
                        <GaleriaImagens pacienteId={pacienteId} token={token} />
                    </div>
                )}

                {/* ABA 4: FINANCEIRO (Feita pela recepção) */}
                {activeTab === "financeiro" && podeVerFinanceiro && (
                    <div className="forms-section">
                        <FinanceiroPaciente pacienteId={pacienteId} token={token} />
                    </div>
                )}
            </main>
        </>
    );
}
