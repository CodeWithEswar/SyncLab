import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { createTestRouter } from '../app/router/createAppRouter';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';
import { OperationCard } from '../features/operation-studio/OperationCard';
import { OperationDetailSheet } from '../features/operation-studio/OperationDetailSheet';
import { OperationsFilterDrawer } from '../features/operation-studio/OperationsFilterDrawer';
import { DEFAULT_OPERATION_FILTERS } from '../features/operation-studio/operations-api';
import type {
  ProjectOperationDetailResponse,
  ProjectOperationSummary,
} from '../features/operation-studio/operations-api';

const TEST_CONFIG = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

describe('Operation Inspector (Phase 27)', () => {
  it('renders honest live-queue empty state, isolates op_8f21 guided simulator with fixed state dimensions & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/operations']);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { container } = render(
      <ThemeProvider defaultMode="dark">
        <MotionProvider>
          <TooltipProvider>
            <ToastProvider>
              <QueryClientProvider client={queryClient}>
                <AuthProvider config={TEST_CONFIG} clientOverride={null}>
                  <RouterProvider router={router} />
                </AuthProvider>
              </QueryClientProvider>
            </ToastProvider>
          </TooltipProvider>
        </MotionProvider>
      </ThemeProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Operation Inspector' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Unscoped/offline view shows project selector, honest dashes and never fabricates queue counts.
    expect(screen.getByRole('combobox', { name: 'Select project' })).toBeInTheDocument();
    expect(screen.getAllByText('Awaiting observations')).toHaveLength(4);
    expect(screen.getByText('Select a project to inspect live operations')).toBeInTheDocument();

    // Launch isolated Operation lifecycle simulator Sheet.
    await user.click(screen.getByRole('button', { name: 'Open simulator' }));
    expect(await screen.findByText('Not created')).toBeInTheDocument();

    // Expand state dimensions to verify contradictory failed/queued bug is fixed.
    await user.click(screen.getByRole('button', { name: /State dimensions/i }));
    expect(await screen.findByText('not_created')).toBeInTheDocument();
    expect(screen.getByText('not_queued')).toBeInTheDocument();

    // Walk guided single-primary-action lost-acknowledgement recovery workflow.
    await user.click(screen.getByRole('button', { name: 'Persist local operation' }));
    expect(await screen.findByText('Queued')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dispatch operation' }));
    await waitFor(() => expect(screen.getByText('Awaiting ack')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Reconcile lost acknowledgement' }));
    await waitFor(() => expect(screen.getByText('Recovery required')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Apply receipt locally' }));
    await waitFor(() => expect(screen.getByText('90')).toBeInTheDocument());
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));

    // Dead letters and traces report honest empty states.
    await user.click(screen.getByRole('tab', { name: 'Dead letters' }));
    expect(await screen.findByText('Awaiting live observations')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Traces' }));
    expect(await screen.findByText('No recorded traces')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);

  it('renders adaptive OperationDetailSheet with state-accurate recovery eligibility and passes axe-core', async () => {
    const user = userEvent.setup();
    const ackOp: ProjectOperationSummary = {
      operationId: '9ec6dfcd-73bb-4ead-b584-3eb2bd0a4be6',
      collectionId: '00000000-0000-4000-8000-000000000d10',
      collectionName: 'Orders',
      collectionSlug: 'orders',
      recordId: '31251719-0303-42e5-b10d-56087a67e0cb',
      deviceId: '00000000-0000-4000-8000-000000000c10',
      operationType: 'create',
      baseRevision: null,
      resultRevision: 1,
      protocolVersion: 1,
      status: 'applied',
      payloadHash: 'a'.repeat(64),
      receivedAt: '2027-01-01T16:02:59.000Z',
      processedAt: '2027-01-01T16:03:00.000Z',
      errorCode: null,
    };
    const ackDetail: ProjectOperationDetailResponse = {
      operation: ackOp,
      sanitizedPayload: { title: 'Live sync record', qty: 1, apiKey: '[REDACTED]' },
      sanitizedHeaders: { 'content-type': 'application/json', 'x-sync-protocol': 'sync/v1' },
      receipt: {
        receiptId: '11111111-2222-4333-8444-555555555555',
        outcome: 'applied',
        fingerprint: 'b'.repeat(64),
        resultingRevision: 1,
        changeLogSequence: 1,
        conflictId: null,
        errorCode: null,
        committedAt: '2027-01-01T16:02:59.500Z',
        expiresAt: null,
      },
      traceEvents: [
        {
          eventId: 'ev-1',
          operationId: ackOp.operationId,
          attemptId: null,
          batchId: null,
          correlationId: null,
          category: 'transport',
          source: 'server',
          message: 'Operation received (create)',
          durability: 'durable',
          observedAt: '2027-01-01T16:02:59.000Z',
          durationMs: null,
        },
        {
          eventId: 'ev-2',
          operationId: ackOp.operationId,
          attemptId: null,
          batchId: null,
          correlationId: null,
          category: 'receipt',
          source: 'database',
          message: 'Idempotency receipt recorded (applied)',
          durability: 'durable',
          observedAt: '2027-01-01T16:02:59.500Z',
          durationMs: null,
        },
      ],
    };

    const renderSheet = (
      op: ProjectOperationSummary,
      detail: ProjectOperationDetailResponse | null = null,
      initialTab = 'recovery',
    ) =>
      render(
        <MemoryRouter>
          <ThemeProvider defaultMode="dark">
            <MotionProvider>
              <TooltipProvider>
                <ToastProvider>
                  <OperationDetailSheet
                    operation={op}
                    detail={detail}
                    projectName="Offline Replica"
                    deviceName="Field Tablet"
                    workspaceSlug="ops-lab"
                    projectSlug="offline-replica"
                    loading={false}
                    error={null}
                    initialTab={initialTab}
                    canPlanRecovery
                    onOpenChange={vi.fn()}
                  />
                </ToastProvider>
              </TooltipProvider>
            </MotionProvider>
          </ThemeProvider>
        </MemoryRouter>,
      );

    // 1. Fully acknowledged operation: no invalid recovery actions, no redundant footer, compact ID.
    const { container, unmount } = renderSheet(ackOp, ackDetail, 'recovery');
    expect(await screen.findByText('No recovery required')).toBeInTheDocument();
    expect(screen.getByText('9ec6dfcd…4be6')).toBeInTheDocument();
    expect(screen.queryByText(/Read-only inspection/i)).not.toBeInTheDocument();
    expect(screen.queryByText('resume_same_operation')).not.toBeInTheDocument();
    expect(screen.queryByText('reconcile_receipt')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Push Sync/i })).not.toBeInTheDocument();

    // Request tab uses JsonViewer; Receipt & Traces render honest observations.
    await user.click(screen.getByRole('tab', { name: 'Request' }));
    expect(await screen.findByText('create.payload.json')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Receipt' }));
    expect(await screen.findByText('11111111…5555')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Traces' }));
    expect(await screen.findByText('Server trace only')).toBeInTheDocument();
    expect(screen.getByText('1. Received record creation')).toBeInTheDocument();
    expect(screen.getByText('2. Idempotency receipt saved')).toBeInTheDocument();
    expect(screen.queryByText('Duration not measured')).not.toBeInTheDocument();
    // Expand step metadata on demand.
    await user.click(screen.getByRole('button', { name: /1\. Received record creation/i }));
    expect(await screen.findByText('Durable record')).toBeInTheDocument();

    const axeResults = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(axeResults.violations).toEqual([]);
    unmount();

    // 2. Conflicted operation derives as Conflicted and exposes human-readable Conflict Studio action.
    const conflictOp: ProjectOperationSummary = { ...ackOp, status: 'conflicted', resultRevision: null };
    const { unmount: unmountConflict } = renderSheet(conflictOp, null, 'recovery');
    expect(await screen.findByText('Conflict resolution required')).toBeInTheDocument();
    expect(screen.getByText('Resolve conflict')).toBeInTheDocument();
    expect(screen.queryByText('resolve_conflict')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open Conflict Studio/i })).toBeInTheDocument();
    unmountConflict();

    // 3. Pending operation is normal delivery (not a failure).
    const pendingOp: ProjectOperationSummary = {
      ...ackOp,
      status: 'pending',
      processedAt: null,
      resultRevision: null,
    };
    const { unmount: unmountPending } = renderSheet(pendingOp, null, 'recovery');
    expect(await screen.findByText('Normal delivery in progress')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open Push Sync/i })).toBeInTheDocument();
    unmountPending();

    // 4. Rejected operation exposes linked correction with human-readable label.
    const rejectedOp: ProjectOperationSummary = {
      ...ackOp,
      status: 'rejected',
      resultRevision: null,
      errorCode: 'RECORD_NOT_FOUND',
    };
    renderSheet(rejectedOp, null, 'recovery');
    expect(await screen.findByText('Linked correction required')).toBeInTheDocument();
    expect(screen.getByText('Create linked correction')).toBeInTheDocument();
    expect(screen.queryByText('create_linked_correction')).not.toBeInTheDocument();
  }, 20_000);

  it('renders mobile OperationCard with real fields only and applies/resets OperationsFilterDrawer draft state', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onApply = vi.fn();
    const onReset = vi.fn();
    const onOpenChange = vi.fn();

    const op: ProjectOperationSummary = {
      operationId: '9ec6dfcd-73bb-4ead-b584-3eb2bd0a4be6',
      collectionId: '00000000-0000-4000-8000-000000000d10',
      collectionName: 'Orders',
      collectionSlug: 'orders',
      recordId: '31251719-0303-42e5-b10d-56087a67e0cb',
      deviceId: '00000000-0000-4000-8000-000000000c10',
      operationType: 'create',
      baseRevision: null,
      resultRevision: 1,
      protocolVersion: 1,
      status: 'applied',
      payloadHash: 'a'.repeat(64),
      receivedAt: '2027-01-01T16:02:59.000Z',
      processedAt: '2027-01-01T16:03:00.000Z',
      errorCode: null,
    };

    const { container, unmount } = render(
      <ThemeProvider defaultMode="dark">
        <MotionProvider>
          <TooltipProvider>
            <ToastProvider>
              <OperationCard operation={op} deviceName="Field Tablet" onSelect={onSelect} />
            </ToastProvider>
          </TooltipProvider>
        </MotionProvider>
      </ThemeProvider>,
    );

    expect(screen.getByText('Record creation')).toBeInTheDocument();
    expect(screen.getByText(/9ec6dfcd…4be6/)).toBeInTheDocument();
    expect(screen.getByText('Acknowledged')).toBeInTheDocument();
    expect(screen.getByText('Field Tablet')).toBeInTheDocument();
    expect(screen.getByText('— → 1')).toBeInTheDocument();
    // Never fabricates push attempt counts not backed by public.sync_operations.
    expect(screen.queryByText(/Push attempts/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Record creation/i }));
    expect(onSelect).toHaveBeenCalledWith(op);

    const cardAxe = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(cardAxe.violations).toEqual([]);
    unmount();

    render(
      <ThemeProvider defaultMode="dark">
        <MotionProvider>
          <TooltipProvider>
            <ToastProvider>
              <OperationsFilterDrawer
                open
                onOpenChange={onOpenChange}
                projectName="Offline Replica"
                filters={DEFAULT_OPERATION_FILTERS}
                deviceOptions={[{ id: 'dev-1', name: 'Field Tablet', deviceProfile: 'tablet', replicaId: 'r-1' }]}
                collectionOptions={[{ id: 'col-1', name: 'Orders', slug: 'orders' }]}
                onApply={onApply}
                onReset={onReset}
              />
            </ToastProvider>
          </TooltipProvider>
        </MotionProvider>
      </ThemeProvider>,
    );

    expect(await screen.findByText('Filters')).toBeInTheDocument();
    expect(screen.getByText('Offline Replica')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));
    expect(onApply).toHaveBeenCalledWith(DEFAULT_OPERATION_FILTERS);
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(onReset).toHaveBeenCalled();
  }, 15_000);
});
