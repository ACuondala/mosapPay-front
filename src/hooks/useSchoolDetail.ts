import { useState, useEffect, useCallback } from "react";
import type { PaginatedResponse } from "@/integrations/api/client";
import { ecasApi, ECA_STATUS_LABELS, type TrackingStatus } from "@/integrations/api/ecas";
import { phaseOrder, type FarmerTracking, type SchoolVisit, type ProductionPhase } from "@/data/escolasData";

export interface TechnicianLog {
  farmerId: string;
  farmerName: string;
  parcel: string;
  phase: ProductionPhase;
  date: string;
  observations: string;
  techNote: string;
  hasIssue: boolean;
  issueType?: string;
  issueDescription?: string;
  issueSeverity?: string;
  photos: string[];
}

export interface SchoolDetail {
  id: string;
  name: string;
  province: string;
  provinceSlug: string;
  municipality: string;
  village: string;
  technician: string;
  technicianPhone: string;
  status: string;
  createdAt: string;
  totalFarmers: number;
  totalArea: string;
  activeCycles: number;
  farmers: FarmerTracking[];
  visits: SchoolVisit[];
  technicianLogs: TechnicianLog[];
}

const formatArea = (ha: number): string => {
  const rounded = Math.round(ha * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(2)} ha`;
};

/** Registos antigos guardam o problema em `notes` ("PROBLEMA: tipo | Severidade: x | descrição"). */
const parseIssue = (notes: string | null): { hasIssue: boolean; issueType?: string; issueDescription?: string; issueSeverity?: string; observations: string } => {
  if (!notes || !notes.startsWith("PROBLEMA:")) {
    return { hasIssue: false, observations: notes || "" };
  }
  const match = notes.match(/^PROBLEMA:\s*(.+?)\s*\|\s*Severidade:\s*(.+?)\s*\|\s*([\s\S]*)$/);
  if (match) {
    return { hasIssue: true, issueType: match[1], issueSeverity: match[2], issueDescription: match[3], observations: notes };
  }
  return { hasIssue: true, issueType: notes.replace(/^PROBLEMA:\s*/, ""), issueDescription: "", observations: notes };
};

const TRACKING_TO_STATUS: Record<TrackingStatus, FarmerTracking["status"]> = {
  no_prazo: "No Prazo",
  atrasado: "Atrasado",
  concluido: "Concluído",
  sem_producao: "No Prazo",
};

/** Todas as páginas de um endpoint paginado da ECA (100 de cada vez, até `maxPages`). */
async function allPages<T>(fetchPage: (page: number) => Promise<PaginatedResponse<T>>, maxPages = 50): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const res = await fetchPage(page);
    rows.push(...res.data);
    if (page >= res.meta.last_page) break;
  }
  return rows;
}

/**
 * Ficha de uma Escola de Campo: detalhe e totais (/ecas/{id}), agricultores
 * inscritos com a produção actual (/ecas/{id}/farmers) e registos de campo
 * (/ecas/{id}/logs). Os totais vêm calculados da API.
 */
export function useSchoolDetail(id: string | undefined) {
  const [school, setSchool] = useState<SchoolDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchSchool = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [detail, farmerRows, logRows] = await Promise.all([
        ecasApi.show(id),
        allPages((page) => ecasApi.farmers(id, { page, per_page: 100 })),
        allPages((page) => ecasApi.logs(id, { page, per_page: 100 }), 10),
      ]);
      const eca = detail.data;
      const stats = detail.stats;

      const farmers: FarmerTracking[] = farmerRows.map((f) => {
        const production = f.production;
        return {
          id: f.code,
          name: f.full_name,
          culture: production?.culture || "—",
          area: production?.area != null ? formatArea(Number(production.area)) : "—",
          currentPhase: (phaseOrder.includes(production?.current_phase as ProductionPhase)
            ? production!.current_phase
            : "Preparação") as ProductionPhase,
          startDate: production?.planted_date ? production.planted_date.slice(0, 10) : "—",
          expectedHarvest: production?.expected_harvest ? production.expected_harvest.slice(0, 10) : "—",
          status: TRACKING_TO_STATUS[f.tracking] ?? "No Prazo",
          visits: f.visits,
          lastVisit: production?.last_phase_date ? production.last_phase_date.slice(0, 10) : "—",
          notes: f.last_note || "",
          parcels: f.parcels.map((p) => ({
            label: p.code,
            area: formatArea(Number(p.area) || 0),
            lat: p.lat != null ? String(p.lat) : "",
            lon: p.lon != null ? String(p.lon) : "",
            culture: p.cultures.join(", "),
          })),
        };
      });

      const technicianLogs: TechnicianLog[] = logRows.map((log) => {
        const issue = parseIssue(log.notes);
        const hasIssue = !!log.issue_type || issue.hasIssue;
        return {
          farmerId: log.farmer?.code || "",
          farmerName: log.farmer?.full_name || "—",
          parcel: log.parcel_code || "—",
          phase: log.phase as ProductionPhase,
          date: log.phase_date ? log.phase_date.slice(0, 10) : "",
          observations: log.notes || "",
          techNote: log.tech_note || "",
          hasIssue,
          issueType: log.issue_type || issue.issueType,
          issueDescription: issue.issueDescription ?? (hasIssue ? log.notes || "" : undefined),
          issueSeverity: log.issue_severity || issue.issueSeverity,
          photos: [],
        };
      });
      technicianLogs.sort((a, b) => (b.date || "").localeCompare(a.date || ""));

      const visits: SchoolVisit[] = technicianLogs.map((log) => ({
        date: log.date,
        type: log.hasIssue ? "Problema" : log.phase,
        observations: log.observations,
        farmersPresent: 1,
      }));

      setSchool({
        id: eca.id,
        name: eca.name,
        province: eca.municipality?.province?.name || "",
        provinceSlug: eca.municipality?.province?.slug || "",
        municipality: eca.municipality?.name || "",
        village: eca.village || "",
        technician: eca.technician || "",
        technicianPhone: eca.technician_phone || "",
        status: ECA_STATUS_LABELS[eca.status] ?? eca.status,
        createdAt: eca.created_at ? eca.created_at.slice(0, 10) : "—",
        totalFarmers: stats.farmers.total,
        totalArea: formatArea(Number(stats.parcels.area) || 0),
        activeCycles: stats.active_cycles,
        farmers,
        visits,
        technicianLogs,
      });
    } catch {
      setSchool(null);
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    fetchSchool();
  }, [fetchSchool]);

  return { school, loading, refetch: fetchSchool };
}
