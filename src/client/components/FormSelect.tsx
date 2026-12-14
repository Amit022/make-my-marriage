import type { ComponentPropsWithoutRef } from "react";
import "./form-select.css";

export function FormSelect({ className, ...props }: ComponentPropsWithoutRef<"select">) {
  return (
    <span className="form-select">
      <select {...props} className={className ? `form-select-control ${className}` : "form-select-control"} />
    </span>
  );
}
