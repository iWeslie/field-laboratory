import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { useEffect, type ReactElement } from 'react'
import { Header } from './ui/components/Header'
import { Footer } from './ui/components/Footer'
import { Toaster } from './ui/components/Toast'
import { Home } from './pages/Home'
import { Compose } from './pages/Compose'
import { Library } from './pages/Library'
import { SongDetail } from './pages/SongDetail'
import { Perform } from './pages/Perform'
import { Device } from './pages/Device'
import { Fx } from './pages/Fx'
import { Guide } from './pages/Guide'
import { NotFound } from './pages/NotFound'

/** scroll to top on route change, or to #hash targets */
function ScrollManager(): null {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.slice(1))
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return
      }
    }
    window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

// the app is served from / in dev and from /field-laboratory/ on GitHub Pages (vite `base`)
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || undefined

export function App(): ReactElement {
  return (
    <BrowserRouter basename={basename}>
      <ScrollManager />
      <Header />
      <main className="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/compose" element={<Compose />} />
          <Route path="/library" element={<Library />} />
          <Route path="/library/:id" element={<SongDetail />} />
          <Route path="/perform" element={<Perform />} />
          <Route path="/perform/:id" element={<Perform />} />
          <Route path="/fx" element={<Fx />} />
          <Route path="/fx/:id" element={<Fx />} />
          <Route path="/device" element={<Device />} />
          <Route path="/guide" element={<Guide />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
      <Toaster />
    </BrowserRouter>
  )
}
