import type { SVGProps } from "react";

/**
 * Line icons modelled on the wireframe's glyphs (home, bag, document+award, chat, heart, comment,
 * whisper, send, write, impersonation mask…). 24×24, stroke = currentColor, so only colour changes.
 * 🟡 Close redraws, not the exact Figma vectors.
 */
type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({ size = 24, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const HomeIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 11l9-8 9 8" />
    <path d="M5 10v10h14V10" />
    <path d="M10 20v-6h4v6" />
  </Icon>
);
export const BagIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 8h14l-1 12H6L5 8z" />
    <path d="M9 8V7a3 3 0 016 0v1" />
  </Icon>
);
export const KarmaIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M13 3H7a2 2 0 00-2 2v14a2 2 0 002 2h4" />
    <path d="M13 3l6 6v2" />
    <path d="M13 3v6h6" />
    <circle cx="16.5" cy="16" r="3" />
    <path d="M15.2 18.8L14.5 22l2-1 2 1-.7-3.2" />
  </Icon>
);
export const ChatIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 5h16a1 1 0 011 1v10a1 1 0 01-1 1h-8l-5 4v-4H4a1 1 0 01-1-1V6a1 1 0 011-1z" />
    <path d="M8 11h.01M12 11h.01M16 11h.01" />
  </Icon>
);
export const SendIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M21 3L3 10.5l7 3 3 7L21 3z" />
    <path d="M10 13.5L21 3" />
  </Icon>
);
export const WhisperIcon = (p: IconProps) => (
  <Icon {...p}>
    {/* shushing face, as in the wireframe: eyes + a finger over the mouth */}
    <circle cx="12" cy="12" r="9" />
    <circle cx="8.5" cy="9.5" r="1" fill="currentColor" />
    <circle cx="15.5" cy="9.5" r="1" fill="currentColor" />
    <path d="M12 20.5v-6.2a1.4 1.4 0 012.8 0" />
    <path d="M9.5 16h1" />
  </Icon>
);
export const MaskIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 8c3-2 6-2 9 0 3-2 6-2 9 0 0 5-2 9-5 9-2 0-3-2-4-2s-2 2-4 2c-3 0-5-4-5-9z" />
    <path d="M8 11.5h.01M16 11.5h.01" />
  </Icon>
);
export const HeartIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 20s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.5-7 10-7 10z" />
  </Icon>
);
export const CommentIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 5h16v11H11l-5 4v-4H4z" />
  </Icon>
);
export const WriteIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 20h4L19 9a2.8 2.8 0 00-4-4L4 16v4z" />
    <path d="M13.5 6.5l4 4" />
  </Icon>
);
export const PlusIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const CheckIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
);
export const CopyIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a1 1 0 011-1h10" />
  </Icon>
);
export const EyeIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </Icon>
);
export const EyeOffIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 3l18 18" />
    <path d="M10.6 6.1A10 10 0 0112 5c6.4 0 10 7 10 7a17 17 0 01-3.2 4M6.5 6.8A17 17 0 002 12s3.6 7 10 7a9.6 9.6 0 004.1-.9" />
    <path d="M9.9 9.9a3 3 0 004.2 4.2" />
  </Icon>
);
export const LogoutIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 4H5a1 1 0 00-1 1v14a1 1 0 001 1h5" />
    <path d="M15 8l4 4-4 4M9 12h10" />
  </Icon>
);
export const InfoIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </Icon>
);
export const UsersIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
    <path d="M16 4.6a3.5 3.5 0 010 6.8M18 14.4c2 .7 3.5 2.6 3.5 5.6" />
  </Icon>
);
export const SettingsIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </Icon>
);
export const AlertIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3l10 18H2L12 3z" />
    <path d="M12 10v5M12 18h.01" />
  </Icon>
);
