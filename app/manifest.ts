import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Ecom Panel',
    short_name: 'Ecom Panel',
    description: 'Your ecommerce analytics and brand dashboard.',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#171233',
    theme_color: '#171233',
    icons: [
      { src: '/ecom-app-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/ecom-app-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/ecom-app-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
