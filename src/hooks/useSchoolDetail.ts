import { useState, useEffect, useCallback } from "react";
import { api, fetchAllApiPages } from "@/integrations/api/client";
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

/**
 * Regista PROBLEMA em `notes` com um formato próprio (ver EscolaDetalhe.tsx
 * submitIssueReport) porque farmer_production_phas não tem colunas dedicadas
 * para tipo/severidade/descrição de um problema — mantemos tudo num único
 * registo de fase em vez de criar uma tabela só para isto.
 */
const parseArea = (value: unknown): number => {
  if (value === null || value === undefined || value === "") return 0;
  const match = String(value).replace(",", ".").match(/[\d.]+/);
  return match ? parseFloat(match[0]) : 0;
};

const formatArea = (ha: number): string => {
  const rounded = Math.round(ha * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(2)} ha`;
};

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

export function useSchoolDetail(id: string | undefined) {
  const [school, setSchool] = useState<SchoolDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchSchool = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    let dbSchool: any;
    try {
      const res = await api.get<{ data: any }>(`/school/${id}`);
      dbSchool = res.data;
    } catch {
      setSchool(null);
      setLoading(false);
      return;
    }

    if (!dbSchool) {
      setSchool(null);
      setLoading(false);
      return;
    }

    const [provRes, munRes] = await Promise.all([
      dbSchool.province_id
        ? api.get<{ data: any }>(`/province/${dbSchool.province_id}`).catch(() => null)
        : Promise.resolve(null),
      dbSchool.municipality_id
        ? api.get<{ data: any }>(`/municipality/${dbSchool.municipality_id}`).catch(() => null)
        : Promise.resolve(null),
    ]);

    const provinceName = provRes?.data?.name || "";
    const municipalityName = munRes?.data?.name || "";

    // Carregar agricultores reais que pertencem a esta escola.
    // O campo farmers.school guarda o nome da escola — comparar normalizado.
    // É essencial filtrar também por município, pois o mesmo nome de escola
    // pode existir em municípios diferentes (ex.: "1 De Maio" em Cubal e Balombo).
    const schoolNameNorm = (dbSchool.name || "").trim().toLowerCase();
    const provinceNameNorm = provinceName.trim().toLowerCase();
    const municipalityNameNorm = municipalityName.trim().toLowerCase();

    let farmers: FarmerTracking[] = [];
    let technicianLogs: TechnicianLog[] = [];
    let totalAreaHa = 0;
    let hasParcels = false;

    if (schoolNameNorm) {
      const farmerRows = await fetchAllApiPages<any>("/farmer", {
        _or: `school.ilike.%${dbSchool.name}%`,
        status_neq: "Removido",
        order_by: "full_name",
        order_dir: "asc",
      }).catch(() => []);

      const matchedFarmers = (farmerRows || []).filter((f: any) => {
        const fSchool = (f.school || "").trim().toLowerCase();
        const fProv = (f.province || "").trim().toLowerCase();
        const fMun = (f.municipality || "").trim().toLowerCase();
        if (fSchool !== schoolNameNorm) return false;
        if (provinceNameNorm && fProv !== provinceNameNorm) return false;
        if (municipalityNameNorm && fMun !== municipalityNameNorm) return false;
        return true;
      });

      const codes = matchedFarmers.map((f: any) => f.code);
      const parcelsByFarmer: Record<string, any[]> = {};
      const productionByFarmer: Record<string, any[]> = {};
      const phasesByProduction: Record<string, any[]> = {};

      if (codes.length > 0) {
        const codesCsv = codes.join(",");
        const [parcelRows, productionRows] = await Promise.all([
          fetchAllApiPages<any>("/farmer-parcel", { farmer_code_in: codesCsv }).catch(() => []),
          fetchAllApiPages<any>("/farmer-production", { farmer_code_in: codesCsv }).catch(() => []),
        ]);

        hasParcels = parcelRows.length > 0;
        for (const p of parcelRows) {
          (parcelsByFarmer[p.farmer_code] ||= []).push(p);
          totalAreaHa += parseArea(p.area);
        }
        for (const pr of productionRows) (productionByFarmer[pr.farmer_code] ||= []).push(pr);

        const productionIds = productionRows.map((p: any) => p.id);
        if (productionIds.length > 0) {
          const phaseRows = await fetchAllApiPages<any>("/farmer-production-phas", {
            production_id_in: productionIds.join(","),
          }).catch(() => []);
          for (const ph of phaseRows) (phasesByProduction[ph.production_id] ||= []).push(ph);
        }
      }

      const today = new Date().toISOString().slice(0, 10);

      farmers = matchedFarmers.map((f: any) => {
        const parcels = (parcelsByFarmer[f.code] || []).map((p: any) => ({
          label: p.parcel_code,
          area: p.area,
          lat: p.lat || "",
          lon: p.lon || "",
          culture: p.culture,
        }));

        const productions = productionByFarmer[f.code] || [];
        let current: any = null;
        for (const pr of productions) {
          const idx = phaseOrder.indexOf(pr.current_phase);
          const curIdx = current ? phaseOrder.indexOf(current.current_phase) : -1;
          if (!current || idx > curIdx) current = pr;
        }

        let visitCount = 0;
        let lastVisit = "";
        for (const pr of productions) {
          const phs = phasesByProduction[pr.id] || [];
          visitCount += phs.length;
          for (const ph of phs) {
            const phDate = ph.phase_date ? String(ph.phase_date).slice(0, 10) : "";
            if (phDate && phDate > lastVisit) lastVisit = phDate;
            const issue = parseIssue(ph.notes);
            technicianLogs.push({
              farmerId: f.code,
              farmerName: f.full_name,
              parcel: pr.parcel_code || "—",
              phase: ph.phase,
              date: phDate,
              observations: issue.observations,
              techNote: ph.tech_note || "",
              hasIssue: issue.hasIssue,
              issueType: issue.issueType,
              issueDescription: issue.issueDescription,
              issueSeverity: issue.issueSeverity,
              photos: ph.photos || [],
            });
          }
        }

        const currentPhase: ProductionPhase = phaseOrder.includes(current?.current_phase) ? current.current_phase : "Preparação";
        let status: "No Prazo" | "Atrasado" | "Concluído" = "No Prazo";
        if (currentPhase === "Pós-Colheita") status = "Concluído";
        else if (current?.expected_harvest && String(current.expected_harvest).slice(0, 10) < today) status = "Atrasado";

        return {
          id: f.code,
          name: f.full_name,
          culture: current?.culture || "—",
          area: current?.area || "—",
          currentPhase,
          startDate: current?.planted_date ? String(current.planted_date).slice(0, 10) : "—",
          expectedHarvest: current?.expected_harvest ? String(current.expected_harvest).slice(0, 10) : "—",
          status,
          visits: visitCount,
          lastVisit: lastVisit || "—",
          notes: "",
          parcels,
        };
      });

      technicianLogs.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    }

    const visits: SchoolVisit[] = technicianLogs.map((log) => ({
      date: log.date,
      type: log.hasIssue ? "Problema" : log.phase,
      observations: log.observations,
      farmersPresent: 1,
    }));

    setSchool({
      id: dbSchool.id,
      name: dbSchool.name,
      province: provinceName,
      provinceSlug: provRes?.data?.slug || "",
      municipality: municipalityName,
      village: dbSchool.village || "",
      technician: dbSchool.technician || "",
      technicianPhone: dbSchool.technician_phone || "",
      status: dbSchool.status,
      createdAt: dbSchool.created_at ? new Date(dbSchool.created_at).toISOString().split("T")[0] : "—",
      totalFarmers: farmers.length || Number(dbSchool.total_farmers) || 0,
      // Área Total = soma real das parcelas dos produtores da escola, não o
      // campo estático schools.total_area (que fica desactualizado assim que
      // uma parcela é criada, editada ou removida).
      totalArea: hasParcels ? formatArea(totalAreaHa) : (dbSchool.total_area || "0 ha"),
      activeCycles: Number(dbSchool.active_cycles) || 0,
      farmers,
      visits,
      technicianLogs,
    });

    setLoading(false);
  }, [id]);

  useEffect(() => {
    fetchSchool();
  }, [fetchSchool]);

  return { school, loading, refetch: fetchSchool };
}
