import { useState, useEffect } from "react";
import { useAuth } from "../../../context/AuthContext";
import { apiGetClinics, apiGetMetricas, apiAtivarClinica } from "../../../services/api";
import Section from "../../../components/section/SectionAuth";
import ButtonH1 from "../../../components/buttons/ButtonsRediTitle";
import SideBar from "../../../components/bar/SideBar";
import CampNotList from "../../../components/camp/NotList";
import CampList from "../../../components/camp/ListClinic";
import { useOwnerSidebar } from "../../../hooks/useSidebar";
import { useFeedback } from "../../../hooks/useFeedback";
import { Banner, BlocoCarregando, EstadoErro } from "../../../components/feedback/Feedback";
import { Users, CalendarDays, Wallet, Stethoscope } from "lucide-react";
import ToothIcon from "../../../components/icons/ToothIcon";
import CardsMetricas from "../../../components/metricas/CardsMetricas";
import { formatCurrency, formatCurrencyCurta } from "../../../utils/formatters";
import IMG from "../../../assets/img/icon01.png";
import '../../../styles/clinic.css';
import '../../../styles/Input.css';

const METRICAS_CONFIG = [
    { key: "total_pacientes",     label: "Total de Pacientes", curto: "Pacientes",      Icon: Users,        moeda: false },
    { key: "consultas_hoje",      label: "Consultas Hoje",     curto: "Consultas hoje", Icon: CalendarDays, moeda: false },
    // Some em telas médias e no celular (os outros 4 ficam em 2×2).
    { key: "total_especialistas", label: "Especialistas",      curto: "Especialistas",  Icon: ToothIcon,    moeda: false, opcional: true },
    { key: "receita_mes",         label: "Receita do Mês",     curto: "Receita do mês", Icon: Wallet,       moeda: true  },
    { key: "total_membros",       label: "Membros da Equipe",  curto: "Equipe",         Icon: Stethoscope,  moeda: false },
];

function ListClinic() {
    const { token, refreshUser } = useAuth();
    const [clinicas, setClinicas] = useState([]);
    const [busca, setBusca] = useState("");
    const [loading, setLoading] = useState(true);
    const [metricas, setMetricas] = useState(null);
    const [loadingMetricas, setLoadingMetricas] = useState(true);
    const [ativandoId, setAtivandoId] = useState(null);
    const [erroCarregar, setErroCarregar] = useState(false);
    const { toast } = useFeedback();

    const opc_bar = useOwnerSidebar("clinic");

    function carregarClinicas() {
        return apiGetClinics(token)
            .then(data => setClinicas(Array.isArray(data) ? data : []))
            .catch(err => {
                console.error("Erro ao carregar clínicas", err);
                setErroCarregar(true);
            });
    }

    function carregarMetricas() {
        return apiGetMetricas(token)
            .then(data => setMetricas(data))
            .catch(err => {
                console.error("Erro ao carregar métricas", err);
                setErroCarregar(true);
            });
    }

    useEffect(() => {
        carregarClinicas().finally(() => setLoading(false));
    }, [token]);

    useEffect(() => {
        if (!token) return;
        carregarMetricas().finally(() => setLoadingMetricas(false));
    }, [token]);

    function tentarNovamente() {
        setErroCarregar(false);
        setLoading(true);
        setLoadingMetricas(true);
        carregarClinicas().finally(() => setLoading(false));
        carregarMetricas().finally(() => setLoadingMetricas(false));
    }

    async function handleAtivar(clinicaId) {
        setAtivandoId(clinicaId);
        try {
            await apiAtivarClinica(token, clinicaId);
            // Atualiza o perfil (clinica_id ativa) e recarrega listas/métricas,
            // que passam a refletir a clínica recém-selecionada.
            await refreshUser();
            await Promise.all([carregarClinicas(), carregarMetricas()]);
            const nome = clinicas.find(c => c.id === clinicaId);
            toast({ tipo: "sucesso", titulo: "Clínica ativa alterada", mensagem: nome ? `${nome.nome || nome.nome_fantasia} agora é a clínica ativa.` : undefined });
        } catch (err) {
            console.error("Erro ao trocar de clínica", err);
            toast({ tipo: "erro", titulo: "Não foi possível trocar de clínica", mensagem: "Tente novamente em instantes." });
        } finally {
            setAtivandoId(null);
        }
    }

    const clinicasFiltradas = clinicas.filter(c =>
        (c.nome || c.nome_fantasia)?.toLowerCase().includes(busca.toLowerCase()) ||
        c.cnpj?.includes(busca)
    );

    return (
        <>
            <Section type_styles="owner" />
            <SideBar opc={opc_bar} styles="owner" />
            <main className="mainBar owner">
                {erroCarregar && (
                    <Banner
                        texto="Não foi possível carregar suas clínicas e métricas. Verifique sua conexão com a internet."
                        onTentarNovamente={tentarNovamente}
                    />
                )}

                {/* ---- MÉTRICAS DO DONO ---- */}
                <div style={{ marginBottom: "1.5rem" }}>
                    <CardsMetricas
                        carregando={loadingMetricas}
                        itens={METRICAS_CONFIG.map(m => {
                            const valor = metricas ? metricas[m.key] : null;
                            return {
                                chave: m.key,
                                rotulo: m.label,
                                rotuloCurto: m.curto,
                                Icon: m.Icon,
                                opcional: m.opcional,
                                valor: valor == null ? null : m.moeda ? formatCurrency(valor) : valor,
                                valorCurto: valor == null ? null : m.moeda ? formatCurrencyCurta(valor) : valor,
                            };
                        })}
                    />
                </div>
                {/* ---- FIM MÉTRICAS ---- */}

                <div className="page-header" style={{ alignItems: 'center' }}>
                    <div>
                        <h1 style={{ margin: '0 0 0.5rem 0', color: 'var(--PrimaryColorsTheme)', fontSize: '28px' }}>Minhas Clínicas</h1>
                        <p className="text75 page-header-desc">Gerencie as clínicas cadastradas em sua conta</p>
                    </div>
                    <ButtonH1 text={"Registrar Nova Clínica"} url="/owner/clinic/register" />
                </div>
                <div style={{ marginTop: '1rem' }}>
                    <input
                        type="text"
                        placeholder="Buscar clínica por nome ou CNPJ..."
                        value={busca}
                        onChange={e => setBusca(e.target.value)}
                        className="search-input search-input-short"
                        style={{ padding: '14px 16px', borderRadius: '12px', border: '1px solid var(--LineColor)' }}
                    />
                </div>
                <div className="camp-clinic camp-list" style={{ marginTop: '1rem' }}>
                    <h2 style={{ margin: '0 0 1rem 0', fontSize: '20px' }}>Clínicas Registradas</h2>
                    {loading ? (
                        <BlocoCarregando texto="Carregando clínicas..." />
                    ) : erroCarregar && clinicas.length === 0 ? (
                        <EstadoErro
                            mensagem="Não conseguimos carregar as clínicas. Verifique sua internet e tente novamente."
                            onAcao={tentarNovamente}
                        />
                    ) : clinicasFiltradas.length === 0 ? (
                        <CampNotList
                            img={IMG}
                            text_p="Nenhuma clínica foi registrada"
                            text_l="Você ainda não cadastrou nenhuma clínica. Comece cadastrando sua primeira clínica!"
                            text_btn="Cadastrar sua Primeira Clínica"
                            utl_btn="/owner/clinic/register"
                        />
                    ) : (
                        clinicasFiltradas.map((item) => (
                            <CampList
                                key={item.id}
                                clinic_id={item.id}
                                clinic_logo={item.logo}
                                clinic_img={IMG}
                                clinic_name={item.nome || item.nome_fantasia}
                                clinic_cnpj={item.cnpj}
                                clinic_phone={item.telefone}
                                is_active={item.ativa}
                                ativando={ativandoId === item.id}
                                onAtivar={handleAtivar}
                            />
                        ))
                    )}
                </div>
            </main>
        </>
    );
}

export default ListClinic;
