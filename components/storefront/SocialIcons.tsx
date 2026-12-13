import { Instagram, Facebook } from "lucide-react";

export function TikTokIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M16.6 5.82c-1-.87-1.6-2.14-1.6-3.55h-3.15v13.66c0 1.53-1.24 2.77-2.77 2.77a2.77 2.77 0 0 1 0-5.54c.3 0 .58.05.85.13V10.2a5.9 5.9 0 0 0-.85-.06 5.93 5.93 0 1 0 5.93 5.93V8.5a7.66 7.66 0 0 0 4.48 1.44V6.79c-1.03 0-2-.35-2.89-.97Z" />
    </svg>
  );
}

/** Icon for each SOCIAL key in lib/storefront/seo.ts. */
export const SOCIAL_ICONS = {
  instagram: Instagram,
  facebook: Facebook,
  tiktok: TikTokIcon,
} as const;
