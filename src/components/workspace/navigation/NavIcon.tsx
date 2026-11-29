import type { WorkspaceNavIconName } from './navItems';

export interface NavIconProps {
  name: WorkspaceNavIconName;
  className?: string;
}

/**
 * Renders a crisp inline SVG icon for workspace navigation items.
 */
export function NavIcon({ name, className }: NavIconProps) {
  const commonProps = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    focusable: 'false' as const,
    className,
  };

  switch (name) {
    case 'executive':
      return <svg {...commonProps}><path d="M4 20V10m6 10V4m6 16v-7m5 7H2" /><path d="m14 6 3-3 4 3" /></svg>;
    case 'copilot':
      return <svg {...commonProps}><path d="M20 14a3 3 0 0 1-3 3H9l-5 4V6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3Z" /><path d="m12 6 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" /></svg>;
    case 'reports':
      return <svg {...commonProps}><path d="M14 3H5v18h14V8Z" /><path d="M14 3v5h5M8 12h8M8 16h6" /></svg>;
    case 'impact':
      return <svg {...commonProps}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><path d="m12 12 8-8m-4 0h4v4" /></svg>;
    case 'overview':
      return (
        <svg {...commonProps}>
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      );
    case 'imports':
      return (
        <svg {...commonProps}>
          <path d="M12 3v12" />
          <path d="m7 10 5 5 5-5" />
          <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
        </svg>
      );
    case 'cases':
      return (
        <svg {...commonProps}>
          <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1" />
          <path d="M9 12h6" />
          <path d="M9 16h4" />
        </svg>
      );
    case 'compliance':
      return (
        <svg {...commonProps}>
          <path d="M12 3 4 6.5v5.5c0 4.6 3.4 8.5 8 9.5 4.6-1 8-4.9 8-9.5V6.5L12 3Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case 'benchmark':
      return (
        <svg {...commonProps}>
          <path d="M4 20V10" />
          <path d="M10 20V4" />
          <path d="M16 20v-7" />
          <path d="M22 20H2" />
        </svg>
      );
    case 'process':
      return (
        <svg {...commonProps}>
          <circle cx="5" cy="12" r="2.5" />
          <circle cx="19" cy="6" r="2.5" />
          <circle cx="19" cy="18" r="2.5" />
          <path d="M7.5 11.2 16.6 7" />
          <path d="M7.5 12.8 16.6 17" />
        </svg>
      );
    case 'intelligence':
      return (
        <svg {...commonProps}>
          <path d="M12 3v3" />
          <path d="M12 18v3" />
          <path d="m4.9 4.9 2.1 2.1" />
          <path d="m17 17 2.1 2.1" />
          <path d="M3 12h3" />
          <path d="M18 12h3" />
          <path d="m4.9 19.1 2.1-2.1" />
          <path d="m17 7 2.1-2.1" />
          <circle cx="12" cy="12" r="4" />
        </svg>
      );
    case 'simulator':
      return (
        <svg {...commonProps}>
          <path d="M4 6h16" />
          <path d="M4 12h16" />
          <path d="M4 18h16" />
          <circle cx="9" cy="6" r="2" fill="currentColor" />
          <circle cx="15" cy="12" r="2" fill="currentColor" />
          <circle cx="11" cy="18" r="2" fill="currentColor" />
        </svg>
      );
    case 'replay':
      return (
        <svg {...commonProps}>
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
          <path d="M3 3v5h5" />
          <path d="m10 9 5 3-5 3V9Z" />
        </svg>
      );
  }
}
