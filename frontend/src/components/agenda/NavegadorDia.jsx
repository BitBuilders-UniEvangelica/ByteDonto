import { ChevronLeft, ChevronRight } from "lucide-react";
import { dataValida } from "../../utils/formatters";
import { hojeISO, somarDias } from "../../utils/agenda";

const estiloBotaoDia = {
    width: '32px', height: '32px', padding: 0, minHeight: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    background: 'var(--ThemeColor)', color: 'var(--TextColor75)', border: '1px solid var(--LineColor)', borderRadius: '8px', cursor: 'pointer', fontFamily: 'inherit',
};

/* Calendário da agenda: dia anterior | data | próximo dia | "Hoje". */
export default function NavegadorDia({ dia, onMudar }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <button type="button" onClick={() => onMudar(somarDias(dia, -1))}
                aria-label="Dia anterior" title="Dia anterior" style={estiloBotaoDia}>
                <ChevronLeft size={16} strokeWidth={2} />
            </button>
            <input type="date" aria-label="Dia da agenda" value={dia}
                onChange={e => { if (dataValida(e.target.value)) onMudar(e.target.value); }}
                style={{ padding: '6px 10px', border: '1px solid var(--LineColor)', borderRadius: '8px', fontSize: '13px', fontFamily: 'inherit', color: 'var(--TextColor)', background: 'var(--ThemeColor)' }} />
            <button type="button" onClick={() => onMudar(somarDias(dia, 1))}
                aria-label="Próximo dia" title="Próximo dia" style={estiloBotaoDia}>
                <ChevronRight size={16} strokeWidth={2} />
            </button>
            {dia !== hojeISO() && (
                <button type="button" onClick={() => onMudar(hojeISO())}
                    style={{ ...estiloBotaoDia, width: 'auto', padding: '0 12px', fontSize: '13px', fontWeight: 700, color: 'var(--PrimaryColorsTheme)' }}>
                    Hoje
                </button>
            )}
        </div>
    );
}
