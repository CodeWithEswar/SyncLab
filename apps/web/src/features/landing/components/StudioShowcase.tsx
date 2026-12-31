import { Link } from 'react-router';
import { Button, Icon } from '@synclab/ui';
import { STUDIO_LINKS } from '../data/landing-content';
import {
  ChaosFaultIllustration,
  CrdtMergeIllustration,
  ExplodedStorageIllustration,
  IdempotencyFunnelIllustration,
  ThreeWayDiffIllustration,
  TimeMachineIllustration,
} from '../illustrations/LandingIllustrations';
import { OfflinePreview } from './OfflinePreview';
import { InteractiveSyncDemo } from './InteractiveSyncDemo';

const storage = {
  title: 'Keep working offline',
  description:
    'Save each edit, its revision history and its outgoing operation in a single SQLite transaction.',
  route: '/storage',
  cta: 'Inspect local storage',
  illustration: ExplodedStorageIllustration,
};
const retries = {
  title: 'Retry a write safely',
  description:
    'With at-least-once delivery, retries can arrive twice. A saved receipt prevents duplicate writes.',
  route: '/sync',
  cta: 'Inspect Sync Studio',
  illustration: IdempotencyFunnelIllustration,
};
const conflicts = {
  title: 'Compare conflicting edits',
  description:
    'See the original record beside both edits. Merge compatible changes and review fields where the edits disagree.',
  route: '/conflicts',
  cta: 'Open Conflict Studio',
  illustration: ThreeWayDiffIllustration,
};
const crdts = {
  title: 'Merge across devices',
  description:
    'Try counters, sets and maps that converge even when updates arrive in a different order.',
  route: '/crdt',
  cta: 'Explore CRDT Studio',
  illustration: CrdtMergeIllustration,
};
const chaos = {
  title: 'Test a bad connection',
  description:
    'Delay packets, drop responses or disconnect a virtual device. Reuse the same seed to repeat the experiment.',
  route: '/chaos',
  cta: 'Open Chaos Studio',
  illustration: ChaosFaultIllustration,
};
const replay = {
  title: 'Rewind a failure',
  description:
    'Find the first event where replicas disagree. Fork the timeline to try a different recovery without changing the original run.',
  route: '/time-machine',
  cta: 'Open Time Machine',
  illustration: TimeMachineIllustration,
};

function StudioCard({
  studio,
  artBelow = false,
}: {
  readonly studio: typeof storage;
  readonly artBelow?: boolean;
}) {
  const Illustration = studio.illustration;
  return (
    <article
      aria-label={studio.title}
      className="sl-panel flex min-w-0 flex-col items-center justify-between gap-6 px-4 py-10 text-center sm:px-8 lg:px-12 lg:py-14"
    >
      <div
        className={`flex aspect-[3/2] w-full max-w-md items-center ${artBelow ? 'sm:order-last' : ''}`}
      >
        <Illustration />
      </div>
      <div className="max-w-sm">
        <h3 className="sl-subtitle">{studio.title}</h3>
        <p className="sl-description">{studio.description}</p>
        <Link to={studio.route} className="sl-link">
          {studio.cta} <Icon name="arrowRight" size={15} />
        </Link>
      </div>
    </article>
  );
}

export function StudioShowcase() {
  return (
    <section aria-labelledby="studios-title" className="sl-container sl-band">
      <div className="text-center">
        <h2 id="studios-title" className="sl-title">
          A lab for offline-first apps
        </h2>
        <ul className="my-6 flex flex-wrap justify-center gap-x-6 gap-y-3">
          {STUDIO_LINKS.map((tool) => (
            <li key={tool.href}>
              <Link
                className="inline-flex items-center gap-2 text-sm font-medium hover:underline"
                to={tool.href}
              >
                <Icon name={tool.icon} size={18} /> {tool.title}
              </Link>
            </li>
          ))}
        </ul>
        <Button asChild size="lg" className="rounded-full">
          <Link to="/playground">
            Open playground <Icon name="arrowRight" size={16} />
          </Link>
        </Button>
      </div>
      <div className="mt-12 grid gap-4 md:grid-cols-2 lg:mt-20 lg:gap-10">
        <StudioCard studio={storage} />
        <StudioCard studio={retries} />
        <section id="demo" className="sl-panel min-w-0 px-4 py-10 sm:px-8 md:col-span-2 lg:p-14">
          <div className="mx-auto mb-10 max-w-lg text-center">
            <h3 className="sl-subtitle">What if the receipt gets lost?</h3>
            <p className="sl-description">
              Two devices sell from the same stock. Follow one sale, then try changing the retry
              policy in this local simulation.
            </p>
          </div>
          <InteractiveSyncDemo />
        </section>
        <StudioCard studio={conflicts} artBelow />
        <StudioCard studio={crdts} />
        <div className="min-w-0 md:col-span-2">
          <OfflinePreview />
        </div>
        <StudioCard studio={chaos} />
        <StudioCard studio={replay} artBelow />
      </div>
    </section>
  );
}
