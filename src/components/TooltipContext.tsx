import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

export type TooltipMode = "beginner" | "short";

interface TooltipContextValue {
  mode: TooltipMode;
  setMode: (mode: TooltipMode) => void;
  toggleMode: () => void;
}

const STORAGE_KEY = "promptforge.tooltipMode.v1";

function loadInitialMode(): TooltipMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "short" || saved === "beginner") {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return "beginner";
}

const TooltipContext = createContext<TooltipContextValue>({
  mode: "beginner",
  setMode: () => {},
  toggleMode: () => {},
});

export function TooltipProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<TooltipMode>(loadInitialMode);

  const setMode = useCallback((next: TooltipMode) => {
    setModeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next: TooltipMode = prev === "beginner" ? "short" : "beginner";
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  return (
    <TooltipContext.Provider value={{ mode, setMode, toggleMode }}>
      {children}
    </TooltipContext.Provider>
  );
}

export function useTooltipMode(): TooltipContextValue {
  return useContext(TooltipContext);
}
