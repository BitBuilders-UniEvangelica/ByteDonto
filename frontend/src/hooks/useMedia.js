import { useEffect, useState } from "react";

/* true enquanto a tela casa com a media query (ex.: "(max-width: 768px)"). */
export function useMedia(query) {
    const [casa, setCasa] = useState(() => window.matchMedia(query).matches);
    useEffect(() => {
        const media = window.matchMedia(query);
        const aoMudar = (e) => setCasa(e.matches);
        media.addEventListener("change", aoMudar);
        return () => media.removeEventListener("change", aoMudar);
    }, [query]);
    return casa;
}
