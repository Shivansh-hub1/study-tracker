import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { SITE_DESCRIPTION, SITE_KEYWORDS, SITE_NAME, SITE_ALTERNATE_NAMES, CANONICAL_SITE_URL, AUTHOR_INFO } from "@/lib/seo";

export const runtime = "edge";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap", variable: "--font-space-grotesk" });

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(CANONICAL_SITE_URL),
    title: {
      default: `${SITE_NAME} (Focus Flow) — #1 Free Study & DSA Tracker | Web Dev Roadmap`,
      template: `%s | ${SITE_NAME}`,
    },
    description: SITE_DESCRIPTION,
    keywords: SITE_KEYWORDS,
    authors: [{ name: SITE_NAME }],
    creator: SITE_NAME,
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
      site: "@FocusFlowApp",
      creator: "@FocusFlowApp",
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
      "theme-color": "#191919",
      "color-scheme": "dark light",
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#191919",
  maximumScale: 5,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const base = CANONICAL_SITE_URL;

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
        potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${base}/search?q={search_term_string}` }, "query-input": "required name=search_term_string" },
        publisher: { "@type": "Organization", name: SITE_NAME, alternateName: "Focus Flow", url: `${base}/` },
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${base}/#app`,
        name: SITE_NAME,
        alternateName: SITE_ALTERNATE_NAMES,
        url: `${base}/`,
        applicationCategory: "EducationalApplication, DeveloperApplication, ProductivityApplication",
        operatingSystem: "Web, All",
        description: SITE_DESCRIPTION,
        keywords: SITE_KEYWORDS.join(", "),
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD", availability: "https://schema.org/InStock" },
        featureList: "Focus timer & Pomodoro, DSA tracker roadmap, WebDev tracker roadmap, Smart revision planner, Habits & streaks, Progress analytics, Achievements & sharing",
      },
      {
        "@type": "Organization",
        "@id": `${base}/#organization`,
        name: SITE_NAME,
        alternateName: ["Focus Flow", "Focus Flow Tracker"],
        url: `${base}/`,
        logo: `${CANONICAL_SITE_URL}/icon-512.webp`,
        sameAs: [],
        contactPoint: { "@type": "ContactPoint", contactType: "customer support", availableLanguage: ["English"] },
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
            __html: `var t='dark',n='floating',m='full',d='comfortable';try{t=localStorage.getItem('ff_theme')||'dark';var s=localStorage.getItem('ff_nav_style');if(s==='sidebar'||s==='floating'||s==='dock')n=s;var sm=localStorage.getItem('ff_motion');if(sm==='reduced'||sm==='full'){m=sm;}else if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches){m='reduced';}if(localStorage.getItem('ff_density')==='compact')d='compact';}catch(e){}document.documentElement.setAttribute('data-theme',t);document.documentElement.setAttribute('data-nav',n);document.documentElement.setAttribute('data-motion',m);document.documentElement.setAttribute('data-density',d);`,
          }}
        />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(globalJsonLd) }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
