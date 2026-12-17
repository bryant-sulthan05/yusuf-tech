import { useCallback, useEffect, useRef, useState } from 'react';
import { errMsg } from '../api/client';

// Memuat data dari API dengan status loading / error / data + fungsi reload.
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const run = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    return fnRef.current()
      .then((data) => setState({ data, loading: false, error: null }))
      .catch((e) => setState((s) => ({ data: s.data, loading: false, error: errMsg(e) })));
  }, []);
  useEffect(() => { run(); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, reload: run };
}
