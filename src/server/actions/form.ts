/** Small readers for server-action form fields. */

export function numberField(formData: FormData, name: string): number | null {
  const raw = String(formData.get(name) ?? "").trim();
  const value = Number(raw);
  return raw && Number.isFinite(value) ? value : null;
}
