import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Hard R Cycles',
    short_name: 'Hard R',
    description: '3D Cartoon Motorcycle Shop, Stunt Lot, Dirt Track & Nashville GP',
    start_url: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#1c1917',
    theme_color: '#1c1917',
    icons: [
      {
        src: '/brand/hard-r-cycles-logo.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
