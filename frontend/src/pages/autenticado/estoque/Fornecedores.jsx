import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Plus, Power, RotateCcw, Pencil } from "lucide-react";
import { useAuth } from "../../../context/AuthContext";
import { useRotas } from "../../../hooks/useRotas";
import { useFeedback } from "../../../hooks/useFeedback";
import { apiGetFornecedores, apiAtualizarFornecedor } from "../../../services/api";
import { formatCNPJ, formatPhone } from "../../../utils/formatters";
import { Banner, BlocoCarregando } from "../../../components/feedback/Feedback";
import PaginaEstoque from "../../../components/estoque/PaginaEstoque";
import ModalFornecedores from "../../../components/estoque/ModalFornecedores";
import MenuAcoes from "../../../components/menu/MenuAcoes";

/* Selo de status bem contrastado: verde = Ativo, vermelho = Inativo. */
function SeloStatus({ ativo }) {
    return (
        <span style={{
            display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '3px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 700,
            background: ativo ? 'var(--SuccessBack)' : 'var(--DangerBack)', color: ativo ? 'var(--SuccessText)' : 'var(--DangerText)',
        }}>
            <span aria-hidden="true" style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'currentColor' }} />
            {ativo ? "Ativo" : "Inativo"}
        </span>
    );
}

/* FORNECEDORES DO ESTOQUE (/<papel>/estoque/fornecedores)
   Lista todos os fornecedores (ativos primeiro) com busca, e cadastra novos
   num modal. Fornecedor não é excluído, só inativado, para não quebrar o
   histórico de entradas; um inativo pode ser reativado. */
export default function Fornecedores() {
    const { token } = useAuth();
    const { rota } = useRotas();
    const { toast, confirmar } = useFeedback();

    const [fornecedores, setFornecedores] = useState(null); // null = carregando
    const [erro, setErro] = useState(false);
    const [busca, setBusca] = useState("");
    // null = fechado; { fornecedor: null } = novo; { fornecedor } = edição
    const [modal, setModal] = useState(null);
    const [alterandoId, setAlterandoId] = useState(null);

    function carregar() {
        if (!token) return;
        setErro(false);
        apiGetFornecedores(token, { todos: true })
            .then(d => setFornecedores(Array.isArray(d) ? d : []))
            .catch(() => { setErro(true); setFornecedores(f => f ?? []); });
    }

    useEffect(carregar, [token]);

    const lista = useMemo(() => {
        const termo = busca.trim().toLowerCase();
        const digitos = termo.replace(/\D/g, "");
        return (fornecedores || [])
            .filter(f => !termo
                || f.nome.toLowerCase().includes(termo)
                || (f.email || "").toLowerCase().includes(termo)
                || (digitos && ((f.cnpj || "").replace(/\D/g, "").includes(digitos) || (f.telefone || "").replace(/\D/g, "").includes(digitos))))
            .sort((a, b) => (b.ativo !== false) - (a.ativo !== false) || a.nome.localeCompare(b.nome));
    }, [fornecedores, busca]);

    async function alterarAtivo(f, ativo) {
        if (!ativo) {
            const ok = await confirmar({
                titulo: `Inativar ${f.nome}?`,
                mensagem: "Ele deixa de aparecer nas listas de seleção. O histórico de entradas é mantido.",
                acao: "Inativar",
            });
            if (!ok) return;
        }
        setAlterandoId(f.id);
        try {
            await apiAtualizarFornecedor(token, f.id, { ativo });
            setFornecedores(prev => prev.map(x => x.id === f.id ? { ...x, ativo } : x));
            toast({ tipo: "sucesso", titulo: ativo ? "Fornecedor reativado" : "Fornecedor inativado", mensagem: f.nome });
        } catch (e) {
            toast({ tipo: "erro", titulo: "Não foi possível atualizar o fornecedor", mensagem: e.message });
        } finally {
            setAlterandoId(null);
        }
    }

    const carregando = fornecedores === null;

    return (
        <PaginaEstoque>
            {modal && (
                <ModalFornecedores
                    fornecedor={modal.fornecedor}
                    onFechar={() => setModal(null)}
                    onSalvo={(salvo) => {
                        setModal(null);
                        setFornecedores(prev => modal.fornecedor
                            ? prev.map(x => x.id === salvo.id ? { ...x, ...salvo } : x)
                            : [...(prev || []), { ativo: true, ...salvo }]);
                    }}
                />
            )}

            {erro && <Banner texto="Não foi possível carregar os fornecedores." onTentarNovamente={carregar} />}

            <div className="page-header">
                <div>
                    <h1 style={{ margin: '0 0 0.5rem 0', color: 'var(--PrimaryColorsTheme)', fontSize: '28px' }}>Fornecedores</h1>
                    <p className="text75 page-header-desc">Empresas de quem a clínica compra materiais e insumos.</p>
                </div>
                <div className="est-acoes">
                    <button type="button" className="est-btn primario" onClick={() => setModal({ fornecedor: null })}>
                        <Plus size={16} strokeWidth={2.5} /> Adicionar fornecedor
                    </button>
                    <Link className="est-btn" to={rota("estoque")} style={{ textDecoration: "none" }}>
                        <ArrowLeft size={16} strokeWidth={2} /> Voltar para Estoque
                    </Link>
                </div>
            </div>

            <div className="camp-clinic camp-view camp-compact">
                <input
                    type="text"
                    placeholder="Buscar por nome, CNPJ, telefone ou e-mail..."
                    className="search-input"
                    value={busca}
                    onChange={e => setBusca(e.target.value)}
                    aria-label="Buscar fornecedor"
                />

                <div className="table" style={{ marginTop: '2rem' }}>
                    <div className="table-header grid-patients">
                        <p className="text75">Fornecedor</p>
                        <p className="text75 hide-mobile">Telefone</p>
                        <p className="text75 hide-mobile">E-mail</p>
                        <p className="text75 hide-mobile">Status</p>
                        <p className="text75" style={{ textAlign: 'right' }}>Ação</p>
                    </div>

                    <div className="table-body">
                        {carregando ? (
                            <BlocoCarregando texto="Carregando fornecedores..." />
                        ) : lista.length === 0 ? (
                            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--TextColor75)' }}>
                                {busca.trim()
                                    ? `Nenhum fornecedor encontrado para "${busca.trim()}".`
                                    : "Nenhum fornecedor cadastrado. Use “Adicionar fornecedor” para cadastrar o primeiro."}
                            </div>
                        ) : (
                            lista.map((f, idx) => {
                                const ativo = f.ativo !== false;
                                return (
                                    <div key={f.id} className="table-row grid-patients"
                                        style={{ borderBottom: idx === lista.length - 1 ? 'none' : '1px solid var(--LineColor)' }}>
                                        <div style={{ minWidth: 0 }}>
                                            <p style={{ fontWeight: 700 }}>{f.nome}</p>
                                            <span style={{ fontSize: '12px', color: 'var(--TextColor75)' }}>{f.cnpj ? formatCNPJ(f.cnpj) : "Sem CNPJ"}</span>
                                            {/* No celular a coluna Status some: o selo vai para baixo do nome. */}
                                            <div className="show-mobile" style={{ marginTop: '6px' }}><SeloStatus ativo={ativo} /></div>
                                        </div>
                                        <p className="hide-mobile" style={{ fontFamily: 'var(--font-secondary)' }}>{f.telefone ? formatPhone(f.telefone) : "—"}</p>
                                        <p className="hide-mobile" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }} title={f.email || ""}>{f.email || "—"}</p>
                                        <p className="hide-mobile"><SeloStatus ativo={ativo} /></p>
                                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                            <MenuAcoes
                                                rotulo={`Ações de ${f.nome}`}
                                                itens={[
                                                    { label: "Editar", Icon: Pencil, disabled: alterandoId === f.id, onClick: () => setModal({ fornecedor: f }) },
                                                    ativo
                                                    ? { label: "Inativar", Icon: Power, cor: "var(--WarningText)", disabled: alterandoId === f.id, onClick: () => alterarAtivo(f, false) }
                                                    : { label: "Reativar", Icon: RotateCcw, cor: "var(--SuccessText)", disabled: alterandoId === f.id, onClick: () => alterarAtivo(f, true) },
                                                ]}
                                            />
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            </div>
        </PaginaEstoque>
    );
}
