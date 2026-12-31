import { Link } from 'react-router';
import { Button, Icon } from '@synclab/ui';
import { ExampleArt } from './illustrations/ExampleArt';
import { BenchmarkSection } from './components/BenchmarkSection';
import { CapabilityStrip } from './components/CapabilityStrip';
import { DeveloperTools } from './components/DeveloperTools';
import { EditorialHero } from './components/EditorialHero';
import { FaqAccordion } from './components/FaqAccordion';
import { PublicFooter } from './components/PublicFooter';
import { PublicHeader } from './components/PublicHeader';
import { StudioShowcase } from './components/StudioShowcase';
import { TechnicalDetails } from './components/TechnicalDetails';
import { LANDING_FAQ, REAL_WORLD_SOLUTIONS, VERIFIED_METRICS } from './data/landing-content';
import { EngineeringWorkflowSection } from './workflow-showcase/EngineeringWorkflowSection';
import './styles/landing.css';
import './styles/preview.css';

function ProjectResults() {
  return (
    <section
      aria-label="Verified repository metrics"
      className="sl-container grid grid-cols-2 gap-x-4 gap-y-10 border-b border-[var(--border)] pb-16 text-center lg:grid-cols-4"
    >
      {VERIFIED_METRICS.map((metric) => (
        <div key={metric.label}>
          <p className="text-[clamp(2rem,5vw,4rem)] font-semibold leading-tight tracking-[-0.045em]">
            {metric.value}
          </p>
          <p className="mt-3 text-sm font-medium sm:text-base">{metric.label}</p>
          <p className="mx-auto mt-2 max-w-52 text-sm text-[var(--foreground-muted)]">
            {metric.detail}
          </p>
        </div>
      ))}
    </section>
  );
}

function Examples() {
  return (
    <section id="solutions" className="sl-container sl-band">
      <div className="text-center">
        <h2 className="sl-title">See what happens offline</h2>
        <p className="sl-description">Explore four apps where a missed update matters.</p>
        <Button asChild className="mt-6 rounded-full" size="lg">
          <Link to="/examples">
            Browse examples <Icon name="arrowRight" size={16} />
          </Link>
        </Button>
      </div>
      <div className="mt-12 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {REAL_WORLD_SOLUTIONS.map((example) => (
          <Link key={example.id} to={example.route} className="sl-example sl-panel block px-6 py-8">
            <ExampleArt subject={example.id} />
            <div className="mb-4 flex items-center gap-3">
              <h3 className="text-xl font-semibold tracking-tight">{example.title}</h3>
              <Icon name="arrowRight" size={16} className="ml-auto" />
            </div>
            <p className="text-sm leading-relaxed">{example.challenge}</p>
            <p className="mt-4 text-sm leading-relaxed text-[var(--foreground-muted)]">
              {example.guarantee}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function LandingPage() {
  return (
    <div className="sl-landing scrollbar-premium min-h-screen overflow-x-clip bg-[var(--background)] text-[var(--foreground)]">
      <PublicHeader />
      <main>
        <EditorialHero />
        <EngineeringWorkflowSection />
        <DeveloperTools />
        <StudioShowcase />
        <TechnicalDetails />
        <BenchmarkSection />
        <ProjectResults />
        <Examples />
        <section
          id="faq"
          className="sl-container grid gap-8 border-t border-[var(--border)] pt-16 lg:grid-cols-[2fr_3fr] lg:gap-16"
        >
          <div>
            <h2 className="sl-title max-w-md">Frequently asked questions</h2>
            <Link className="sl-link" to="/docs">
              Explore the docs <Icon name="arrowRight" size={15} />
            </Link>
          </div>
          <FaqAccordion items={LANDING_FAQ} />
        </section>
        <section className="sl-closing relative isolate overflow-hidden px-4 text-center">
          <div className="sl-closing-echo" aria-hidden="true" />
          <h2 className="text-[clamp(2.5rem,6vw,4rem)] font-semibold leading-[1.06] tracking-[-0.045em]">
            Ready to break
            <br />
            the network?
          </h2>
          <Button asChild className="mt-8 h-12 rounded-full px-6 text-base">
            <Link to="/overview">
              Launch SyncLab <Icon name="arrowRight" size={18} />
            </Link>
          </Button>
        </section>
        <CapabilityStrip />
      </main>
      <PublicFooter />
    </div>
  );
}
