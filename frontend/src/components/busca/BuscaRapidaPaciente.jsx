import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, X, FileText, CalendarPlus, UserRound } from "lucide-react";
import { useBuscaPacientes } from "../../hooks/useBuscaPacientes";
import { useRotas } from "../../hooks/useRotas";
import { formatCPF } from "../../utils/formatters";
import "../../styles/BuscaRapida.css";

function formatarTelefone(tel) {
    const d = String(tel || "").replace(/\D/g, "");
    if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return tel || "";
}

function iniciais(nome) {
    const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return "?";
    return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}

/* Busca rápida de paciente (recepção). Digitar ao menos 2 letras lista os
   pacientes (nome, CPF ou telefone); a lista mostra até 6 e rola por dentro.
   Ao escolher um, ele fica selecionado e os atalhos "Acessar ficha" e
   "Agendar" passam a valer para ele. Teclado: ↑ ↓ Enter Esc. */
export default function BuscaRapidaPaciente({ token, onAgendar }) {
    const navigate = useNavigate();
    const { rota } = useRotas();
    const idLista = useId();
    const caixaRef = useRef(null);
    const listaRef = useRef(null);
    const inputRef = useRef(null);

    const [termo, setTermo] = useState("");
    const [selecionado, setSelecionado] = useState(null);
    const [aberta, setAberta] = useState(false);
    const [ativo, setAtivo] = useState(0);

    const buscando = !selecionado && termo.trim().length > 1;
    const resultados = useBuscaPacientes(token, buscando ? termo : "");
    const mostrarLista = aberta && buscando;

    // Fecha a lista ao clicar fora.
    useEffect(() => {
        function fora(e) {
            if (caixaRef.current && !caixaRef.current.contains(e.target)) setAberta(false);
        }
        document.addEventListener("mousedown", fora);
        return () => document.removeEventListener("mousedown", fora);
    }, []);

    // Mantém o item destacado visível ao navegar com as setas.
    useEffect(() => {
        listaRef.current?.children[ativo]?.scrollIntoView({ block: "nearest" });
    }, [ativo]);

    function escolher(p) {
        setSelecionado(p);
        setTermo(p.nome);
        setAberta(false);
    }

    function limpar() {
        setSelecionado(null);
        setTermo("");
        setAtivo(0);
        inputRef.current?.focus();
    }

    function acessarFicha() {
        if (!selecionado) {
            inputRef.current?.focus();
            setAberta(true);
            return;
        }
        navigate(rota(`patient/view?id=${selecionado.id}`));
    }

    function teclado(e) {
        if (e.key === "Escape") { setAberta(false); return; }
        if (e.key === "Enter") {
            e.preventDefault();
            if (selecionado) acessarFicha();
            else if (mostrarLista && resultados[ativo]) escolher(resultados[ativo]);
            return;
        }
        if (!resultados.length || selecionado) return;
        if (e.key === "ArrowDown") { e.preventDefault(); setAberta(true); setAtivo(i => (i + 1) % resultados.length); }
        if (e.key === "ArrowUp") { e.preventDefault(); setAtivo(i => (i - 1 + resultados.length) % resultados.length); }
    }

    return (
        <div className="busca-rapida">
            <label htmlFor={`${idLista}-input`} className="busca-rapida-rotulo">Busca rápida de paciente</label>

            <div className="busca-rapida-linha">
                <div className="busca-rapida-caixa" ref={caixaRef}>
                    <div className={`busca-rapida-campo${selecionado ? " selecionado" : ""}`}>
                        {selecionado
                            ? <span className="busca-rapida-avatar pequeno">{iniciais(selecionado.nome)}</span>
                            : <Search size={18} strokeWidth={2} className="busca-rapida-icone" aria-hidden="true" />}
                        <input
                            id={`${idLista}-input`}
                            ref={inputRef}
                            type="text"
                            role="combobox"
                            aria-expanded={mostrarLista}
                            aria-controls={idLista}
                            aria-autocomplete="list"
                            autoComplete="off"
                            placeholder="Digite o nome, CPF ou telefone..."
                            value={termo}
                            readOnly={!!selecionado}
                            onChange={e => { setTermo(e.target.value); setAtivo(0); setAberta(true); }}
                            onFocus={() => setAberta(true)}
                            onKeyDown={teclado}
                        />
                        {selecionado && (
                            <span className="busca-rapida-detalhe">CPF {formatCPF(selecionado.cpf)}</span>
                        )}
                        {termo && (
                            <button type="button" className="busca-rapida-limpar" onClick={limpar}
                                aria-label="Limpar busca" title="Limpar busca">
                                <X size={16} strokeWidth={2} />
                            </button>
                        )}
                    </div>

                    {mostrarLista && (
                        <div className="busca-rapida-lista" role="presentation">
                            {resultados.length > 0 ? (
                                <ul id={idLista} role="listbox" ref={listaRef}>
                                    {resultados.map((p, i) => (
                                        <li key={p.id} role="option" aria-selected={i === ativo}
                                            className={i === ativo ? "ativo" : ""}
                                            onMouseEnter={() => setAtivo(i)}
                                            onMouseDown={e => e.preventDefault()}
                                            onClick={() => escolher(p)}>
                                            <span className="busca-rapida-avatar">{iniciais(p.nome)}</span>
                                            <span className="busca-rapida-texto">
                                                <strong>{p.nome}</strong>
                                                <small>
                                                    CPF {formatCPF(p.cpf)}
                                                    {p.telefone_whatsapp && <> · {formatarTelefone(p.telefone_whatsapp)}</>}
                                                </small>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="busca-rapida-vazio">
                                    <UserRound size={18} strokeWidth={2} /> Nenhum paciente encontrado.
                                </p>
                            )}
                        </div>
                    )}
                </div>

                <div className="busca-rapida-acoes">
                    {selecionado && onAgendar && (
                        <button type="button" className="busca-rapida-btn secundario" onClick={() => onAgendar(selecionado)}>
                            <CalendarPlus size={16} strokeWidth={2} /> Agendar
                        </button>
                    )}
                    <button type="button" className="busca-rapida-btn" onClick={acessarFicha}
                        disabled={!selecionado}
                        title={selecionado ? `Abrir a ficha de ${selecionado.nome}` : "Selecione um paciente na lista"}>
                        <FileText size={16} strokeWidth={2} /> Acessar ficha
                    </button>
                </div>
            </div>
        </div>
    );
}
