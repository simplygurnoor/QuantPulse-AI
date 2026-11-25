/**
 * Safely parses JSON from raw strings that may contain markdown code fences
 * (```json ... ```), leading/trailing prose, or malformed/non-JSON responses.
 * Never throws a SyntaxError.
 */
export function safeParseJson<T = unknown>(raw: string | null | undefined): T | null {
  if (!raw || typeof raw !== "string") return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;

  // Strip fenced markdown blocks like ```json ... ``` or ``` ... ```
  const fenceMatch = cleaned.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  } else {
    cleaned = cleaned.replace(/^```(?:json|JSON)?\s*/i, "").replace(/\s*```$/i, "").trim();
  }

  // Direct attempt first
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Extract outermost JSON object or array substring if prose surrounded it
    const firstObj = cleaned.indexOf("{");
    const lastObj = cleaned.lastIndexOf("}");
    const firstArr = cleaned.indexOf("[");
    const lastArr = cleaned.lastIndexOf("]");

    const candidates: string[] = [];
    if (firstObj !== -1 && lastObj > firstObj) {
      candidates.push(cleaned.slice(firstObj, lastObj + 1));
    }
    if (firstArr !== -1 && lastArr > firstArr) {
      candidates.push(cleaned.slice(firstArr, lastArr + 1));
    }

    for (const candidate of candidates) {
      try {
        return JSON.parse(candidate) as T;
      } catch {
        // continue trying next candidate
      }
    }
    return null;
  }
}

/**
 * Safely fetches JSON from an endpoint without ever throwing a JSON.parse SyntaxError
 * if the server or proxy returns HTML, plain text, or truncated content.
 */
export async function safeFetchJson<T = unknown>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  try {
    const res = await fetch(input, init);
    const text = await res.text();
    const parsed = safeParseJson<T & { error?: string }>(text);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: parsed?.error || `Request failed (${res.status})`,
      };
    }
    if (parsed === null) {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: "Received non-JSON response from upstream service.",
      };
    }
    return { ok: true, status: res.status, data: parsed };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : "Network request failed.",
    };
  }
}
