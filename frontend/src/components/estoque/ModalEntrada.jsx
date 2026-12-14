import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useFeedback } from "../../hooks/useFeedback";
import { apiRegistrarEntradaEstoque } from "../../services/api";
import { formatCurrency } from "../../utils/formatters";
import ModalEstoque from "./ModalEstoque";
import CampoFornecedor from "./CampoFornecedor";
import { resolverFornecedor } from "./fornecedorUtils";
import { hojeISO } from "./estoqueUtils";

/* Registrar entrada (compra ou reposição). itemFixo: abre já com o item escolhido. */
export default function ModalEntrada({ itens, itemFixo, fornecedores, onFornecedorCriado, onFechar, onSalvo }) {
    const { token } = useAuth();
    const { erroCampo, erroDoServidor } = useFeedback();
    const [form, setForm] = useState({
        item_id: itemFixo?.id || "",
        quantidade: "",
        lote: "",
        validade: "",
        fornecedor_id: itemFixo?.fornecedor_id || "",
        nota_fiscal: "",
        valor_unitario: "",
        data: hojeISO(),
    });
    const [novoFornecedor, setNovoFornecedor] = useState("");
    const [salvando, setSalvando] = useState(false);

    const set = (campo) => (e) => setForm(f => ({ ...f, [campo]: e.target.value }));
    const total = Number(form.quantidade || 0) * Number(form.valor_unitario || 0);

    function escolherItem(e) {
        const id = e.target.value;
        const item = itens.find(i => i.id === id);
        // Sugere o fornecedor principal do item, se ainda não escolheram outro
        setForm(f => ({ ...f, item_id: id, fornecedor_id: f.fornecedor_id || item?.fornecedor_id || "" }));
    }

    async function salvar() {
        if (!form.item_id) return erroCampo("ent-item_id", "Selecione o item.");
        if (!(Number(form.quantidade) > 0)) return erroCampo("ent-quantidade", "Informe uma quantidade maior que zero.");
        if (!form.lote.trim()) return erroCampo("ent-lote", "Informe o lote.");
        if (!form.validade) return erroCampo("ent-validade", "Informe a validade.");
        if (!form.fornecedor_id) return erroCampo("ent-fornecedor", "Selecione o fornecedor.");
        if (!form.data) return erroCampo("ent-data", "Informe a data da entrada.");
        if (form.data > hojeISO()) return erroCampo("ent-data", "A data da entrada não pode ser no futuro.");

        setSalvando(true);
        try {
            const fornecedor_id = await resolverFornecedor(token, form.fornecedor_id, novoFornecedor, onFornecedorCriado);
            await apiRegistrarEntradaEstoque(token, {
                ...form,
                lote: form.lote.trim(),
                fornecedor_id,
                quantidade: Number(form.quantidade),
                valor_unitario: form.valor_unitario === "" ? null : Number(form.valor_unitario),
            });
            onSalvo();
        } catch (e) {
            erroDoServidor(e.message, { "ent-quantidade": /quantidade/i, "ent-lote": /lote/i, "ent-validade": /validade/i, "ent-fornecedor": /fornecedor/i, "ent-data": /data/i, "ent-valor_unitario": /valor/i }, "Não foi possível registrar a entrada");
        } finally {
            setSalvando(false);
        }
    }

    return (
        <ModalEstoque
            titulo="Registrar Entrada"
            subtitulo="Compra ou reposição de estoque."
            salvando={salvando}
            onCancelar={onFechar}
            onSalvar={salvar}
            textoSalvar="Registrar entrada"
        >
            <div className="est-form-grid">
                <div className="field inteiro">
                    <label htmlFor="ent-item_id">Item *</label>
                    <select id="ent-item_id" required value={form.item_id} onChange={escolherItem} disabled={Boolean(itemFixo)}>
                        <option value="">Selecione o item...</option>
                        {itens.map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}
                    </select>
                </div>
            </div>
            <div className="est-form-grid tres" style={{ marginTop: "0.9rem" }}>
                <div className="field">
                    <label htmlFor="ent-quantidade">Quantidade *</label>
                    <input id="ent-quantidade" required type="number" min="0" step="any" placeholder="0" value={form.quantidade} onChange={set("quantidade")} />
                </div>
                <div className="field">
                    <label htmlFor="ent-lote">Lote *</label>
                    <input id="ent-lote" required placeholder="Ex.: LD26931" value={form.lote} onChange={set("lote")} maxLength={60} />
                </div>
                <div className="field">
                    <label htmlFor="ent-validade">Validade *</label>
                    <input id="ent-validade" required type="date" value={form.validade} onChange={set("validade")} />
                </div>
            </div>
            <div className="est-form-grid" style={{ marginTop: "0.9rem" }}>
                <CampoFornecedor
                    id="ent-fornecedor"
                    rotulo="Fornecedor"
                    obrigatorio
                    fornecedores={fornecedores}
                    valor={form.fornecedor_id}
                    onChange={v => setForm(f => ({ ...f, fornecedor_id: v }))}
                    novoNome={novoFornecedor}
                    onNovoNome={setNovoFornecedor}
                />
                <div className="field">
                    <label htmlFor="ent-nota_fiscal">Nota fiscal</label>
                    <input id="ent-nota_fiscal" placeholder="Ex.: 004692" value={form.nota_fiscal} onChange={set("nota_fiscal")} maxLength={60} />
                </div>
                <div className="field">
                    <label htmlFor="ent-valor_unitario">Valor unitário (R$)</label>
                    <input id="ent-valor_unitario" type="number" min="0" step="0.01" placeholder="0,00" value={form.valor_unitario} onChange={set("valor_unitario")} />
                </div>
                <div className="field">
                    <label htmlFor="ent-data">Data da entrada *</label>
                    <input id="ent-data" required type="date" max={hojeISO()} value={form.data} onChange={set("data")} />
                </div>
            </div>
            <div className="est-total">
                <span>Total da entrada</span>
                <strong>{formatCurrency(total)}</strong>
            </div>
        </ModalEstoque>
    );
}
