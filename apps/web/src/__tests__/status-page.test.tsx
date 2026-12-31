import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { loadWebConfig } from '../env';
import IncidentDetailPage from '../features/status/IncidentDetailPage';
import StatusPage from '../features/status/StatusPage';
import {
  saveLastKnownSnapshot,
  type DailyUptimeSegment,
  type PublicIncidentDetail,
  type PublicStatusSnapshot,
} from '../features/status/status-api';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'https://synclab-api.onrender.com',
});

function makeDays(monitoredCount = 2): DailyUptimeSegment[] {
  const days: DailyUptimeSegment[] = [];
  const base = Date.UTC(2026, 11, 31);
  for (let i = 89; i >= 0; i--) {
    const dt = new Date(base - i * 86_400_000).toISOString().slice(0, 10);
    const hasData = i < monitoredCount;
    days.push({
      dayUtc: dt,
      status: hasData ? 'operational' : 'no_data',
      availabilityPercent: hasData ? 100 : null,
      totalChecks: hasData ? 12 : 0,
      failedChecks: 0,
      avgLatencyMs: hasData ? 115 : null,
      p95LatencyMs: hasData ? 180 : null,
      incidentCount: 0,
    });
  }
  return days;
}

const SAMPLE_SNAPSHOT: PublicStatusSnapshot = {
  generatedAt: new Date().toISOString(),
  range: '90d',
  overallStatus: 'operational',
  overallMessage: 'All systems operational.',
  hasMonitoringHistory: true,
  monitoringCoverage: {
    source: 'Cloudflare Worker scheduled synthetic checks',
    regionScope: 'Single-region scheduler (global edge)',
    checkIntervalSeconds: 720,
    sampledServices: 2,
    totalServices: 2,
  },
  metrics: {
    apiAvailabilityPercent: 100,
    apiMedianLatencyMs: 120,
    apiP95LatencyMs: 190,
    dbLatestLatencyMs: 18,
  },
  services: [
    {
      id: 'web',
      displayName: 'Web Application',
      group: 'Application',
      description: 'Public SyncLab web app.',
      status: 'operational',
      stale: false,
      lastCheckedAt: new Date().toISOString(),
      lastHealthyAt: new Date().toISOString(),
      latestLatencyMs: 88,
      uptimePercent: 100,
      totalChecksInRange: 24,
      days: makeDays(2),
    },
    {
      id: 'api',
      displayName: 'Core API',
      group: 'Core platform',
      description: 'SyncLab Fastify API.',
      status: 'operational',
      stale: false,
      lastCheckedAt: new Date().toISOString(),
      lastHealthyAt: new Date().toISOString(),
      latestLatencyMs: 120,
      uptimePercent: 100,
      totalChecksInRange: 24,
      days: makeDays(2),
    },
  ],
  apiLatencySeries: [
    { timestamp: '2026-12-31T08:00:00.000Z', latencyMs: 110, status: 'operational' },
    { timestamp: '2026-12-31T08:12:00.000Z', latencyMs: 130, status: 'operational' },
  ],
  dbLatencySeries: [
    { timestamp: '2026-12-31T08:00:00.000Z', latencyMs: 16, status: 'operational' },
    { timestamp: '2026-12-31T08:12:00.000Z', latencyMs: 20, status: 'operational' },
  ],
  activeIncidents: [],
  scheduledMaintenance: [],
  incidentHistory: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      kind: 'incident',
      title: 'Brief API restart',
      status: 'resolved',
      impact: 'minor',
      affectedServices: ['api'],
      startedAt: '2026-12-30T10:00:00.000Z',
      resolvedAt: '2026-12-30T10:15:00.000Z',
      scheduledStartAt: null,
      scheduledEndAt: null,
      latestUpdate: {
        id: '22222222-2222-4222-8222-222222222222',
        status: 'resolved',
        message: 'Recovered cleanly.',
        publishedAt: '2026-12-30T10:15:00.000Z',
      },
      updatedAt: '2026-12-30T10:15:00.000Z',
    },
  ],
};

function renderWithProviders(ui: React.ReactElement, initialEntry = '/status') {
  return render(
    <ThemeProvider defaultMode="dark">
      <MotionProvider>
        <TooltipProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={[initialEntry]}>
              <Routes>
                <Route path="/status" element={ui} />
                <Route
                  path="/status/incidents/:incidentId"
                  element={<IncidentDetailPage config={testConfig} />}
                />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </TooltipProvider>
      </MotionProvider>
    </ThemeProvider>,
  );
}

describe('Public StatusPage & IncidentDetailPage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders operational status, honest no_data uptime segments, RSS/Atom autodiscovery, and passes axe', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(SAMPLE_SNAPSHOT), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const { container } = renderWithProviders(<StatusPage config={testConfig} />);
    await waitFor(() => {
      expect(screen.getByText('All systems operational.')).toBeInTheDocument();
    });

    expect(document.title).toBe('SyncLab Status');
    expect(document.querySelector('link[type="application/rss+xml"]')).not.toBeNull();
    expect(document.querySelector('link[type="application/atom+xml"]')).not.toBeNull();
    expect(screen.getByText('Web Application')).toBeInTheDocument();
    expect(screen.getByText('Core API')).toBeInTheDocument();
    expect(screen.getByText('Brief API restart')).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: /No monitoring data recorded/i }).length,
    ).toBeGreaterThan(100);

    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });

  it('switches monitoring time ranges and opens honest Subscribe dialog with RSS/Atom URLs', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      const range = url.includes('range=7d')
        ? '7d'
        : url.includes('range=30d')
          ? '30d'
          : url.includes('range=24h')
            ? '24h'
            : '90d';
      return new Response(JSON.stringify({ ...SAMPLE_SNAPSHOT, range }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    renderWithProviders(<StatusPage config={testConfig} />);
    await waitFor(() => {
      expect(screen.getByText('All systems operational.')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: '7d' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/status/public?range=7d'),
        expect.anything(),
      );
      expect(screen.getByText(/7-day availability/i)).toBeInTheDocument();
      expect(screen.getAllByText('Hourly averages · Since Dec 31')).toHaveLength(2);
      expect(screen.getAllByRole('group', { name: /7-day uptime history/i })).toHaveLength(2);
    });

    await user.click(screen.getByRole('button', { name: '30d' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/status/public?range=30d'),
        expect.anything(),
      );
      expect(screen.getByText(/30-day availability/i)).toBeInTheDocument();
      expect(screen.getAllByText('6-hour averages · Since Dec 31')).toHaveLength(2);
      expect(screen.getAllByRole('group', { name: /30-day uptime history/i })).toHaveLength(2);
    });

    await user.click(screen.getByRole('button', { name: /Subscribe/i }));
    await waitFor(() => {
      expect(screen.getByText('Subscribe to status updates')).toBeInTheDocument();
    });
    expect(screen.getByText('https://synclab-api.onrender.com/status/rss.xml')).toBeInTheDocument();
    expect(
      screen.getByText('https://synclab-api.onrender.com/status/atom.xml'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Email, SMS, and webhook subscriptions are not currently enabled/i),
    ).toBeInTheDocument();
  });

  it('falls back to cached localStorage snapshot when the monitoring API is unreachable', async () => {
    saveLastKnownSnapshot(SAMPLE_SNAPSHOT);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network offline'));

    renderWithProviders(<StatusPage config={testConfig} />);
    await waitFor(() => {
      expect(screen.getByText('Showing cached status snapshot')).toBeInTheDocument();
    });
    expect(screen.getByText('All systems operational.')).toBeInTheDocument();
  });

  it('renders honest collecting-data state when no monitoring history exists yet', async () => {
    const emptySnapshot: PublicStatusSnapshot = {
      ...SAMPLE_SNAPSHOT,
      overallStatus: 'unknown',
      overallMessage: 'Collecting monitoring observations.',
      hasMonitoringHistory: false,
      monitoringCoverage: {
        ...SAMPLE_SNAPSHOT.monitoringCoverage,
        sampledServices: 0,
      },
      metrics: {
        apiAvailabilityPercent: null,
        apiMedianLatencyMs: null,
        apiP95LatencyMs: null,
        dbLatestLatencyMs: null,
      },
      services: SAMPLE_SNAPSHOT.services.map((s) => ({
        ...s,
        status: 'unknown',
        stale: true,
        lastCheckedAt: null,
        lastHealthyAt: null,
        latestLatencyMs: null,
        uptimePercent: null,
        totalChecksInRange: 0,
        days: makeDays(0),
      })),
      apiLatencySeries: [],
      dbLatencySeries: [],
      incidentHistory: [],
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(emptySnapshot), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderWithProviders(<StatusPage config={testConfig} />);
    await waitFor(() => {
      expect(screen.getByText('Collecting monitoring observations.')).toBeInTheDocument();
    });
    expect(screen.getByText('No data yet')).toBeInTheDocument();
    expect(screen.getByText('No published incidents')).toBeInTheDocument();
  });

  it('renders IncidentDetailPage timeline and postmortem', async () => {
    const firstIncident = SAMPLE_SNAPSHOT.incidentHistory[0];
    if (!firstIncident || !firstIncident.latestUpdate) {
      throw new Error('Expected sample incident fixture');
    }
    const detail: PublicIncidentDetail = {
      ...firstIncident,
      postmortemMarkdown: 'Service restarted after transient memory spike.',
      updates: [firstIncident.latestUpdate],
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ incident: detail }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderWithProviders(
      <IncidentDetailPage config={testConfig} />,
      '/status/incidents/11111111-1111-4111-8111-111111111111',
    );
    await waitFor(() => {
      expect(screen.getByText('Brief API restart')).toBeInTheDocument();
    });
    expect(screen.getByText('Recovered cleanly.')).toBeInTheDocument();
    expect(screen.getByText(/Service restarted after transient memory spike/i)).toBeInTheDocument();
  });
});
