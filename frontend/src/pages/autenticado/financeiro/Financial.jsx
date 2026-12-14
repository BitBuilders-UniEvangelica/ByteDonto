/* IMPORTS */
import { useState, useEffect } from "react";
import { useAuth } from "../../../context/AuthContext";
import {
    apiGetFinanceiro,
    apiCriarLancamento,
    apiAtualizarLancamento,
    apiGetPacientesOpcoes,
    apiGetResumoFinanceiro,
    apiGetRepasses,
    apiGetEquipe,
} from "../../../services/api";
import Section from "../../../components/section/SectionAuth";
import SideBar from "../../../components/bar/SideBar";
import { useSidebar } from "../../../hooks/useSidebar";
import { useRotas } from "../../../hooks/useRotas";
import { formatCurrency, formatDate, hojeLocal } from "../../../utils/formatters";
import { FilePlus, AlertTriangle, CircleCheckBig, Ban, TrendingUp, TrendingDown, ChartColumn, Receipt } from "lucide-react";
import SeletorAbas from "../../../components/abas/SeletorAbas";
import { useMedia } from "../../../hooks/useMedia";
import MenuAcoes from "../../../components/menu/MenuAcoes";
import { useFeedback } from "../../../hooks/useFeedback";
import { Banner, BlocoCarregando } from "../../../components/feedback/Feedback";
import Paginacao from "../../../components/paginacao/Paginacao";
import "../../../styles/clinic.css";
import "../../../styles/Forms.css";
import "../../../styles/GraficoReceita.css";

const FORMAS_PAGAMENTO = ["Dinheiro", "Cartão Débito", "Cartão Crédito", "Pix", "Convênio"];
const STATUS_OPTIONS = ["Pago", "Pendente", "Cancelado"];

const STATUS_STYLE = {
    Pago: { bg: "var(--SuccessBack)", color: "var(--SuccessText)" },
    Pendente: { bg: "var(--WarningBack)", color: "var(--WarningText)" },
    Cancelado: { bg: "var(--DangerBack)", color: "var(--DangerText)" },
};

const POR_PAGINA = 20;

const FORM_INICIAL = {
    paciente_id: "",
    dentista_responsavel: "",
    valor: "",
    descricao: "",
    forma_pagamento: "Dinheiro",
    status_pagamento: "Pendente",
};

/* ---- GRÁFICO A: Receita por mês (barras verticais) ---- */
/* receita: [{ mes: "AAAA-MM", pago }] — últimos 6 meses, somados no servidor.
   O último mês é o corrente (destacado); a variação compara com o anterior. */
const moedaCompacta = v => Number(v || 0).toLocaleString("pt-BR", {
    style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1,
});

// Teto "redondo" para o eixo (1, 2, 2,5 ou 5 × 10^n), com folga para o rótulo da barra.
// Nos cards do celular: valor cheio até R$ 9.999,99; acima disso, "R$ 12,3 mil".
const moedaCurta = v => (Number(v || 0) >= 10000 ? moedaCompacta(v) : formatCurrency(v));

function tetoDoEixo(max) {
    if (max <= 0) return 100;
    const alvo = max * 1.15;
    const base = 10 ** Math.floor(Math.log10(alvo));
    return [1, 2, 2.5, 5, 10].map(f => f * base).find(v => v >= alvo);
}

function GraficoMensal({ receita }) {
    const meses = receita.map(({ mes, pago }) => {
        const [ano, m] = mes.split("-").map(Number);
        const data = new Date(ano, m - 1, 1);
        return {
            chave: mes,
            curto: data.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
            longo: data.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }),
            pago: Number(pago || 0),
        };
    });
    const total = meses.reduce((s, m) => s + m.pago, 0);
    const teto = tetoDoEixo(Math.max(0, ...meses.map(m => m.pago)));
    const atual = meses[meses.length - 1];
    const anterior = meses[meses.length - 2];
    const variacao = atual && anterior && anterior.pago > 0 ? ((atual.pago - anterior.pago) / anterior.pago) * 100 : null;
    const melhor = meses.reduce((a, b) => (b.pago > (a?.pago ?? -1) ? b : a), null);
    const comReceita = meses.filter(m => m.pago > 0).length;

    return (
        <div className="gr-card">
            <div className="gr-topo">
                <div>
                    <p className="gr-titulo">Receita mensal (pago)</p>
                    <p className="gr-total">{formatCurrency(total)}<small>nos últimos {meses.length} meses</small></p>
                </div>
                {variacao !== null && (
                    <span className={`gr-variacao ${variacao > 0 ? "sobe" : variacao < 0 ? "desce" : ""}`}
                        title={`${atual.longo} comparado a ${anterior.longo}`}>
                        {variacao > 0 ? <TrendingUp size={14} strokeWidth={2.5} /> : variacao < 0 ? <TrendingDown size={14} strokeWidth={2.5} /> : null}
                        {variacao > 0 ? "+" : ""}{variacao.toFixed(0)}% vs {anterior.curto}
                    </span>
                )}
            </div>

            {comReceita === 0 ? (
                <p className="gr-vazio">Nenhum pagamento recebido nos últimos meses.</p>
            ) : (
                <>
                    <div className="gr-area" role="img"
                        aria-label={`Receita paga por mês: ${meses.map(m => `${m.longo} ${formatCurrency(m.pago)}`).join("; ")}`}>
                        <div className="gr-eixo" aria-hidden="true">
                            {[1, 0.5, 0].map(f => <span key={f}>{moedaCompacta(teto * f)}</span>)}
                        </div>
                        <div className="gr-plot">
                            <div className="gr-grade" aria-hidden="true"><span /><span /><span /></div>
                            <div className="gr-barras">
                                {meses.map((m, i) => (
                                    <div key={m.chave} className={`gr-coluna${i === meses.length - 1 ? " atual" : ""}`}
                                        title={`${m.longo}: ${formatCurrency(m.pago)}`}>
                                        <div className="gr-trilho">
                                            {m.pago > 0 && <span className="gr-valor">{moedaCompacta(m.pago)}</span>}
                                            <div className="gr-barra" style={{ height: `${(m.pago / teto) * 100}%`, minHeight: m.pago > 0 ? "4px" : 0 }} />
                                        </div>
                                        <span className="gr-mes">{i === meses.length - 1 ? "Este mês" : m.curto}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="gr-rodape">
                        <p>Média mensal<strong>{formatCurrency(total / (meses.length || 1))}</strong></p>
                        <p>Melhor mês<strong>{melhor ? `${melhor.curto} · ${formatCurrency(melhor.pago)}` : "—"}</strong></p>
                    </div>
                </>
            )}
        </div>
    );
}

/* ---- GRÁFICO B: Forma de pagamento (barras horizontais) ---- */
/* porForma: [{ forma, valor }] — total pago por forma, somado no servidor */
function GraficoFormas({ porForma }) {
    const entries = porForma.map(f => [f.forma, Number(f.valor || 0)]);
    const max = Math.max(...entries.map(e => e[1]), 1);
    const CORES = ["var(--PrimaryColors)", "var(--PrimaryColorsTheme)", "var(--SuccessText)", "var(--WarningText)", "var(--DangerText)", "var(--TextColor75)"];

    return (
        <div style={{ background: "var(--ThemeColor)", borderRadius: "14px", border: "1px solid var(--LineColor)", padding: "22px", flex: 1, boxShadow: "var(--shadow-sm)" }}>
            <p style={{ margin: "0 0 1.5rem 0", fontWeight: 700, fontSize: "14px", color: "var(--TextColor75)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Forma de Pagamento</p>
            {entries.length === 0 ? (
                <p style={{ color: "var(--TextColor75)", fontSize: "14px" }}>Sem dados</p>
            ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {entries.map(([forma, valor], i) => (
                        <div key={forma}>
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                                <span style={{ fontSize: "13px", fontWeight: 600 }}>{forma}</span>
                                <span style={{ fontSize: "13px", fontWeight: 700, color: CORES[i % CORES.length] }}>
                                    {formatCurrency(valor)}
                                </span>
                            </div>
                            <div style={{ background: "var(--LineColor)", borderRadius: "4px", height: "8px" }}>
                                <div style={{ width: `${(valor / max) * 100}%`, height: "100%", background: CORES[i % CORES.length], borderRadius: "4px", transition: "width 0.4s" }} />
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

/* ---- MAIN COMPONENT ---- */
/* Mesma tela em /owner/financial, /specialist/financial e /reception/financial.
   O repasse aos dentistas só aparece para o Dono. */
function Financial() {
    const { token } = useAuth();

    const { papel, estilo: sectionStyle } = useRotas();
    const isOwner = papel === "Dono";
    const opc_bar = useSidebar("financial");

    // Seletor Resumo | Lançamentos (só aparece no celular)
    const modoAbas = useMedia("(max-width: 768px)");
    const [abaAtiva, setAbaAtiva] = useState("resumo");
    const mostrarResumo = !modoAbas || abaAtiva === "resumo";
    const mostrarLancamentos = !modoAbas || abaAtiva === "lancamentos";

    /* estados */
    const [listaPag, setListaPag] = useState({ items: [], total: 0, per_page: POR_PAGINA });
    const [pagina, setPagina] = useState(1);
    const [carregandoLista, setCarregandoLista] = useState(false);
    const [resumo, setResumo] = useState(null);
    const [pacientes, setPacientes] = useState([]);
    const [dentistas, setDentistas] = useState([]);
    const [loading, setLoading] = useState(true);
    const [erroCarregar, setErroCarregar] = useState(false);
    const { toast, confirmar, erroCampo, erroDoServidor } = useFeedback();
    const [filtroStatus, setFiltroStatus] = useState("Todos");

    /* modal novo lançamento */
    const [showModal, setShowModal] = useState(false);
    const [form, setForm] = useState(FORM_INICIAL);
    const [enviando, setEnviando] = useState(false);

    /* atualizando status inline */
    const [atualizando, setAtualizando] = useState(null); // id do lançamento em atualização

    /* repasses (mensal por dentista) */
    const [repasses, setRepasses] = useState(null);
    const [repassesMes, setRepassesMes] = useState(() => hojeLocal().slice(0, 7));
    const [repassesLoading, setRepassesLoading] = useState(false);

    /* Lista paginada: o servidor devolve só a página (20 lançamentos) já filtrada por status. */
    function carregarLista(page, status) {
        setCarregandoLista(true);
        return apiGetFinanceiro(token, { page, perPage: POR_PAGINA, status: status === "Todos" ? undefined : status })
            .then(d => setListaPag(d))
            .catch(() => setErroCarregar(true))
            .finally(() => setCarregandoLista(false));
    }

    /* Cards e gráficos: totais somados no servidor. */
    function carregarResumo() {
        return apiGetResumoFinanceiro(token)
            .then(r => setResumo(r))
            .catch(() => setErroCarregar(true));
    }

    /* fetch inicial */
    function carregar() {
        if (!token) return;
        setLoading(true);
        setErroCarregar(false);
        setPagina(1);
        Promise.all([
            carregarLista(1, filtroStatus),
            carregarResumo(),
            apiGetPacientesOpcoes(token).catch(() => []),
            apiGetEquipe(token).catch(() => []),
        ]).then(([, , p, e]) => {
            setPacientes(Array.isArray(p) ? p : []);
            // Só quem atende: Especialista e Dono (cirurgiões-dentistas).
            const equipe = Array.isArray(e) ? e : [];
            setDentistas(equipe.filter(m => m.papel === "Especialista" || m.papel === "Dono"));
        }).finally(() => setLoading(false));
    }

    // Carga inicial só quando o token muda; filtro e página recarregam pelos handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(carregar, [token]);

    function mudarFiltro(status) {
        setFiltroStatus(status);
        setPagina(1);
        carregarLista(1, status);
    }

    function mudarPagina(page) {
        setPagina(page);
        carregarLista(page, filtroStatus);
    }

    /* fetch repasses quando o mês muda (apenas para o Owner) */
    useEffect(() => {
        if (!token || !isOwner) return;
        setRepassesLoading(true);
        apiGetRepasses(token, repassesMes)
            .then(data => setRepasses(data))
            .catch(() => setRepasses({ mes: repassesMes, itens: [] }))
            .finally(() => setRepassesLoading(false));
    }, [token, repassesMes, isOwner]);

    /* métricas (somadas no servidor) */
    const totalPago = resumo?.pago_mes ?? 0;
    const totalPendente = resumo?.pendente_mes ?? 0;
    const totalLancamentos = resumo?.total_lancamentos ?? listaPag.total ?? 0;
    const filtrados = listaPag.items || [];

    /* handlers */
    function abrirModal() {
        setForm(FORM_INICIAL);
        setShowModal(true);
    }

    async function handleCriar(e) {
        e.preventDefault();
        if (!form.paciente_id) {
            erroCampo("fin-paciente", "Selecione o paciente do lançamento.");
            return;
        }
        if (!form.valor || Number(form.valor) <= 0) {
            erroCampo("fin-valor", "Informe um valor maior que zero.");
            return;
        }
        setEnviando(true);
        try {
            await apiCriarLancamento(token, {
                paciente_id: form.paciente_id,
                dentista_responsavel: form.dentista_responsavel || undefined,
                valor: Number(form.valor),
                descricao: form.descricao || undefined,
                forma_pagamento: form.forma_pagamento,
                status_pagamento: form.status_pagamento,
            });
            const paciente = pacientes.find(p => p.id === form.paciente_id);
            // Recarrega a primeira página e os totais (o novo lançamento é o mais recente).
            setPagina(1);
            carregarLista(1, filtroStatus);
            carregarResumo();
            setShowModal(false);
            toast({
                tipo: "sucesso",
                titulo: "Lançamento salvo",
                mensagem: [formatCurrency(Number(form.valor)), paciente?.nome, form.status_pagamento].filter(Boolean).join(" · "),
            });
        } catch (err) {
            erroDoServidor(err.message, { "fin-valor": /valor/i, "fin-paciente": /paciente/i, "fin-dentista": /dentista/i }, "Não foi possível salvar o lançamento");
        } finally {
            setEnviando(false);
        }
    }

    async function mudarStatus(l, novoStatus) {
        if (novoStatus === "Cancelado") {
            const ok = await confirmar({
                titulo: "Cancelar lançamento?",
                mensagem: `${formatCurrency(l.valor)} de ${l.pacientes?.nome || "paciente"}${l.descricao ? ` (${l.descricao})` : ""} deixa de contar no faturamento${l.status_pagamento === "Pago" ? ", na receita e no repasse do dentista" : " e no valor a receber"}.`,
                acao: "Cancelar lançamento",
            });
            if (!ok) return;
        }
        setAtualizando(l.id);
        try {
            await apiAtualizarLancamento(token, l.id, { status_pagamento: novoStatus });
            carregarLista(pagina, filtroStatus);
            carregarResumo();
            toast(novoStatus === "Pago"
                ? { tipo: "sucesso", titulo: "Pagamento registrado", mensagem: `${formatCurrency(l.valor)} · ${l.pacientes?.nome || "Lançamento"}` }
                : { tipo: "sucesso", titulo: "Lançamento cancelado", mensagem: `${formatCurrency(l.valor)} · ${l.pacientes?.nome || "Lançamento"}` });
        } catch (err) {
            console.error("Erro ao atualizar lançamento", err);
            toast({ tipo: "erro", titulo: "Não foi possível atualizar o lançamento", mensagem: err.message || "Tente novamente em instantes." });
        } finally {
            setAtualizando(null);
        }
    }

    return (
        <>
            <Section type_styles={sectionStyle} />
            <SideBar opc={opc_bar} styles={sectionStyle} />

            <main className={`mainBar ${sectionStyle}`} style={{ position: "relative" }}>

                {/* ---- MODAL NOVO LANÇAMENTO ---- */}
                {showModal && (
                    <div className="modal-overlay">
                        <div className="modal-caixa" style={{ background: "var(--ThemeColor)", padding: "2rem", borderRadius: "16px", width: "100%", maxWidth: "600px", boxShadow: "0 20px 40px -12px rgba(15,23,42,0.2)", animation: "fadeIn 0.2s", border: "1px solid var(--LineColor)" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "2rem" }}>
                                <div>
                                    <span style={{ background: "var(--PrimaryColorsBack)", color: "var(--PrimaryColorsTheme)", padding: "6px 12px", borderRadius: "8px", fontSize: "12px", fontWeight: 800, marginBottom: "12px", display: "inline-block", textTransform: "uppercase", letterSpacing: "0.04em" }}>Novo Registro</span>
                                    <h2 style={{ color: "var(--TextColor)", margin: 0, fontSize: "24px" }}>Novo Lançamento</h2>
                                    <p style={{ color: "var(--TextColor75)", margin: "8px 0 0 0" }}>Registre um novo movimento financeiro.</p>
                                </div>
                            </div>

                            <form onSubmit={handleCriar} className="forms-section" style={{ padding: 0 }}>

                                <div className="field" style={{ marginBottom: "1rem" }}>
                                    <label htmlFor="fin-paciente">Paciente *</label>
                                    <select id="fin-paciente" style={{ width: "100%" }} required value={form.paciente_id} onChange={e => setForm(p => ({ ...p, paciente_id: e.target.value }))}>
                                        <option value="">Selecione o paciente...</option>
                                        {pacientes.map(p => (
                                            <option key={p.id} value={p.id}>{p.nome}</option>
                                        ))}
                                    </select>
                                </div>

                                <div className="field" style={{ marginBottom: "1rem" }}>
                                    <label htmlFor="fin-dentista">Dentista responsável</label>
                                    <select id="fin-dentista" style={{ width: "100%" }} value={form.dentista_responsavel} onChange={e => setForm(p => ({ ...p, dentista_responsavel: e.target.value }))}>
                                        <option value="">Selecione (opcional)...</option>
                                        {dentistas.map(d => (
                                            <option key={d.id} value={d.id}>{d.nome}</option>
                                        ))}
                                    </select>
                                </div>

                                <div className="flex-inpus" style={{ display: "flex", gap: "1rem" }}>
                                    <div className="field" style={{ flex: 1 }}>
                                        <label htmlFor="fin-valor">Valor (R$) *</label>
                                        <input id="fin-valor" type="number" min="0" step="0.01" required placeholder="0,00" style={{ width: "100%" }} value={form.valor} onChange={e => setForm(p => ({ ...p, valor: e.target.value }))} />
                                    </div>
                                    <div className="field" style={{ flex: 1 }}>
                                        <label>Forma de Pagamento</label>
                                        <select style={{ width: "100%" }} value={form.forma_pagamento} onChange={e => setForm(p => ({ ...p, forma_pagamento: e.target.value }))}>
                                            {FORMAS_PAGAMENTO.map(f => <option key={f} value={f}>{f}</option>)}
                                        </select>
                                    </div>
                                </div>

                                <div className="field" style={{ marginBottom: "1rem" }}>
                                    <label>Status</label>
                                    <select style={{ width: "100%" }} value={form.status_pagamento} onChange={e => setForm(p => ({ ...p, status_pagamento: e.target.value }))}>
                                        <option value="Pago">Pago</option>
                                        <option value="Pendente">Pendente</option>
                                    </select>
                                </div>

                                <div className="field" style={{ marginBottom: 0 }}>
                                    <label>Descrição do procedimento</label>
                                    <input
                                        type="text"
                                        placeholder='Ex: "Restauração dente 36" — aparece no extrato do paciente'
                                        style={{ width: "100%" }}
                                        value={form.descricao}
                                        onChange={e => setForm(p => ({ ...p, descricao: e.target.value }))}
                                    />
                                </div>

                                <div style={{ display: "flex", justifyContent: "flex-end", gap: "1rem", borderTop: "1px solid var(--LineColor)", paddingTop: "1.5rem", marginTop: "2rem" }}>
                                    <button type="button" onClick={() => setShowModal(false)} className="submit" style={{ padding: "14px 24px", background: "var(--BackColor)", color: "var(--TextColor)", boxShadow: "none" }} disabled={enviando}>Cancelar</button>
                                    <button type="submit" className="submit" style={{ padding: "14px 36px", background: "var(--PrimaryColorsTheme)" }} disabled={enviando}>
                                        {enviando ? "Salvando..." : "Salvar Lançamento"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}
                {/* ---- FIM MODAL ---- */}

                {/* ---- HEADER ---- */}
                <div className="page-header" style={{ marginBottom: "0.5rem" }}>
                    <div>
                        <h1  style={{ margin: '0 0 0.5rem 0', color: 'var(--PrimaryColorsTheme)', fontSize: '28px' }}>Financeiro</h1>
                        <p className="text75 page-header-desc">Controle de lançamentos, recebimentos e pendências.</p>
                    </div>
                    <button onClick={abrirModal} style={{ background: "var(--PrimaryColorsTheme)", color: "white", padding: "12px 24px", borderRadius: "12px", fontWeight: 700, display: "flex", alignItems: "center", gap: "0.5rem", border: "none", cursor: "pointer", boxShadow: "var(--shadow-sm)" }}>
                        <FilePlus size={18} strokeWidth={2} /> Novo Lançamento
                    </button>
                </div>

                {erroCarregar && (
                    <Banner
                        texto="Não foi possível carregar os lançamentos. Os valores abaixo podem estar incompletos."
                        onTentarNovamente={carregar}
                    />
                )}

                {/* ---- CARDS DE MÉTRICAS ---- */}
                {/* No celular os 3 ficam numa linha só, compactos (igual ao estoque). */}
                <div className="fin-metricas">
                    {[
                        { rotulo: "Total pago no mês", curto: "Pago no mês", valor: formatCurrency(totalPago), compacto: moedaCurta(totalPago), cor: "var(--SuccessText)" },
                        { rotulo: "Total pendente", curto: "Pendente", valor: formatCurrency(totalPendente), compacto: moedaCurta(totalPendente), cor: "var(--WarningText)" },
                        { rotulo: "Total de lançamentos", curto: "Lançamentos", valor: totalLancamentos, cor: "var(--PrimaryColorsTheme)" },
                    ].map(m => (
                        <div key={m.rotulo} className="fin-metrica">
                            <p className="fin-metrica-rotulo">
                                <span className="hide-mobile">{m.rotulo}</span>
                                <span className="show-mobile">{m.curto}</span>
                            </p>
                            <p className="fin-metrica-valor" style={{ color: m.cor }} title={String(m.valor)}>
                                {loading ? "—" : (<>
                                    <span className="hide-mobile">{m.valor}</span>
                                    <span className="show-mobile">{m.compacto ?? m.valor}</span>
                                </>)}
                            </p>
                        </div>
                    ))}
                </div>

                {/* ---- SELETOR RESUMO | LANÇAMENTOS (só no celular) ---- */}
                {modoAbas && (
                    <SeletorAbas
                        rotulo="Alternar entre resumo e lista de lançamentos"
                        ativa={abaAtiva}
                        onMudar={setAbaAtiva}
                        abas={[
                            { id: "resumo", label: "Resumo", Icon: ChartColumn },
                            { id: "lancamentos", label: "Lançamentos", Icon: Receipt, total: totalLancamentos },
                        ]}
                    />
                )}

                {/* ---- GRÁFICOS ---- */}
                {mostrarResumo && !loading && resumo && resumo.total_lancamentos > 0 && (
                    <div className="fin-graficos">
                        <GraficoMensal receita={resumo.receita_mensal || []} />
                        <GraficoFormas porForma={resumo.por_forma || []} />
                    </div>
                )}

                {/* ---- REPASSES POR DENTISTA (somente Owner) ---- */}
                {mostrarResumo && isOwner && (
                    <div className="camp-clinic camp-register camp-compact">
                        <div className="fin-repasse-header">
                            <div>
                                <h2 style={{ margin: 0 }}>Repasse aos Dentistas</h2>
                                <p className="text75" style={{ margin: "4px 0 0 0", fontSize: "13px" }}>Apenas valores PAGOS no mês entram no cálculo. Configure o % de cada um em Equipe.</p>
                            </div>
                            <input
                                type="month"
                                value={repassesMes}
                                onChange={e => setRepassesMes(e.target.value)}
                                style={{ padding: "8px 12px", border: "1px solid var(--LineColor)", borderRadius: "10px", fontSize: "14px" }}
                            />
                        </div>

                        {repassesLoading ? (
                            <BlocoCarregando />
                        ) : !repasses?.itens?.length ? (
                            <p className="text75" style={{ textAlign: "center", padding: "1.5rem" }}>Nenhum dentista com produção no mês.</p>
                        ) : (
                            <div className="table">
                                <div className="table-header grid-repasse">
                                    <p className="text75">Dentista</p>
                                    <p className="text75">%</p>
                                    <p className="text75 hide-mobile">Produção (Pago)</p>
                                    <p className="text75" style={{ textAlign: "right" }}>Repasse</p>
                                </div>
                                <div className="table-body">
                                    {repasses.itens.map((r, idx) => (
                                        <div
                                            key={r.dentista_id}
                                            className="table-row grid-repasse"
                                            style={{ borderBottom: idx === repasses.itens.length - 1 ? "none" : "1px solid var(--LineColor)" }}
                                        >
                                            <p style={{ fontWeight: 600 }}>{r.dentista_nome}</p>
                                            <p style={{ fontWeight: 600 }}>{r.percentual_repasse}%</p>
                                            <p className="hide-mobile" style={{ fontFamily: "var(--font-secondary)" }}>{formatCurrency(r.producao)}</p>
                                            <p style={{ fontFamily: "var(--font-secondary)", fontWeight: 700, color: "var(--SuccessText)", textAlign: "right" }}>
                                                {formatCurrency(r.repasse)}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {mostrarLancamentos && (<>
                {/* ---- FILTROS ---- */}
                <div className="fin-filtros">
                    {["Todos", ...STATUS_OPTIONS].map(s => (
                        <button
                            key={s}
                            onClick={() => mudarFiltro(s)}
                            style={{
                                padding: "8px 18px",
                                borderRadius: "10px",
                                border: "1px solid var(--LineColor)",
                                cursor: "pointer",
                                fontWeight: 600,
                                fontSize: "14px",
                                background: filtroStatus === s ? "var(--PrimaryColorsTheme)" : "white",
                                color: filtroStatus === s ? "white" : "var(--TextColor75)",
                                transition: "all 0.15s",
                            }}
                        >
                            {s}
                        </button>
                    ))}
                </div>

                {/* ---- TABELA ---- */}
                <div className="camp-clinic camp-register camp-compact">
                    <h2 style={{ margin: "0 0 1.5rem 0" }}>Lançamentos</h2>

                    {loading ? (
                        <BlocoCarregando />
                    ) : filtrados.length === 0 ? (
                        <p className="text75" style={{ textAlign: "center", padding: "2rem" }}>Nenhum lançamento encontrado.</p>
                    ) : (
                        <div className="table">
                            <div className="table-header grid-lancamentos">
                                <p className="text75 hide-mobile">Data</p>
                                <p className="text75">Paciente</p>
                                <p className="text75 hide-mobile">Dentista</p>
                                <p className="text75 hide-mobile">Procedimento</p>
                                <p className="text75 hide-mobile">Pagamento</p>
                                <p className="text75">Valor</p>
                                <p className="text75 hide-mobile">Status</p>
                                <p className="text75" style={{ textAlign: "right" }}>Ações</p>
                            </div>
                            <div className="table-body">
                                {filtrados.map((l, idx) => {
                                    const st = STATUS_STYLE[l.status_pagamento] || STATUS_STYLE["Pendente"];
                                    return (
                                        <div
                                            key={l.id}
                                            className="table-row grid-lancamentos"
                                            style={{ borderBottom: idx === filtrados.length - 1 ? "none" : "1px solid var(--LineColor)" }}
                                        >
                                            <p className="hide-mobile" style={{ fontFamily: "var(--font-secondary)", fontSize: "13px", fontWeight: 500 }}>{formatDate(l.created_at)}</p>
                                            <div style={{ minWidth: 0 }}>
                                                <p style={{ fontWeight: 600 }}>{l.pacientes?.nome || "—"}</p>
                                                {/* No celular a data vai embaixo do nome */}
                                                <span className="show-mobile text75" style={{ fontSize: "12px" }}>{formatDate(l.created_at)}</span>
                                            </div>
                                            <p className="text75 hide-mobile">{l.dentista?.nome || "—"}</p>
                                            <p className="text75 hide-mobile" style={{ fontSize: "13px" }}>{l.descricao || "—"}</p>
                                            <p className="text75 hide-mobile">{l.forma_pagamento || "—"}</p>
                                            <div>
                                                <p style={{ fontFamily: "var(--font-secondary)", fontWeight: 700 }}>{formatCurrency(l.valor)}</p>
                                                {/* No celular o status vai embaixo do valor */}
                                                <span className="show-mobile" style={{ background: st.bg, color: st.color, padding: "2px 8px", borderRadius: "6px", fontSize: "11px", fontWeight: 700, width: "fit-content", marginTop: "4px" }}>
                                                    {l.status_pagamento}
                                                </span>
                                            </div>
                                            <span className="hide-mobile" style={{ background: st.bg, color: st.color, padding: "4px 10px", borderRadius: "8px", fontSize: "12px", fontWeight: 700, whiteSpace: "nowrap", alignSelf: "center" }}>
                                                {l.status_pagamento}
                                            </span>
                                            <div style={{ display: "flex", justifyContent: "flex-end" }}>
                                                {l.status_pagamento === "Cancelado" ? (
                                                    <span className="text75" title="Lançamento cancelado" style={{ paddingRight: "12px" }}>—</span>
                                                ) : (
                                                    <MenuAcoes
                                                        rotulo={`Ações do lançamento de ${l.pacientes?.nome || "paciente"}`}
                                                        itens={[
                                                            ...(l.status_pagamento === "Pendente"
                                                                ? [{ label: "Marcar como pago", Icon: CircleCheckBig, cor: "var(--SuccessText)", disabled: atualizando === l.id, onClick: () => mudarStatus(l, "Pago") }]
                                                                : []),
                                                            { label: "Cancelar lançamento", Icon: Ban, cor: "var(--DangerText)", disabled: atualizando === l.id, onClick: () => mudarStatus(l, "Cancelado") },
                                                        ]}
                                                    />
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                    <Paginacao
                        page={pagina}
                        perPage={listaPag.per_page || POR_PAGINA}
                        total={listaPag.total || 0}
                        onMudarPagina={mudarPagina}
                        carregando={carregandoLista}
                        rotulo="lançamentos"
                    />
                </div>
                </>)}
            </main>
        </>
    );
}

export default Financial;
