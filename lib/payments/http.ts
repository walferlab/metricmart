export interface ParsedJsonResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
  isNonJson: boolean;
  textPreview: string;
}

/**
 * Safely parses an HTTP response without throwing `Unexpected token '<'`
 * when an upstream proxy (such as Cloudflare/Vercel) returns HTML on 5xx errors.
 */
export async function safeParseJsonResponse<T = Record<string, unknown>>(
  res: Response
): Promise<ParsedJsonResponse<T>> {
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    return {
      ok: res.ok,
      status: res.status,
      data: null,
      isNonJson: false,
      textPreview: "",
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    return {
      ok: res.ok,
      status: res.status,
      data: parsed,
      isNonJson: false,
      textPreview: trimmed.slice(0, 200),
    };
  } catch {
    return {
      ok: res.ok,
      status: res.status,
      data: null,
      isNonJson: true,
      textPreview: trimmed.slice(0, 200),
    };
  }
}
