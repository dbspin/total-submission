"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useFormStatus } from "react-dom";

/** A submit button that says what it is doing the moment it is pressed. */
export function SyncSubmit({
  children,
  pendingLabel,
  tip,
  className,
  name,
  value,
}: {
  children: React.ReactNode;
  pendingLabel: string;
  tip: string;
  className?: string;
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} disabled={pending} data-tip={tip} className={className}>
      {pending ? pendingLabel : children}
    </button>
  );
}

/** While a sync is copying files in the background, re-read the page every few seconds. */
export function SyncProgress({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [active, router]);
  return null;
}
