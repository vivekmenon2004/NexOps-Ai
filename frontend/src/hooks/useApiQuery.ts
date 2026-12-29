import { useCallback, useEffect, useState } from "react";
import { ApiRequestError } from "@/lib/auth-api";

interface ApiQueryState<T> {
  data: T | null;
  error: string | null;
  isLoading: boolean;
}

/**
 * Runs `load` whenever it (or `refreshKey`) changes and ignores responses that arrive
 * after a newer request. Previous data stays available while the next request runs.
 * Wrap `load` in useCallback so it changes only with its inputs.
 */
export function useApiQuery<T>(load: () => Promise<T>, refreshKey = 0) {
  const [state, setState] = useState<ApiQueryState<T>>({
    data: null,
    error: null,
    isLoading: true,
  });
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    setState((prev) => ({ ...prev, error: null, isLoading: true }));
    load().then(
      (data) => {
        if (isCurrent) setState({ data, error: null, isLoading: false });
      },
      (error: unknown) => {
        if (!isCurrent) return;
        setState({
          data: null,
          error:
            error instanceof ApiRequestError
              ? error.message
              : "Something went wrong while loading this data.",
          isLoading: false,
        });
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [load, refreshKey, retryCount]);

  const retry = useCallback(() => setRetryCount((count) => count + 1), []);
  return { ...state, retry };
}
