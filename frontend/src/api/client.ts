export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || undefined);
  if (options.body !== undefined && options.body !== null && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  let response: Response;
  try {
    response = await fetch(url, { ...options, headers });
  } catch {
    throw new ApiError("Could not connect to the ExoHabitAI-Vision server. Please check your connection and try again.", 0);
  }
  const body = await response.json().catch(() => ({ error: "The server returned an unexpected response." }));
  if (!response.ok) {
    const msg = (body as { error?: string }).error;
    const friendly = (response.status >= 500 && response.status !== 503)
      ? "The server encountered a problem. Please try again in a moment."
      : (msg || (response.status >= 500 ? "The server encountered a problem. Please try again in a moment." : "Request failed."));
    throw new ApiError(friendly, response.status);
  }
  return body as T;
}
