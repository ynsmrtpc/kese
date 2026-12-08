import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

export default function NotFound() {
  return (
    <div className="grid min-h-[50dvh] content-center">
      <p className="num hero-figure text-muted" aria-hidden="true">₺0,00</p>
      <h1 className="title-l mt-4">Bu sayfa defterde yok.</h1>
      <p className="mt-2 max-w-md text-muted">Adres yanlış yazılmış ya da sayfa kaldırılmış olabilir. Birikimin yerinde duruyor.</p>
      <Link to="/" className="btn btn-primary mt-6 w-fit">Özete dön<ArrowRight size={16} className="i-arrow" /></Link>
    </div>
  )
}
