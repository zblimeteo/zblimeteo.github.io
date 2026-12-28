'use client';

import { useEffect, useState } from 'react';

const refreshInterval = 15 * 60 * 1000;

type ZenodoRecord = {
  id?: string | number;
  stats?: {
    all_versions?: { unique_downloads?: number };
    version_unique_downloads?: number;
  };
};

export default function ZenodoDownloads({ recordId }: { recordId: string }) {
  const [downloads, setDownloads] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let lastRequest = 0;

    async function refresh() {
      if (document.hidden || Date.now() - lastRequest < refreshInterval) return;
      lastRequest = Date.now();
      try {
        const response = await fetch(`https://zenodo.org/api/records/${recordId}`, {
          headers: { Accept: 'application/vnd.inveniordm.v1+json' },
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!response.ok) throw new Error('Zenodo statistics unavailable');
        const record = await response.json() as ZenodoRecord;
        // Zenodo's public Downloads metric counts unique downloads across versions.
        const count = record?.stats?.all_versions?.unique_downloads ?? record?.stats?.version_unique_downloads;
        if (!controller.signal.aborted) {
          setDownloads(String(record?.id) === recordId && typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : null);
        }
      } catch {
        if (!controller.signal.aborted) setDownloads(null);
      }
    }

    void refresh();
    const interval = window.setInterval(refresh, refreshInterval);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [recordId]);

  if (downloads === null) return null;
  return (
    <span className="zenodo-downloads" title="Unique downloads across all versions, updated daily by Zenodo">
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 2v8m-3-3 3 3 3-3M2 10v3a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3" />
      </svg>
      {downloads.toLocaleString('en-US')} {downloads === 1 ? 'download' : 'downloads'}
    </span>
  );
}
