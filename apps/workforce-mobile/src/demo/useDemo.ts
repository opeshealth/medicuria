/** Asks the server once whether prepared jobs are offered. */
import { useEffect, useState } from 'react';
import { getDemo, type DemoInfo } from './api';

/** Demo mode flag from the server, fetched once per screen; disabled until it answers. */
export function useDemo(): DemoInfo {
  const [info, setInfo] = useState<DemoInfo>({ enabled: false, roles: [] });
  useEffect(() => {
    let alive = true;
    void getDemo().then((d) => { if (alive) setInfo(d); });
    return () => { alive = false; };
  }, []);
  return info;
}
