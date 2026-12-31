import { useId } from 'react';

export function ViteMark() {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" fill="none" className="h-[66%] w-[66%]" aria-hidden="true">
      <defs>
        <linearGradient
          id={id + '-sl-vite-a'}
          x1="5"
          y1="6"
          x2="21"
          y2="27"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#41D1FF" />
          <stop offset="1" stopColor="#BD34FE" />
        </linearGradient>
        <linearGradient
          id={id + '-sl-vite-b'}
          x1="17"
          y1="4"
          x2="18"
          y2="21"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FFEA83" />
          <stop offset="0.18" stopColor="#FFDD35" />
          <stop offset="1" stopColor="#FFA800" />
        </linearGradient>
      </defs>
      <path
        d="M27.3 7.6 16.6 26.8c-.3.5-1 .5-1.3 0L4.7 7.6c-.3-.5.1-1.1.7-1l10.5 1.9c.1 0 .2 0 .3 0l10.4-1.9c.6-.1 1 .5.7 1Z"
        fill={`url(#${id}-sl-vite-a)`}
      />
      <path
        d="m21.3 4.5-7.8 1.5c-.2 0-.3.2-.3.3l-.5 8.1c0 .2.2.4.4.3l2.2-.5c.2 0 .4.1.4.3l-.6 3.2c-.1.2.1.4.3.3l1.3-.4c.2-.1.4.1.4.3l-1 5c-.1.3.3.5.5.2l.1-.2 6.5-12.9c.1-.2-.1-.5-.3-.4l-2.2.4c-.2 0-.4-.2-.3-.4l1.4-4.7c.1-.2-.1-.4-.3-.4Z"
        fill={`url(#${id}-sl-vite-b)`}
      />
    </svg>
  );
}

export function SqliteMark() {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" fill="none" className="h-[68%] w-[68%]" aria-hidden="true">
      <rect x="4" y="4" width="21" height="22" rx="4" fill="#0F80CC" />
      <rect x="4" y="4" width="21" height="22" rx="4" fill={`url(#${id}-sl-sqlite-fade)`} />
      <defs>
        <linearGradient
          id={id + '-sl-sqlite-fade'}
          x1="14"
          y1="4"
          x2="14"
          y2="26"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#97D9F6" stopOpacity="0.6" />
          <stop offset="0.55" stopColor="#0F80CC" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M25.6 5.2c-3.8 1.5-8.4 7.7-10.6 15.8l-1.5 5.4c.5-.2 1.2-1.2 1.7-2.2 1.7-3.4 4.2-6.5 7.4-8.8-2.4 1.9-4.5 4.4-6.1 7.3-.4.8-.7 1.6-.9 2.3 1.4-2.1 4.4-4.9 6.6-6.9 2.4-2.2 4.1-6.5 4.3-10.4.1-1.3-.1-2.2-.9-2.5Z"
        fill="#003B57"
      />
    </svg>
  );
}

export function TurborepoMark() {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" fill="none" className="h-[66%] w-[66%]" aria-hidden="true">
      <defs>
        <linearGradient
          id={id + '-sl-turbo'}
          x1="6"
          y1="6"
          x2="26"
          y2="26"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FF1E56" />
          <stop offset="1" stopColor="#0099F7" />
        </linearGradient>
      </defs>
      <path
        d="M16.9 5.3A10.7 10.7 0 1 1 5.3 16.9h3.4a7.3 7.3 0 1 0 8.2-8.2V5.3Z"
        fill={`url(#${id}-sl-turbo)`}
      />
      <circle cx="16" cy="16" r="4.2" fill="#FFFFFF" />
    </svg>
  );
}
