import { api } from "./client";
import type { ApiProvince, ApiRole } from "./auth";

interface DataEnvelope<T> {
  data: T;
}

/** Listas para formulários: perfis e províncias (com as suas ECAs). */
export const lookupsApi = {
  async roles(): Promise<ApiRole[]> {
    return (await api.get<DataEnvelope<ApiRole[]>>("/roles")).data;
  },

  async provinces(): Promise<ApiProvince[]> {
    return (await api.get<DataEnvelope<ApiProvince[]>>("/provinces")).data;
  },
};
