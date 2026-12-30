"use client";

import { useEffect, useState, type ReactNode } from "react";

function Svg({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      {children}
    </svg>
  );
}

export function ShortcutArt({ name }: { name: "model" | "crown" | "library" | "alerts" | "watch" | "rules" | "convert" | "fav" }) {
  if (name === "model") {
    return (
      <Svg className="shortcut-art">
        <ellipse cx="32" cy="54" rx="18" ry="4" fill="#dbe7ff" />
        <rect x="12" y="30" width="10" height="20" rx="3" fill="#93c5fd" />
        <rect x="27" y="18" width="10" height="32" rx="3" fill="#3b82f6" />
        <rect x="42" y="24" width="10" height="26" rx="3" fill="#60a5fa" />
        <path d="M14 28c8-10 16-6 22-14 4 6 10 8 16 4" fill="none" stroke="#1d4ed8" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="52" cy="18" r="3" fill="#fbbf24" />
      </Svg>
    );
  }
  if (name === "crown") {
    return (
      <Svg className="shortcut-art">
        <ellipse cx="32" cy="54" rx="16" ry="4" fill="#fde68a" />
        <path d="M16 40 20 22l12 10 12-10 4 18H16z" fill="#f59e0b" />
        <path d="M18 40h28v6a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4v-6z" fill="#d97706" />
        <circle cx="20" cy="22" r="3.2" fill="#fde68a" />
        <circle cx="32" cy="18" r="3.4" fill="#fff7d6" />
        <circle cx="44" cy="22" r="3.2" fill="#fde68a" />
      </Svg>
    );
  }
  if (name === "library") {
    return (
      <Svg className="shortcut-art">
        <ellipse cx="32" cy="54" rx="17" ry="4" fill="#fecdd3" />
        <rect x="14" y="18" width="14" height="30" rx="2" fill="#fb7185" />
        <rect x="26" y="14" width="14" height="34" rx="2" fill="#e11d48" />
        <rect x="38" y="20" width="13" height="28" rx="2" fill="#fda4af" />
        <path d="M18 24h6M30 22h6M42 26h5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      </Svg>
    );
  }
  if (name === "alerts" || name === "rules") {
    return (
      <Svg className="shortcut-art">
        <ellipse cx="32" cy="54" rx="15" ry="4" fill="#cffafe" />
        <path d="M32 12c-8 0-13 6-13 14v8l-4 6h34l-4-6v-8c0-8-5-14-13-14z" fill="#22d3ee" />
        <path d="M32 12c-8 0-13 6-13 14v8l-4 6h17V12z" fill="#67e8f9" />
        <circle cx="32" cy="46" r="4" fill="#0e7490" />
        <circle cx="44" cy="18" r="5" fill="#f97316" />
      </Svg>
    );
  }
  if (name === "watch") {
    return (
      <Svg className="shortcut-art">
        <ellipse cx="32" cy="54" rx="16" ry="4" fill="#dbeafe" />
        <rect x="16" y="12" width="32" height="38" rx="4" fill="#60a5fa" />
        <rect x="20" y="16" width="24" height="30" rx="2" fill="#eff6ff" />
        <path d="M24 24h16M24 30h12M24 36h14" stroke="#2563eb" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="42" cy="42" r="7" fill="#f59e0b" />
        <path d="M39 42h6M42 39v6" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      </Svg>
    );
  }
  if (name === "convert") {
    return (
      <Svg className="shortcut-art">
        <ellipse cx="32" cy="54" rx="16" ry="4" fill="#fce7f3" />
        <rect x="16" y="12" width="32" height="38" rx="6" fill="#f472b6" />
        <rect x="20" y="16" width="24" height="10" rx="2" fill="#fff1f2" />
        <circle cx="24" cy="34" r="2.4" fill="#fff" />
        <circle cx="32" cy="34" r="2.4" fill="#fff" />
        <circle cx="40" cy="34" r="2.4" fill="#fff" />
        <circle cx="24" cy="42" r="2.4" fill="#fff" />
        <circle cx="32" cy="42" r="2.4" fill="#fde68a" />
        <circle cx="40" cy="42" r="2.4" fill="#fff" />
      </Svg>
    );
  }
  return (
    <Svg className="shortcut-art">
      <ellipse cx="32" cy="54" rx="16" ry="4" fill="#fef3c7" />
      <path d="M32 12 37 24l13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1z" fill="#fbbf24" />
      <path d="M32 18 35 26l8 .6-6 5 2 8-7-4.4" fill="#fde68a" />
    </Svg>
  );
}

const LEAGUE_ART: Record<string, { fill: string; accent: string; mark: ReactNode }> = {
  "uefa.champions": {
    fill: "#1e3a8a",
    accent: "#fbbf24",
    mark: <path d="M32 16 35 24h8l-6.5 5 2.5 8L32 32l-7 5 2.5-8L21 24h8z" fill="#fbbf24" />,
  },
  "eng.1": {
    fill: "#3b0764",
    accent: "#f5d0fe",
    mark: <path d="M22 40c2-10 6-16 10-18 4 2 8 8 10 18-4-2-7-2-10 0-3-2-6-2-10 0z" fill="#f5d0fe" />,
  },
  "esp.1": {
    fill: "#9a3412",
    accent: "#fdba74",
    mark: <circle cx="32" cy="30" r="8" fill="#fdba74" />,
  },
  "ita.1": {
    fill: "#1d4ed8",
    accent: "#bfdbfe",
    mark: <path d="M32 18 42 38H22z" fill="#bfdbfe" />,
  },
  "ger.1": {
    fill: "#991b1b",
    accent: "#fecaca",
    mark: <rect x="24" y="22" width="16" height="16" rx="2" fill="#fecaca" />,
  },
  "fra.1": {
    fill: "#1e3a8a",
    accent: "#93c5fd",
    mark: <path d="M24 38V22h16v4H28v4h10v4H28v4z" fill="#dbeafe" />,
  },
  "por.1": {
    fill: "#166534",
    accent: "#bbf7d0",
    mark: <circle cx="32" cy="30" r="7" fill="none" stroke="#bbf7d0" strokeWidth="3" />,
  },
  "tur.1": {
    fill: "#be123c",
    accent: "#fecdd3",
    mark: (
      <>
        <circle cx="30" cy="30" r="8" fill="#fecdd3" />
        <circle cx="33" cy="30" r="6" fill="#be123c" />
      </>
    ),
  },
  "ind.1": {
    fill: "#047857",
    accent: "#fdba74",
    mark: <path d="M32 18c6 6 8 12 8 16a8 8 0 1 1-16 0c0-4 2-10 8-16z" fill="#fdba74" />,
  },
  "ksa.1": {
    fill: "#14532d",
    accent: "#86efac",
    mark: <path d="M20 34c6-10 18-10 24 0-6 4-18 4-24 0z" fill="#86efac" />,
  },
};

export function LeagueEmblem({ slug, color }: { slug: string; color?: string }) {
  const art = LEAGUE_ART[slug];
  const fill = art?.fill || color || "#2563eb";
  return (
    <svg className="league-emblem" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 6 52 14v16c0 14-8 24-20 28C20 54 12 44 12 30V14z" fill={fill} />
      <path d="M32 10 48 16v13c0 11-6 19-16 23-10-4-16-12-16-23V16z" fill="rgba(255,255,255,0.12)" />
      {art?.mark || <circle cx="32" cy="30" r="7" fill="#fff" opacity="0.9" />}
    </svg>
  );
}

function FlagSvg({ id }: { id: string }) {
  const common = { viewBox: "0 0 30 20", className: "flag-svg", "aria-hidden": true as const };
  if (id === "eng") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#fff" />
        <rect x="12.2" width="5.6" height="20" fill="#cf142b" />
        <rect y="7.2" width="30" height="5.6" fill="#cf142b" />
      </svg>
    );
  }
  if (id === "sco") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#0065bd" />
        <path d="M0 0 30 20M30 0 0 20" stroke="#fff" strokeWidth="3.4" />
      </svg>
    );
  }
  if (id === "ita") {
    return (
      <svg {...common}>
        <rect width="10" height="20" fill="#009246" />
        <rect x="10" width="10" height="20" fill="#fff" />
        <rect x="20" width="10" height="20" fill="#ce2b37" />
      </svg>
    );
  }
  if (id === "esp") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#c60b1e" />
        <rect y="5" width="30" height="10" fill="#ffc400" />
      </svg>
    );
  }
  if (id === "ger") {
    return (
      <svg {...common}>
        <rect width="30" height="6.7" fill="#111" />
        <rect y="6.7" width="30" height="6.6" fill="#d00" />
        <rect y="13.3" width="30" height="6.7" fill="#ffce00" />
      </svg>
    );
  }
  if (id === "fra") {
    return (
      <svg {...common}>
        <rect width="10" height="20" fill="#002395" />
        <rect x="10" width="10" height="20" fill="#fff" />
        <rect x="20" width="10" height="20" fill="#ed2939" />
      </svg>
    );
  }
  if (id === "por") {
    return (
      <svg {...common}>
        <rect width="12" height="20" fill="#006600" />
        <rect x="12" width="18" height="20" fill="#ff0000" />
        <circle cx="12" cy="10" r="3.2" fill="#ffcc00" />
      </svg>
    );
  }
  if (id === "ned") {
    return (
      <svg {...common}>
        <rect width="30" height="6.7" fill="#ae1c28" />
        <rect y="6.7" width="30" height="6.6" fill="#fff" />
        <rect y="13.3" width="30" height="6.7" fill="#21468b" />
      </svg>
    );
  }
  if (id === "tur") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#e30a17" />
        <circle cx="12" cy="10" r="5" fill="#fff" />
        <circle cx="13.6" cy="10" r="4" fill="#e30a17" />
        <path d="M18 10 20.4 11.2 19.2 8.6 21.6 7.4 18.8 7.6 18 5.2 17.2 7.6 14.4 7.4 16.8 8.6 15.6 11.2z" fill="#fff" />
      </svg>
    );
  }
  if (id === "bel") {
    return (
      <svg {...common}>
        <rect width="10" height="20" fill="#111" />
        <rect x="10" width="10" height="20" fill="#fdda24" />
        <rect x="20" width="10" height="20" fill="#ef3340" />
      </svg>
    );
  }
  if (id === "gre") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#0d5eaf" />
        <rect y="2.2" width="30" height="2.2" fill="#fff" />
        <rect y="6.6" width="30" height="2.2" fill="#fff" />
        <rect y="11" width="30" height="2.2" fill="#fff" />
        <rect y="15.4" width="30" height="2.2" fill="#fff" />
        <rect width="11" height="11" fill="#0d5eaf" />
        <rect x="4.4" width="2.2" height="11" fill="#fff" />
        <rect y="4.4" width="11" height="2.2" fill="#fff" />
      </svg>
    );
  }
  if (id === "ksa") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#006c35" />
        <rect x="6" y="12" width="18" height="1.6" fill="#fff" />
      </svg>
    );
  }
  if (id === "ind") {
    return (
      <svg {...common}>
        <rect width="30" height="6.7" fill="#ff9933" />
        <rect y="6.7" width="30" height="6.6" fill="#fff" />
        <rect y="13.3" width="30" height="6.7" fill="#138808" />
        <circle cx="15" cy="10" r="2.2" fill="none" stroke="#000080" strokeWidth="0.8" />
      </svg>
    );
  }
  if (id === "chn") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#de2910" />
        <path d="M6 4.2 7 7.2 4.4 5.4h3.2L5 7.2z" fill="#ffde00" />
      </svg>
    );
  }
  if (id === "jpn") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#fff" />
        <circle cx="15" cy="10" r="5" fill="#bc002d" />
      </svg>
    );
  }
  if (id === "kor") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#fff" />
        <circle cx="15" cy="10" r="4.2" fill="#cd2e3a" />
        <path d="M15 10a4.2 4.2 0 0 0 0 0.1 2.1 2.1 0 0 1 0-4.2 2.1 2.1 0 0 0 0 4.2" fill="#0047a0" />
      </svg>
    );
  }
  if (id === "usa") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#fff" />
        <rect width="30" height="2.2" fill="#b22234" />
        <rect y="4.4" width="30" height="2.2" fill="#b22234" />
        <rect y="8.8" width="30" height="2.2" fill="#b22234" />
        <rect y="13.2" width="30" height="2.2" fill="#b22234" />
        <rect y="17.6" width="30" height="2.4" fill="#b22234" />
        <rect width="12" height="11" fill="#3c3b6e" />
      </svg>
    );
  }
  if (id === "mex") {
    return (
      <svg {...common}>
        <rect width="10" height="20" fill="#006847" />
        <rect x="10" width="10" height="20" fill="#fff" />
        <rect x="20" width="10" height="20" fill="#ce1126" />
      </svg>
    );
  }
  if (id === "bra") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#009c3b" />
        <path d="M15 3 27 10 15 17 3 10z" fill="#ffdf00" />
        <circle cx="15" cy="10" r="3.4" fill="#002776" />
      </svg>
    );
  }
  if (id === "arg") {
    return (
      <svg {...common}>
        <rect width="30" height="6.7" fill="#74acdf" />
        <rect y="6.7" width="30" height="6.6" fill="#fff" />
        <rect y="13.3" width="30" height="6.7" fill="#74acdf" />
        <circle cx="15" cy="10" r="2" fill="#f6b40e" />
      </svg>
    );
  }
  if (id === "rsa") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#007a4d" />
        <path d="M0 0 12 10 0 20z" fill="#111" />
        <path d="M0 3 9 10 0 17z" fill="#ffb612" />
        <rect y="8" width="30" height="4" fill="#fff" />
        <rect y="9" width="30" height="2" fill="#de3831" />
        <rect y="0" width="30" height="4" fill="#002395" />
        <rect y="16" width="30" height="4" fill="#de3831" />
      </svg>
    );
  }
  if (id === "aus") {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#012169" />
        <rect width="14" height="10" fill="#012169" />
        <path d="M0 0 14 10M14 0 0 10" stroke="#fff" strokeWidth="1.6" />
        <path d="M7 0v10M0 5h14" stroke="#fff" strokeWidth="2.4" />
        <path d="M7 0v10M0 5h14" stroke="#c8102e" strokeWidth="1.2" />
        <circle cx="22" cy="13" r="1.3" fill="#fff" />
        <circle cx="25" cy="8" r="1" fill="#fff" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect width="30" height="20" rx="2" fill="#dbeafe" />
      <circle cx="15" cy="10" r="5" fill="#2563eb" />
    </svg>
  );
}

export function RegionMark({ id, slug }: { id: string; slug: string }) {
  if (id === "ucl" || id === "uel" || id === "uecl" || id === "world" || id === "fifa") {
    return <LeagueEmblem slug={slug} />;
  }
  return (
    <span className="flag-wrap">
      <FlagSvg id={id} />
    </span>
  );
}

const DIRECT_CREST_HOSTS = new Set([
  "lsm-static-prod.livescore.com",
  "a.espncdn.com",
]);

function crestRemote(logo: string): string {
  const value = logo.trim();
  if (!value || /^(null|undefined|none|n\/a|0)$/i.test(value)) return "";
  if (value.startsWith("/api/team-logo?")) {
    const src = value.slice("/api/team-logo?".length);
    return new URLSearchParams(src).get("src") || "";
  }
  return /^https:\/\//.test(value) ? value : "";
}

export function crestDisplaySrc(logo?: string): string {
  return crestSrc(logo || "");
}

function crestSrc(logo: string): string {
  const remote = crestRemote(logo);
  if (!remote) return "";
  try {
    const host = new URL(remote).hostname;
    if (DIRECT_CREST_HOSTS.has(host)) return remote;
  } catch {
    return "";
  }
  return `/api/team-logo?v=281&src=${encodeURIComponent(remote)}`;
}

function crestProxy(logo: string): string {
  const remote = crestRemote(logo);
  return remote ? `/api/team-logo?v=281&src=${encodeURIComponent(remote)}` : "";
}

export function monogram(name: string): string {
  const chars = [...name.replace(/\s+/g, "")].filter((ch) => /[\u4e00-\u9fffA-Za-z0-9]/.test(ch));
  const han = chars.find((ch) => /[\u4e00-\u9fff]/.test(ch));
  return han || (chars[0] || "队").toUpperCase();
}

const failedCrests = new Set<string>();

export function TeamCrest({ logo, name, size = 48, eager = false }: { logo?: string; name: string; size?: number; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [src, setSrc] = useState(() => crestSrc(logo || ""));
  useEffect(() => {
    const next = crestSrc(logo || "");
    setSrc(next);
    setFailed(Boolean(next && failedCrests.has(next)));
  }, [logo]);
  if (src && !failed) {
    return (
      <span className="team-crest-wrap" style={{ width: size, height: size }}>
        <img
          className="team-crest"
          src={src}
          alt=""
          width={size}
          height={size}
          loading={eager || size >= 40 ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(event) => {
            const image = event.currentTarget;
            if (image.naturalWidth > 0 && image.naturalWidth <= 2 && image.naturalHeight <= 2) {
              failedCrests.add(src);
              setFailed(true);
            }
          }}
          onError={() => {
            const proxy = crestProxy(logo || "");
            if (proxy && src !== proxy && !failedCrests.has(proxy)) {
              setSrc(proxy);
              return;
            }
            failedCrests.add(src);
            setFailed(true);
          }}
        />
      </span>
    );
  }
  return (
    <span className="team-crest-wrap monogram" style={{ width: size, height: size }} aria-hidden="true">
      <svg className="team-crest" viewBox="0 0 64 64" width={size} height={size}>
        <path d="M32 4 56 14v18c0 14-10 24-24 28C18 56 8 46 8 32V14z" fill="#152033" />
        <path d="M32 8 52 16v15c0 12-8 20-20 24-12-4-20-12-20-24V16z" fill="none" stroke="#F5B731" strokeWidth="2" />
        <text x="32" y="38" textAnchor="middle" fill="#F5B731" fontSize="22" fontWeight="800">{monogram(name)}</text>
      </svg>
    </span>
  );
}

export function ProfileEmblem() {
  return (
    <svg className="avatar-art" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="30" fill="#eff6ff" />
      <circle cx="32" cy="34" r="16" fill="#fff" stroke="#2563eb" strokeWidth="2" />
      <path d="M32 20v28M18 34h28M22 24c6 4 14 4 20 0M22 44c6-4 14-4 20 0" fill="none" stroke="#2563eb" strokeWidth="1.6" />
      <path d="M22 16 26 22h12l4-6-6 2h-8z" fill="#f59e0b" />
    </svg>
  );
}

export function TabIcon({ name, filled = false }: { name: "home" | "matches" | "insights" | "library" | "me"; filled?: boolean }) {
  const stroke = "currentColor";
  const fill = filled ? "currentColor" : "none";
  if (name === "home") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 11.2 12 4.5l8 6.7V20H4z" fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M10 20v-6h4v6" fill={filled ? "#FCFDFE" : "none"} stroke={filled ? "#FCFDFE" : stroke} strokeWidth="1.8" />
      </svg>
    );
  }
  if (name === "matches") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 4h8v3.2c0 2.4-1.6 4.2-4 4.8-2.4-.6-4-2.4-4-4.8V4z" fill={fill} stroke={stroke} strokeWidth="1.8" />
        <path d="M8 5.2H5.5A2.5 2.5 0 0 0 8 8.2M16 5.2h2.5A2.5 2.5 0 0 1 16 8.2" fill="none" stroke={stroke} strokeWidth="1.8" />
        <path d="M12 12v3.2M9 20h6M10.2 15.2h3.6V20h-3.6z" fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === "insights") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4.2 18V9.2h2.4V18zm4.6 0V6.2h2.4V18zm4.6 0v-4.6h2.4V18zm4.6 0V8.2H20.4V18z" fill={fill} stroke={stroke} strokeWidth={filled ? "0" : "1.8"} strokeLinecap="round" />
        <path d="M3.5 19.5h17" fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "library") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 5.5h6.2A2.3 2.3 0 0 1 13.5 8v11H7.2A2.2 2.2 0 0 1 5 16.8z" fill={fill} stroke={stroke} strokeWidth="1.8" />
        <path d="M13.5 8H19v8.8A2.2 2.2 0 0 1 16.8 19H13.5" fill={fill} stroke={stroke} strokeWidth="1.8" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8.2" r="3.2" fill={fill} stroke={stroke} strokeWidth="1.8" />
      <path d="M5.2 19c1.3-3.2 3.7-4.8 6.8-4.8s5.5 1.6 6.8 4.8" fill={filled ? "currentColor" : "none"} stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
