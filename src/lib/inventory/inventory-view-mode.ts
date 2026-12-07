"use client";

import { useCallback, useEffect, useState } from "react";

export type InventoryViewMode = "nis2" | "full";

const STORAGE_KEY = "da-invent-inventory-view-mode";

export function getStoredInventoryViewMode(): InventoryViewMode {
  if (typeof window === "undefined") return "nis2";
  const stored = window.localStorage.getItem(STORAGE_KEY);
  return stored === "full" ? "full" : "nis2";
}

export function setStoredInventoryViewMode(mode: InventoryViewMode): void {
  window.localStorage.setItem(STORAGE_KEY, mode);
}

/** La vista scritta nell'indirizzo (`?vista=nis2` | `?vista=completa`), o `null`. */
export function vistaDaUrl(v: string | null | undefined): InventoryViewMode | null {
  return v === "nis2" ? "nis2" : v === "completa" ? "full" : null;
}

/**
 * Vista inventario: NIS2 (default) o completa ITAM. Dall'08/12/2026 il menu porta la vista nell'indirizzo («Asset» sotto
 * Apparati = completa, «Inventario NIS2» = nis2): `vistaUrl` vince sulla scelta ricordata e la sostituisce.
 */
export function useInventoryViewMode(vistaUrl?: string | null) {
  const [viewMode, setViewModeState] = useState<InventoryViewMode>("nis2");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const daUrl = vistaDaUrl(vistaUrl);
    if (daUrl) setStoredInventoryViewMode(daUrl);
    setViewModeState(daUrl ?? getStoredInventoryViewMode());
    setHydrated(true);
  }, [vistaUrl]);

  const setViewMode = useCallback((mode: InventoryViewMode) => {
    setViewModeState(mode);
    setStoredInventoryViewMode(mode);
  }, []);

  const isNis2View = viewMode === "nis2";

  return { viewMode, setViewMode, isNis2View, hydrated };
}
