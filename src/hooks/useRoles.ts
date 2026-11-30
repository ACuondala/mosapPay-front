import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/integrations/api/client";
import type { ApiPermission, ApiRole } from "@/integrations/api/auth";
import { useAuth } from "@/hooks/useAuth";

/**
 * RBAC: perfis (GET/POST/PATCH/DELETE /roles) e o catálogo de permissões
 * (GET /permissions). A API valida tudo; o front só lê e pede alterações.
 */

interface DataEnvelope<T> {
  data: T;
}

const ROLES_KEY = ["rbac", "roles"] as const;
const PERMISSIONS_KEY = ["rbac", "permissions"] as const;

export const useRoles = () => {
  const { user, authReady } = useAuth();

  return useQuery({
    queryKey: ROLES_KEY,
    queryFn: async () => (await api.get<DataEnvelope<ApiRole[]>>("/roles")).data,
    enabled: !!user && authReady,
  });
};

export const usePermissions = () => {
  const { user, authReady } = useAuth();

  return useQuery({
    queryKey: PERMISSIONS_KEY,
    queryFn: async () => (await api.get<DataEnvelope<ApiPermission[]>>("/permissions")).data,
    enabled: !!user && authReady,
    // O catálogo só muda com um deploy da API.
    staleTime: 60 * 60 * 1000,
  });
};

export interface PermissionModule {
  module: string;
  label: string;
  permissions: ApiPermission[];
}

/** Agrupa as permissões por módulo, mantendo a ordem da API (a ordem do menu). */
export const groupByModule = (permissions: ApiPermission[]): PermissionModule[] => {
  const modules = new Map<string, PermissionModule>();
  for (const permission of permissions) {
    const group = modules.get(permission.module) ?? {
      module: permission.module,
      label: permission.module_label ?? permission.module,
      permissions: [],
    };
    group.permissions.push(permission);
    modules.set(permission.module, group);
  }
  return [...modules.values()];
};

/** Depois de qualquer escrita, a lista de perfis é relida da API. */
const useRoleMutation = <TVars, TResult>(mutationFn: (vars: TVars) => Promise<TResult>) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => qc.invalidateQueries({ queryKey: ROLES_KEY }),
  });
};

export const useCreateRole = () =>
  useRoleMutation(async (vars: { description: string; permissions?: string[] }) =>
    (await api.post<DataEnvelope<ApiRole>>("/roles", vars)).data,
  );

export const useUpdateRole = () =>
  useRoleMutation(async ({ id, description }: { id: string; description: string }) =>
    (await api.patch<DataEnvelope<ApiRole>>(`/roles/${id}`, { description })).data,
  );

export const useDeleteRole = () =>
  useRoleMutation(async (id: string) => {
    await api.delete(`/roles/${id}`);
  });

/** Substitui o conjunto de permissões do perfil. */
export const useSyncRolePermissions = () =>
  useRoleMutation(async ({ id, permissions }: { id: string; permissions: string[] }) =>
    (await api.put<DataEnvelope<ApiRole>>(`/roles/${id}/permissions`, { permissions })).data,
  );
