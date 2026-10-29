import { useState } from 'react'
import { ArrowUpRight, ChevronDown, TrendingDown, TrendingUp } from 'lucide-react'
import { money, STAGES, sum, stageClass } from './types'
import type { Client } from './types'
import { SectionHeading } from './components'

export function RevenueChart({ clients }: { clients: Client[] }) {
  const [months, setMonths] = useState(6)
  const [hover, setHover] = useState<number | null>(null)
  const [now] = useState(() => new Date())
  const buckets = Array.from({ length: months }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - months + i + 1, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    return {
      label: d.toLocaleDateString('en-US', { month: 'short' }),
      value: sum(clients.filter((c) => c.stage === 'Won' && (c.closedAt ?? c.closeDate).startsWith(key))),
    }
  })
  const total = buckets.reduce((n, b) => n + b.value, 0)
  const max = Math.max(10000, Math.ceil(Math.max(...buckets.map((b) => b.value)) / 10000) * 10000)
  const x = (i: number) => 56 + i * (572 / (months - 1))
  const y = (value: number) => 190 - value / max * 150
  const line = buckets.map((b, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(b.value)}`).join(' ')
  const last = buckets.at(-1)?.value ?? 0
  const previous = buckets.at(-2)?.value ?? 0
  const change = previous ? ((last - previous) / previous * 100).toFixed(1) : null
  return <section className="panel revenue-panel">
    <SectionHeading title="Revenue overview" subtitle="Good relationships. Real growth." action={<label className="select-wrap compact-select"><select aria-label="Revenue chart period" value={months} onChange={(e) => { setMonths(Number(e.target.value)); setHover(null) }}><option value={6}>Last 6 months</option><option value={3}>Last 3 months</option><option value={12}>Last 12 months</option></select><ChevronDown size={13} /></label>} />
    <div className="revenue-summary"><strong>{money(total)}</strong>{change !== null && <span title="Current month versus previous month" className={`growth-tag ${Number(change) < 0 ? 'decline' : ''}`}>{Number(change) >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}{Number(change) >= 0 ? '+' : ''}{change}%</span>}<span>closed-won revenue</span></div>
    <div className="chart-container">
      <svg viewBox="0 0 650 230" role="img" aria-label={`Closed-won revenue over the last ${months} months: ${buckets.map((b) => `${b.label} ${money(b.value)}`).join(', ')}`}>
        <defs><linearGradient id="revenue-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#629d7b" stopOpacity=".23" /><stop offset="100%" stopColor="#629d7b" stopOpacity=".01" /></linearGradient></defs>
        {[0, 1, 2, 3].map((i) => <g key={i}><line x1="56" x2="628" y1={40 + i * 50} y2={40 + i * 50} stroke="#e9ece8" strokeDasharray="3 5" /><text x="0" y={44 + i * 50} fill="#959a94" fontSize="11">{money(max * (1 - i / 3), true)}</text></g>)}
        <path d={`${line} L 628 190 L 56 190 Z`} fill="url(#revenue-fill)" />
        <path d={line} fill="none" stroke="#4d8062" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {buckets.map((b, i) => <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
          <rect x={x(i) - 25} y="20" width="50" height="180" fill="transparent" />
          <circle cx={x(i)} cy={y(b.value)} r={hover === i ? 5 : 3.5} fill="#fff" stroke="#4d8062" strokeWidth="2" />
          <text x={x(i)} y="218" fill="#959a94" fontSize="11" textAnchor="middle">{b.label}</text>
          <title>{b.label}: {money(b.value)}</title>
        </g>)}
        {hover !== null && <g pointerEvents="none"><rect x={Math.min(548, Math.max(56, x(hover) - 45))} y={Math.max(4, y(buckets[hover].value) - 42)} width="82" height="28" rx="6" fill="#254c3b" /><text x={Math.min(548, Math.max(56, x(hover) - 45)) + 41} y={Math.max(4, y(buckets[hover].value) - 42) + 18} fill="white" textAnchor="middle" fontSize="11">{money(buckets[hover].value)}</text></g>}
      </svg>
    </div>
    <div className="chart-legend"><span className="legend-dot green" />Won deals<span className="chart-note">Based on deal close dates</span></div>
  </section>
}
export function PipelineChart({ clients, onPipeline }: { clients: Client[]; onPipeline: () => void }) {
  const active = clients.filter((c) => !['Won', 'Lost'].includes(c.stage))
  const max = Math.max(...STAGES.slice(0, 5).map((stage) => clients.filter((c) => c.stage === stage).length), 1)
  return <section className="panel pipeline-summary">
    <SectionHeading title="Pipeline snapshot" subtitle="Every conversation has potential." action={<button className="icon-button" onClick={onPipeline} aria-label="Open sales pipeline"><ArrowUpRight size={18} /></button>} />
    <div className="pipeline-total"><strong>{money(sum(active), true)}</strong><span>across {active.length} open deals</span></div>
    <div className="funnel-bars">{STAGES.slice(0, 5).map((stage) => {
      const count = clients.filter((c) => c.stage === stage).length
      return <button className="funnel-row" key={stage} onClick={onPipeline}><span className="funnel-label"><span className={`legend-dot ${stageClass(stage)}`} />{stage}<strong>{count}</strong></span><span className="funnel-track"><span className={stageClass(stage)} style={{ width: `${count / max * 100}%` }} /></span></button>
    })}</div>
    <div className="pipeline-bottom"><span className="live-dot" />A little progress, every day.</div>
  </section>
}
