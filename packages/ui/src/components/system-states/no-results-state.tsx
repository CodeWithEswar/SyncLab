import { Icon } from '../../icons/index.js';
import { Button } from '../primitives/Button.js';
import { SystemState } from './system-state.js';
import type { SystemStateScope } from './types.js';

export interface NoResultsStateProps {
  readonly query?: string;
  readonly onClear?: () => void;
  readonly clearLabel?: string;
  readonly scope?: SystemStateScope;
  readonly className?: string;
}

/**
 * Compact search/filter empty state distinct from missing datasets or unavailable APIs.
 */
export function NoResultsState({
  query,
  onClear,
  clearLabel = 'Clear filters',
  scope = 'panel',
  className,
}: NoResultsStateProps) {
  return (
    <SystemState
      illustration="no-search-results"
      illustrationSize="sm"
      title="No matching results"
      titleAs="h3"
      description={
        query
          ? `No items matched "${query.slice(0, 64)}". Try different keywords or clear your filters.`
          : 'Try adjusting your search query or clearing active filters.'
      }
      scope={scope}
      primaryAction={
        onClear ? (
          <Button
            variant="outline"
            size="sm"
            onClick={onClear}
            leadingIcon={<Icon name="close" size={14} />}
          >
            {clearLabel}
          </Button>
        ) : undefined
      }
      className={className}
    />
  );
}
