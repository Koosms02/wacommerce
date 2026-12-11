"use client";

import { useCallback, useEffect, useState } from "react";
import { loginPath } from "./session";

export interface ApiError {
  code: string;
  message: string;
  fields?: Record<string, string>;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: ApiError };

function redirectToLogin() {
  window.location.assign(loginPath(window.location.pathname + window.location.search));
}

/** Calls our API through the server-side proxy. Never throws. */
export async function api<T>(
  path: string,
  init: { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown } = {},
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`/api/proxy${path}`, {
      method: init.method ?? "GET",
      headers: init.body === undefined ? undefined : { "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
  } catch {
    return {
      ok: false,
      status: 0,
      error: { code: "NETWORK", message: "No connection. Check your internet and try again." },
    };
  }

  if (res.status === 401) {
    redirectToLogin();
    return { ok: false, status: 401, error: { code: "UNAUTHORIZED", message: "Signing you in again…" } };
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: data?.error ?? { code: `HTTP_${res.status}`, message: "Something went wrong. Please try again." },
    };
  }
  return { ok: true, data: data as T };
}

/** Load data on mount. `reload` refetches. */
export function useApi<T>(path: string) {
  const [state, setState] = useState<{ loading: boolean; data?: T; error?: ApiError }>({ loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api<T>(path).then((r) => {
      if (cancelled) return;
      setState(r.ok ? { loading: false, data: r.data } : { loading: false, error: r.error });
    });
    return () => {
      cancelled = true;
    };
  }, [path, attempt]);

  const reload = useCallback(() => {
    setState({ loading: true });
    setAttempt((a) => a + 1);
  }, []);

  return { ...state, reload };
}

/** Move keyboard focus to the first field with an error. */
export function focusFirstError(fields: Record<string, string>) {
  const first = Object.keys(fields)[0];
  if (first) document.getElementById(first)?.focus();
}
