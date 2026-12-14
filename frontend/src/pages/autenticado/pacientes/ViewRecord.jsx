import { useState, useEffect } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";
import { apiGetPaciente, apiAtualizarPaciente } from "../../../services/api";
import Section from "../../../components/section/SectionAuth";
import SideBar from "../../../components/bar/SideBar";
import { useSpecialistSidebar } from "../../../hooks/useSidebar";
import { useRotas } from "../../../hooks/useRotas";
import Odontograma from "../../../components/odontograma/Odontograma";
import RegistroClinico from "../../../components/registro/RegistroClinico";
import PlanoDeTratamento from "../../../components/plano/PlanoDeTratamento";
import GaleriaImagens from "../../../components/imagens/GaleriaImagens";
import PainelClinico from "../../../components/clinico/PainelClinico";
import { UserRound, Printer, Plus, X, AlertTriangle, Check, Trash2 } from "lucide-react";
import { useFeedback } from "../../../hooks/useFeedback";
import { BlocoCarregando, EstadoErro } from "../../../components/feedback/Feedback";
import "../../../styles/clinic.css";
import "../../../styles/Forms.css";
import { formatDate, calcIdade, idadeLabel, hojeLocal, dataValida } from "../../../utils/formatters";

/* Escapa texto digitado antes de montar o HTML da impressão. */
const escaparHtml = (t) => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const MED_VAZIO = { nome: "", posologia: "", duracao: "" };
const medEmBranco = (m) => !m.nome.trim() && !m.posologia.trim() && !m.duracao.trim();

/* Regras para imprimir:
   - precisa de pelo menos um medicamento OU de orientações gerais;
   - todo medicamento iniciado (posologia ou duração preenchida) precisa do nome.
   Linhas totalmente em branco são ignoradas. */
function problemasDoReceituario(medicamentos, orientacoes) {
    const semNome = medicamentos
        .map((m, i) => (!medEmBranco(m) && !m.nome.trim() ? i : -1))
        .filter(i => i >= 0);
    if (semNome.length) {
        return { semNome, mensagem: `Informe o nome do medicamento ${semNome.map(i => i + 1).join(", ")}.` };
    }
    const temMedicamento = medicamentos.some(m => m.nome.trim());
    if (!temMedicamento && !orientacoes.trim()) {
        return { semNome: [], mensagem: "Adicione ao menos um medicamento ou escreva orientações gerais para imprimir." };
    }
    return null;
}

function Receituario({ paciente, dentista }) {
    const [medicamentos, setMedicamentos] = useState([{ ...MED_VAZIO }]);
    const [orientacoes, setOrientacoes] = useState("");
    const [tentouImprimir, setTentouImprimir] = useState(false);
    const { toast } = useFeedback();

    function addMed() { setMedicamentos(p => [...p, { ...MED_VAZIO }]); }
    function removeMed(i) { setMedicamentos(p => p.filter((_, j) => j !== i)); }
    function updateMed(i, f, v) { setMedicamentos(p => p.map((m, j) => j === i ? { ...m, [f]: v } : m)); }

    const problema = problemasDoReceituario(medicamentos, orientacoes);
    // Os erros só aparecem depois da primeira tentativa de imprimir.
    const destacar = tentouImprimir ? problema : null;

    function imprimir() {
        setTentouImprimir(true);
        if (problema) {
            toast({ tipo: "erro", titulo: "Receituário incompleto", mensagem: problema.mensagem });
            return;
        }
        const w = window.open("", "_blank", "width=800,height=600");
        if (!w) {
            toast({ tipo: "erro", titulo: "Não foi possível abrir a impressão", mensagem: "Permita pop-ups para este site e tente novamente." });
            return;
        }
        const hoje = new Date().toLocaleDateString("pt-BR");
        const meds = medicamentos.filter(m => m.nome.trim());
        w.document.write(`
            <html><head><title>Receituário</title><style>
                body{font-family:Arial,sans-serif;max-width:700px;margin:40px auto;color:#111}
                h2{color:#155E75;border-bottom:2px solid #155E75;padding-bottom:8px}
                .med{margin:16px 0;padding:12px;border-left:4px solid #155E75;background:#f8fafc}
                .footer{margin-top:60px;border-top:1px solid #ccc;padding-top:16px;font-size:13px;color:#666}
            </style></head><body>
            <h2>Receituário Odontológico</h2>
            <p><strong>Paciente:</strong> ${escaparHtml(paciente?.nome)} &nbsp;&nbsp; <strong>Data:</strong> ${hoje}</p>
            ${meds.map((m, i) => `
                <div class="med"><strong>${i + 1}. ${escaparHtml(m.nome.trim())}</strong><br/>
                ${m.posologia.trim() ? `<span>Posologia: ${escaparHtml(m.posologia.trim())}</span><br/>` : ""}
                ${m.duracao.trim() ? `<span>Duração: ${escaparHtml(m.duracao.trim())}</span>` : ""}
                </div>`).join("")}
            ${orientacoes.trim() ? `<p><strong>Orientações:</strong><br/>${escaparHtml(orientacoes.trim()).replace(/\n/g, "<br/>")}</p>` : ""}
            <div class="footer">
                <p>Dr(a). ${escaparHtml(dentista)}</p>
                <div style="margin-top:40px;border-top:1px solid #999;width:280px;text-align:center;padding-top:8px">Assinatura</div>
            </div>
            </body></html>`);
        w.document.close();
        w.print();
    }

    const estiloCampo = { padding: "8px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--LineColor)", fontSize: "13px" };

    return (
        <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap", marginBottom: "1.5rem" }}>
                <div>
                    <h3 style={{ margin: "0 0 4px 0", color: "var(--PrimaryColorsTheme)" }}>Receituário</h3>
                    <p style={{ margin: 0, fontSize: "13px", color: "var(--TextColor75)" }}>Adicione medicamentos e/ou orientações gerais e imprima a prescrição.</p>
                </div>
                <button type="button" onClick={imprimir} aria-disabled={Boolean(problema)} title={problema ? problema.mensagem : "Imprimir receituário"}
                    style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 24px", background: "var(--PrimaryColorsTheme)", color: "white", border: "none", borderRadius: "var(--radius-md)", fontWeight: 700, cursor: problema ? "not-allowed" : "pointer", opacity: problema ? 0.55 : 1 }}>
                    <Printer size={18} strokeWidth={2} /> Imprimir Receituário
                </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "1.5rem" }}>
                {medicamentos.map((m, i) => {
                    const nomeInvalido = destacar?.semNome.includes(i);
                    return (
                        <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 2fr 1fr auto", gap: "8px", background: "var(--ThemeColor)", border: "1px solid var(--LineColor)", borderRadius: "var(--radius-md)", padding: "12px", alignItems: "center" }}>
                            <input value={m.nome} onChange={e => updateMed(i, "nome", e.target.value)}
                                placeholder="Medicamento * (ex: Amoxicilina 500mg)" aria-label={`Nome do medicamento ${i + 1} (obrigatório)`} aria-invalid={nomeInvalido || undefined}
                                style={estiloCampo} />
                            <input value={m.posologia} onChange={e => updateMed(i, "posologia", e.target.value)} placeholder="Posologia (ex: 1 comprimido 8/8h)" aria-label={`Posologia do medicamento ${i + 1}`} style={estiloCampo} />
                            <input value={m.duracao} onChange={e => updateMed(i, "duracao", e.target.value)} placeholder="Duração (ex: 7 dias)" aria-label={`Duração do medicamento ${i + 1}`} style={estiloCampo} />
                            <button type="button" aria-label={`Excluir medicamento ${i + 1}`} title="Excluir medicamento" onClick={() => removeMed(i)}
                                style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", height: "36px", padding: "0 12px", background: "var(--DangerBack)", color: "var(--DangerText)", border: "1px solid transparent", borderRadius: "var(--radius-sm)", cursor: "pointer", fontSize: "13px", fontWeight: 700, fontFamily: "inherit" }}>
                                <Trash2 size={16} strokeWidth={2} /> Excluir
                            </button>
                        </div>
                    );
                })}
                <button type="button" onClick={addMed} style={{ display: "flex", alignItems: "center", gap: "6px", alignSelf: "flex-start", fontSize: "13px", color: "var(--PrimaryColorsTheme)", background: "none", border: "1px dashed var(--PrimaryColorsTheme)", borderRadius: "var(--radius-sm)", padding: "8px 14px", cursor: "pointer", fontWeight: 600 }}>
                    <Plus size={16} strokeWidth={2.5} /> Adicionar medicamento
                </button>
            </div>

            <div>
                <p style={{ margin: "0 0 6px 0", fontWeight: 700, fontSize: "13px", color: "var(--TextColor75)" }}>Orientações Gerais</p>
                <textarea value={orientacoes} onChange={e => setOrientacoes(e.target.value)} rows={3}
                    aria-label="Orientações gerais" aria-invalid={(destacar && !destacar.semNome.length) || undefined} placeholder="Ex: Evitar alimentos duros nas próximas 24h, não fumar..." style={{ width: "100%", padding: "10px 12px", borderRadius: "8px", border: "1px solid var(--LineColor)", fontSize: "14px", resize: "vertical", fontFamily: "inherit", boxSizing: "border-box" }} />
            </div>
        </div>
    );
}

export default function SpecialistViewRecord() {
    const { token, user } = useAuth();
    const [searchParams] = useSearchParams();
    const pacienteId = searchParams.get("id");

    const [paciente, setPaciente] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState("historico");
    const [anamneseForm, setAnamneseForm] = useState({});
    const [salvandoAnamnese, setSalvandoAnamnese] = useState(false);
    const [anamneseSucesso, setAnamneseSucesso] = useState(false);
    const [odontograma, setOdontograma] = useState({});
    const [salvandoOdontograma, setSalvandoOdontograma] = useState(false);
    const [odontogramaSucesso, setOdontogramaSucesso] = useState(false);
    // Quando o dentista usa "+ Adicionar ao Plano" no odontograma, guardamos o
    // item aqui e a aba do plano abre o formulário já pré-preenchido.
    const [itemSugeridoPlano, setItemSugeridoPlano] = useState(null);

    const opc_bar = useSpecialistSidebar("patients");
    const { estilo, rota } = useRotas();
    const { toast } = useFeedback();
    const navigate = useNavigate();

    useEffect(() => {
        if (!pacienteId) {
            setLoading(false);
            return;
        }

        const fetchPaciente = async () => {
            try {
                const data = await apiGetPaciente(token, pacienteId);
                setPaciente(data);
                setAnamneseForm(data.anamnese || {});
                setOdontograma(data.odontograma || {});
            } catch (error) {
                console.error("Erro ao buscar paciente", error);
            } finally {
                setLoading(false);
            }
        };

        fetchPaciente();
    }, [pacienteId, token]);

    async function handleSalvarAnamnese(e) {
        e.preventDefault();
        const pressaoData = anamneseForm.pressao_data;
        if (pressaoData && (!dataValida(pressaoData) || pressaoData > hojeLocal())) {
            toast({ tipo: "erro", titulo: "Data da aferição inválida", mensagem: "A data da aferição da pressão não pode estar no futuro." });
            return;
        }
        setSalvandoAnamnese(true);
        setAnamneseSucesso(false);
        try {
            await apiAtualizarPaciente(token, pacienteId, { anamnese: anamneseForm });
            setPaciente(prev => ({ ...prev, anamnese: anamneseForm }));
            setAnamneseSucesso(true);
            setTimeout(() => setAnamneseSucesso(false), 2000);
            toast({ tipo: "sucesso", titulo: "Ficha médica salva" });
        } catch (err) {
            toast({ tipo: "erro", titulo: "Não foi possível salvar a ficha médica", mensagem: err.message });
        } finally {
            setSalvandoAnamnese(false);
        }
    }

    async function handleSalvarOdontograma() {
        setSalvandoOdontograma(true);
        setOdontogramaSucesso(false);
        try {
            await apiAtualizarPaciente(token, pacienteId, { odontograma });
            setPaciente(prev => ({ ...prev, odontograma }));
            setOdontogramaSucesso(true);
            setTimeout(() => setOdontogramaSucesso(false), 2000);
            toast({ tipo: "sucesso", titulo: "Odontograma salvo" });
        } catch (err) {
            toast({ tipo: "erro", titulo: "Não foi possível salvar o odontograma", mensagem: err.message });
        } finally {
            setSalvandoOdontograma(false);
        }
    }

    if (loading) {
        return (
            <>
                <Section type_styles={estilo} />
                <SideBar opc={opc_bar} styles={estilo} />
                <main className={`mainBar ${estilo}`}><BlocoCarregando texto="Carregando prontuário..." /></main>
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
                        titulo="Prontuário não encontrado"
                        mensagem="Este paciente pode ter sido removido ou o link está incorreto."
                        textoBotao="Voltar para Pacientes"
                        onAcao={() => navigate(rota("patients"))}
                    />
                </main>
            </>
        );
    }

    const anamnese = paciente.anamnese || {};

    return (
        <>
            <Section type_styles={estilo} />
            <SideBar opc={opc_bar} styles={estilo} />
            
            <main className={`mainBar ${estilo}`}>
                {/* CABEÇALHO CLÍNICO DO DENTISTA */}
                <div style={{background: 'var(--PrimaryColorsTheme)', borderRadius: 'var(--radius-lg)', padding: '2rem', color: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem'}}>
                    <div style={{display: 'flex', gap: '1.5rem', alignItems: 'center'}}>
                        <div style={{width: '72px', height: '72px', borderRadius: '50%', background: 'rgba(255,255,255,0.15)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>
                            <UserRound size={36} strokeWidth={1.8} />
                        </div>
                        <div>
                            <div style={{display: 'flex', alignItems: 'center', gap: '1rem'}}>
                                <h1 style={{margin: '0', fontSize: '26px', color: 'white'}}>{paciente.nome}</h1>
                                <span style={{background: 'rgba(255,255,255,0.18)', padding: '4px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 700}}>Em Tratamento</span>
                            </div>
                            <div style={{display: 'flex', gap: '2rem', marginTop: '0.75rem', fontFamily: 'var(--font-secondary)'}}>
                                <span style={{fontSize: '13px', fontWeight: 500}}><strong style={{opacity: 0.7, fontWeight: 700}}>Nascimento:</strong> {formatDate(paciente.data_nascimento)}{idadeLabel(paciente.data_nascimento)}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* CONTROLE DE ABAS DO DENTISTA */}
                <ul className="tabs-bar specialist" style={{marginBottom: '2rem'}}>
                    <li className={activeTab === "historico" ? "select" : ""} onClick={() => setActiveTab("historico")}>Evolução Prontuário</li>
                    <li className={activeTab === "odontograma" ? "select" : ""} onClick={() => setActiveTab("odontograma")}>Odontograma</li>
                    <li className={activeTab === "plano" ? "select" : ""} onClick={() => setActiveTab("plano")}>Plano de Tratamento</li>
                    <li className={activeTab === "anamnese" ? "select" : ""} onClick={() => setActiveTab("anamnese")}>Ficha Médica Base</li>
                    <li className={activeTab === "receituario" ? "select" : ""} onClick={() => setActiveTab("receituario")}>Receituário</li>
                    <li className={activeTab === "arquivos" ? "select" : ""} onClick={() => setActiveTab("arquivos")}>Imagens e Raio-X</li>
                </ul>

                {/* ABA 1: EVOLUÇÃO */}
                {activeTab === "historico" && (
                    <div className="forms-section" style={{animation: 'fadeIn 0.3s', padding: 0}}>
                        <div style={{display: 'grid', gridTemplateColumns: '1fr 300px', gap: '2rem', padding: '0 2rem 2rem 2rem'}}>
                            <div>
                                <h3 style={{color: 'var(--TextColor)', margin: '0 0 1.5rem 0'}}>Timeline de Tratamentos</h3>
                                <RegistroClinico pacienteId={pacienteId} token={token} />
                            </div>

                            <div>
                                <h3 style={{color: 'var(--TextColor)', margin: '0 0 1.5rem 0'}}>Avisos Críticos</h3>
                                {anamnese.alergias ? (
                                    <div style={{background: 'var(--DangerBack)', border: '1px solid var(--LineColor)', padding: '1rem', borderRadius: 'var(--radius-md)', marginBottom: '1rem', color: 'var(--DangerText)'}}>
                                        <strong style={{display: 'flex', alignItems: 'center', gap: '6px'}}><AlertTriangle size={16} strokeWidth={2.5} /> Alergia Médica:</strong>
                                        <p style={{margin: '4px 0 0 0', fontSize: '14px', color: 'var(--DangerText)'}}>{anamnese.alergias}</p>
                                    </div>
                                ) : null}

                                {anamnese.condicoes ? (
                                    <div style={{background: 'var(--WarningBack)', border: '1px solid var(--LineColor)', padding: '1rem', borderRadius: 'var(--radius-md)', color: 'var(--WarningText)'}}>
                                        <strong style={{display: 'flex', alignItems: 'center', gap: '6px'}}><AlertTriangle size={16} strokeWidth={2.5} /> Doença Sistêmica:</strong>
                                        <p style={{margin: '4px 0 0 0', fontSize: '14px', color: 'var(--WarningText)'}}>{anamnese.condicoes}</p>
                                    </div>
                                ) : null}

                                {(!anamnese.alergias && !anamnese.condicoes) && (
                                    <p style={{fontSize: '13px', color: 'var(--TextColor75)'}}>Ficha verde. Nenhum alerta.</p>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* ABA 2: ODONTOGRAMA */}
                {activeTab === "odontograma" && (
                    <div className="forms-section" style={{animation: 'fadeIn 0.3s'}}>
                        <h3 style={{color: 'var(--PrimaryColorsTheme)', margin: '0 0 0.5rem 0'}}>Odontograma (Notação FDI)</h3>
                        <p className="text75" style={{marginBottom: '1.5rem'}}>Clique em cada dente para registrar seu status clínico. Salve ao terminar.</p>

                        <Odontograma
                            dados={odontograma}
                            onChange={setOdontograma}
                            readOnly={false}
                            onAdicionarAoPlano={(item) => {
                                setItemSugeridoPlano(item);
                                setActiveTab("plano");
                            }}
                        />

                        <div style={{display: 'flex', alignItems: 'center', gap: '1rem', marginTop: '1.5rem'}}>
                            <button
                                onClick={handleSalvarOdontograma}
                                disabled={salvandoOdontograma}
                                className="submit"
                                style={{
                                    background: 'var(--PrimaryColorsTheme)',
                                    color: 'white',
                                    padding: '12px 28px',
                                    borderRadius: 'var(--radius-md)',
                                    border: 'none',
                                    fontWeight: 700,
                                    fontSize: '14px',
                                    opacity: salvandoOdontograma ? 0.7 : 1,
                                    cursor: salvandoOdontograma ? 'not-allowed' : 'pointer',
                                }}
                            >
                                {salvandoOdontograma ? 'Salvando...' : 'Salvar Odontograma'}
                            </button>
                            {odontogramaSucesso && (
                                <span style={{color: 'var(--SuccessText)', fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px'}}>
                                    <Check size={16} strokeWidth={2.5} /> Salvo com sucesso!
                                </span>
                            )}
                        </div>
                    </div>
                )}
                
                {/* ABA 3: PLANO DE TRATAMENTO */}
                {activeTab === "plano" && (
                    <div className="forms-section" style={{animation: 'fadeIn 0.3s'}}>
                        <h3 style={{color: 'var(--PrimaryColorsTheme)', margin: '0 0 0.5rem 0'}}>Plano de Tratamento</h3>
                        <p className="text75" style={{marginBottom: '1.5rem'}}>Crie orçamentos e acompanhe a evolução de cada procedimento.</p>
                        <PlanoDeTratamento
                            pacienteId={pacienteId}
                            token={token}
                            itemInicial={itemSugeridoPlano}
                            onConsumirItemInicial={() => setItemSugeridoPlano(null)}
                        />
                    </div>
                )}

                {/* ABA 4: ANAMNESE */}
                {activeTab === "anamnese" && (
                     <div className="forms-section" style={{animation: 'fadeIn 0.3s'}}>
                        <h3 style={{color: 'var(--PrimaryColorsTheme)', margin: '0 0 1.5rem 0'}}>Anamnese (Editável pelo Especialista)</h3>
                        <p className="text75" style={{marginBottom: '2rem'}}>Somente a equipe médica pode alterar esses campos fundamentais.</p>

                        <form onSubmit={handleSalvarAnamnese}>
                            <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem'}}>
                                <div>
                                    <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Condições Sistêmicas (Doenças)?</p>
                                    <textarea style={{width: '100%', marginBottom: '24px'}} rows="2"
                                        value={anamneseForm.condicoes || ""}
                                        onChange={e => setAnamneseForm(p => ({ ...p, condicoes: e.target.value }))} />

                                    <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Medicações em Uso Contínuo?</p>
                                    <textarea style={{width: '100%', marginBottom: '24px'}} rows="2"
                                        value={anamneseForm.medicacoes || ""}
                                        onChange={e => setAnamneseForm(p => ({ ...p, medicacoes: e.target.value }))} />
                                </div>
                                <div>
                                    <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Alergias a Medicamentos/Outros?</p>
                                    <textarea style={{width: '100%', marginBottom: '24px'}} rows="2"
                                        value={anamneseForm.alergias || ""}
                                        onChange={e => setAnamneseForm(p => ({ ...p, alergias: e.target.value }))} />

                                    <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Cirurgias Prévias</p>
                                    <textarea style={{width: '100%', marginBottom: '24px'}} rows="2"
                                        value={anamneseForm.cirurgias || ""}
                                        onChange={e => setAnamneseForm(p => ({ ...p, cirurgias: e.target.value }))} />
                                </div>
                            </div>

                            {/* EXAME CLÍNICO — preenchido pelo cirurgião-dentista */}
                            <h3 style={{color: 'var(--PrimaryColorsTheme)', margin: '1rem 0 0.5rem 0'}}>Exame Clínico</h3>
                            <p className="text75" style={{marginBottom: '1.5rem', fontSize: '13px'}}>Sinais vitais e achados do exame intra e extraoral.</p>

                            <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '1rem', marginBottom: '1.5rem'}}>
                                <div>
                                    <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)', fontSize: '13px'}}>Pressão Arterial (1º atend.)</p>
                                    <input type="text" placeholder="120/80" style={{width: '100%'}}
                                        value={anamneseForm.pressao_arterial_inicial || ""}
                                        onChange={e => setAnamneseForm(p => ({ ...p, pressao_arterial_inicial: e.target.value }))} />
                                </div>
                                <div>
                                    <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)', fontSize: '13px'}}>Data da aferição</p>
                                    <input type="date" style={{width: '100%'}} max={hojeLocal()}
                                        value={anamneseForm.pressao_data || ""}
                                        onChange={e => setAnamneseForm(p => ({ ...p, pressao_data: e.target.value }))} />
                                </div>
                                <div>
                                    <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)', fontSize: '13px'}}>Peso (kg)</p>
                                    <input type="number" min="0" step="0.1" placeholder="72" style={{width: '100%'}}
                                        value={anamneseForm.peso_kg ?? ""}
                                        onChange={e => setAnamneseForm(p => ({ ...p, peso_kg: e.target.value === '' ? null : Number(e.target.value) }))} />
                                </div>
                                <div>
                                    <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)', fontSize: '13px'}}>Altura (cm)</p>
                                    <input type="number" min="0" step="1" placeholder="168" style={{width: '100%'}}
                                        value={anamneseForm.altura_cm ?? ""}
                                        onChange={e => setAnamneseForm(p => ({ ...p, altura_cm: e.target.value === '' ? null : Number(e.target.value) }))} />
                                </div>
                            </div>

                            <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem', marginBottom: '1rem'}}>
                                <div>
                                    <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Exame Extraoral</p>
                                    <textarea style={{width: '100%'}} rows="3" placeholder="Face, ATM, linfonodos, musculatura, simetria..."
                                        value={anamneseForm.exame_extraoral || ""}
                                        onChange={e => setAnamneseForm(p => ({ ...p, exame_extraoral: e.target.value }))} />
                                </div>
                                <div>
                                    <p style={{fontWeight: 700, margin: '0 0 8px 0', color: 'var(--TextColor75)'}}>Exame Intraoral</p>
                                    <textarea style={{width: '100%'}} rows="3" placeholder="Mucosa, língua, gengiva, dentes, oclusão, higiene..."
                                        value={anamneseForm.exame_intraoral || ""}
                                        onChange={e => setAnamneseForm(p => ({ ...p, exame_intraoral: e.target.value }))} />
                                </div>
                            </div>

                            {/* Apoio clínico: ASA sugerido + dose máxima de anestésico */}
                            <PainelClinico
                                anamnese={anamneseForm}
                                idade={calcIdade(paciente.data_nascimento)}
                                asaManual={anamneseForm.asa}
                                onAsaChange={(v) => setAnamneseForm(p => ({ ...p, asa: v }))}
                            />

                            <div style={{display: 'flex', alignItems: 'center', gap: '1rem', marginTop: '1rem'}}>
                                <button type="submit" className="submit" disabled={salvandoAnamnese}>
                                    {salvandoAnamnese ? "Salvando..." : "Atualizar Ficha Médica"}
                                </button>
                                {anamneseSucesso && <span style={{color: 'var(--SuccessText)', fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px'}}><Check size={16} strokeWidth={2.5} /> Salvo com sucesso!</span>}
                            </div>
                        </form>
                    </div>
                )}
                
                {/* ABA 5: RECEITUÁRIO */}
                {activeTab === "receituario" && (
                    <div className="forms-section" style={{animation: 'fadeIn 0.3s'}}>
                        <Receituario paciente={paciente} dentista={user?.perfil?.nome} />
                    </div>
                )}

                {/* ABA 6: IMAGENS E RAIO-X */}
                {activeTab === "arquivos" && (
                    <div className="forms-section" style={{animation: 'fadeIn 0.3s'}}>
                        <GaleriaImagens pacienteId={pacienteId} token={token} />
                    </div>
                )}

            </main>
        </>
    );
}
