import "../../styles/Metricas.css";

/* Cards de números do topo das telas (Clínica, Estoque, Financeiro, ficha do
   paciente). Um padrão só em todo o app:
   - desktop: ícone, valor grande e rótulo embaixo, todos na mesma linha;
   - celular: compactos e sem o ícone; até 3 cards numa linha, 4 ou mais em
     2 colunas (cards marcados como "opcional" somem no celular).

   itens: [{
     chave, rotulo, Icon,
     valor,              // texto/número já formatado (null/undefined → "—")
     rotuloCurto?,       // rótulo no celular
     valorCurto?,        // valor no celular (ex.: "R$ 12,3 mil")
     tom?,               // "sucesso" | "alerta" | "perigo" → pinta ícone e valor
     opcional?,          // esconde no celular e em telas médias
   }] */
export default function CardsMetricas({ itens, carregando = false }) {
    return (
        <div className="metricas" data-qtd={itens.length} style={{ "--colunas": itens.length }}>
            {itens.map(m => {
                const Icon = m.Icon;
                const vazio = carregando || m.valor === undefined || m.valor === null;
                const valor = vazio ? "—" : m.valor;
                const curto = vazio ? "—" : (m.valorCurto ?? m.valor);
                return (
                    <div key={m.chave || m.rotulo}
                        className={`metrica${m.tom ? ` ${m.tom}` : ""}${m.opcional ? " opcional" : ""}${carregando ? " carregando" : ""}`}>
                        {Icon && <span className="metrica-icone" aria-hidden="true"><Icon size={20} strokeWidth={2} /></span>}
                        <p className="metrica-valor" title={vazio ? undefined : String(valor)}>
                            <span className="metrica-longo">{valor}</span>
                            <span className="metrica-curto">{curto}</span>
                        </p>
                        <p className="metrica-rotulo">
                            <span className="metrica-longo">{m.rotulo}</span>
                            <span className="metrica-curto">{m.rotuloCurto || m.rotulo}</span>
                        </p>
                    </div>
                );
            })}
        </div>
    );
}
