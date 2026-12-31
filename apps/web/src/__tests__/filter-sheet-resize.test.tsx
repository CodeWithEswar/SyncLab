import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useCloseFilterSheetOnDesktop } from '../features/workspaces/useCloseFilterSheetOnDesktop';

function Harness({ open, onClose }: { readonly open: boolean; readonly onClose: () => void }) {
  const ref = useCloseFilterSheetOnDesktop(open, onClose);
  return (
    <div>
      <div ref={ref} data-testid="trigger-wrap" style={{ display: 'flex' }}>
        Filters
      </div>
    </div>
  );
}

describe('useCloseFilterSheetOnDesktop', () => {
  it('closes the mobile filter sheet when the trigger container becomes hidden on resize', () => {
    const onClose = vi.fn();
    render(<Harness open={true} onClose={onClose} />);
    expect(onClose).not.toHaveBeenCalled();

    const el = screen.getByTestId('trigger-wrap');
    el.style.display = 'none';
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not fire when the sheet is already closed', () => {
    const onClose = vi.fn();
    render(<Harness open={false} onClose={onClose} />);

    const el = screen.getByTestId('trigger-wrap');
    el.style.display = 'none';
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });

    expect(onClose).not.toHaveBeenCalled();
  });
});
