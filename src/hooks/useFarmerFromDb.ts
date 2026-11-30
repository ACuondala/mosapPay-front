import { useEffect, useState, useCallback } from "react";
import { farmersApi, type ApiFarmer } from "@/integrations/api/farmers";

/**
 * Formato antigo do registo (colunas em texto), ainda usado pela página de
 * perfil. Construído a partir do FarmerResource da API.
 */
export interface FarmerDbRecord {
  id: string;
  code: string;
  full_name: string;
  bi: string | null;
  birth_date: string | null;
  gender: string | null;
  phone: string | null;
  province: string | null;
  municipality: string | null;
  school: string | null;
  status: string;
  photo_frontal_url: string | null;
  photo_profile_left_url: string | null;
  photo_profile_right_url: string | null;
  biometric_thumb_right_url: string | null;
  biometric_index_right_url: string | null;
  biometric_thumb_left_url: string | null;
  biometric_index_left_url: string | null;
  valor_recebido: string | null;
  total_gasto: string | null;
  saldo_final: string | null;
  /** Número legado do PATEC (as composições ainda são lidas por ele). */
  patec: number | null;
  registered_by: string | null;
  created_at: string;
  updated_at: string;
}

const toDbRecord = (f: ApiFarmer): FarmerDbRecord => ({
  id: f.id,
  code: f.code,
  full_name: f.full_name,
  bi: f.bi,
  birth_date: f.birth_date,
  gender: f.gender,
  phone: f.phone,
  province: f.municipality?.province?.name ?? null,
  municipality: f.municipality?.name ?? null,
  school: f.eca?.name ?? null,
  status: f.is_removed ? "Removido" : f.status,
  photo_frontal_url: f.photos.frontal,
  photo_profile_left_url: f.photos.profile_left,
  photo_profile_right_url: f.photos.profile_right,
  biometric_thumb_right_url: f.biometrics.thumb_right,
  biometric_index_right_url: f.biometrics.index_right,
  biometric_thumb_left_url: f.biometrics.thumb_left,
  biometric_index_left_url: f.biometrics.index_left,
  valor_recebido: f.valor_recebido,
  total_gasto: f.total_gasto,
  saldo_final: f.saldo_final,
  patec: f.patec?.legacy_number ?? null,
  registered_by: f.registered_by?.id ?? null,
  created_at: f.created_at,
  updated_at: f.updated_at,
});

/**
 * Agricultor pelo código (ex.: "AGR-7K3M9QXH"), incluindo removidos. A API só
 * o devolve se o utilizador tiver acesso à sua província ou ECA.
 */
export function useFarmerFromDb(code: string | undefined) {
  const [apiFarmer, setApiFarmer] = useState<ApiFarmer | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchKey, setFetchKey] = useState(0);

  const refetch = useCallback(() => setFetchKey((k) => k + 1), []);

  useEffect(() => {
    if (!code) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    farmersApi.list({ code, removed: "with", per_page: 1 })
      .then((res) => { if (!cancelled) setApiFarmer(res.data[0] ?? null); })
      .catch(() => { if (!cancelled) setApiFarmer(null); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [code, fetchKey]);

  // As fotografias exigem o token: são lidas como blob e mostradas por object URL.
  const [photoUrls, setPhotoUrls] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    if (!apiFarmer) { setPhotoUrls(null); return; }

    let cancelled = false;
    const created: string[] = [];
    const sources: Record<string, string | null> = {
      frontal: apiFarmer.photos.frontal,
      perfilEsq: apiFarmer.photos.profile_left,
      perfilDir: apiFarmer.photos.profile_right,
    };

    Promise.all(
      Object.entries(sources).map(async ([key, url]) => {
        const blob = url ? await farmersApi.fetchMediaBlob(url).catch(() => null) : null;
        return [key, blob] as const;
      }),
    ).then((results) => {
      if (cancelled) return;
      const urls: Record<string, string> = {};
      for (const [key, blob] of results) {
        if (!blob) continue;
        urls[key] = URL.createObjectURL(blob);
        created.push(urls[key]);
      }
      setPhotoUrls(Object.keys(urls).length > 0 ? urls : null);
    });

    return () => {
      cancelled = true;
      created.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [apiFarmer]);

  const farmer = apiFarmer ? toDbRecord(apiFarmer) : null;

  const dbBiometrics = apiFarmer ? {
    polegarDir: !!apiFarmer.biometrics.thumb_right,
    indicadorDir: !!apiFarmer.biometrics.index_right,
    polegarEsq: !!apiFarmer.biometrics.thumb_left,
    indicadorEsq: !!apiFarmer.biometrics.index_left,
  } : null;

  const formatDate = (d: string | null) => {
    if (!d) return "";
    try {
      return new Date(d).toLocaleDateString("pt-AO", { day: "2-digit", month: "2-digit", year: "numeric" });
    } catch { return d; }
  };

  const farmerInfo = farmer ? {
    id: farmer.code,
    name: farmer.full_name,
    bi: farmer.bi || "",
    phone: farmer.phone || "",
    gender: farmer.gender === "M" ? "Masculino" : farmer.gender === "F" ? "Feminino" : farmer.gender || "",
    birthDate: formatDate(farmer.birth_date),
    province: farmer.province || "",
    municipality: farmer.municipality || "",
    school: farmer.school || "",
    status: farmer.status,
    registeredAt: formatDate(farmer.created_at),
    registeredByName: apiFarmer?.registered_by?.name ?? null,
    registeredByPhone: null as string | null,
    photos: photoUrls || undefined,
    biometrics: dbBiometrics,
  } : null;

  const dbPhotos = farmer ? {
    ...(farmer.photo_frontal_url && { frontal: farmer.photo_frontal_url }),
    ...(farmer.photo_profile_left_url && { perfilEsq: farmer.photo_profile_left_url }),
    ...(farmer.photo_profile_right_url && { perfilDir: farmer.photo_profile_right_url }),
  } : null;

  return { farmer, apiFarmer, loading, dbPhotos, dbBiometrics, farmerInfo, refetch };
}
