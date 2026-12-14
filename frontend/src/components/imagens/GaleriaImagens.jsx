import { useState, useEffect } from "react";
import { apiGetImagens, apiUploadImagem, apiDeletarImagem } from "../../services/api";
import { ImagePlus, FileText, X, Image as ImageIcon } from "lucide-react";
import { useFeedback } from "../../hooks/useFeedback";
import { BlocoCarregando, Banner } from "../feedback/Feedback";
import MiniaturaPdf from "./MiniaturaPdf";

/* Galeria de arquivos do paciente. É a mesma na ficha (/patient/view, aba
   "Arquivos & Imagens") e no prontuário (/patient/record, aba "Imagens e Raio-X"). */

const EXT_IMAGEM = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;
const EXT_PDF = /\.pdf$/i;

function tipoDoArquivo(img) {
    // Confere o nome e o caminho sem a query string do link assinado.
    const alvos = [img.nome, img.storage_path, (img.url || "").split("?")[0]].filter(Boolean);
    if (alvos.some(a => EXT_IMAGEM.test(a))) return "imagem";
    if (alvos.some(a => EXT_PDF.test(a))) return "pdf";
    return "outro";
}

function formatarData(valor) {
    if (!valor) return "";
    const d = new Date(valor);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR");
}

function Previa({ img }) {
    const [falhou, setFalhou] = useState(false);
    const tipo = tipoDoArquivo(img);
    const nome = img.nome || "Arquivo";

    if (!img.url || falhou || tipo === "outro") return <FileText size={40} strokeWidth={1.5} aria-label={nome} />;
    if (tipo === "pdf") return <MiniaturaPdf url={img.url} titulo={nome} />;
    return (
        <img
            src={img.url}
            alt={nome}
            onError={() => setFalhou(true)}
            style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top", display: "block" }}
        />
    );
}

function CardArquivo({ img, onRemover }) {
    const nome = img.nome || "Arquivo";
    const caixa = (
        <div style={{
            width: "100%", height: "120px", background: "var(--BackColor)", borderRadius: "8px",
            marginBottom: "1rem", display: "flex", alignItems: "center", justifyContent: "center",
            color: "var(--TextColor75)", overflow: "hidden",
        }}>
            <Previa img={img} />
        </div>
    );

    return (
        <div style={{ border: "1px solid var(--LineColor)", borderRadius: "12px", padding: "1rem", textAlign: "center", background: "var(--ThemeColor)", boxShadow: "var(--shadow-sm)", display: "flex", flexDirection: "column" }}>
            {img.url ? (
                <a href={img.url} target="_blank" rel="noopener noreferrer" title={`Abrir ${nome}`} style={{ textDecoration: "none" }}>
                    {caixa}
                </a>
            ) : caixa}
            <p style={{ fontWeight: 700, margin: "0 0 4px 0", fontSize: "14px", wordBreak: "break-word", color: "var(--TextColor)" }}>{nome}</p>
            <p style={{ color: "var(--TextColor75)", margin: "0 0 8px 0", fontSize: "12px" }}>{formatarData(img.created_at)}</p>
            <button
                type="button"
                onClick={() => onRemover(img)}
                style={{ marginTop: "auto", alignSelf: "center", background: "var(--DangerBack)", color: "var(--DangerText)", border: "1px solid var(--DangerText)", borderRadius: "8px", padding: "4px 12px", fontSize: "12px", fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "4px" }}
            >
                <X size={13} strokeWidth={2.5} /> Remover
            </button>
        </div>
    );
}

export default function GaleriaImagens({ pacienteId, token }) {
    const [imagens, setImagens] = useState([]);
    const [loading, setLoading] = useState(true);
    const [erroCarregar, setErroCarregar] = useState(false);
    const [tentativa, setTentativa] = useState(0);
    const [uploading, setUploading] = useState(false);
    const { toast, confirmar } = useFeedback();

    useEffect(() => {
        if (!pacienteId) { setLoading(false); return; }
        setLoading(true);
        setErroCarregar(false);
        apiGetImagens(token, pacienteId)
            .then(data => setImagens(Array.isArray(data) ? data : []))
            .catch(() => { setImagens([]); setErroCarregar(true); })
            .finally(() => setLoading(false));
    }, [pacienteId, token, tentativa]);

    async function handleUpload(e) {
        const input = e.target;
        const file = input.files?.[0];
        input.value = "";
        if (!file) return;
        setUploading(true);
        try {
            await apiUploadImagem(token, pacienteId, file);
            // Recarrega a lista: a resposta do upload nem sempre traz a data de criação.
            setTentativa(t => t + 1);
            toast({ tipo: "sucesso", titulo: "Arquivo adicionado", mensagem: file.name });
        } catch (err) {
            toast({ tipo: "erro", titulo: "Não foi possível enviar o arquivo", mensagem: err.message });
        } finally {
            setUploading(false);
        }
    }

    async function handleRemover(img) {
        const ok = await confirmar({
            titulo: "Remover arquivo?",
            mensagem: `"${img.nome || "Arquivo"}" será removido do prontuário do paciente. Esta ação não pode ser desfeita.`,
        });
        if (!ok) return;
        try {
            await apiDeletarImagem(token, img.id);
            setImagens(p => p.filter(i => i.id !== img.id));
            toast({ tipo: "sucesso", titulo: "Arquivo removido" });
        } catch (err) {
            toast({ tipo: "erro", titulo: "Não foi possível remover o arquivo", mensagem: err.message });
        }
    }

    return (
        <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap", marginBottom: "1.5rem" }}>
                <div>
                    <h3 style={{ margin: "0 0 4px 0", color: "var(--PrimaryColorsTheme)" }}>Imagens e Raio-X</h3>
                    <p style={{ margin: 0, fontSize: "13px", color: "var(--TextColor75)" }}>Radiografias, fotos clínicas e documentações do paciente.</p>
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 20px", background: "var(--PrimaryColorsTheme)", color: "white", borderRadius: "var(--radius-md)", fontWeight: 700, fontSize: "14px", cursor: uploading ? "wait" : "pointer", opacity: uploading ? 0.7 : 1 }}>
                    <ImagePlus size={18} strokeWidth={2.5} /> {uploading ? "Enviando..." : "Adicionar Imagem"}
                    <input type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,.pdf" onChange={handleUpload} style={{ display: "none" }} disabled={uploading} />
                </label>
            </div>

            {erroCarregar && (
                <Banner
                    texto="Não foi possível carregar os arquivos do paciente. Verifique sua conexão."
                    onTentarNovamente={() => setTentativa(t => t + 1)}
                />
            )}

            {loading ? <BlocoCarregando texto="Carregando arquivos..." /> :
             imagens.length === 0 ? (
                !erroCarregar && (
                    <div style={{ border: "1px dashed var(--LineColor)", borderRadius: "var(--radius-lg)", padding: "3rem", textAlign: "center", color: "var(--TextColor75)" }}>
                        <ImageIcon size={40} strokeWidth={1.5} style={{ margin: "0 auto 12px", display: "block", color: "var(--TextColor75)" }} />
                        <p style={{ fontSize: "16px", fontWeight: 600, margin: "0 0 8px 0" }}>Nenhum arquivo adicionado</p>
                        <p style={{ fontSize: "14px", margin: 0 }}>Adicione radiografias, fotos intraorais ou documentos (PDF).</p>
                    </div>
                )
             ) : (
                <div className="pv-grid-imagens">
                    {imagens.map(img => <CardArquivo key={img.id} img={img} onRemover={handleRemover} />)}
                </div>
             )}
        </div>
    );
}
