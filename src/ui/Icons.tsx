import type { JSX } from 'preact';

interface IconProps {
  size?: number;
  className?: string;
}

const baseProps = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round' as const,
  'stroke-linejoin': 'round' as const,
  'aria-hidden': 'true' as const,
  class: className ? `sg-ui-icon ${className}` : 'sg-ui-icon',
});

export function IconSelect({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M5 3l14 8-6 2-3 6-5-16z" />
    </svg>
  );
}

export function IconHotspot({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <circle cx="12" cy="12" r="9" stroke-opacity="0.45" />
      <circle cx="12" cy="12" r="4.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconHighlight({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="3" y="5" width="18" height="14" rx="3" />
    </svg>
  );
}

export function IconArrow({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <line x1="5" y1="19" x2="19" y2="5" />
      <polyline points="10 5 19 5 19 14" />
    </svg>
  );
}

export function IconCallout({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

export function IconZoomLoupe({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <circle cx="11" cy="11" r="7" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
      <line x1="11" y1="8" x2="11" y2="14" />
      <line x1="8" y1="11" x2="14" y2="11" />
    </svg>
  );
}

export function IconRedact({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <line x1="7" y1="5" x2="3" y2="9" />
      <line x1="13" y1="5" x2="3" y2="15" />
      <line x1="19" y1="5" x2="5" y2="19" />
      <line x1="21" y1="9" x2="11" y2="19" />
      <line x1="21" y1="15" x2="17" y2="19" />
    </svg>
  );
}

export function IconImage({ size = 14, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="8.5" cy="9.5" r="1.5" fill="currentColor" stroke="none" />
      <path d="M21 15l-4.5-4.5a1.5 1.5 0 0 0-2.1 0L7 18" />
    </svg>
  );
}

export function IconNote({ size = 14, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M9 6h11" />
      <path d="M9 12h11" />
      <path d="M9 18h7" />
      <path d="M4 6l1.2 1.2L7 5" />
      <path d="M4 12l1.2 1.2L7 11" />
      <circle cx="5" cy="18" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconCode({ size = 14, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </svg>
  );
}

export function IconDiagram({ size = 14, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="3" y="3" width="7" height="6" rx="1.5" />
      <rect x="14" y="15" width="7" height="6" rx="1.5" />
      <path d="M10 6h4a2 2 0 0 1 2 2v7" />
    </svg>
  );
}

export function IconPanelLeft({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <line x1="9" y1="4" x2="9" y2="20" />
    </svg>
  );
}

export function IconPanelRight({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <line x1="15" y1="4" x2="15" y2="20" />
    </svg>
  );
}

export function IconUndo({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M3 7v6h6" />
      <path d="M21 17a9 9 0 0 0-15-6.7L3 13" />
    </svg>
  );
}

export function IconRedo({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M21 7v6h-6" />
      <path d="M3 17a9 9 0 0 1 15-6.7L21 13" />
    </svg>
  );
}

export function IconExpand({ size = 14, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <polyline points="15 3 21 3 21 9" />
      <polyline points="9 21 3 21 3 15" />
      <line x1="21" y1="3" x2="14" y2="10" />
      <line x1="3" y1="21" x2="10" y2="14" />
    </svg>
  );
}

export function IconCompactList({ size = 14, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="20" y2="18" />
    </svg>
  );
}

export function IconCardsGrid({ size = 14, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="4" y="4" width="16" height="7" rx="1.5" />
      <rect x="4" y="13" width="16" height="7" rx="1.5" />
    </svg>
  );
}

export function IconSunMoon({ size = 14, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <circle cx="12" cy="12" r="5" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

export function IconKeyboard({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="2" y="5" width="20" height="14" rx="2.5" />
      <line x1="6" y1="9" x2="6.01" y2="9" />
      <line x1="10" y1="9" x2="10.01" y2="9" />
      <line x1="14" y1="9" x2="14.01" y2="9" />
      <line x1="18" y1="9" x2="18.01" y2="9" />
      <line x1="7" y1="15" x2="17" y2="15" />
    </svg>
  );
}

export function IconFolderOpen({ size = 16, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1" />
      <path d="M3 10h18l-1.6 8a2 2 0 0 1-2 1.6H6.6a2 2 0 0 1-2-1.6L3 10z" />
    </svg>
  );
}

export function IconSave({ size = 16, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <polyline points="17 21 17 13 7 13 7 21" />
      <polyline points="7 3 7 8 15 8" />
    </svg>
  );
}

export function IconTemplates({ size = 16, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="3" y="3" width="18" height="7" rx="2" />
      <rect x="3" y="13" width="8" height="8" rx="2" />
      <rect x="14" y="13" width="7" height="8" rx="2" />
    </svg>
  );
}

export function IconSparkles({ size = 16, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z" />
      <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
    </svg>
  );
}

export function IconExport({ size = 16, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M12 3v12" />
      <polyline points="7 10 12 15 17 10" />
      <path d="M5 19h14" />
    </svg>
  );
}

export function IconMoreVertical({ size = 16, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <circle cx="12" cy="5" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="19" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconSettings({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

export function IconInfo({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <circle cx="12" cy="12" r="9" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}

export function IconEdit({ size = 14, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

export function IconPlay({ size = 14, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <polygon points="6 4 20 12 6 20 6 4" />
    </svg>
  );
}

export function IconFilePlus({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="12" y1="12" x2="12" y2="18" />
      <line x1="9" y1="15" x2="15" y2="15" />
    </svg>
  );
}

export function IconTrash({ size = 14, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}

export function IconMaximize({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <polyline points="15 3 21 3 21 9" />
      <polyline points="9 21 3 21 3 15" />
      <line x1="21" y1="3" x2="14" y2="10" />
      <line x1="3" y1="21" x2="10" y2="14" />
    </svg>
  );
}

export function IconMinimize({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <polyline points="4 14 10 14 10 20" />
      <polyline points="20 10 14 10 14 4" />
      <line x1="14" y1="10" x2="21" y2="3" />
      <line x1="3" y1="21" x2="10" y2="14" />
    </svg>
  );
}

export function IconHome({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M3 10.5L12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
    </svg>
  );
}

export function IconBookOpen({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M2 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H2z" />
      <path d="M22 4h-7a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h8z" />
    </svg>
  );
}

export function IconInstallApp({ size = 15, className }: IconProps): JSX.Element {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M21 12v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7" />
      <path d="M8 21h8" />
      <path d="M12 17v4" />
      <path d="M18 3v7" />
      <polyline points="15 7 18 10 21 7" />
    </svg>
  );
}
