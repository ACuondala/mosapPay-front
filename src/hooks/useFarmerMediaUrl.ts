import { useState, useEffect } from "react";
import { farmersApi } from "@/integrations/api/farmers";

/** Endereços da nova API: /api/v1/farmers/{id}/media/{slot}, lidos com o token. */
const isApiMediaUrl = (value: string) => /\/api\/v1\/farmers\/[^/]+\/media\/[a-z_]+/.test(value);

export function useFarmerMediaUrl(storedValue: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!storedValue) { setUrl(null); return; }

    let cancelled = false;

    if (isApiMediaUrl(storedValue)) {
      let objectUrl: string | null = null;
      farmersApi.fetchMediaBlob(storedValue)
        .then((blob) => {
          if (cancelled || !blob) return;
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        })
        .catch(() => {});

      return () => {
        cancelled = true;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }

    // Só os endereços da API têm ficheiro (FarmerResource.photos/biometrics):
    // qualquer outro valor (ex.: caminho antigo do Supabase) fica sem imagem.
    setUrl(null);
  }, [storedValue]);

  return url;
}
