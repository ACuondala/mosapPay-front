import { api } from "./client";

/**
 * Configurações gerais (/api/v1/settings). As definições (grupo, tipo, opções,
 * limites, defeito) e a validação são da API: o front só desenha o formulário.
 */

export type SettingValue = string | number | boolean | string[] | null;

export interface ApiSetting {
  key: string;
  group: string;
  group_label: string;
  label: string;
  description: string | null;
  type: "string" | "email" | "phone" | "boolean" | "integer" | "select" | "multiselect";
  value: SettingValue;
  default: SettingValue;
  options: { value: string | number; label: string }[] | null;
  min: number | null;
  max: number | null;
  unit: string | null;
  required: boolean;
  updated_at: string | null;
}

export interface SettingsOverview {
  active_users: number;
  roles: number;
  provinces: number;
}

interface DataEnvelope<T> {
  data: T;
}

export const settingsApi = {
  async list(): Promise<ApiSetting[]> {
    return (await api.get<DataEnvelope<ApiSetting[]>>("/settings")).data;
  },

  /** Envia só as configurações alteradas; devolve todas já atualizadas. */
  async update(settings: Record<string, SettingValue>): Promise<ApiSetting[]> {
    return (await api.patch<DataEnvelope<ApiSetting[]>>("/settings", { settings })).data;
  },

  async overview(): Promise<SettingsOverview> {
    return (await api.get<DataEnvelope<SettingsOverview>>("/settings/overview")).data;
  },
};
