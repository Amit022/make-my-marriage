export class AuthApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function authRequest<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  return apiRequest<T>(`/auth${path}`, body, signal);
}

export async function apiRequest<T>(path: string, body?: object, signal?: AbortSignal, mutation?: "POST" | "PUT" | "PATCH" | "DELETE"): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    method: mutation ?? (body === undefined ? "GET" : "POST"),
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });

  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (!response.ok) {
    throw new AuthApiError(response.status, data.error?.message ?? "The request could not be completed.");
  }
  return data as T;
}

export function authErrorMessage(error: unknown) {
  return error instanceof AuthApiError ? error.message : "Could not reach the account service. Try again.";
}
