"use client";

// src/components/ui/toast.tsx — bottom-right, 4 s, icon + one sentence (docs/UI_UX.md §6, §12).
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

const TOAST_MS = 4000;

interface Toast {
  id: number;
  tone: "success" | "error";
  message: string;
}

export interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const show = useCallback((tone: Toast["tone"], message: string) => {
    const id = nextId.current++;
    setToasts((current) => [...current, { id, tone, message }]);
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, TOAST_MS);
    timers.current.add(timer);
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (message) => show("success", message),
      error: (message) => show("error", message),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* The live region stays mounted so screen readers announce what is added to it. */}
      <div role="status" className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2 pl-4">
        {toasts.map((toast) => {
          const Icon = toast.tone === "success" ? CheckCircle2 : AlertTriangle;
          return (
            <div
              key={toast.id}
              className={`flex max-w-sm items-center gap-2 rounded-control p-4 text-sm shadow-hover ${
                toast.tone === "success" ? "bg-active-bg text-active-fg" : "bg-failed-bg text-failed-fg"
              }`}
            >
              <Icon aria-hidden="true" strokeWidth={1.75} className="size-5 shrink-0" />
              {toast.message}
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside ToastProvider");
  return api;
}
