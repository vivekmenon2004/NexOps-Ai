import { useCallback, useState } from "react";

/** Page number that returns to 1 whenever `query` changes, without an extra request. */
export function useQueryPage(query: object): [number, (page: number) => void] {
  const [state, setState] = useState({ query, page: 1 });
  const setPage = useCallback(
    (page: number) => setState({ query, page }),
    [query]
  );
  return [state.query === query ? state.page : 1, setPage];
}
