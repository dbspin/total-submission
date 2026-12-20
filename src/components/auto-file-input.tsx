"use client";

import { useFormStatus } from "react-dom";

/**
 * A file picker that sends its form as soon as a file is chosen, so there is no
 * Add button to remember. Anything else in the form is sent along with it.
 */
export function AutoFileInput({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  const { pending } = useFormStatus();
  return (
    <>
      <input
        {...props}
        type="file"
        className={className}
        onChange={(event) => {
          if (event.currentTarget.files?.length) event.currentTarget.form?.requestSubmit();
        }}
      />
      <span role="status" className="text-[11px] text-ink-faint">
        {pending ? "Adding…" : ""}
      </span>
    </>
  );
}
