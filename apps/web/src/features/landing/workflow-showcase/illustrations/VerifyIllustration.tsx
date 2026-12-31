import type { StageIllustrationProps } from './BuildIllustration';
import { ReplicaStack } from '../../illustrations/ReplicaStack';

export function VerifyIllustration({ playing, reducedMotion, label }: StageIllustrationProps) {
  return (
    <svg
      viewBox="0 0 560 460"
      fill="none"
      role="img"
      aria-label={label}
      data-playing={playing ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="wf-stage-svg h-full w-full select-none"
    >
      {[99, 280, 461].map((x, i) => (
        <g key={x} transform={`translate(${x} 226)`}>
          <g
            className={i === 0 ? 'wf-anim-align-left' : i === 2 ? 'wf-anim-align-right' : undefined}
          >
            <g transform="scale(.5)">
              <ReplicaStack state="converged" />
            </g>
            <g transform="translate(0 -100)">
              <g className="wf-anim-verify">
                <circle r="24" cy="4" fill="#095441" />
                <circle r="24" fill="var(--success)" stroke="#e5fff0" />
                <path
                  d="M-10 0 L-3 7 L11 -7"
                  style={{ animationDelay: `${i * 0.32}s` }}
                  stroke="#093328"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            </g>
          </g>
        </g>
      ))}
    </svg>
  );
}
