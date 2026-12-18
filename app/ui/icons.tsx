import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

const base: SVGProps<SVGSVGElement> = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

function Svg({ size = 22, children, ...rest }: IconProps) {
  return <svg width={size} height={size} {...base} {...rest}>{children}</svg>;
}

export function HomeIcon(props: IconProps) {
  return <Svg {...props}><path d="M4 10.5 12 4l8 6.5" /><path d="M6 9.8V20h12V9.8" /><path d="M10 20v-5h4v5" /></Svg>;
}

export function BookmarkIcon({ filled = false, ...props }: IconProps & { filled?: boolean }) {
  return <Svg {...props}><path d="M7 4.8h10a.7.7 0 0 1 .7.7V20L12 16.6 6.3 20V5.5a.7.7 0 0 1 .7-.7Z" fill={filled ? 'currentColor' : 'none'} /></Svg>;
}

export function PlusIcon(props: IconProps) {
  return <Svg {...props}><path d="M12 5.5v13M5.5 12h13" /></Svg>;
}

export function SearchIcon(props: IconProps) {
  return <Svg {...props}><circle cx="11" cy="11" r="6.2" /><path d="m16 16 4 4" /></Svg>;
}

export function SlidersIcon(props: IconProps) {
  return <Svg {...props}><path d="M4 8h9M17 8h3M4 16h3M11 16h9" /><circle cx="15" cy="8" r="2" /><circle cx="9" cy="16" r="2" /></Svg>;
}

export function ListIcon(props: IconProps) {
  return <Svg {...props}><path d="M4 7h16M4 12h16M4 17h11" /></Svg>;
}

export function MapPinIcon(props: IconProps) {
  return <Svg {...props}><path d="M12 21s6.2-5.5 6.2-10.4A6.2 6.2 0 0 0 5.8 10.6C5.8 15.5 12 21 12 21Z" /><circle cx="12" cy="10.4" r="2.2" /></Svg>;
}

export function CalendarIcon(props: IconProps) {
  return <Svg {...props}><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M8 3.5v4M16 3.5v4M4 10h16" /></Svg>;
}

export function ShareIcon(props: IconProps) {
  return <Svg {...props}><path d="M12 15V4M8.5 7.5 12 4l3.5 3.5" /><path d="M6 12v7a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19v-7" /></Svg>;
}

export function ChevronLeftIcon(props: IconProps) {
  return <Svg {...props}><path d="m14.5 5-7 7 7 7" /></Svg>;
}

export function ClockIcon(props: IconProps) {
  return <Svg {...props}><circle cx="12" cy="12" r="8.2" /><path d="M12 7.5V12l3 2" /></Svg>;
}

export function TicketIcon(props: IconProps) {
  return <Svg {...props}><path d="M4 8.2A2.2 2.2 0 0 1 6.2 6h11.6A2.2 2.2 0 0 1 20 8.2v1.1a2.7 2.7 0 0 0 0 5.4v1.1a2.2 2.2 0 0 1-2.2 2.2H6.2A2.2 2.2 0 0 1 4 15.8v-1.1a2.7 2.7 0 0 0 0-5.4Z" /><path d="M14.5 9.5v5" /></Svg>;
}

export function MusicIcon(props: IconProps) {
  return <Svg {...props}><path d="M9 18V6.5l10-2.2V16" /><circle cx="6.6" cy="18" r="2.4" /><circle cx="16.6" cy="16" r="2.4" /></Svg>;
}

export function WandIcon(props: IconProps) {
  return <Svg {...props}><path d="m5 19 9.5-9.5M15.5 7.5 17 6M9 5l.8 1.8L11.5 7l-1.7.9L9 9.6l-.8-1.7L6.5 7l1.7-.2ZM18 12l.6 1.3 1.4.7-1.4.6L18 16l-.6-1.4-1.4-.6 1.4-.7Z" /></Svg>;
}

export function BankIcon(props: IconProps) {
  return <Svg {...props}><path d="M4 10h16M5.5 10V18M9.5 10V18M14.5 10V18M18.5 10V18M4 18.5h16M12 4 4 8.5h16Z" /></Svg>;
}

export function BoltIcon(props: IconProps) {
  return <Svg {...props}><path d="M13 3 6.5 13H11l-1 8 7.5-10.5H13" /></Svg>;
}

export function UsersIcon(props: IconProps) {
  return <Svg {...props}><circle cx="9" cy="9" r="3.2" /><path d="M3.5 19.5c.6-3 2.8-4.7 5.5-4.7s4.9 1.7 5.5 4.7" /><path d="M15.5 6.4a3.2 3.2 0 0 1 0 6.1M16.5 14.9c2.1.4 3.6 2 4 4.6" /></Svg>;
}

export function UserIcon(props: IconProps) {
  return <Svg {...props}><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.8c.7-3.4 3.3-5.3 7-5.3s6.3 1.9 7 5.3" /></Svg>;
}

export function TagIcon(props: IconProps) {
  return <Svg {...props}><path d="m4 10.5 6.5-6.5H20v9.5L13.5 20 4 10.5Z" /><circle cx="15.5" cy="8.5" r="1.2" /></Svg>;
}

export function ImageIcon(props: IconProps) {
  return <Svg {...props}><rect x="4" y="5" width="16" height="14" rx="2.4" /><circle cx="9" cy="10" r="1.6" /><path d="m5 17 4.5-4.5 3 3L15 13l4 4" /></Svg>;
}

export function CloseIcon(props: IconProps) {
  return <Svg {...props}><path d="m6 6 12 12M18 6 6 18" /></Svg>;
}

export function FlagIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5.5 20V4.5" />
      <path d="M5.5 5.5c3.4-1.8 6.3 1.6 9.7 0 1.3-.6 2.4-.9 3.3-1v8.8c-.9.1-2 .4-3.3 1-3.4 1.6-6.3-1.8-9.7 0Z" />
    </Svg>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="3.6" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
    </Svg>
  );
}

export function MoonIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M20 14.2A8.3 8.3 0 0 1 9.8 4 8.4 8.4 0 1 0 20 14.2Z" />
    </Svg>
  );
}

export function QueueIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M9 4.5H7.5A1.5 1.5 0 0 0 6 6v12.5A1.5 1.5 0 0 0 7.5 20h9a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H15" />
      <rect x="9" y="3" width="6" height="3" rx="1" />
      <path d="M9 10h6M9 13.5h6M9 17h3.5" />
    </Svg>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return <Svg {...props}><path d="m9.5 5 7 7-7 7" /></Svg>;
}

export function ChevronDownIcon(props: IconProps) {
  return <Svg {...props}><path d="m5 9.5 7 7 7-7" /></Svg>;
}

export function CheckIcon(props: IconProps) {
  return <Svg {...props}><path d="m5 12.5 4.5 4.5L19 7" /></Svg>;
}

export const categoryIcons = {
  'za-darmo': TicketIcon,
  koncerty: MusicIcon,
  warsztaty: WandIcon,
  kultura: BankIcon,
  sport: BoltIcon,
  spolecznosc: UsersIcon,
  inne: TagIcon,
};
