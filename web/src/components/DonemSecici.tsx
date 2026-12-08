import { DONEMLER, donemSec, type Donem } from '../lib/donem.ts'

// Seçim lib/donem.ts'teki ortak depoda; özet ve defter aynı dönemi gösterir.
export function DonemSecici({ secili, className = '' }: { secili: Donem; className?: string }) {
  return (
    <div role="radiogroup" aria-label="Kâr/zarar dönemi" className={`seg grid-cols-5 ${className}`}>
      {DONEMLER.map((d) => (
        <button key={d.k} type="button" role="radio" aria-checked={secili === d.k} title={d.uzun} className="px-2.5" onClick={() => donemSec(d.k)}>{d.kisa}</button>
      ))}
    </div>
  )
}
