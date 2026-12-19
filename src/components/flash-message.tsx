export function FlashMessage({ ok, error }: { ok?: string | string[]; error?: string | string[] }) {
  const okText = Array.isArray(ok) ? ok[0] : ok;
  const errorText = Array.isArray(error) ? error[0] : error;
  if (errorText) {
    return <p role="alert" className="mb-4 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{errorText}</p>;
  }
  if (okText) {
    return <p role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{okText}</p>;
  }
  return null;
}
