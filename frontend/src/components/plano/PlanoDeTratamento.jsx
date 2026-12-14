import { useState, useEffect } from "react";
import { apiGetPlanos, apiCriarPlano, apiAtualizarPlanoItem } from "../../services/api";
import { Plus, X } from "lucide-react";
import { useFeedback } from "../../hooks/useFeedback";
import { BlocoCarregando } from "../feedback/Feedback";
import ModalEstoque from "../estoque/ModalEstoque";
import "../../styles/Estoque.css";
import "../../styles/PlanoTratamento.css";

const STATUS_PLANO = { "Orcamento": "#B45309", "Aprovado": "#0E7490", "Em Andamento": "#8B5CF6", "Concluido": "#15803D", "Cancelado": "#B91C1C" };
const STATUS_ITEM  = { "Pendente": "#B45309", "Concluido": "#15803D", "Cancelado": "#B91C1C" };

function formatCurrency(v) { return Number(v||0).toLocaleString("pt-BR", { style:"currency", currency:"BRL" }); }

const ITEM_VAZIO = { procedimento:"", dente:"", quantidade:1, valor_unitario:"" };

export default function PlanoDeTratamento({ pacienteId, token, itemInicial, onConsumirItemInicial }) {
    const [planos, setPlanos] = useState([]);
    const [loading, setLoading] = useState(true);
    const [mostrarForm, setMostrarForm] = useState(false);
    const [titulo, setTitulo] = useState("Plano de Tratamento");
    const [observacoes, setObservacoes] = useState("");
    const [itens, setItens] = useState([{ ...ITEM_VAZIO }]);
    const [salvando, setSalvando] = useState(false);
    const { toast, erroCampo, erroDoServidor } = useFeedback();

    useEffect(() => {
        if (!pacienteId) { setLoading(false); return; }
        apiGetPlanos(token, pacienteId)
            .then(setPlanos)
            .catch(e => toast({ tipo: "erro", titulo: "Não foi possível carregar os planos", mensagem: e.message }))
            .finally(() => setLoading(false));
    }, [pacienteId, token, toast]);

    // Quando o dentista clicou "+ Adicionar ao Plano" no odontograma, abrimos o
    // formulário já com o procedimento e o dente preenchidos. Se já estiver
    // aberto, apenas adiciona uma linha nova.
    useEffect(() => {
        if (!itemInicial) return;
        const novoItem = {
            procedimento: itemInicial.procedimento || "",
            dente: itemInicial.dente || "",
            quantidade: 1,
            valor_unitario: "",
        };
        if (mostrarForm) {
            setItens(prev => {
                // Se a primeira linha estiver vazia, substitui; senão, adiciona ao fim.
                const primeira = prev[0];
                const primeiraVazia = primeira && !primeira.procedimento && !primeira.dente;
                if (primeiraVazia) return [novoItem, ...prev.slice(1)];
                return [...prev, novoItem];
            });
        } else {
            setMostrarForm(true);
            setItens([novoItem]);
        }
        onConsumirItemInicial && onConsumirItemInicial();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [itemInicial]);

    const totalOrcamento = itens.reduce((s, i) => s + (Number(i.quantidade)||1) * (Number(i.valor_unitario)||0), 0);

    function addItem() { setItens(p => [...p, { ...ITEM_VAZIO }]); }
    function removeItem(idx) { setItens(p => p.filter((_,i) => i !== idx)); }
    function updateItem(idx, field, val) { setItens(p => p.map((it, i) => i===idx ? {...it, [field]: val} : it)); }

    function fecharForm() {
        setMostrarForm(false);
        setTitulo("Plano de Tratamento"); setObservacoes(""); setItens([{ ...ITEM_VAZIO }]);
    }

    async function handleCriar() {
        if (!titulo.trim()) { erroCampo("plano-titulo", "Dê um título ao plano."); return; }
        const semProc = itens.findIndex(it => !String(it.procedimento).trim());
        if (semProc >= 0) { erroCampo(`plano-proc-${semProc}`, "Informe o procedimento de cada item."); return; }
        const qtdRuim = itens.findIndex(it => !Number.isInteger(Number(it.quantidade)) || Number(it.quantidade) < 1);
        if (qtdRuim >= 0) { erroCampo(`plano-qtd-${qtdRuim}`, "A quantidade deve ser um número inteiro maior que zero."); return; }
        setSalvando(true);
        try {
            const novo = await apiCriarPlano(token, { paciente_id: pacienteId, titulo, observacoes, itens });
            setPlanos(p => [novo, ...p]);
            fecharForm();
            toast({ tipo: "sucesso", titulo: "Plano de tratamento criado", mensagem: titulo });
        } catch(e) { erroDoServidor(e.message, {}, "Não foi possível criar o plano"); }
        finally { setSalvando(false); }
    }

    async function toggleItem(planoId, itemId, statusAtual) {
        const novoStatus = statusAtual === "Pendente" ? "Concluido" : "Pendente";
        try {
            await apiAtualizarPlanoItem(token, planoId, itemId, { status: novoStatus });
            setPlanos(ps => ps.map(p => p.id !== planoId ? p : { ...p, itens: p.itens.map(it => it.id === itemId ? {...it, status: novoStatus} : it) }));
        } catch(e) {
            console.warn(e);
            toast({ tipo: "erro", titulo: "Não foi possível atualizar o item", mensagem: "Tente novamente em instantes." });
        }
    }

    if (loading) return <BlocoCarregando texto="Carregando planos..." />;

    return (
        <div style={{display:"flex",flexDirection:"column",gap:"1.5rem"}}>
            <div style={{display:"flex",justifyContent:"flex-end"}}>
                <button onClick={() => setMostrarForm(true)} style={{display:"flex",alignItems:"center",gap:"6px",padding:"10px 20px",background:"var(--PrimaryColorsTheme)",color:"white",border:"none",borderRadius:"var(--radius-md)",fontWeight:700,fontSize:"14px",cursor:"pointer"}}>
                    <Plus size={16} strokeWidth={2.5} /> Novo Plano de Tratamento
                </button>
            </div>

            {mostrarForm && (
                <ModalEstoque
                    titulo="Novo Plano de Tratamento"
                    subtitulo="Monte o orçamento com os procedimentos do paciente."
                    onCancelar={fecharForm}
                    onSalvar={handleCriar}
                    textoSalvar="Salvar Plano"
                    salvando={salvando}
                    largura={820}
                >
                    <div className="est-form-grid">
                        <div className="field inteiro">
                            <label htmlFor="plano-titulo">Título do plano *</label>
                            <input id="plano-titulo" value={titulo} onChange={e=>setTitulo(e.target.value)} placeholder="Ex.: Reabilitação superior" />
                        </div>
                        <div className="field inteiro">
                            <label htmlFor="plano-obs">Observações</label>
                            <textarea id="plano-obs" value={observacoes} onChange={e=>setObservacoes(e.target.value)} rows={2} placeholder="Observações gerais..." style={{resize:"vertical"}} />
                        </div>
                    </div>

                    <div className="plano-itens">
                        <div className="plano-item plano-item-cabecalho" aria-hidden="true">
                            <span>Procedimento *</span><span>Dente</span><span>Qtd</span><span>Valor unit. (R$)</span><span />
                        </div>
                        {itens.map((it, idx) => (
                            <div key={idx} className="plano-item">
                                <input id={`plano-proc-${idx}`} value={it.procedimento} onChange={e=>updateItem(idx,"procedimento",e.target.value)} placeholder="Procedimento" aria-label={`Procedimento ${idx + 1}`} />
                                <input value={it.dente} onChange={e=>updateItem(idx,"dente",e.target.value)} placeholder="Ex.: 36" aria-label={`Dente ${idx + 1}`} />
                                <input id={`plano-qtd-${idx}`} type="number" min="1" step="1" inputMode="numeric" value={it.quantidade} onChange={e=>updateItem(idx,"quantidade",e.target.value)} placeholder="1" aria-label={`Quantidade ${idx + 1} (número inteiro)`} title="Número inteiro" />
                                <input type="number" min="0" step="0.01" value={it.valor_unitario} onChange={e=>updateItem(idx,"valor_unitario",e.target.value)} placeholder="0,00" aria-label={`Valor unitário ${idx + 1}`} />
                                <button type="button" className="plano-item-remover" aria-label={`Remover item ${idx + 1}`} title="Remover item"
                                    onClick={()=>removeItem(idx)} disabled={itens.length === 1}>
                                    <X size={16} strokeWidth={2.5} />
                                </button>
                            </div>
                        ))}
                        <button type="button" className="plano-item-adicionar" onClick={addItem}><Plus size={16} strokeWidth={2.5} /> Adicionar procedimento</button>
                    </div>

                    <div className="est-total">
                        <span>Total do orçamento</span>
                        <strong>{formatCurrency(totalOrcamento)}</strong>
                    </div>
                </ModalEstoque>
            )}

            {planos.length === 0 && <p style={{fontSize:"14px",color:"var(--TextColor75)",fontStyle:"italic"}}>Nenhum plano de tratamento cadastrado.</p>}

            {planos.map(plano => {
                const concluidos = plano.itens?.filter(i=>i.status==="Concluido").length || 0;
                const total = plano.itens?.length || 0;
                const cor = STATUS_PLANO[plano.status] || "var(--TextColor75)";
                return (
                    <div key={plano.id} style={{background:"var(--ThemeColor)",border:"1px solid var(--LineColor)",borderRadius:"var(--radius-md)",padding:"1.25rem",boxShadow:"var(--shadow-sm)"}}>
                        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:"1rem"}}>
                            <div>
                                <h4 style={{margin:"0 0 4px 0",fontSize:"16px",fontWeight:700}}>{plano.titulo}</h4>
                                <p style={{margin:0,fontSize:"13px",color:"var(--TextColor75)"}}>
                                    {concluidos}/{total} procedimentos concluídos · Total: <strong>{formatCurrency(plano.valor_total)}</strong>
                                </p>
                            </div>
                            <span style={{background:cor+"1A",color:cor,padding:"4px 12px",borderRadius:"999px",fontSize:"12px",fontWeight:700}}>{plano.status}</span>
                        </div>

                        {total > 0 && (
                            <div style={{background:"var(--LineColor)",borderRadius:"999px",height:"6px",marginBottom:"1rem"}}>
                                <div style={{width:`${total?Math.round((concluidos/total)*100):0}%`,height:"100%",background:"var(--SuccessText)",borderRadius:"999px",transition:"width 0.3s"}} />
                            </div>
                        )}

                        <div style={{display:"flex",flexDirection:"column",gap:"6px"}}>
                            {plano.itens?.map(item => {
                                const corItem = STATUS_ITEM[item.status] || "var(--TextColor75)";
                                return (
                                    <div key={item.id} style={{display:"flex",alignItems:"center",gap:"10px",padding:"8px 12px",background:"var(--BackColor)",borderRadius:"var(--radius-sm)"}}>
                                        <div onClick={()=>toggleItem(plano.id, item.id, item.status)} style={{width:"18px",height:"18px",borderRadius:"4px",border:`2px solid ${corItem}`,background:item.status==="Concluido"?corItem:"transparent",cursor:"pointer",flexShrink:0}} />
                                        <div style={{flex:1}}>
                                            <span style={{fontSize:"14px",fontWeight:500,textDecoration:item.status==="Concluido"?"line-through":"none",color:item.status==="Concluido"?"var(--TextColor75)":"var(--TextColor)"}}>{item.procedimento}</span>
                                            {item.dente && <span style={{fontSize:"12px",color:"var(--TextColor75)",marginLeft:"8px"}}>Dente {item.dente}</span>}
                                        </div>
                                        <span style={{fontSize:"13px",fontWeight:700,color:"var(--TextColor75)",whiteSpace:"nowrap"}}>{item.quantidade > 1 ? `${item.quantidade}× ` : ""}{formatCurrency(item.valor_unitario)}</span>
                                    </div>
                                );
                            })}
                        </div>

                        {plano.observacoes && <p style={{margin:"1rem 0 0 0",fontSize:"13px",color:"var(--TextColor75)",fontStyle:"italic"}}>{plano.observacoes}</p>}
                    </div>
                );
            })}
        </div>
    );
}
