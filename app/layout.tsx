import { Fraunces, Inter } from 'next/font/google'
import { LikesProvider } from '@/components/fans/LikesProvider'
import { PageViewCounter } from '@/components/PageViewCounter'
import { ServiceProvider } from '@/components/listen/ServiceProvider'
import './globals.css'

const fraunces = Fraunces({
  variable: '--font-fraunces',
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['opsz'],
})

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
})

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`}>
      <body>
        <ServiceProvider>
          <LikesProvider>{children}</LikesProvider>
        </ServiceProvider>
        {/* Cloudflare Web Analytics, for every browser but the owner's own. */}
        <PageViewCounter />
      </body>
    </html>
  )
}
