import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon.js";
import "./workspace-toasts.css";

type Notification = {
  message: string;
  tone: "success" | "error";
  retry?: () => void;
};

type Toast = Notification & { id: number };

const ToastContext = createContext<(notification: Notification) => void>(() => {});
let nextToastId = 0;

export function useWorkspaceToast() {
  return useContext(ToastContext);
}

export function WorkspaceToasts({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const showToast = useCallback((notification: Notification) => {
    const toast = { ...notification, id: nextToastId++ };
    setToasts((current) => [...current.filter(({ message }) => message !== toast.message).slice(-2), toast]);
  }, []);
  const dismiss = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      {createPortal(
        <div className="workspace-toasts" aria-label="Workspace notifications">
          {toasts.map((toast) => <ToastNotice key={toast.id} toast={toast} dismiss={dismiss} />)}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

function ToastNotice({ toast, dismiss }: { toast: Toast; dismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => dismiss(toast.id), toast.tone === "error" ? 9000 : 4500);
    return () => window.clearTimeout(timer);
  }, [dismiss, paused, toast.id, toast.tone]);

  return (
    <div className="workspace-toast" data-tone={toast.tone}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={(event) => { if (!event.currentTarget.contains(document.activeElement)) setPaused(false); }}
      onFocus={() => setPaused(true)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false); }}>
      <Icon name={toast.tone === "success" ? "check_circle" : "error"} />
      <div className="workspace-toast-content">
        <p role={toast.tone === "error" ? "alert" : "status"}>{toast.message}</p>
        {toast.retry && <button type="button" className="workspace-toast-retry" onClick={() => {
          dismiss(toast.id);
          toast.retry?.();
        }}>Try again</button>}
      </div>
      <button type="button" className="workspace-toast-close" aria-label="Dismiss notification" onClick={() => dismiss(toast.id)}>
        <Icon name="close" />
      </button>
    </div>
  );
}
