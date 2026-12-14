import { useCallback, useEffect, useMemo, useState } from "react";
import { Wallet, CircleCheckBig, Clock, Receipt, Plus, Check } from "lucide-react";
import { apiGetFinanceiro, apiCriarLancamento, apiAtualizarLancamento } from "../../services/api";
import { useFeedback } from "../../hooks/useFeedback";
import { BlocoCarregando, Banner } from "../feedback/Feedback";
import { formatCurrency, formatDate } from "../../utils/formatters";
import "../../styles/FinanceiroPaciente.css";

const FORMAS = [
    { valor: "Pix", rotulo: "Pix" },
    { valor: "Cartão Crédito", rotulo: "Cartão de crédito" },
    { valor: "Cartão Débito", rotulo: "Cartão de débito" },
    { valor: "Dinheiro", rotulo: "Dinheiro" },
    { valor: "Convênio", rotulo: "Convênio" },
];

const FILTROS = [
    { id: "todos", rotulo: "Todos" },
    { id: "Pago", rotulo: "Pagos" },
    { id: "Pendente", rotulo: "A receber" },
];

const ROTULO_STATUS = { Pago: "Pago", Pendente: "A receber", Cancelado: "Cancelado" };
const FORM_INICIAL = { descricao: "", valor: "", forma: "Pix", status: "Pago" };

/* Aba "Financeiro e Cobranças" da ficha do paciente: resumo do que já foi
   pago e do que falta receber, lançamento de nova cobrança e o extrato. */
export default function FinanceiroPaciente({ pacienteId, token }) {
    const { toast, erroCampo, erroDoServidor } = useFeedback();
    const [lancamentos, setLancamentos] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState(false);
    const [form, setForm] = useState(FORM_INICIAL);
    const [salvando, setSalvando] = useState(false);
    const [filtro, setFiltro] = useState("todos");
    const [baixando, setBaixando] = useState(null);

    const carregar = useCallback(async () => {
        if (!pacienteId) return;
        setCarregando(true);
        setErro(false);
        try {
            const data = await apiGetFinanceiro(token, { pacienteId });
            const lista = Array.isArray(data) ? data : (data?.items || []);
            setLancamentos(
                lista
                    .filter(l => String(l.paciente_id) === String(pacienteId))
                    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
            );
        } catch (e) {
            console.error("Erro ao buscar financeiro", e);
            setErro(true);
        } finally {
            setCarregando(false);
        }
    }, [pacienteId, token]);

    useEffect(() => { carregar(); }, [carregar]);

    const resumo = useMemo(() => {
        const soma = st => lancamentos.filter(l => l.status_pagamento === st).reduce((s, l) => s + Number(l.valor || 0), 0);
        const pago = soma("Pago");
        const pendente = soma("Pendente");
        return {
            pago,
            pendente,
            total: pago + pendente,
            qtdPendente: lancamentos.filter(l => l.status_pagamento === "Pendente").length,
        };
    }, [lancamentos]);

    const visiveis = filtro === "todos" ? lancamentos : lancamentos.filter(l => l.status_pagamento === filtro);

    async function salvar(e) {
        e.preventDefault();
        const valor = Number(String(form.valor).replace(",", "."));
        if (!valor || valor <= 0) {
            erroCampo("cob-valor", "Informe um valor válido maior que zero.");
            return;
        }
        setSalvando(true);
        try {
            await apiCriarLancamento(token, {
                paciente_id: pacienteId,
                valor,
                forma_pagamento: form.forma,
                status_pagamento: form.status,
                descricao: form.descricao.trim() || undefined,
            });
            setForm(FORM_INICIAL);
            await carregar();
            toast({ tipo: "sucesso", titulo: "Cobrança registrada", mensagem: `${formatCurrency(valor)} · ${ROTULO_STATUS[form.status]}` });
        } catch (err) {
            erroDoServidor(err.message || "Não foi possível salvar a cobrança.", { "cob-valor": /valor/i }, "Não foi possível salvar a cobrança");
        } finally {
            setSalvando(false);
        }
    }

    async function marcarComoPago(l) {
        setBaixando(l.id);
        try {
            await apiAtualizarLancamento(token, l.id, { status_pagamento: "Pago" });
            setLancamentos(ls => ls.map(x => x.id === l.id ? { ...x, status_pagamento: "Pago" } : x));
            toast({ tipo: "sucesso", titulo: "Pagamento recebido", mensagem: `${formatCurrency(l.valor)} · ${l.descricao || "Lançamento"}` });
        } catch (err) {
            toast({ tipo: "erro", titulo: "Não foi possível dar baixa", mensagem: err.message });
        } finally {
            setBaixando(null);
        }
    }

    const mudar = campo => e => setForm(f => ({ ...f, [campo]: e.target.value }));

    return (
        <div className="fp">
            {/* RESUMO */}
            <div className="fp-resumo">
                <div className="fp-metrica">
                    <span className="fp-metrica-icone"><Wallet size={18} strokeWidth={2} /></span>
                    <div>
                        <p>Total faturado</p>
                        <strong>{formatCurrency(resumo.total)}</strong>
                    </div>
                </div>
                <div className="fp-metrica sucesso">
                    <span className="fp-metrica-icone"><CircleCheckBig size={18} strokeWidth={2} /></span>
                    <div>
                        <p>Recebido</p>
                        <strong>{formatCurrency(resumo.pago)}</strong>
                    </div>
                </div>
                <div className="fp-metrica alerta">
                    <span className="fp-metrica-icone"><Clock size={18} strokeWidth={2} /></span>
                    <div>
                        <p>A receber{resumo.qtdPendente ? ` · ${resumo.qtdPendente} ${resumo.qtdPendente === 1 ? "cobrança" : "cobranças"}` : ""}</p>
                        <strong>{formatCurrency(resumo.pendente)}</strong>
                    </div>
                </div>
            </div>

            <div className="fp-grid">
                {/* NOVA COBRANÇA */}
                <form className="fp-card" onSubmit={salvar} noValidate>
                    <header className="fp-card-topo">
                        <h3>Nova cobrança</h3>
                        <p>Registre um pagamento ou um valor a receber deste paciente.</p>
                    </header>

                    <div className="field">
                        <label htmlFor="cob-descricao">Procedimento ou descrição</label>
                        <input id="cob-descricao" type="text" placeholder="Ex.: Limpeza e profilaxia"
                            value={form.descricao} onChange={mudar("descricao")} />
                    </div>

                    <div className="fp-linha">
                        <div className="field">
                            <label htmlFor="cob-valor">Valor *</label>
                            <div className="fp-valor">
                                <span>R$</span>
                                <input id="cob-valor" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0,00"
                                    value={form.valor} onChange={mudar("valor")} />
                            </div>
                        </div>
                        <div className="field">
                            <label htmlFor="cob-forma">Forma de pagamento</label>
                            <select id="cob-forma" value={form.forma} onChange={mudar("forma")}>
                                {FORMAS.map(f => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
                            </select>
                        </div>
                    </div>

                    <div className="field">
                        <span className="fp-rotulo" id="cob-status-rotulo">Situação</span>
                        <div className="fp-segmento" role="radiogroup" aria-labelledby="cob-status-rotulo">
                            {[["Pago", "Pago agora"], ["Pendente", "A receber"]].map(([valor, rotulo]) => (
                                <button key={valor} type="button" role="radio" aria-checked={form.status === valor}
                                    className={form.status === valor ? `ativo ${valor === "Pago" ? "sucesso" : "alerta"}` : ""}
                                    onClick={() => setForm(f => ({ ...f, status: valor }))}>
                                    {valor === "Pago" ? <CircleCheckBig size={16} strokeWidth={2} /> : <Clock size={16} strokeWidth={2} />} {rotulo}
                                </button>
                            ))}
                        </div>
                    </div>

                    <button type="submit" className="fp-salvar" disabled={salvando}>
                        <Plus size={16} strokeWidth={2.5} /> {salvando ? "Salvando..." : "Registrar cobrança"}
                    </button>
                </form>

                {/* EXTRATO */}
                <div className="fp-card" role="region" aria-label="Extrato do paciente">
                    <header className="fp-card-topo fp-extrato-topo">
                        <div>
                            <h3>Extrato do paciente</h3>
                            <p>{lancamentos.length} {lancamentos.length === 1 ? "lançamento" : "lançamentos"}</p>
                        </div>
                        <div className="fp-filtros" role="tablist" aria-label="Filtrar extrato">
                            {FILTROS.map(f => (
                                <button key={f.id} type="button" role="tab" aria-selected={filtro === f.id}
                                    className={filtro === f.id ? "ativo" : ""} onClick={() => setFiltro(f.id)}>
                                    {f.rotulo}
                                </button>
                            ))}
                        </div>
                    </header>

                    {erro && <Banner texto="Não foi possível carregar o extrato." onTentarNovamente={carregar} />}

                    {carregando ? (
                        <BlocoCarregando texto="Carregando extrato..." />
                    ) : visiveis.length === 0 ? (
                        <div className="fp-vazio">
                            <Receipt size={28} strokeWidth={1.5} />
                            <p>{lancamentos.length === 0 ? "Nenhuma cobrança registrada para este paciente." : "Nenhum lançamento neste filtro."}</p>
                        </div>
                    ) : (
                        <ul className="fp-lista">
                            {visiveis.map(l => {
                                const status = l.status_pagamento || "Pendente";
                                const classe = status === "Pago" ? "sucesso" : status === "Pendente" ? "alerta" : "neutro";
                                return (
                                    <li key={l.id} className="fp-item">
                                        <span className={`fp-item-icone ${classe}`}>
                                            {status === "Pago" ? <CircleCheckBig size={18} strokeWidth={2} /> : <Clock size={18} strokeWidth={2} />}
                                        </span>
                                        <div className="fp-item-texto">
                                            <strong>{l.descricao || "Lançamento"}</strong>
                                            <small>
                                                {formatDate(l.created_at)}
                                                {l.forma_pagamento && <> · {l.forma_pagamento}</>}
                                                {l.dentista?.nome && <> · {l.dentista.nome}</>}
                                            </small>
                                        </div>
                                        <div className="fp-item-valor">
                                            <strong>{formatCurrency(l.valor)}</strong>
                                            <span className={`fp-status ${classe}`}>{ROTULO_STATUS[status] || status}</span>
                                        </div>
                                        {status === "Pendente" && (
                                            <button type="button" className="fp-baixa" onClick={() => marcarComoPago(l)}
                                                disabled={baixando === l.id} title="Marcar como pago">
                                                <Check size={14} strokeWidth={2.5} /> {baixando === l.id ? "..." : "Marcar como pago"}
                                            </button>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
}
