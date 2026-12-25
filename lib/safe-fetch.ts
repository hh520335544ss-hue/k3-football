const RETRY_STATUS = new Set([502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function gentleMessage(fallback: string): string {
  return fallback || "数据暂时无法读取，请稍后重试";
}

async function readJson(res: Response, fallback: string): Promise<unknown> {
  const type = res.headers.get("content-type") || "";
  if (!type.toLowerCase().includes("json")) {
    throw new Error(gentleMessage(fallback));
  }
  const text = await res.text();
  if (!text.trim()) throw new Error(gentleMessage(fallback));
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(gentleMessage(fallback));
  }
}

export async function safeFetchJson<T>(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  fallback = "数据暂时无法读取，请稍后重试",
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(input, init);
      if (RETRY_STATUS.has(res.status) && attempt === 0) {
        await sleep(280);
        continue;
      }
      const json = await readJson(res, fallback);
      if (!res.ok) {
        const record = json && typeof json === "object" ? json as { error?: unknown } : {};
        const message = typeof record.error === "string" && record.error.trim() ? record.error : fallback;
        throw new Error(message);
      }
      return json as T;
    } catch (error) {
      lastError = error;
      const aborted = init?.signal?.aborted || (error instanceof DOMException && error.name === "AbortError");
      if (aborted) throw error;
      if (attempt === 1) break;
      if (error instanceof Error && error.message === fallback) {
        await sleep(280);
        continue;
      }
      if (error instanceof TypeError) {
        await sleep(280);
        continue;
      }
      break;
    }
  }
  if (lastError instanceof Error && lastError.message && !/unexpected|json|token|doctype/i.test(lastError.message)) {
    throw lastError;
  }
  throw new Error(gentleMessage(fallback));
}
