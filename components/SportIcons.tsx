import type { SportId } from "@/lib/types";

export function GlossySportIcon({ sport, active }: { sport: SportId; active: boolean }) {
  const size = active ? 34 : 26;
  if (sport === "football") {
    return (
      <svg className="glossy-sport" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <radialGradient id="fb-shine" cx="32%" cy="28%" r="70%">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.45" stopColor="#dbeafe" />
            <stop offset="1" stopColor="#60a5fa" />
          </radialGradient>
          <filter id="fb-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="1.4" floodColor="#0b3a8a" floodOpacity="0.35" />
          </filter>
        </defs>
        <circle cx="32" cy="33" r="24" fill="#f8fbff" filter="url(#fb-shadow)" />
        <circle cx="32" cy="33" r="24" fill="url(#fb-shine)" opacity="0.35" />
        <path d="M32 22.2 38.4 26.8 36 34.2h-8L25.6 26.8z" fill="#1d4ed8" />
        <path d="M32 22.2 38.4 26.8 44.8 22.6 40.2 16.4 32 14.8z" fill="#2563eb" />
        <path d="M32 22.2 25.6 26.8 19.2 22.6 23.8 16.4 32 14.8z" fill="#2563eb" />
        <path d="M38.4 26.8 44.8 22.6 50.6 29.2 47.2 36.4 36 34.2z" fill="#1e40af" />
        <path d="M25.6 26.8 19.2 22.6 13.4 29.2 16.8 36.4 28 34.2z" fill="#1e40af" />
        <path d="M28 34.2 36 34.2 39.2 43.6 32 49.4 24.8 43.6z" fill="#1d4ed8" />
        <path d="M16.8 36.4 28 34.2 24.8 43.6 17.6 46.8 12.8 40.2z" fill="#1e3a8a" />
        <path d="M47.2 36.4 36 34.2 39.2 43.6 46.4 46.8 51.2 40.2z" fill="#1e3a8a" />
        <circle cx="32" cy="33" r="24" fill="none" stroke="#dbeafe" strokeWidth="1.2" />
        <ellipse cx="23" cy="23" rx="7.5" ry="4.2" fill="rgba(255,255,255,0.72)" />
      </svg>
    );
  }
  if (sport === "basketball") {
    return (
      <svg className="glossy-sport" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <radialGradient id="bb-shine" cx="32%" cy="28%" r="72%">
            <stop offset="0" stopColor="#fdba74" />
            <stop offset="0.5" stopColor="#f97316" />
            <stop offset="1" stopColor="#c2410c" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="33" r="23" fill="url(#bb-shine)" />
        <path d="M32 10v46M10 33h44M16 18c10 8 22 8 32 0M16 48c10-8 22-8 32 0" fill="none" stroke="#7c2d12" strokeWidth="2" />
        <ellipse cx="24" cy="23" rx="7" ry="4" fill="rgba(255,255,255,0.38)" />
      </svg>
    );
  }
  if (sport === "esports") {
    return (
      <svg className="glossy-sport" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <linearGradient id="gp-shine" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#93c5fd" />
            <stop offset="1" stopColor="#1d4ed8" />
          </linearGradient>
        </defs>
        <rect x="8" y="22" width="48" height="26" rx="12" fill="url(#gp-shine)" />
        <circle cx="22" cy="35" r="4.2" fill="#dbeafe" />
        <path d="M22 31.2v7.6M18.2 35h7.6" stroke="#1e3a8a" strokeWidth="1.6" />
        <circle cx="40" cy="32" r="2.3" fill="#fde68a" />
        <circle cx="46" cy="37" r="2.3" fill="#fecaca" />
        <ellipse cx="20" cy="27" rx="8" ry="3" fill="rgba(255,255,255,0.35)" />
      </svg>
    );
  }
  if (sport === "tennis") {
    return (
      <svg className="glossy-sport" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <radialGradient id="tn-shine" cx="32%" cy="28%" r="70%">
            <stop offset="0" stopColor="#fef9c3" />
            <stop offset="0.55" stopColor="#facc15" />
            <stop offset="1" stopColor="#ca8a04" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="33" r="23" fill="url(#tn-shine)" />
        <path d="M20 18c12 8 12 24 0 32" fill="none" stroke="#fff" strokeWidth="2.4" />
        <path d="M44 18c-12 8-12 24 0 32" fill="none" stroke="#fff" strokeWidth="2.4" />
        <ellipse cx="24" cy="23" rx="7" ry="4" fill="rgba(255,255,255,0.45)" />
      </svg>
    );
  }
  if (sport === "baseball") {
    return (
      <svg className="glossy-sport" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <radialGradient id="bs-shine" cx="32%" cy="28%" r="70%">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.55" stopColor="#f8fafc" />
            <stop offset="1" stopColor="#cbd5e1" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="33" r="23" fill="url(#bs-shine)" />
        <path d="M20 16c8 8 8 26 0 34" fill="none" stroke="#dc2626" strokeWidth="2" />
        <path d="M44 16c-8 8-8 26 0 34" fill="none" stroke="#dc2626" strokeWidth="2" />
        <path d="M22 22h4M22 28h4M22 34h4M22 40h4M38 22h4M38 28h4M38 34h4M38 40h4" stroke="#dc2626" strokeWidth="1.4" />
        <ellipse cx="24" cy="23" rx="7" ry="4" fill="rgba(255,255,255,0.55)" />
      </svg>
    );
  }
  if (sport === "volleyball") {
    return (
      <svg className="glossy-sport" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <radialGradient id="vb-shine" cx="32%" cy="28%" r="72%">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.5" stopColor="#e0f2fe" />
            <stop offset="1" stopColor="#38bdf8" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="33" r="23" fill="url(#vb-shine)" />
        <path d="M32 10c8 8 8 18 0 26-8-8-8-18 0-26z" fill="#facc15" opacity="0.9" />
        <path d="M12 40c10-2 18 4 20 14-12 2-20-4-20-14z" fill="#2563eb" opacity="0.85" />
        <path d="M52 40c-10-2-18 4-20 14 12 2 20-4 20-14z" fill="#f97316" opacity="0.85" />
        <ellipse cx="24" cy="22" rx="7" ry="4" fill="rgba(255,255,255,0.5)" />
      </svg>
    );
  }
  if (sport === "table_tennis") {
    return (
      <svg className="glossy-sport" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <radialGradient id="tt-paddle" cx="34%" cy="28%" r="70%">
            <stop offset="0" stopColor="#fdba74" />
            <stop offset="0.55" stopColor="#f97316" />
            <stop offset="1" stopColor="#c2410c" />
          </radialGradient>
          <radialGradient id="tt-ball" cx="35%" cy="30%" r="70%">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#e2e8f0" />
          </radialGradient>
        </defs>
        <ellipse cx="28" cy="28" rx="16" ry="18" fill="url(#tt-paddle)" transform="rotate(-28 28 28)" />
        <rect x="34" y="40" width="7" height="16" rx="3" fill="#9a3412" transform="rotate(-28 37 48)" />
        <ellipse cx="24" cy="22" rx="6" ry="3.2" fill="rgba(255,255,255,0.38)" transform="rotate(-28 24 22)" />
        <circle cx="46" cy="42" r="8" fill="url(#tt-ball)" />
        <ellipse cx="43.5" cy="39.5" rx="2.4" ry="1.4" fill="rgba(255,255,255,0.8)" />
      </svg>
    );
  }
  return (
    <svg className="glossy-sport" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="bd-cork" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="1" stopColor="#d97706" />
        </linearGradient>
        <linearGradient id="bd-feather" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#f8fafc" />
          <stop offset="1" stopColor="#ffffff" />
        </linearGradient>
      </defs>
      <path d="M32 50c-8-10-12-22-8-34 6 8 10 8 16 0 4 12 0 24-8 34z" fill="url(#bd-feather)" stroke="#cbd5e1" strokeWidth="1" />
      <path d="M32 48V20M26 42l6-8 6 8M24 34l8-8 8 8" fill="none" stroke="#94a3b8" strokeWidth="1.2" />
      <ellipse cx="32" cy="50" rx="7" ry="5" fill="url(#bd-cork)" />
      <ellipse cx="30" cy="48.5" rx="2.4" ry="1.3" fill="rgba(255,255,255,0.55)" />
    </svg>
  );
}

export function HeaderGlyph({ name }: { name: "settings" | "search" | "list" | "group" | "filter" }) {
  const common = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (name === "settings") {
    return <svg {...common}><circle cx="12" cy="12" r="3" /><path d="M12 3.2v2.1M12 18.7v2.1M4.6 6.4l1.5 1.5M17.9 16.1l1.5 1.5M3.2 12h2.1M18.7 12h2.1M4.6 17.6l1.5-1.5M17.9 7.9l1.5-1.5" /></svg>;
  }
  if (name === "search") {
    return <svg {...common}><circle cx="11" cy="11" r="6.5" /><path d="M16.2 16.2 20.5 20.5" /></svg>;
  }
  if (name === "group") {
    return <svg {...common}><path d="M4 7h16M4 12h16M4 17h10" /><path d="M18 15.5v4M16 17.5h4" /></svg>;
  }
  if (name === "filter") {
    return <svg {...common}><path d="M4 5.5h16l-6.2 7.2V19l-3.6 1.4v-7.7L4 5.5z" /></svg>;
  }
  return <svg {...common}><path d="M8 6h12M8 12h12M8 18h12" /><path d="M4 6h.01M4 12h.01M4 18h.01" /></svg>;
}
