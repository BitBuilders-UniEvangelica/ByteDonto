/* IMPORTS OF COMPONENTS */
import { useState, useEffect } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";
import { apiGetClinic, apiUpdateClinic, apiExcluirClinica } from "../../../services/api";
import { maskCNPJ, maskPhone, validarCNPJ } from "../../../utils/formatters";
import Section from "../../../components/section/SectionAuth";
import SideBar from "../../../components/bar/SideBar";
import { useOwnerSidebar } from "../../../hooks/useSidebar";
import { ArrowLeft, Trash2 } from "lucide-react";
import { useFeedback } from "../../../hooks/useFeedback";
import { Banner, BlocoCarregando } from "../../../components/feedback/Feedback";
import '../../../styles/clinic.css';
import '../../../styles/Forms.css';
import '../../../styles/Buttons.css';

/* MAIN COMPONENT */
function EditClinic() {
    const { id } = useParams();
    const { token, refreshUser } = useAuth();
    const navigate = useNavigate();
    
    /* STATES */
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [excluindo, setExcluindo] = useState(false);
    const [erroCarregar, setErroCarregar] = useState(false);
    const { toast, confirmar, erroCampo, erroDoServidor } = useFeedback();
    
    const [name_clinic, setNameClinic] = useState("");
    const [CNPJ, setCNPJ] = useState("");
    const [razao_social, setRazaoSocial] = useState("");
    const [resumo, setResumo] = useState("");

    const [whatsapp, setWhatsapp] = useState("");
    const [telefone, setTelefone] = useState("");
    const [instagram, setInstagram] = useState("");
    const [facebook, setFacebook] = useState("");

    const [pais, setPais] = useState("");
    const [estado, setEstado] = useState("");
    const [cidade, setCidade] = useState("");
    const [endereco, setEndereco] = useState("");

    const opc_bar = useOwnerSidebar("clinic");

    /* LOAD DATA FROM API */
    function carregar() {
        if (id && token) {
            setLoading(true);
            setErroCarregar(false);
            apiGetClinic(token, id)
                .then((clinicData) => {
                    setNameClinic(clinicData.nome || clinicData.nome_fantasia || "");
                    setCNPJ(maskCNPJ(clinicData.cnpj || ""));
                    setRazaoSocial(clinicData.razao_social || "");
                    setResumo(clinicData.resumo || "");

                    const redes = clinicData.redes_sociais || {};
                    setWhatsapp(maskPhone(redes.whatsapp || ""));
                    setTelefone(maskPhone(clinicData.telefone || ""));
                    setInstagram(redes.instagram || "");
                    setFacebook(redes.facebook || "");

                    setPais(clinicData.endereco?.pais || "");
                    setEstado(clinicData.endereco?.estado || "");
                    setCidade(clinicData.endereco?.cidade || "");
                    setEndereco(clinicData.endereco?.logradouro || "");
                })
                .catch((e) => {
                    console.error("Erro ao carregar clínica", e);
                    setErroCarregar(true);
                })
                .finally(() => setLoading(false));
        }
    }

    useEffect(carregar, [id, token]);

    /* SUBMIT */
    async function handleSubmit(e) {
        e.preventDefault();

        if (CNPJ && !validarCNPJ(CNPJ)) {
            erroCampo("CNPJ", "CNPJ inválido. Confira os 14 dígitos.");
            return;
        }

        setSaving(true);

        const updatedClinic = {
            nome: name_clinic,
            razao_social: razao_social,
            resumo: resumo,
            cnpj: CNPJ.replace(/\D/g, ""),
            telefone: telefone.replace(/\D/g, ""),
            redes_sociais: {
                whatsapp: whatsapp.replace(/\D/g, ""),
                instagram: instagram,
                facebook: facebook,
            },
            endereco: {
                logradouro: endereco,
                cidade: cidade,
                estado: estado,
                pais: pais,
            },
        };

        try {
            await apiUpdateClinic(token, id, updatedClinic);
            toast({ tipo: "sucesso", titulo: "Alterações salvas", mensagem: "Os dados da clínica foram atualizados." });
        } catch (e) {
            console.error(e);
            erroDoServidor(e.message, { name_clinic: /nome/i, CNPJ: /cnpj/i, whatsapp: /whats/i, telefone: /telefone/i }, "Não foi possível salvar");
        } finally {
            setSaving(false);
        }
    }

    /* DELETE — pede confirmação antes; a exclusão não tem volta */
    async function handleExcluir() {
        const nome = name_clinic || "esta clínica";
        const ok = await confirmar({
            titulo: `Excluir ${nome}?`,
            mensagem: "Esta ação é permanente e não pode ser desfeita. Todos os pacientes, prontuários, "
                + "agendamentos, lançamentos financeiros, estoque e as contas da equipe desta clínica "
                + "serão apagados.",
            acao: "Excluir clínica",
        });
        if (!ok) return;

        setExcluindo(true);
        try {
            await apiExcluirClinica(token, id);
            await refreshUser();
            toast({ tipo: "sucesso", titulo: "Clínica excluída", mensagem: `${nome} foi excluída definitivamente.` });
            navigate("/owner/clinic", { replace: true });
        } catch (e) {
            console.error(e);
            toast({ tipo: "erro", titulo: "Não foi possível excluir", mensagem: e.message });
            setExcluindo(false);
        }
    }

    return (
        <>
            <Section type_styles="owner" />
            <SideBar opc={opc_bar} styles="owner" />
            
            <main className="mainBar owner register">
                {loading ? <BlocoCarregando texto="Carregando os dados da clínica..." /> : (<>
                <p>
                    <Link className="text75" to={`/owner/view-clinic/${id}`} style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                        <ArrowLeft size={16} strokeWidth={2} /> Voltar para Visão Geral
                    </Link>
                </p>

                {erroCarregar && (
                    <Banner
                        texto="Não foi possível carregar os dados da clínica. Verifique sua conexão com a internet."
                        onTentarNovamente={carregar}
                    />
                )}

                <div className="camp-clinic camp-register">
                    <div>
                        <h1 style={{margin: '0 0 0.5rem 0'}}>Atualizar Clínica</h1>
                        <p className="text75">
                            Mantenha os dados de sua clínica sempre atualizados para melhor gestão.
                        </p>

                        <form onSubmit={handleSubmit} style={{marginTop: '2rem'}}>

                            {/* DADOS BÁSICOS */}
                            <div className="forms-section">
                                <p className="sec-title">Dados Básicos</p>
                                
                                <div className="field">
                                    <label htmlFor="name_clinic">Nome da Clínica *</label>
                                    <input
                                        id="name_clinic" required
                                        type="text"
                                        value={name_clinic}
                                        onChange={(e) => setNameClinic(e.target.value)}
                                    />
                                </div>
                                
                                <div className="flex-inpus">
                                    <div className="field">
                                        <label htmlFor="CNPJ">CNPJ *</label>
                                        <input
                                            id="CNPJ" required
                                            type="text"
                                            value={CNPJ}
                                            onChange={(e) => setCNPJ(maskCNPJ(e.target.value))}
                                        />
                                    </div>
                                    
                                    <div className="field">
                                        <label>Razão Social</label>
                                        <input
                                            type="text"
                                            value={razao_social}
                                            onChange={(e) => setRazaoSocial(e.target.value)}
                                        />
                                    </div>
                                </div>
                                
                                <div className="field">
                                    <label>Resumo da Clínica</label>
                                    <textarea
                                        value={resumo}
                                        onChange={(e) => setResumo(e.target.value)}
                                    />
                                </div>
                            </div>

                            {/* REDES SOCIAIS */}
                            <div className="forms-section">
                                <p className="sec-title">Redes Sociais</p>
                                
                                <div className="flex-inpus">
                                    <div className="field">
                                        <label htmlFor="whatsapp">Whatsapp *</label>
                                        <input
                                            id="whatsapp" required
                                            type="text"
                                            value={whatsapp}
                                            onChange={(e) => setWhatsapp(maskPhone(e.target.value))}
                                        />
                                    </div>
                                    
                                    <div className="field">
                                        <label>Telefone</label>
                                        <input
                                            type="text"
                                            value={telefone}
                                            onChange={(e) => setTelefone(maskPhone(e.target.value))}
                                        />
                                    </div>
                                </div>
                                
                                <div className="flex-inpus">
                                    <div className="field">
                                        <label>Instagram</label>
                                        <input
                                            type="text"
                                            value={instagram}
                                            onChange={(e) => setInstagram(e.target.value)}
                                        />
                                    </div>
                                    
                                    <div className="field">
                                        <label>Facebook</label>
                                        <input
                                            type="text"
                                            value={facebook}
                                            onChange={(e) => setFacebook(e.target.value)}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* ENDEREÇO */}
                            <div className="forms-section">
                                <p className="sec-title">Endereço</p>

                                <div className="field">
                                    <label>País</label>
                                    <input
                                        type="text"
                                        value={pais}
                                        onChange={(e) => setPais(e.target.value)}
                                    />
                                </div>
                                
                                <div className="flex-inpus">
                                    <div className="field">
                                        <label>Estado</label>
                                        <input
                                            type="text"
                                            value={estado}
                                            onChange={(e) => setEstado(e.target.value)}
                                        />
                                    </div>
                                    
                                    <div className="field">
                                        <label>Cidade</label>
                                        <input
                                            type="text"
                                            value={cidade}
                                            onChange={(e) => setCidade(e.target.value)}
                                        />
                                    </div>
                                </div>

                                <div className="field">
                                    <label>Endereço Completo</label>
                                    <input
                                        type="text"
                                        value={endereco}
                                        onChange={(e) => setEndereco(e.target.value)}
                                    />
                                </div>
                            </div>
                            
                            <div className="edit-clinic-acoes">
                                <button type="button" className="btn-excluir" onClick={handleExcluir} disabled={saving || excluindo}>
                                    <Trash2 size={16} strokeWidth={2.2} aria-hidden="true" />
                                    {excluindo ? "Excluindo..." : "Excluir Clínica"}
                                </button>
                                <button type="submit" className="submit" disabled={saving || excluindo}>
                                    {saving ? "Salvando..." : "Salvar Atualizações"}
                                </button>
                            </div>

                        </form>
                    </div>
                </div>
                </>)}
            </main>
        </>
    );
}

/* STANDARD EXPORT */
export default EditClinic;