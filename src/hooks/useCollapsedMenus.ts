import { useEffect, useState } from "react";

/**
 * Secções e submenus que o utilizador minimizou na barra lateral, guardados
 * no browser (abertos por omissão).
 */
export function useCollapsedMenus(storageKey: string) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "{}");
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(collapsed));
    } catch {
      // sem storage: o estado só não persiste
    }
  }, [storageKey, collapsed]);

  return {
    isMenuOpen: (key: string) => !collapsed[key],
    setMenuOpen: (key: string, open: boolean) => setCollapsed((prev) => ({ ...prev, [key]: !open })),
  };
}
