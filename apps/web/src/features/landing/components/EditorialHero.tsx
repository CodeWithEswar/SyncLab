import { Link } from 'react-router';
import { Badge, Button, Icon } from '@synclab/ui';
import { HeroNetworkGraphic } from './HeroNetworkGraphic';
import { HeroTechnologyRail } from './HeroTechnologyRail';

export function EditorialHero() {
  return (
    <section aria-label="SyncLab introduction" className="sl-hero-wash">
      <div className="sl-container grid items-center gap-y-6 py-4 pb-12 text-center lg:grid-cols-[30%_40%_30%] lg:py-6 lg:text-left">
        <div className="min-w-0">
          <h1 className="text-[clamp(2rem,10vw,3rem)] font-semibold leading-[1.08] tracking-[-0.045em] lg:text-[min(3.12vw,2.625rem)]">
            <span className="block">Break the network.</span>{' '}
            <span className="block">Trust the data.</span>
          </h1>
          <div className="mx-auto mt-6 flex max-w-md flex-col gap-2 sm:flex-row sm:justify-center lg:justify-start">
            <Button
              asChild
              className="h-10 lg:text-[0.8125rem] xl:text-sm rounded-full px-3 xl:px-4 font-semibold"
            >
              <Link to="/playground">
                Launch playground <Icon name="arrowRight" size={16} />
              </Link>
            </Button>
            <Button
              asChild
              variant="secondary"
              className="h-10 lg:text-[0.8125rem] xl:text-sm rounded-full border-transparent px-3 xl:px-4"
            >
              <Link to="/docs">Read docs</Link>
            </Button>
          </div>
        </div>

        <div className="order-first min-w-0 lg:order-none">
          <HeroNetworkGraphic
            paused={false}
            className="max-w-[min(86vw,380px)] lg:max-w-[min(100%,max(360px,58svh))]"
          />
        </div>

        <div className="mx-auto flex max-w-md flex-col-reverse items-center gap-6 lg:flex-col lg:items-start lg:pl-6">
          <Link
            to="/recruiter"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] p-1 pr-3 text-xs text-[var(--foreground-secondary)] hover:border-[var(--border-strong)]"
          >
            <Badge size="compact" tone="success" dot pill>
              Alpha
            </Badge>
            Take the 60s tour <Icon name="arrowRight" size={13} />
          </Link>
          <p className="text-base leading-[1.45] text-[var(--foreground-secondary)]">
            Build offline-first apps with SyncLab. Disconnect devices, replay failed requests, and
            see how your data comes back in sync.
          </p>
        </div>
      </div>
      <HeroTechnologyRail />
    </section>
  );
}
