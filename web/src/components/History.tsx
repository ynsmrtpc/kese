import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Area, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../lib/api.ts'
import { short, tl } from '../lib/format.ts'

const RANGES = [['1H', '1 hafta'], ['1A', '1 ay'], ['3A', '3 ay'], ['1Y', '1 yıl'], ['Tümü', 'Tümü']] as const

export default function History() {
  const [range, setRange] = useState<string>('3A')
  const { data: snaps, isLoading } = useQuery({ queryKey: ['snapshots', range], queryFn: () => api<{ date: string; value: number; cost: number }[]>(`/snapshots?range=${range}`), staleTime: 5 * 60_000 })
  return (
    <section aria-labelledby="gecmis" className="page min-w-0 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="gecmis" className="text-[17px] font-bold tracking-tight">Değer geçmişi</h2>
          <p className="text-[13px] text-muted">Dolu alan parasını ödediğin varlıkların değeri, kesikli çizgi maliyeti; aradaki fark kâr/zararın. Hediye ve miras grafiğe girmez.</p>
        </div>
        <div role="radiogroup" aria-label="Zaman aralığı" className="seg w-full grid-cols-5 p-0.5 sm:w-auto">
          {RANGES.map(([r, label]) => <button key={r} role="radio" aria-checked={range === r} aria-label={label} className="!min-h-8 px-2.5 !text-[13px]" onClick={() => setRange(r)}>{r}</button>)}
        </div>
      </div>
      {snaps && snaps.length > 1 ? (
        <div className="sensitive h-60 text-center">
          <ResponsiveContainer>
            <ComposedChart data={snaps} margin={{ left: 0, right: 4, top: 4, bottom: 4 }}>
              <defs><linearGradient id="deger" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity={0.16} /><stop offset="100%" stopColor="var(--accent)" stopOpacity={0} /></linearGradient></defs>
              <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'var(--muted)' }} minTickGap={40} tickFormatter={(d: string) => d.slice(5).split('-').reverse().join('.')} />
              <YAxis domain={[0, 'auto']} tickLine={false} axisLine={false} width={84} tick={{ fontSize: 12, fill: 'var(--muted)' }} tickFormatter={(v: number) => short(v)} />
              <Tooltip formatter={(v: number, k: string) => [tl(v, 0), k === 'value' ? 'Değer' : 'Maliyet']} labelStyle={{ color: 'var(--muted)' }}
                contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, fontSize: 13 }} />
              <Area dataKey="value" stroke="var(--accent)" strokeWidth={2} fill="url(#deger)" isAnimationActive={false} />
              <Line dataKey="cost" stroke="var(--muted)" strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="py-6 text-center text-sm text-muted">{isLoading ? 'Geçmiş fiyatlar alınıyor. Fon varsa ilk seferde bir iki dakika sürebilir.' : 'Bu aralıkta çizilecek kayıt yok.'}</p>
      )}
    </section>
  )
}
