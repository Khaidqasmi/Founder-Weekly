'use client'

import { useId } from 'react'
import { TrendingUp } from 'lucide-react'

type Point = { label?: string; value: number }

export function RevenueHero({ amount, range, data }: { amount: string; range: string; data: Point[] }) {
  const gradient = useId().replace(/:/g, '')
  const samples = data.filter(point => Number.isFinite(Number(point.value)))
  const stride = Math.max(1, Math.ceil(samples.length / 90))
  const visible = samples.filter((_, i) => i % stride === 0 || i === samples.length - 1)
  const values = visible.map(point => Number(point.value))
  const min = Math.min(0, ...values)
  const max = Math.max(1, ...values)
  const w = 480, h = 98
  const points = values.map((value, index) => ({
    x: values.length < 2 ? w / 2 : 4 + (index * (w - 8)) / (values.length - 1),
    y: h - 10 - ((value - min) / (max - min)) * (h - 20),
  }))
  const line = points.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ')
  const area = points.length > 1 ? line + ' L ' + points.at(-1)!.x + ' ' + h + ' L ' + points[0].x + ' ' + h + ' Z' : ''
  const first = visible[0]?.label
  const last = visible.at(-1)?.label
  return <section className="ecom-revenue-hero min-w-0" aria-labelledby="revenue-hero-title">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 id="revenue-hero-title" className="text-sm font-semibold">Total revenue</h2>
        <p className="ecom-revenue-value">{amount}</p>
      </div>
      <span className="ecom-revenue-period"><TrendingUp size={15} aria-hidden="true" />{range}</span>
    </div>
    {points.length ? <>
      <svg className="ecom-revenue-chart" viewBox={'0 0 ' + w + ' ' + h} preserveAspectRatio="none" role="img" aria-label="Revenue trend for the selected dates">
        <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#d6b3ff" stopOpacity=".5" /><stop offset="1" stopColor="#d6b3ff" stopOpacity="0" />
        </linearGradient></defs>
        {[25,54,83].map(y => <line key={y} x1="0" x2={w} y1={y} y2={y} stroke="#caa8f7" opacity=".26" strokeDasharray="3 5" />)}
        {area && <path d={area} fill={'url(#' + gradient + ')'} />}
        <path d={line} fill="none" stroke="#d9baff" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
        {points.length === 1 && <circle cx={points[0].x} cy={points[0].y} r="5" fill="#d9baff" />}
      </svg>
      {first && <div className="flex justify-between gap-2 text-xs text-[#e0cef8]"><span>{first}</span>{last !== first && <span>{last}</span>}</div>}
    </> : <p className="mt-5 text-sm text-[#e0cef8]">No revenue data for this period.</p>}
  </section>
}
