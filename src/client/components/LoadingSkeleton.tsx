import type { ReactNode } from "react";
import "./loading-skeleton.css";

export function LoadingSkeleton({ label, children, className = "" }: {
  label: string; children: ReactNode; className?: string;
}) {
  return (
    <div className={className}>
      <span className="loading-announcement" role="status">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

export function SkeletonBlock({ width = "100%", height = 14 }: { width?: string; height?: number }) {
  return <span className="skeleton-block" aria-hidden="true" style={{ width, height }} />;
}

export function LoadingAction({ pending, children }: { pending: boolean; children: ReactNode }) {
  return <>
    {pending && <span className="loading-action-indicator" aria-hidden="true" />}
    {children}
  </>;
}

export function FormSkeleton({ label }: { label: string }) {
  return (
    <LoadingSkeleton label={label} className="form-skeleton">
      <div className="skeleton-stack">
        <SkeletonBlock width="76%" />
        {[0, 1].map((field) => (
          <div className="skeleton-field" key={field}>
            <SkeletonBlock width="26%" height={11} />
            <SkeletonBlock height={46} />
          </div>
        ))}
        <SkeletonBlock height={45} />
      </div>
    </LoadingSkeleton>
  );
}
