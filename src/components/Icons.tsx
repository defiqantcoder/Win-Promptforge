interface IconProps {
  className?: string;
}

export function BrandSparkIcon({ className = "w-[18px] h-[18px]" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="pf-spark-grad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#DDD6FE" />
          <stop offset="50%" stopColor="#A78BFA" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>
      </defs>
      <path
        d="M12 2L14.65 9.35L22 12L14.65 14.65L12 22L9.35 14.65L2 12L9.35 9.35L12 2Z"
        fill="url(#pf-spark-grad)"
      />
      <path
        d="M12 6.8L13.3 10.7L17.2 12L13.3 13.3L12 17.2L10.7 13.3L6.8 12L10.7 10.7L12 6.8Z"
        fill="#0F0C1B"
        fillOpacity="0.55"
      />
    </svg>
  );
}

export function SparkIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.5l-1.9-5.4L5 10.2l5.1-1.9L12 3z" />
      <path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7L19 15z" />
    </svg>
  );
}

export function FolderIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 4.5C2 3.81 2.56 3.25 3.25 3.25H6.1L7.6 4.75H12.75C13.44 4.75 14 5.31 14 6V11.75C14 12.44 13.44 13 12.75 13H3.25C2.56 13 2 12.44 2 11.75V4.5Z" />
    </svg>
  );
}

export function FolderRevealIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 4.5C2 3.81 2.56 3.25 3.25 3.25H6.1L7.6 4.75H12.75C13.44 4.75 14 5.31 14 6V11.75C14 12.44 13.44 13 12.75 13H3.25C2.56 13 2 12.44 2 11.75V4.5Z" />
      <path d="M9.5 8.75H12M10.75 7.5L12 8.75L10.75 10" />
    </svg>
  );
}

export function SettingsIcon({ className = "w-[15px] h-[15px]" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1z" />
    </svg>
  );
}

export function MinimizeIcon({ className = "w-2.5 h-2.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 10 10" fill="none" shapeRendering="crispEdges" aria-hidden="true">
      <line x1="0" y1="5" x2="10" y2="5" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

export function MaximizeIcon({ className = "w-2.5 h-2.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 10 10" fill="none" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="0.5" y="0.5" width="9" height="9" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

export function RestoreIcon({ className = "w-2.5 h-2.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 10 10" fill="none" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="0.5" y="2.5" width="7" height="7" stroke="currentColor" strokeWidth="1" />
      <path d="M2.5 2.5V0.5H9.5V7.5H7.5" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

export function CloseIcon({ className = "w-2.5 h-2.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <line x1="0.5" y1="0.5" x2="9.5" y2="9.5" stroke="currentColor" strokeWidth="1.1" />
      <line x1="9.5" y1="0.5" x2="0.5" y2="9.5" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}

export function PlusIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 3.25v9.5M3.25 8h9.5" />
    </svg>
  );
}

export function DownloadIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 2.5V9.5M8 9.5L5.25 6.75M8 9.5L10.75 6.75" />
      <path d="M2.75 11V12.5C2.75 13.05 3.2 13.5 3.75 13.5H12.25C12.8 13.5 13.25 13.05 13.25 12.5V11" />
    </svg>
  );
}

export function ClockIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 5V8.25L10.25 9.5" />
    </svg>
  );
}

export function ChevronRightIcon({ className = "w-3 h-3" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 2.75L7.75 6L4.5 9.25" />
    </svg>
  );
}

export function ExitIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.25 2.75H3.75C3.2 2.75 2.75 3.2 2.75 3.75V12.25C2.75 12.8 3.2 13.25 3.75 13.25H6.25" />
      <path d="M10.25 10.75L13.25 8L10.25 5.25M13.25 8H6" />
    </svg>
  );
}

export function UndoIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5.5 4.5L2.75 7.25L5.5 10" />
      <path d="M3 7.25H9.5A3.5 3.5 0 0 1 9.5 14H6.5" />
    </svg>
  );
}

export function RedoIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.5 4.5L13.25 7.25L10.5 10" />
      <path d="M13 7.25H6.5A3.5 3.5 0 0 0 6.5 14H9.5" />
    </svg>
  );
}

export function CompareIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.25" y="3" width="5" height="10" rx="1" />
      <rect x="8.75" y="3" width="5" height="10" rx="1" />
    </svg>
  );
}

export function CodeIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5.5 4.5L2.25 8L5.5 11.5" />
      <path d="M10.5 4.5L13.75 8L10.5 11.5" />
      <path d="M8.75 3.5L7.25 12.5" />
    </svg>
  );
}

export function FileTextIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.25 2.5H9.75L12.5 5.25V12.25C12.5 12.94 11.94 13.5 11.25 13.5H4.25C3.56 13.5 3 12.94 3 12.25V3.75C3 3.06 3.56 2.5 4.25 2.5Z" />
      <path d="M9.5 2.5V5.5H12.5" />
    </svg>
  );
}

export function LinesIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 4.5H12.5M3.5 8H10.5M3.5 11.5H8.5" />
    </svg>
  );
}

export function AndroidIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.6 9.48l1.43-2.48a.5.5 0 0 0-.87-.5L16.7 9.02a8.25 8.25 0 0 0-9.4 0L5.84 6.5a.5.5 0 0 0-.87.5L6.4 9.48A7.46 7.46 0 0 0 3 15.5h18a7.46 7.46 0 0 0-3.4-6.02zM8.5 13a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm7 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2z" />
    </svg>
  );
}

export function WebIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18" />
    </svg>
  );
}

export function WindowsIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </svg>
  );
}

export function TerminalIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 9l3 3-3 3M12 15h5" />
    </svg>
  );
}

export function BoltIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" />
    </svg>
  );
}

export function RefreshIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 8A5 5 0 1 1 11.54 4.46" />
      <path d="M13 2.75V5.5H10.25" />
    </svg>
  );
}

export function CopyIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="5" width="8" height="8.5" rx="1.2" />
      <path d="M3 11V3.75C3 3.06 3.56 2.5 4.25 2.5H10.5" />
    </svg>
  );
}

export function SaveIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 2.75H11.2L13.25 4.8V12.75C13.25 13.16 12.91 13.5 12.5 13.5H3.5C3.09 13.5 2.75 13.16 2.75 12.75V3.5C2.75 3.09 3.09 2.75 3.5 2.75Z" />
      <path d="M5.25 2.75V6H10.25V2.75" />
      <path d="M5.25 13.5V9.5H10.75V13.5" />
    </svg>
  );
}

export function InfoIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}

export function ZipIcon({ className = "w-8 h-8" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6z" />
      <path d="M12 6v2M12 10v2M11 14h2v3h-2z" />
    </svg>
  );
}

export function KeyIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="M21 2l-9.6 9.6M15.5 7.5l3 3" />
    </svg>
  );
}

export function CheckIcon({ className = "w-3 h-3" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.25 6.25L4.75 8.75L9.75 3.5" />
    </svg>
  );
}

export function ChevronDownIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 4.5L6 7.5L9 4.5" />
    </svg>
  );
}

export function MobilePhoneIcon({ className = "w-[15px] h-[15px]" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4.5" y="2" width="7" height="12" rx="1.5" />
      <path d="M7 11.75H9" />
    </svg>
  );
}

export function GlobeSimpleIcon({ className = "w-[15px] h-[15px]" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="8" r="5.75" />
      <path d="M2.5 8H13.5M8 2.25C9.75 4 9.75 12 8 13.75M8 2.25C6.25 4 6.25 12 8 13.75" />
    </svg>
  );
}

export function WindowsFourPaneIcon({ className = "w-[15px] h-[15px]" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M2 3.2L7.3 2.5V7.5H2V3.2ZM8.3 2.35L14 1.5V7.5H8.3V2.35ZM2 8.5H7.3V13.5L2 12.8V8.5ZM8.3 8.5H14V14.5L8.3 13.65V8.5Z" />
    </svg>
  );
}

export function UbuntuCircleIcon({ className = "w-[15px] h-[15px]" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <circle cx="8" cy="8" r="4.5" />
      <circle cx="8" cy="3" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12.3" cy="10.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="3.7" cy="10.5" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SparkSolidIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 1.5L9.55 5.95L14 7.5L9.55 9.05L8 13.5L6.45 9.05L2 7.5L6.45 5.95L8 1.5Z" />
    </svg>
  );
}

export function UploadArrowIcon({ className = "w-[18px] h-[18px]" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 10.5V3.5M8 3.5L5.25 6.25M8 3.5L10.75 6.25" />
      <path d="M2.75 11V12.5C2.75 13.05 3.2 13.5 3.75 13.5H12.25C12.8 13.5 13.25 13.05 13.25 12.5V11" />
    </svg>
  );
}

export function ShieldCheckIcon({ className = "w-[13px] h-[13px]" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 1.75L13 3.75V7.5C13 10.75 10.85 13.45 8 14.25C5.15 13.45 3 10.75 3 7.5V3.75L8 1.75Z" />
      <path d="M5.75 8L7.25 9.5L10.5 6.25" />
    </svg>
  );
}

export function ArchiveFileIcon({ className = "w-[14px] h-[14px]" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="2.5" width="10" height="11" rx="1.5" />
      <path d="M8 2.5V13.5M6.5 5H9.5M6.5 8H9.5" />
    </svg>
  );
}
