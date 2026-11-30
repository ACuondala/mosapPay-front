import { useState, useEffect } from "react";
import { api } from "@/integrations/api/client";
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

    // Formato antigo: caminho no storage, trocado por um URL assinado.
    let path = storedValue;
    const marker = "/object/public/farmer-media/";
    const idx = storedValue.indexOf(marker);
    if (idx !== -1) path = storedValue.substring(idx + marker.length);

    api.get<{ signedUrl: string | null }>("/media/signed-url", { path })
      .then(({ signedUrl }) => { if (!cancelled && signedUrl) setUrl(signedUrl); })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [storedValue]);

  return url;
}
