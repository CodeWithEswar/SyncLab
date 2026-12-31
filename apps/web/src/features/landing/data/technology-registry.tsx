import type { ReactNode } from 'react';
import { SqliteMark, TurborepoMark, ViteMark } from '../components/TechnologyMarks';

export interface TechnologyItem {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  /** CSS background for the rounded 12px icon tile matching official brand palette. */
  readonly tileBg: string;
  /** Subtle border override for tiles that need contrast against light/dark hero canvas. */
  readonly lightBorder?: boolean;
  /** Accessible full-color inline brand SVG (zero external network requests). */
  readonly logo: ReactNode;
}

/**
 * Verified SyncLab stack technologies with local full-color brand SVG marks.
 * Every entry corresponds to an actual dependency in this monorepo (no Playwright).
 */
export const TECHNOLOGY_REGISTRY: readonly TechnologyItem[] = [
  {
    id: 'typescript',
    name: 'TypeScript',
    category: 'Language',
    tileBg: 'linear-gradient(145deg, #4b95e8 0%, #3178c6 55%, #1f4f8c 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[68%] w-[68%]" aria-hidden="true">
        <path
          d="M17.9 16.5h-3.1v10.2h-2.6V16.5H9.1v-2.2h8.8v2.2Zm2.1 7.6c.7.5 1.7.9 2.7.9 1.2 0 1.9-.5 1.9-1.3 0-.7-.5-1.1-1.9-1.7-2-.8-3.2-1.8-3.2-3.5 0-2 1.6-3.4 4.2-3.4 1.2 0 2.2.3 2.9.6l-.6 2.1c-.5-.3-1.3-.6-2.3-.6-1.1 0-1.6.5-1.6 1.1 0 .7.6 1.1 2 1.6 2 .8 3.1 1.9 3.1 3.7 0 2-1.5 3.6-4.5 3.6-1.3 0-2.6-.3-3.3-.8l.6-2.2Z"
          fill="#FFFFFF"
        />
      </svg>
    ),
  },
  {
    id: 'react',
    name: 'React',
    category: 'UI Library',
    tileBg: 'linear-gradient(145deg, #1b3644 0%, #1c242b 58%, #101419 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[68%] w-[68%]" aria-hidden="true">
        <circle cx="16" cy="16" r="2.4" fill="#61DAFB" />
        <ellipse cx="16" cy="16" rx="11.5" ry="4.4" stroke="#61DAFB" strokeWidth="1.5" />
        <ellipse
          cx="16"
          cy="16"
          rx="11.5"
          ry="4.4"
          stroke="#61DAFB"
          strokeWidth="1.5"
          transform="rotate(60 16 16)"
        />
        <ellipse
          cx="16"
          cy="16"
          rx="11.5"
          ry="4.4"
          stroke="#61DAFB"
          strokeWidth="1.5"
          transform="rotate(120 16 16)"
        />
      </svg>
    ),
  },
  {
    id: 'vite',
    name: 'Vite',
    category: 'Build Tool',
    tileBg: 'linear-gradient(145deg, #3c2668 0%, #1f1b38 56%, #141225 100%)',
    logo: <ViteMark />,
  },
  {
    id: 'tailwindcss',
    name: 'Tailwind CSS',
    category: 'Styling',
    tileBg: 'linear-gradient(145deg, #134a6b 0%, #0f1f36 58%, #091322 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[68%] w-[68%]" aria-hidden="true">
        <path
          d="M16 9.5c-3.2 0-5.2 1.6-6 4.8 1.2-1.6 2.6-2.2 4.2-1.8.9.2 1.6.9 2.3 1.6 1.2 1.2 2.5 2.5 5.5 2.5 3.2 0 5.2-1.6 6-4.8-1.2 1.6-2.6 2.2-4.2 1.8-.9-.2-1.6-.9-2.3-1.6-1.2-1.2-2.5-2.5-5.5-2.5Zm-6 7.2c-3.2 0-5.2 1.6-6 4.8 1.2-1.6 2.6-2.2 4.2-1.8.9.2 1.6.9 2.3 1.6 1.2 1.2 2.5 2.5 5.5 2.5 3.2 0 5.2-1.6 6-4.8-1.2 1.6-2.6 2.2-4.2 1.8-.9-.2-1.6-.9-2.3-1.6-1.2-1.2-2.5-2.5-5.5-2.5Z"
          fill="#38BDF8"
        />
      </svg>
    ),
  },
  {
    id: 'shadcn-ui',
    name: 'shadcn/ui',
    category: 'UI Primitives',
    tileBg: 'linear-gradient(145deg, #2b2b30 0%, #141417 55%, #070709 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[64%] w-[64%]" aria-hidden="true">
        <path d="M24 16 16 24" stroke="#FAFAFA" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M22.5 6.5 6.5 22.5" stroke="#FAFAFA" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'sqlite',
    name: 'SQLite',
    category: 'Local Database',
    tileBg: 'linear-gradient(145deg, #e8f6ff 0%, #cdeafa 55%, #a7d5f0 100%)',
    lightBorder: true,
    logo: <SqliteMark />,
  },
  {
    id: 'postgresql',
    name: 'PostgreSQL',
    category: 'Cloud Database',
    tileBg: 'linear-gradient(145deg, #4b86b8 0%, #336791 56%, #1e4260 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[66%] w-[66%]" aria-hidden="true">
        <path
          d="M21.4 7.2c-1.7-.9-3.6-.8-5.1.1-1.6-.8-3.6-.8-5.2.2-2.6 1.6-3.7 5-2.8 8.3.6 2.3 1.8 4.2 3.2 5.2l.4 3.4c.2 1.3 1.4 2.1 2.7 1.8 1-.2 1.7-1 1.9-2l.3-1.9c.7.2 1.4.2 2.1.1.3 1.1 1.3 1.9 2.5 1.8 1.4-.1 2.4-1.3 2.3-2.7l-.4-3.7c1.2-2.1 1.8-4.7 1.2-7.1-.4-1.6-1.4-2.8-3.1-3.5Z"
          stroke="#FFFFFF"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <circle cx="13.2" cy="13.5" r="1.2" fill="#FFFFFF" />
        <circle cx="19.6" cy="13.5" r="1.2" fill="#FFFFFF" />
        <path
          d="M16.5 15.5c0 3.2-1 6.2-1 9.1"
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'supabase',
    name: 'Supabase',
    category: 'Auth & Postgres',
    tileBg: 'linear-gradient(145deg, #163b2d 0%, #12211d 55%, #0c1412 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[66%] w-[66%]" aria-hidden="true">
        <path d="M17.8 27.6c-.7.9-2.1.4-2.1-.7V17h9.5c1.7 0 2.6 2 1.6 3.3l-9 7.3Z" fill="#3ECF8E" />
        <path
          d="M14.2 4.4c.7-.9 2.1-.4 2.1.7V15H6.8c-1.7 0-2.6-2-1.6-3.3l9-7.3Z"
          fill="#3ECF8E"
          fillOpacity="0.82"
        />
      </svg>
    ),
  },
  {
    id: 'fastify',
    name: 'Fastify',
    category: 'API Framework',
    tileBg: 'linear-gradient(145deg, #2e2e34 0%, #161619 56%, #0a0a0c 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[68%] w-[68%]" aria-hidden="true">
        <path
          d="M16 5.5 6.5 11v10L16 26.5l9.5-5.5V11L16 5.5Z"
          stroke="#FAFAFA"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M11.5 13h9l-1.3 2.4h-5.3l-.5 1.8h4.7l-1.2 2.3H12.9L11.5 23"
          stroke="#FAFAFA"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'nodejs',
    name: 'Node.js',
    category: 'Runtime',
    tileBg: 'linear-gradient(145deg, #2a4d24 0%, #1b2f18 56%, #101b0e 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[68%] w-[68%]" aria-hidden="true">
        <path
          d="M16 4.8 6.4 10.3v11.4L16 27.2l9.6-5.5V10.3L16 4.8Z"
          fill="#5FA04E"
          fillOpacity="0.18"
          stroke="#5FA04E"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M16 10.5c2.9 0 5 1.8 5 4.4v1.4c0 2.5-1.8 4.2-4.6 4.2-1.8 0-3.2-.6-4-1.7l1.7-1.5c.5.7 1.3 1.1 2.2 1.1 1.4 0 2.3-.8 2.3-2.2v-1.2c0-1.4-.9-2.4-2.6-2.4-1.2 0-2.1.5-2.6 1.3l-1.9-1c.8-1.5 2.4-2.4 4.5-2.4Z"
          fill="#68B756"
        />
      </svg>
    ),
  },
  {
    id: 'turborepo',
    name: 'Turborepo',
    category: 'Monorepo',
    tileBg: 'linear-gradient(145deg, #3c1730 0%, #191529 56%, #0e1726 100%)',
    logo: <TurborepoMark />,
  },
  {
    id: 'pnpm',
    name: 'pnpm',
    category: 'Package Manager',
    tileBg: 'linear-gradient(145deg, #3d2c19 0%, #242124 55%, #161518 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[62%] w-[62%]" aria-hidden="true">
        <rect x="4" y="4" width="7" height="7" rx="1" fill="#F69220" />
        <rect x="12.5" y="4" width="7" height="7" rx="1" fill="#F69220" />
        <rect x="21" y="4" width="7" height="7" rx="1" fill="#F69220" />
        <rect x="12.5" y="12.5" width="7" height="7" rx="1" fill="#D4D4D8" />
        <rect x="21" y="12.5" width="7" height="7" rx="1" fill="#F69220" />
        <rect x="4" y="21" width="7" height="7" rx="1" fill="#D4D4D8" />
        <rect x="12.5" y="21" width="7" height="7" rx="1" fill="#D4D4D8" />
        <rect x="21" y="21" width="7" height="7" rx="1" fill="#D4D4D8" />
      </svg>
    ),
  },
  {
    id: 'vitest',
    name: 'Vitest',
    category: 'Testing',
    tileBg: 'linear-gradient(145deg, #38441a 0%, #222913 55%, #14190c 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[66%] w-[66%]" aria-hidden="true">
        <path
          d="M5.5 9.2 14.3 25c.7 1.3 2.6 1.3 3.4 0l8.8-15.8-8.2 3.2-2.3 4.5-2.3-4.5-8.2-3.2Z"
          fill="#729B1B"
        />
        <path d="m19.2 5.2-6.8 9.2h4.1l-1.4 7.4 6.9-9.5h-4l1.2-7.1Z" fill="#FCC72B" />
      </svg>
    ),
  },
  {
    id: 'shiki',
    name: 'Shiki',
    category: 'Syntax Highlighting',
    tileBg: 'linear-gradient(145deg, #36254d 0%, #1f1b2e 56%, #121521 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[64%] w-[64%]" aria-hidden="true">
        <path
          d="M11 8 5.5 16 11 24"
          stroke="#C792EA"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M21 8 26.5 16 21 24"
          stroke="#82AAFF"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="m17.8 7.5-3.6 17" stroke="#A5D6A7" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'monaco',
    name: 'Monaco Editor',
    category: 'Code Editor',
    tileBg: 'linear-gradient(145deg, #164069 0%, #182738 58%, #0f1621 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[64%] w-[64%]" aria-hidden="true">
        <path
          d="M21.8 5.2 11.4 15.6l-4.2-3.2-2.2 1.2L8.9 16 5 18.4l2.2 1.2 4.2-3.2 10.4 10.4 5-2.3V7.5l-5-2.3Z"
          fill="#007ACC"
        />
        <path d="M21.8 5.2v21.6l5-2.3V7.5l-5-2.3Z" fill="#1F9CF0" />
      </svg>
    ),
  },
  {
    id: 'zod',
    name: 'Zod',
    category: 'Schema Validation',
    tileBg: 'linear-gradient(145deg, #3164d4 0%, #1e3a8a 56%, #132257 100%)',
    logo: (
      <svg viewBox="0 0 32 32" fill="none" className="h-[66%] w-[66%]" aria-hidden="true">
        <path
          d="M9.5 8h13l4.5 5.5L16 25 5 13.5 9.5 8Z"
          fill="#3B82F6"
          fillOpacity="0.45"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M9 14.5h14l-11 6"
          stroke="#FFFFFF"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
];
