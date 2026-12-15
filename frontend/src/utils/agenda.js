import { hojeLocal } from "./formatters";

/* Regras de exibição da agenda, compartilhadas pelo painel da recepção/dono e
   pelo painel do especialista. */

/* Agendado que não fez check-in: passou 30 min do horário -> "Atrasado";
   passou 12 h -> "Faltou". O Atrasado é só exibição (calculado a cada
   meio minuto); a falta o servidor grava de verdade ao listar a agenda, e a
   tela já mostra "Faltou" enquanto a próxima recarga não chega. */
const MINUTOS_ATRASO = 30;
const HORAS_FALTA = 12;

export function statusExibido(c, agoraMs) {
    const status = c.status || "Agendado";
    if (status !== "Agendado" || !c.data_agendada) return status;
    // data_agendada vem sem fuso (horário de parede): new Date() lê como local.
    const passou = agoraMs - new Date(c.data_agendada).getTime();
    if (passou > HORAS_FALTA * 60 * 60 * 1000) return "Faltou";
    if (passou > MINUTOS_ATRASO * 60 * 1000) return "Atrasado";
    return status;
}

export const NA_SALA = new Set(["Aguardando", "Em Atendimento"]);

/* Em telas de celular (mesmo limite que esconde a barra lateral) os quadros
   lado a lado passam a ser exibidos um por vez, por um seletor de abas. */
export const MEDIA_CELULAR = "(max-width: 768px)";

/* "Hoje" pelo calendário local (o UTC já vira o dia seguinte às 21h no Brasil). */
export const hojeISO = hojeLocal;
/* O servidor devolve só as consultas do dia pedido. */
export const filtroDia = (dia) => ({ data_inicio: dia, data_fim: dia });

/* Soma (ou subtrai) dias a uma data AAAA-MM-DD, pelo calendário local. */
export function somarDias(dia, n) {
    const [a, m, d] = dia.split("-").map(Number);
    const dt = new Date(a, m - 1, d + n);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

/* "Hoje", "Amanhã", "Ontem" ou "sexta-feira, 18/12/2026". */
export function rotuloDia(dia) {
    const hoje = hojeISO();
    if (dia === hoje) return "Hoje";
    if (dia === somarDias(hoje, 1)) return "Amanhã";
    if (dia === somarDias(hoje, -1)) return "Ontem";
    const [a, m, d] = dia.split("-").map(Number);
    const semana = new Date(a, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long" });
    return `${semana}, ${dia.split("-").reverse().join("/")}`;
}

/* Lista do dia, em ordem de horário. */
export const ordenarPorHorario = (lista, dia) => lista
    .filter(c => c.data_agendada?.startsWith(dia))
    .sort((a, b) => (a.data_agendada || "").localeCompare(b.data_agendada || ""));
