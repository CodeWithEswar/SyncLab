import { cn } from '@synclab/ui';

export type BrandIconName =
  | 'nodejs'
  | 'typescript'
  | 'javascript'
  | 'react'
  | 'npm'
  | 'pnpm'
  | 'yarn'
  | 'bun'
  | 'sqlite'
  | 'postgresql'
  | 'supabase'
  | 'github'
  | 'vite'
  | 'zod';

/**
 * Lightweight, offline-safe official-color developer brand icons for SDK docs.
 * General interface icons continue using Hugeicons via @synclab/ui `<Icon />`.
 * Decorative by default (`aria-hidden="true"`) when paired with visible text.
 */
export function BrandIcon({
  name,
  size = 18,
  className,
  label,
}: {
  readonly name: BrandIconName;
  readonly size?: number;
  readonly className?: string;
  readonly label?: string;
}) {
  const a11y = label
    ? { role: 'img' as const, 'aria-label': label }
    : { 'aria-hidden': true as const };

  return (
    <svg
      width={size}
      height={size}
      viewBox={name === 'zod' ? '0 0 256 203' : '0 0 24 24'}
      fill="none"
      className={cn('shrink-0', className)}
      {...a11y}
    >
      {name === 'nodejs' && (
        <>
          <path d="M12 2 20.66 7v10L12 22 3.34 17V7L12 2Z" fill="#5FA04E" />
          <path
            d="M12 6.8 16.5 9.4v5.2L12 17.2l-4.5-2.6V9.4L12 6.8Z"
            fill="#fff"
            fillOpacity="0.92"
          />
          <path d="M12 8.7v6.6" stroke="#5FA04E" strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
      {name === 'typescript' && (
        <>
          <rect width="20" height="20" x="2" y="2" rx="3" fill="#3178C6" />
          <path
            d="M6.4 11.4h5.4M9.1 11.4v6.7M17.6 12.6c-.45-.55-1.1-.85-1.95-.85-1.2 0-2 .65-2 1.6 0 1.05.75 1.4 2.1 1.75 1.35.35 2.15.8 2.15 2 0 1.25-1.05 2.05-2.6 2.05-1.15 0-2.05-.4-2.6-1.1"
            stroke="#fff"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {name === 'javascript' && (
        <>
          <rect width="20" height="20" x="2" y="2" rx="3" fill="#F7DF1E" />
          <path
            d="M11 11v5.2c0 1.3-.75 1.95-1.85 1.95-.7 0-1.25-.28-1.6-.8M17.5 12.4c-.4-.5-1-.8-1.8-.8-1.05 0-1.75.58-1.75 1.42 0 .95.68 1.28 1.85 1.6 1.2.32 1.95.75 1.95 1.82 0 1.12-.95 1.8-2.3 1.8-1 0-1.78-.34-2.25-.98"
            stroke="#18181b"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {name === 'react' && (
        <>
          <circle cx="12" cy="12" r="2.1" fill="#61DAFB" />
          <g stroke="#61DAFB" strokeWidth="1.3">
            <ellipse cx="12" cy="12" rx="9.5" ry="3.7" />
            <ellipse cx="12" cy="12" rx="9.5" ry="3.7" transform="rotate(60 12 12)" />
            <ellipse cx="12" cy="12" rx="9.5" ry="3.7" transform="rotate(120 12 12)" />
          </g>
        </>
      )}
      {name === 'npm' && (
        <>
          <rect width="20" height="20" x="2" y="2" rx="2.5" fill="#CB3837" />
          <path d="M6 6h12v12h-3V9h-3v9H6V6Z" fill="#fff" />
        </>
      )}
      {name === 'pnpm' && (
        <>
          <rect x="2.5" y="2.5" width="5.5" height="5.5" rx="0.8" fill="#F9AD00" />
          <rect x="9.25" y="2.5" width="5.5" height="5.5" rx="0.8" fill="#F9AD00" />
          <rect x="16" y="2.5" width="5.5" height="5.5" rx="0.8" fill="#F9AD00" />
          <rect x="9.25" y="9.25" width="5.5" height="5.5" rx="0.8" fill="#F9AD00" />
          <rect x="16" y="9.25" width="5.5" height="5.5" rx="0.8" fill="#F9AD00" />
          <rect x="2.5" y="16" width="5.5" height="5.5" rx="0.8" fill="#71717a" />
          <rect x="9.25" y="16" width="5.5" height="5.5" rx="0.8" fill="#71717a" />
          <rect x="16" y="16" width="5.5" height="5.5" rx="0.8" fill="#71717a" />
        </>
      )}
      {name === 'yarn' && (
        <>
          <circle cx="12" cy="12" r="9.5" fill="#2C8EBB" />
          <path
            d="M8.5 16.5c2.2-.8 4-2.4 5-4.8.6-1.4.4-3-.4-4-.9-1.1-2.5-1.1-3.3.1-.7 1-.6 2.5.4 3.4M10.5 15.8c1.5.5 3.6.3 5.2-.6M7.6 13.4c.5-.2 1.2-.2 1.8 0"
            stroke="#fff"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {name === 'bun' && (
        <>
          <ellipse cx="12" cy="13.2" rx="9" ry="7.1" fill="#FBF0DF" stroke="#18181b" strokeWidth="1.2" />
          <circle cx="8.8" cy="12.8" r="1.15" fill="#18181b" />
          <circle cx="15.2" cy="12.8" r="1.15" fill="#18181b" />
          <ellipse cx="6.8" cy="14.6" rx="1.25" ry="0.7" fill="#F8A4B8" />
          <ellipse cx="17.2" cy="14.6" rx="1.25" ry="0.7" fill="#F8A4B8" />
          <path d="M10.3 15.3c.7.7 2.7.7 3.4 0" stroke="#18181b" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M9.6 6.7c.8-.9 1.6-1.1 2.4-.3.8-.8 1.6-.6 2.4.3" stroke="#C59B6D" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
      {name === 'sqlite' && (
        <>
          <rect width="20" height="20" x="2" y="2" rx="3.5" fill="#0F80CC" />
          <path
            d="M15.8 6.4c-3.1 1-5.6 4.2-6.6 8.3l-.9 3c1.6-2.4 3.5-4.3 5.5-5.6-1.1-.1-2 .1-2.8.5 1.9-1.5 4.2-2.2 6.8-2-.8-1.4-1.3-2.8-2-4.2Z"
            fill="#fff"
          />
          <ellipse cx="12" cy="17.5" rx="5.5" ry="1.6" fill="#fff" fillOpacity="0.35" />
        </>
      )}
      {name === 'postgresql' && (
        <>
          <circle cx="12" cy="12" r="9.5" fill="#336791" />
          <path
            d="M8.5 11.2c0-2.1 1.6-3.7 3.7-3.7s3.7 1.6 3.7 3.7c0 2.3-.9 4.5-2.1 5.6-.6.5-1.1.3-1.2-.4l-.2-1.8c-.4.1-.8.2-1.3.2-1.5 0-2.6-1.4-2.6-3.6Z"
            stroke="#fff"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <circle cx="11.2" cy="10.4" r="0.8" fill="#fff" />
          <circle cx="13.7" cy="10.4" r="0.8" fill="#fff" />
        </>
      )}
      {name === 'supabase' && (
        <>
          <path
            d="M13.6 21.1c-.5.7-1.6.3-1.6-.5v-6.9h7.6c1 0 1.6 1.2.9 2l-6.9 5.4Z"
            fill="#3ECF8E"
          />
          <path
            d="M10.4 2.9c.5-.7 1.6-.3 1.6.5v6.9H4.4c-1 0-1.6-1.2-.9-2l6.9-5.4Z"
            fill="#249361"
          />
        </>
      )}
      {name === 'github' && (
        <path
          fill="currentColor"
          d="M12 2.2a9.8 9.8 0 0 0-3.1 19.1c.49.09.67-.21.67-.47v-1.65c-2.73.59-3.3-1.31-3.3-1.31-.45-1.14-1.09-1.44-1.09-1.44-.89-.61.07-.6.07-.6.98.07 1.5 1.01 1.5 1.01.87 1.5 2.29 1.07 2.85.81.09-.63.34-1.07.62-1.31-2.18-.25-4.47-1.09-4.47-4.85 0-1.07.38-1.95 1.01-2.63-.1-.25-.44-1.24.1-2.59 0 0 .83-.27 2.7 1a9.4 9.4 0 0 1 4.92 0c1.87-1.27 2.7-1 2.7-1 .54 1.35.2 2.34.1 2.59.63.68 1.01 1.56 1.01 2.63 0 3.77-2.3 4.6-4.48 4.84.35.3.66.9.66 1.81v2.69c0 .26.18.57.68.47A9.8 9.8 0 0 0 12 2.2Z"
        />
      )}
      {name === 'vite' && (
        <>
          <path d="M21 5.2 12.6 20.5a.7.7 0 0 1-1.2 0L3 5.2a.65.65 0 0 1 .7-.94l8.3 1.48 8.3-1.48a.65.65 0 0 1 .7.94Z" fill="#646CFF" />
          <path d="M16.1 3.4 9.8 4.65l-.35 6.4 2.15-.5-.6 3.9 2.3-4.65-1.9.35 1.4-4.3 3.3-2.45Z" fill="#FFD62E" />
        </>
      )}
      {name === 'zod' && (
        <g transform="translate(2 1.51)">
          <path
            fill="#18253F"
            d="M58.816 12.522h136.278l39.933 41.691l-112.989 126.553L16.957 54.213z"
          />
          <path
            fill="#274D82"
            d="M149.427 150.875H96.013l-24.124-29.534l68.364-.002l.002-4.19h39.078z"
          />
          <path
            fill="#274D82"
            d="M223.56 42.323L76.178 127.414l-19.226-24.052l114.099-65.877l-2.096-3.631l30.391-17.546zm-78.964-29.759L33.93 76.457L16.719 54.972l74.095-42.779z"
          />
          <path
            fill="#3068b7"
            d="M200.42 0H53.63L0 53.355l121.76 146.624l9.714-10.9L252 53.857zm-5.362 12.562l39.84 41.6l-112.8 126.558L17 54.162l41.815-41.6z"
          />
        </g>
      )}
    </svg>
  );
}
