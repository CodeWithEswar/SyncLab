import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EnvValidationError } from '@synclab/config';
import { App } from '../App';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { loadWebConfig } from '../env';

describe('@synclab/web foundation', () => {
  it('renders project identity and honest Phase 01 status', () => {
    const config = loadWebConfig({
      VITE_APP_NAME: 'SyncLab',
      VITE_API_BASE_URL: 'http://localhost:4000/',
    });

    render(<App config={config} />);

    expect(screen.getByRole('heading', { name: 'SyncLab' })).toBeInTheDocument();
    expect(screen.getByText('Break the network. Trust the data.')).toBeInTheDocument();
    expect(screen.getByText('http://localhost:4000')).toBeInTheDocument();
    expect(screen.getByText('Not implemented yet')).toBeInTheDocument();
  });

  it('catches rendering errors inside ErrorBoundary and displays recovery controls', () => {
    function BrokenComponent(): never {
      throw new Error('Boom in render');
    }

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      render(
        <ErrorBoundary>
          <BrokenComponent />
        </ErrorBoundary>,
      );

      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('rejects non-http API URLs during frontend env validation', () => {
    expect(() =>
      loadWebConfig({
        VITE_APP_NAME: 'SyncLab',
        VITE_API_BASE_URL: 'javascript:alert(1)',
      }),
    ).toThrow(EnvValidationError);
  });
});
