import { Analytics } from '@vercel/analytics/next';
import type { Metadata, Viewport } from 'next';
import { DEFAULT_OG_IMAGE_PATH, getSiteUrl } from '@/lib/seo';
import './globals.css';

const siteUrl = getSiteUrl();

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#1c1917',
};

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default:
      'Hard R Cycles — 3D Virtual Motorcycle Shop, Biker Apparel & Stunt Racing',
    template: '%s | Hard R Cycles',
  },
  description:
    'Step inside the 3D cartoon Hard R Cycles dealership: shop biker tees, hoodies, hats & Hard R Originals, wrench through Flat Rate Panic, tear up the Stunt Lot, and race Dirt Track & Laguna Seca.',
  keywords: [
    'Hard R Cycles',
    'virtual motorcycle shop',
    'biker apparel',
    'motorcycle humor shirts',
    'Hard R Originals',
    'biker hats and beanies',
    'Flat Rate Panic',
    'motorcycle stunt game',
    'dirt track racing game',
    'custom V-twin shop',
  ],
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: 'Hard R Cycles',
    url: '/',
    title:
      'Hard R Cycles — 3D Virtual Motorcycle Shop, Biker Apparel & Stunt Racing',
    description:
      'Step inside the 3D cartoon Hard R Cycles dealership: shop biker tees, hoodies, hats & Hard R Originals, wrench through Flat Rate Panic, tear up the Stunt Lot, and race Dirt Track & Laguna Seca.',
    images: [
      {
        url: DEFAULT_OG_IMAGE_PATH,
        width: 1200,
        height: 630,
        alt: 'Hard R Cycles — 3D Virtual Motorcycle Shop, Biker Apparel & Stunt Lot',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title:
      'Hard R Cycles — 3D Virtual Motorcycle Shop, Biker Apparel & Stunt Racing',
    description:
      'Walk the 3D Hard R Cycles shop floor, grab biker tees & Hard R Originals, wrench in Flat Rate Panic, hit the Stunt Lot, and race 2 tracks.',
    images: [DEFAULT_OG_IMAGE_PATH],
  },
  appleWebApp: {
    capable: true,
    title: 'Hard R Cycles',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: '/brand/hard-r-cycles-logo.png',
    apple: '/brand/hard-r-cycles-logo.png',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
