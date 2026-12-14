import { useState, useEffect, useRef } from "react";
import { EllipsisVertical } from "lucide-react";

/* Menu de ações de uma linha de tabela (botão de 3 pontos).
   Usado na Equipe e na Agenda. itens: [{ label, Icon, onClick, cor?, disabled? }].
   O menu usa position: fixed porque a tabela corta o que passa da borda
   (overflow: hidden). As coordenadas do botão vêm em pixels de tela, então
   são divididas pelo zoom global do app (--app-zoom) antes de posicionar.
   No celular o menu abre como gaveta presa ao rodapé da tela: não depende
   dessas coordenadas, que o Safari do iPhone calcula diferente com zoom. */
export default function MenuAcoes({ itens, rotulo }) {
    const [pos, setPos] = useState(null);
    const botaoRef = useRef(null);
    const menuRef = useRef(null);
    const fundoRef = useRef(null);
    const aberto = pos !== null;
    const gaveta = pos?.gaveta === true;

    function alternar() {
        if (aberto) { setPos(null); return; }
        if (window.matchMedia("(max-width: 768px)").matches) { setPos({ gaveta: true }); return; }
        const zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
        const r = botaoRef.current.getBoundingClientRect();
        const alturaMenu = itens.length * 40 + 12;
        const abreParaCima = (window.innerHeight - r.bottom) / zoom < alturaMenu + 8;
        setPos({
            right: (window.innerWidth - r.right) / zoom,
            ...(abreParaCima ? { bottom: (window.innerHeight - r.top) / zoom + 4 } : { top: r.bottom / zoom + 4 }),
        });
    }

    // Fecha ao clicar fora, apertar Esc, rolar ou redimensionar a tela.
    useEffect(() => {
        if (!aberto) return;
        const fechar = () => setPos(null);
        const aoClicar = (e) => {
            // O fundo escuro da gaveta fecha pelo próprio onClick (evita que o
            // toque "atravesse" e acione o que estiver embaixo).
            if (menuRef.current?.contains(e.target) || botaoRef.current?.contains(e.target) || e.target === fundoRef.current) return;
            fechar();
        };
        const aoTeclar = (e) => { if (e.key === "Escape") fechar(); };
        document.addEventListener("mousedown", aoClicar);
        document.addEventListener("keydown", aoTeclar);
        window.addEventListener("scroll", fechar, true);
        window.addEventListener("resize", fechar);
        return () => {
            document.removeEventListener("mousedown", aoClicar);
            document.removeEventListener("keydown", aoTeclar);
            window.removeEventListener("scroll", fechar, true);
            window.removeEventListener("resize", fechar);
        };
    }, [aberto]);

    return (
        <>
            <button
                ref={botaoRef}
                type="button"
                onClick={alternar}
                aria-label={rotulo}
                title={rotulo}
                aria-haspopup="menu"
                aria-expanded={aberto}
                style={{
                    width: "34px", height: "34px", padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center",
                    background: aberto ? "var(--PrimaryColorsBack)" : "transparent",
                    color: aberto ? "var(--PrimaryColorsTheme)" : "var(--TextColor75)",
                    border: "1px solid var(--LineColor)", borderRadius: "8px", cursor: "pointer",
                }}>
                <EllipsisVertical size={18} strokeWidth={2} />
            </button>
            {aberto && gaveta && (
                <div ref={fundoRef} className="acoes-backdrop" onClick={() => setPos(null)} />
            )}
            {aberto && (
                <div
                    ref={menuRef}
                    role="menu"
                    style={gaveta ? {
                        position: "fixed", left: 0, right: 0, bottom: 0, zIndex: "calc(var(--z-dropdown) + 1)", padding: "12px 12px 24px",
                        background: "var(--ThemeColor)", borderTop: "1px solid var(--LineColor)", borderRadius: "16px 16px 0 0",
                        boxShadow: "var(--shadow-md)", display: "flex", flexDirection: "column", gap: "4px",
                    } : {
                        position: "fixed", ...pos, zIndex: "var(--z-dropdown)", minWidth: "190px", padding: "6px",
                        background: "var(--ThemeColor)", border: "1px solid var(--LineColor)", borderRadius: "10px",
                        boxShadow: "var(--shadow-md)", display: "flex", flexDirection: "column",
                    }}>
                    {gaveta && (
                        <p style={{ margin: "4px 12px 8px", fontSize: "13px", fontWeight: 700, color: "var(--TextColor75)" }}>{rotulo}</p>
                    )}
                    {itens.map(({ label, cor, onClick, disabled, ...item }) => {
                        const Icon = item.Icon;
                        return (
                        <button
                            key={label}
                            type="button"
                            role="menuitem"
                            disabled={disabled}
                            onClick={() => { setPos(null); onClick(); }}
                            onMouseEnter={e => { e.currentTarget.style.background = "var(--BackColor)"; }}
                            onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}
                            style={{
                                display: "flex", alignItems: "center", gap: "10px", width: "100%", height: gaveta ? "48px" : "40px", padding: "0 12px",
                                background: "transparent", border: "none", borderRadius: "8px", textAlign: "left",
                                color: cor || "var(--TextColor)", fontSize: gaveta ? "15px" : "13px", fontWeight: 600, fontFamily: "inherit",
                                cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1,
                            }}>
                            <Icon size={16} strokeWidth={2} />
                            {label}
                        </button>
                        );
                    })}
                </div>
            )}
        </>
    );
}
