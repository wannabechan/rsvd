import type { ReactNode } from "react";

/** Labelled form row: label (+ optional 필수 tag), control, inline error. */
export function FormField({
  id,
  label,
  required = false,
  error,
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div id={id} className="block">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-rsvd-text">
          {label}
          {required ? (
            <>
              {" "}
              <span className="text-xs font-normal text-rsvd-text-muted">
                *필수
              </span>
            </>
          ) : null}
        </span>
        {children}
      </label>
      {error ? (
        <p className="mt-1.5 text-sm text-rsvd-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
