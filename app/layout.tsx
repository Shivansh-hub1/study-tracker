import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { getDb } from "@/lib/db";
import { DEFAULT_FOCUSIFY_BG, DEFAULT_THEME_ID, normalizeFocusifyBg, normalizeThemeId } from "@/lib/themes";
import { SITE_DESCRIPTION, SITE_KEYWORDS, SITE_NAME, SITE_ALTERNATE_NAMES, CANONICAL_SITE_URL, AUTHOR_INFO } from "@/lib/seo";

export const runtime = "edge";
export const dynamic = "force-dynamic";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap", variable: "--font-space-grotesk" });

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(CANONICAL_SITE_URL),
    title: {
      default: `${SITE_NAME} (Focus Flow) — Free DSA Tracker, Web Dev Roadmap & Timer`,
      template: `%s | ${SITE_NAME}`,
    },
    description: SITE_DESCRIPTION,
    keywords: SITE_KEYWORDS,
    authors: [{ name: AUTHOR_INFO.name, url: AUTHOR_INFO.url }],
    creator: AUTHOR_INFO.name,
    publisher: SITE_NAME,
    category: "education",
    openGraph: {
      type: "website",
      siteName: `${SITE_NAME} (Focus Flow)`,
      title: `${SITE_NAME} (Focus Flow) — Free Study & DSA Tracker with Focus Timer & Roadmaps`,
      description: SITE_DESCRIPTION,
      url: "/",
      locale: "en_US",
      images: [
        {
          url: "/opengraph-image",
          width: 1200,
          height: 630,
          alt: `${SITE_NAME} (Focus Flow) — Deep-focus study tracker with DSA roadmap, timer and analytics`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${SITE_NAME} (Focus Flow) — Free Study & DSA Tracker`,
      description: SITE_DESCRIPTION,
      images: ["/opengraph-image"],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
    },
    ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
      ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
      : {}),
    icons: {
      icon: "/icon.svg",
      apple: "/apple-icon.svg",
    },
    other: {
      "color-scheme": "dark light",
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#191919",
  maximumScale: 5,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const base = CANONICAL_SITE_URL;
  let defaultTheme: string = DEFAULT_THEME_ID;
  let defaultFocusifyBg = DEFAULT_FOCUSIFY_BG;
  try {
    const db = await getDb();
    const [dtRow, fbRow] = await Promise.all([
      db.get("SELECT value FROM _meta WHERE key = 'default_theme'") as Promise<any>,
      db.get("SELECT value FROM _meta WHERE key = 'default_focusify_bg'") as Promise<any>,
    ]);
    if (dtRow?.value) defaultTheme = normalizeThemeId(dtRow.value);
    if (fbRow?.value) defaultFocusifyBg = normalizeFocusifyBg(fbRow.value);
  } catch {}

  const globalJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${base}/#website`,
        url: `${base}/`,
        name: SITE_NAME,
        alternateName: SITE_ALTERNATE_NAMES,
        description: SITE_DESCRIPTION,
        inLanguage: "en",
        publisher: { "@id": `${base}/#organization` },
      },
      {
        "@type": "Organization",
        "@id": `${base}/#organization`,
        name: SITE_NAME,
        alternateName: ["Focus Flow", "Focus Flow Tracker"],
        url: `${base}/`,
        logo: {
          "@type": "ImageObject",
          url: `${CANONICAL_SITE_URL}/icon-512.webp`,
          width: 512,
          height: 512,
        },
        founder: { "@id": `${base}/#author` },
        sameAs: [AUTHOR_INFO.url],
      },
      {
        "@type": "Person",
        "@id": `${base}/#author`,
        name: AUTHOR_INFO.name,
        alternateName: AUTHOR_INFO.alternateName,
        jobTitle: AUTHOR_INFO.role,
        description: AUTHOR_INFO.bio,
        url: AUTHOR_INFO.url,
        sameAs: [AUTHOR_INFO.url],
      },
    ],
  };

  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable}`} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />

        <link rel="dns-prefetch" href="https://fonts.googleapis.com" />
        <link rel="dns-prefetch" href="https://fonts.gstatic.com" />
        <script
          dangerouslySetInnerHTML={{
            __html: `var t=${JSON.stringify(defaultTheme)},fb=${JSON.stringify(defaultFocusifyBg)},n=(window.matchMedia&&window.matchMedia('(max-width: 767px)').matches)?'dock':'floating',m='full',d='comfortable';try{var st=localStorage.getItem('ff_theme');if(st)t=st;var sf=localStorage.getItem('ff_focusify_bg');if(sf==='lake'||sf==='city'||sf==='castle')fb=sf;var s=localStorage.getItem('ff_nav_style');if(s==='sidebar'||s==='floating'||s==='dock')n=s;var sm=localStorage.getItem('ff_motion');if(sm==='reduced'||sm==='full')m=sm;if(localStorage.getItem('ff_density')==='compact')d='compact';}catch(e){}document.documentElement.setAttribute('data-theme',t);document.documentElement.setAttribute('data-focusify-bg',fb);document.documentElement.setAttribute('data-nav',n);document.documentElement.setAttribute('data-motion',m);document.documentElement.setAttribute('data-density',d);`,
          }}
        />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(globalJsonLd) }} />
      </head>
      <body>
        <Providers defaultTheme={defaultTheme} defaultFocusifyBg={defaultFocusifyBg}>{children}</Providers>
      </body>
    </html>
  );
}
