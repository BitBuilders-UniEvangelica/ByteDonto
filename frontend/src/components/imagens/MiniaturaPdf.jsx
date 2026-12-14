import { useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";

/* Carrega o pdf.js só quando a primeira miniatura de PDF aparece na tela
   (a biblioteca é grande e a maioria das páginas não precisa dela). */
let pdfjsPromise = null;
function carregarPdfjs() {
    if (!pdfjsPromise) {
        pdfjsPromise = Promise.all([
            import("pdfjs-dist"),
            import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
        ]).then(([pdfjs, worker]) => {
            pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
            return pdfjs;
        }).catch(err => {
            pdfjsPromise = null; // permite tentar de novo na próxima miniatura
            throw err;
        });
    }
    return pdfjsPromise;
}

/* Desenha a primeira página do PDF ocupando a largura da caixa.
   Se algo falhar (rede, PDF corrompido, link expirado) mostra o ícone de arquivo. */
export default function MiniaturaPdf({ url, titulo }) {
    const canvasRef = useRef(null);
    const [estado, setEstado] = useState("carregando"); // carregando | pronto | falhou

    useEffect(() => {
        let cancelado = false;
        let tarefa = null;
        let documento = null;

        (async () => {
            try {
                const pdfjs = await carregarPdfjs();
                tarefa = pdfjs.getDocument({ url, isEvalSupported: false });
                documento = await tarefa.promise;
                const pagina = await documento.getPage(1);
                if (cancelado || !canvasRef.current) return;

                const canvas = canvasRef.current;
                const larguraAlvo = (canvas.parentElement?.clientWidth || 200) * (window.devicePixelRatio || 1);
                const base = pagina.getViewport({ scale: 1 });
                const viewport = pagina.getViewport({ scale: larguraAlvo / base.width });
                canvas.width = Math.floor(viewport.width);
                canvas.height = Math.floor(viewport.height);
                await pagina.render({ canvas, canvasContext: canvas.getContext("2d"), viewport }).promise;
                if (!cancelado) setEstado("pronto");
            } catch {
                if (!cancelado) setEstado("falhou");
            }
        })();

        return () => {
            cancelado = true;
            // No pdfjs-dist 6 quem libera o documento é a tarefa de carregamento
            // (o documento não tem mais destroy()). Uma falha aqui não pode
            // derrubar a tela: ela roda quando a aba é trocada.
            try {
                const liberar = tarefa?.destroy?.() ?? documento?.destroy?.();
                liberar?.catch?.(() => {});
            } catch { /* nada a liberar */ }
        };
    }, [url]);

    if (estado === "falhou") return <FileText size={40} strokeWidth={1.5} aria-label={titulo} />;

    return (
        <canvas
            ref={canvasRef}
            role="img"
            aria-label={titulo}
            style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "top",
                display: "block",
                visibility: estado === "pronto" ? "visible" : "hidden",
            }}
        />
    );
}
