/* Tokens de cor por status da consulta */
const STATUS_TOKENS = {
    "Agendado": { back: "var(--WarningBack)", text: "var(--WarningText)" },
    "Atrasado": { back: "#FFEDD5", text: "#C2410C" },
    "Aguardando": { back: "var(--PrimaryColorsBack)", text: "var(--PrimaryColorsTheme)" },
    "Em Atendimento": { back: "var(--PrimaryColorsTheme)", text: "#FFFFFF" },
    "Finalizado": { back: "var(--SuccessBack)", text: "var(--SuccessText)" },
    "Cancelado": { back: "var(--DangerBack)", text: "var(--DangerText)" },
    "Faltou": { back: "var(--BackColor)", text: "var(--TextColor75)" },
};
/* Na agenda o atendimento encerrado aparece como "Concluído". */
const ROTULO_STATUS = { "Finalizado": "Concluído" };

export default function StatusPill({ status }) {
    const tk = STATUS_TOKENS[status] || { back: "var(--BackColor)", text: "var(--TextColor75)" };
    return (
        <span style={{ background: tk.back, color: tk.text, padding: '3px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>
            {ROTULO_STATUS[status] || status || "—"}
        </span>
    );
}
