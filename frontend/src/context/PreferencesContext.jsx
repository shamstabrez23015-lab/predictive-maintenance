/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from "react";

const STORAGE_KEY = "predictx_preferences_v1";

export const DEFAULT_PREFERENCES = {
  temperatureUnit: "C", // "C" | "F"
  autoRefreshSeconds: 0, // 0 = off, 15, 30, 60
  chartReadingsLimit: 25, // 10, 25, 50, 100
  compactTables: false,
};

function loadPreferences() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw);
    return {
      temperatureUnit: parsed.temperatureUnit === "F" ? "F" : "C",
      autoRefreshSeconds: [0, 10, 15, 30, 60].includes(Number(parsed.autoRefreshSeconds))
        ? Number(parsed.autoRefreshSeconds)
        : 0,
      chartReadingsLimit: [10, 25, 50, 100].includes(Number(parsed.chartReadingsLimit))
        ? Number(parsed.chartReadingsLimit)
        : 25,
      compactTables: Boolean(parsed.compactTables),
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

const PreferencesContext = createContext({
  preferences: DEFAULT_PREFERENCES,
  updatePreferences: () => {},
  resetPreferences: () => {},
});

export function PreferencesProvider({ children }) {
  const [preferences, setPreferences] = useState(loadPreferences);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore storage quota or privacy-mode errors.
    }
  }, [preferences]);

  const updatePreferences = (patch) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  };

  const resetPreferences = () => {
    setPreferences({ ...DEFAULT_PREFERENCES });
  };

  return (
    <PreferencesContext.Provider
      value={{ preferences, updatePreferences, resetPreferences }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  return useContext(PreferencesContext);
}
