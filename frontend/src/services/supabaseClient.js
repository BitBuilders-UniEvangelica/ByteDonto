import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/* O cliente do Supabase só serve para o login com Google. Sem as variáveis
   (ex.: modo local, sem frontend/.env) createClient() lançava erro ao carregar
   o módulo e o app inteiro ficava em branco. Agora fica null e quem usa checa. */
export const supabase = supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;
