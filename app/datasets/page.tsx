import type { Metadata } from 'next';
import ZenodoDownloads from './zenodo-downloads';

export const dynamic = 'force-static';

const description = 'Open research data by Zhi-Bo Li, including global drought events and exposure estimates for 1940–2025 and ERA5 cyclone tracks for 1940–2024.';

export const metadata: Metadata = {
  title: 'Datasets · Zhi-Bo Li',
  description,
  alternates: { canonical: '/datasets.html' },
  openGraph: {
    title: 'Datasets · Zhi-Bo Li',
    description,
    url: '/datasets.html',
    images: [],
  },
};

export default function DatasetsPage() {
  return (
    <main className="datasets-page">
      <header className="site-header">
        <a className="wordmark" href="/" aria-label="Zhi-Bo Li, home">ZB<span>·</span>L</a>
        <nav aria-label="Main navigation"><a href="/">Home</a><a href="/publications.html">Publications</a><a href="/presentations.html">Presentations</a><a href="/datasets.html" aria-current="page">Datasets</a></nav>
        <a className="contact-link" href="mailto:zhi-bo.li@geo.uu.se">Let&apos;s talk ↗</a>
      </header>

      <h1 className="sr-only" id="datasets-title">Research data by Zhi-Bo Li</h1>
      <ol className="datasets-content" aria-labelledby="datasets-title">
        <li className="dataset-record">
          <h2>Extremes Database and Exposure Explorer (EDEE v1.0) dataset and visualization tool for droughts</h2>
          <p className="dataset-details">1940–2025 · 238,547 drought events · 0.25°&nbsp;×&nbsp;0.25° · CC BY 4.0</p>
          <p>EDEE tracks droughts worldwide using the ERA5-based Standardized Precipitation Evapotranspiration Index (SPEI) at 1-, 3-, 6- and 12-month timescales. The offline tool lets users map and compare population and GDP exposure for individual months or entire drought events, drawing on five population datasets and four GDP datasets.</p>
          <div className="publication-highlights">
            <span className="dataset-source">
              <a href="https://zenodo.org/records/25294558" target="_blank" rel="noreferrer">Dataset on Zenodo ↗</a>
              <ZenodoDownloads recordId="25294558" />
            </span>
          </div>
        </li>
        <li className="dataset-record">
          <h2>ERA5 Northern Hemisphere Extratropical and Arctic Cyclone System Tracks, 1940–2024</h2>
          <p className="dataset-details">Version 1.0.0 · 1,020 monthly CSV files · CC BY 4.0</p>
          <p>ERA5-derived cyclone system tracks at 6-hourly UTC times, with cyclone-center coordinates, sea-level pressure, size and motion diagnostics, and track and event identifiers. The archive supports the analysis of all-season cyclone activity over the Arctic Ocean, North Atlantic and North Pacific. The Zenodo record includes a README with field definitions and guidance on reading tracks that span month boundaries.</p>
          <div className="publication-highlights">
            <span className="dataset-source">
              <a href="https://doi.org/10.5281/zenodo.24207510" target="_blank" rel="noreferrer">Dataset on Zenodo ↗</a>
              <ZenodoDownloads recordId="24207510" />
            </span>
            <a href="https://doi.org/10.1029/2025JD044894" target="_blank" rel="noreferrer">JGR: Atmospheres article ↗</a>
          </div>
        </li>
      </ol>

      <footer className="publication-footer"><a href="/">← Back to homepage</a><span>© 2026 Zhi-Bo Li</span></footer>
    </main>
  );
}
