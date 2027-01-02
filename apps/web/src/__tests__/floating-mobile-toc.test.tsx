import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { FloatingMobileToc } from '../features/docs/FloatingMobileToc';

const HEADINGS = [
  { id: 'overview', text: 'Overview', level: 2 },
  { id: 'usage', text: 'Usage', level: 2 },
  { id: 'examples', text: 'Examples', level: 3 },
];

function Harness({
  articleKey = 'article-a',
  headings = HEADINGS,
  onSelect = vi.fn(),
}: {
  readonly articleKey?: string;
  readonly headings?: typeof HEADINGS;
  readonly onSelect?: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <FloatingMobileToc
      headings={headings}
      activeHeadingId="usage"
      open={open}
      onOpenChange={setOpen}
      onSelectHeading={onSelect}
      scrollProgress={0.5}
      isScrollable
      articleKey={articleKey}
    />
  );
}

describe('FloatingMobileToc', () => {
  it('opens anchored panel, reflects active heading, closes on selection/Escape/close button, and passes axe-core', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const { container } = render(<Harness onSelect={onSelect} />);

    const trigger = screen.getByRole('button', { name: 'On this page' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByText('50%')).toBeInTheDocument();

    const activeBtn = screen.getByRole('button', { name: 'Usage' });
    expect(activeBtn).toHaveAttribute('aria-current', 'location');

    const axeResults = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(axeResults.violations).toEqual([]);

    // Selecting a heading invokes callback and closes the panel
    await user.click(screen.getByRole('button', { name: 'Examples' }));
    expect(onSelect).toHaveBeenCalledWith('examples');
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));

    // Reopen and dismiss via Escape
    await user.click(trigger);
    expect(await screen.findByRole('button', { name: 'Close table of contents' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));

    // Reopen and dismiss via close icon button
    await user.click(trigger);
    await user.click(await screen.findByRole('button', { name: 'Close table of contents' }));
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
  });

  it('hides the trigger when an article has no headings', () => {
    const { container } = render(<Harness headings={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('auto-closes when articleKey changes', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness articleKey="a" />);
    const trigger = screen.getByRole('button', { name: 'On this page' });
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    rerender(<Harness articleKey="b" />);
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
  });
});
