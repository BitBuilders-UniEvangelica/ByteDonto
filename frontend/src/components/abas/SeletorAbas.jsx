/* Seletor de abas "pílula" usado quando falta espaço para mostrar vários
   quadros lado a lado (Agenda | Espera no dashboard; Itens | Mais consumidos |
   Alertas no estoque). abas: [{ id, label, Icon, total? }]. */
export default function SeletorAbas({ abas, ativa, onMudar, rotulo }) {
    return (
        <div role="tablist" aria-label={rotulo}
            style={{ display: 'inline-flex', alignSelf: 'flex-start', flexWrap: 'wrap', gap: '4px', padding: '4px', background: 'var(--ThemeColor)', border: '1px solid var(--LineColor)', borderRadius: '12px', boxShadow: 'var(--shadow-sm)', maxWidth: '100%', boxSizing: 'border-box' }}>
            {abas.map(aba => {
                const selecionada = ativa === aba.id;
                const AbaIcon = aba.Icon;
                return (
                    <button key={aba.id} type="button" role="tab" aria-selected={selecionada}
                        onClick={() => onMudar(aba.id)}
                        style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', border: 'none', borderRadius: '9px', fontFamily: 'inherit', fontSize: '14px', fontWeight: 700, cursor: 'pointer', background: selecionada ? 'var(--PrimaryColorsTheme)' : 'transparent', color: selecionada ? 'white' : 'var(--TextColor75)', transition: 'background-color var(--transition-fast), color var(--transition-fast)' }}>
                        {AbaIcon && <AbaIcon size={16} strokeWidth={2} />}
                        {aba.label}
                        {aba.total !== undefined && (
                            <span style={{ background: selecionada ? 'rgba(255,255,255,0.2)' : 'var(--PrimaryColorsBack)', color: selecionada ? 'white' : 'var(--PrimaryColorsTheme)', padding: '0 8px', borderRadius: '999px', fontSize: '12px' }}>{aba.total}</span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}
