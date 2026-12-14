import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { apiMe } from "../services/api";
import { supabase } from "../services/supabaseClient";
import { AuthContext } from "./AuthContext";
import { instalarInterceptorSessao, sessaoRenovada, EVENTO_SESSAO_EXPIRADA } from "../services/sessao";

// Antes do primeiro fetch: um 401 em qualquer chamada leva de volta ao login.
instalarInterceptorSessao();

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [token, setToken] = useState(() => localStorage.getItem("token"));
    // Só há o que carregar se existir um token salvo para validar.
    const [loading, setLoading] = useState(() => Boolean(localStorage.getItem("token")));
    const navigate = useNavigate();

    /* Token vencido (401 em qualquer chamada): limpa a sessão e vai ao login. */
    useEffect(() => {
        function aoExpirar() {
            setToken(null);
            setUser(null);
            navigate("/login", { replace: true });
        }
        window.addEventListener(EVENTO_SESSAO_EXPIRADA, aoExpirar);
        return () => window.removeEventListener(EVENTO_SESSAO_EXPIRADA, aoExpirar);
    }, [navigate]);

    /* Verifica se o token salvo ainda é válido ao carregar */
    useEffect(() => {
        if (!token) return;
        apiMe(token)
            .then((data) => setUser(data))
            .catch(() => {
                localStorage.removeItem("token");
                setToken(null);
            })
            .finally(() => setLoading(false));
    }, []);

    function login(tokenValue, userData) {
        sessaoRenovada();
        localStorage.setItem("token", tokenValue);
        setToken(tokenValue);
        setUser(userData);
    }

    /* Re-busca o perfil do backend (ex.: após trocar a clínica ativa, para que
       clinica_id e demais dados do usuário fiquem atualizados no app). */
    async function refreshUser() {
        if (!token) return null;
        const data = await apiMe(token);
        setUser(data);
        return data;
    }

    async function logout() {
        localStorage.removeItem("token");
        setToken(null);
        setUser(null);
        try {
            await supabase?.auth.signOut();
        } catch (e) {
            console.error(e);
        }
        window.location.href = "/login";
    }

    return (
        <AuthContext.Provider value={{ user, token, login, logout, loading, refreshUser }}>
            {children}
        </AuthContext.Provider>
    );
}
