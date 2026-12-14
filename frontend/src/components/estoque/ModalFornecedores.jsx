import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { apiCriarFornecedor, apiAtualizarFornecedor } from "../../services/api";
import { useFeedback } from "../../hooks/useFeedback";
import { maskCNPJ, maskPhone, validarCNPJ, validarTelefone, validarEmail } from "../../utils/formatters";
import ModalEstoque from "./ModalEstoque";

const VAZIO = { nome: "", cnpj: "", telefone: "", email: "" };

/* Cadastro (fornecedor ausente) ou edição (fornecedor informado) de um
   fornecedor. A lista fica na tela /estoque/fornecedores.
   CNPJ, telefone e e-mail são opcionais, mas quando preenchidos precisam ser
   válidos — o backend aplica a mesma regra. */
export default function ModalFornecedores({ fornecedor, onSalvo, onFechar }) {
    const { token } = useAuth();
    const { toast, erroCampo, erroDoServidor } = useFeedback();
    const editando = Boolean(fornecedor);
    const [form, setForm] = useState(() => editando ? {
        nome: fornecedor.nome || "",
        cnpj: maskCNPJ(fornecedor.cnpj || ""),
        telefone: maskPhone(fornecedor.telefone || ""),
        email: fornecedor.email || "",
    } : VAZIO);
    const [salvando, setSalvando] = useState(false);

    const MASCARAS = { cnpj: maskCNPJ, telefone: maskPhone };
    const set = (campo) => (e) => {
        const valor = MASCARAS[campo] ? MASCARAS[campo](e.target.value) : e.target.value;
        setForm(f => ({ ...f, [campo]: valor }));
    };

    // Devolve [campo, mensagem] do primeiro problema, ou null.
    function validar() {
        if (!form.nome.trim()) return ["forn-nome", "Informe o nome do fornecedor."];
        if (form.cnpj && !validarCNPJ(form.cnpj)) return ["forn-cnpj", "CNPJ inválido. Confira os 14 dígitos."];
        if (form.telefone && !validarTelefone(form.telefone)) return ["forn-tel", "Telefone inválido. Informe DDD + número."];
        if (form.email.trim() && !validarEmail(form.email.trim())) return ["forn-email", "E-mail inválido."];
        return null;
    }

    async function adicionar() {
        const problema = validar();
        if (problema) return erroCampo(...problema);
        setSalvando(true);
        try {
            const dados = {
                nome: form.nome.trim(),
                cnpj: form.cnpj.replace(/\D/g, ""),
                telefone: form.telefone.replace(/\D/g, ""),
                email: form.email.trim(),
            };
            const salvo = editando
                ? await apiAtualizarFornecedor(token, fornecedor.id, dados)
                : await apiCriarFornecedor(token, dados);
            toast({ tipo: "sucesso", titulo: editando ? "Fornecedor atualizado" : "Fornecedor cadastrado", mensagem: dados.nome });
            onSalvo(salvo);
        } catch (e) {
            erroDoServidor(e.message, { "forn-nome": /nome|existe/i, "forn-cnpj": /cnpj/i, "forn-tel": /telefone/i, "forn-email": /e-?mail/i }, "Não foi possível salvar o fornecedor");
        } finally {
            setSalvando(false);
        }
    }

    return (
        <ModalEstoque
            titulo={editando ? "Editar fornecedor" : "Novo fornecedor"}
            subtitulo={editando ? `Altere os dados de ${fornecedor.nome}.` : "Empresa de quem a clínica compra materiais e insumos."}
            salvando={salvando}
            onCancelar={onFechar}
            onSalvar={adicionar}
            textoSalvar={editando ? "Salvar alterações" : "Adicionar fornecedor"}
        >
            <div className="est-form-grid">
                <div className="field inteiro">
                    <label htmlFor="forn-nome">Nome *</label>
                    <input id="forn-nome" required placeholder="Ex.: Dental Sul Distribuidora" value={form.nome} onChange={set("nome")} maxLength={120} autoFocus />
                </div>
                <div className="field">
                    <label htmlFor="forn-cnpj">CNPJ</label>
                    <input id="forn-cnpj" placeholder="00.000.000/0000-00" value={form.cnpj} onChange={set("cnpj")} inputMode="numeric" />
                </div>
                <div className="field">
                    <label htmlFor="forn-tel">Telefone</label>
                    <input id="forn-tel" placeholder="(DD) 90000-0000" value={form.telefone} onChange={set("telefone")} inputMode="tel" />
                </div>
                <div className="field inteiro">
                    <label htmlFor="forn-email">E-mail</label>
                    <input id="forn-email" type="email" placeholder="contato@fornecedor.com.br" value={form.email} onChange={set("email")} maxLength={120} />
                </div>
            </div>
        </ModalEstoque>
    );
}
