import React, { useId, useMemo, useState } from 'react'
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, BadgeIndianRupee, Building2, CalendarDays,
  ChartNoAxesCombined, ChevronDown, Handshake, Package, Plus, ReceiptText, ShoppingBag,
  ShoppingCart, Star, UserCheck, Users, Wallet, Wrench
} from 'lucide-react'
import { financeCategory, financeTotals, modules, roles, stockOf, visibleFields } from '../shared.js'
import { dateText } from './common.jsx'
import './dashboard.css'

const teal = '#3975c4', indigo = '#7166db', blue = '#3881d3', gold = '#e19b30'
const palette = [teal, indigo, '#f1b657', '#66bbd6', '#9aa5b8']
const rupees = n => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 })
function compact(n, digits = 2) {
  const [unit, suffix] = n >= 1e7 ? [1e7, 'Cr'] : n >= 1e5 ? [1e5, 'L'] : n >= 1e3 ? [1e3, 'K'] : [1, '']
  return '₹' + (n / unit).toLocaleString('en-IN', { maximumFractionDigits: digits }) + suffix
}
const byKind = (rows, kind) => rows.filter(r => r.kind === kind)
const sum = rows => rows.reduce((n, r) => n + Math.round(r.amount * 100), 0) / 100
const booked = r => ['Confirmed', 'Invoiced', 'Paid'].includes(r.status)
const billed = r => financeCategory(r) === 'sales'
const iso = d => d.toISOString().slice(0, 10)
const shortDate = d => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const periods = { '12m': 'Last 12 months', '6m': 'Last 6 months', '3m': 'Last 3 months', '30d': 'Last 30 days' }

// The current calendar month runs through today in India. Use disjoint ranges
// so invoices on reporting boundaries contribute to exactly one point.
function buildSeries(records, period, today) {
  const end = new Date(today)
  const daily = period === '30d', count = daily ? 10 : parseInt(period, 10)
  const dateAt = i => daily
    ? new Date(end.getTime() + (i * 3 - 29) * 86400000)
    : new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - count + 1 + i, 1))
  const range = (start, stop) => records.filter(r => r.date >= start && r.date < stop && r.date <= today)
  const current = range(iso(dateAt(0)), iso(dateAt(count)))
  const previous = range(iso(dateAt(-count)), iso(dateAt(0)))
  const points = Array.from({ length: count }, (_, i) => {
    const day = dateAt(i), next = dateAt(i + 1)
    const label = daily ? shortDate(day) : day.toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' })
    return {
      label,
      title: daily ? label + ' – ' + shortDate(new Date(next.getTime() - 86400000)) : label + ' ' + day.getUTCFullYear(),
      ...metrics(range(iso(day), iso(next)))
    }
  })
  return {
    current, points, totals: metrics(current), prior: metrics(previous),
    dates: dateText(iso(dateAt(0))) + ' – ' + dateText(today),
    comparison: dateText(iso(dateAt(-count))) + ' – ' + dateText(iso(new Date(dateAt(0).getTime() - 86400000)))
  }
}

function metrics(rows) {
  return {
    ...financeTotals(rows),
    budget:sum(byKind(rows,'budgets').filter(r=>r.status==='Approved')),
    orders: byKind(rows, 'sales').filter(booked).length,
    service: byKind(rows, 'service').filter(r => r.status !== 'Cancelled').length,
    joined: byKind(rows, 'employees').length
  }
}

// A shape-preserving cubic curve keeps local extrema at the recorded values.
function curve(values, max) {
  const step = 100 / (values.length - 1)
  const y = values.map(n => 100 - n * 100 / max)
  const slope = y.map((n, i) => {
    if (!i) return y[1] - n
    if (i === y.length - 1) return n - y[i - 1]
    const left = n - y[i - 1], right = y[i + 1] - n
    return left * right <= 0 ? 0 : (2 * left * right) / (left + right)
  })
  let path = 'M0,' + y[0]
  for (let i = 1; i < y.length; i++) {
    path += ' C' + [(i - 2 / 3) * step, y[i - 1] + slope[i - 1] / 3,
      (i - 1 / 3) * step, y[i] - slope[i] / 3, i * step, y[i]].join(' ')
  }
  return path
}

function Trace({ values, max, color, spark = false }) {
  const id = useId()
  const d = curve(values, max)
  return <svg className={spark ? 'dx-spark' : 'dx-trace'} aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop stopColor={color} stopOpacity={spark ? 0.22 : 0.16} />
        <stop offset="1" stopColor={color} stopOpacity="0.008" />
      </linearGradient>
    </defs>
    <path d={d + ' L100 100 L0 100 Z'} fill={'url(#' + id + ')'} />
    <path d={d} fill="none" stroke={color} strokeWidth={spark ? 1.8 : 2.6} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
  </svg>
}

function Stat({ label, icon: Icon, color, value, note, values, previous, changed, title, open }) {
  const up = changed > 0
  const Arrow = up ? ArrowUpRight : ArrowDownRight
  const percent = previous ? Math.abs(100 * changed / previous).toLocaleString('en-IN', { maximumFractionDigits: 1 }) + '%' : null
  const min = values && Math.min(...values)
  const scaled = values?.map(n => n - min)
  return <button type="button" className="dx-panel dx-stat" style={{ '--tone': color }} onClick={open} title={title}>
    <span className="dx-stat-label"><span className="dx-icon"><Icon size={18} /></span>{label}</span>
    <span className="dx-figure">
      <strong>{value}</strong>
      {!!values?.some(Boolean) && <Trace spark values={scaled} max={Math.max(...scaled) || 1} color={color} />}
    </span>
    <span className="dx-stat-note">
      {percent && <span className={'dx-delta ' + (up ? 'up' : changed < 0 ? 'down' : '')}>
        {!!changed && <Arrow size={13} strokeWidth={2.4} />}{percent}
      </span>}
      {note}
    </span>
  </button>
}

function axisFor(peak, money) {
  if (!peak) return [0]
  const order = 10 ** Math.floor(Math.log10(peak / 5))
  const step = Math.max(money ? 0.01 : 1, [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(n => n * order >= peak / 5) * order)
  const intervals = money ? Math.ceil(peak / step) : Math.ceil(peak / Math.ceil(step))
  return Array.from({ length: intervals + 1 }, (_, i) => (intervals - i) * (money ? step : Math.ceil(step)))
}

function TrendChart({ series, lines, money }) {
  const [hidden, setHidden] = useState(null)
  const [hover, setHover] = useState(null)
  const plotted = lines.filter(l => l.key !== hidden)
  const { points } = series
  const last = points.length - 1
  const peak = Math.max(...plotted.flatMap(l => points.map(p => p[l.key])))
  const ticks = axisFor(peak, money), max = ticks[0]
  const selected = points[hover]
  const left = (hover ?? last) * 100 / last + '%'
  const full = n => money ? rupees(n) : n.toLocaleString('en-IN')
  function pointAt(e) {
    const box = e.currentTarget.getBoundingClientRect()
    setHover(Math.max(0, Math.min(last, Math.round((e.clientX - box.left) * last / box.width))))
  }
  return <section className="dx-panel dx-chart">
    <div className="dx-card-title">
      <h2>{lines.map(l => l.name).join(' & ')}</h2>
      {lines.length > 1 && <div className="dx-keys">
        {lines.map(l => <button key={l.key} aria-pressed={l.key !== hidden}
          onClick={() => setHidden(hidden === null ? l.key : null)}>
          <span className="dx-dot" style={{ background: l.color }} />{l.label}
        </button>)}
      </div>}
    </div>
    {peak ? <div className="dx-graph">
      {ticks.map((tick, i) => <div key={i} className="dx-grid-line" style={{ top: (100 * i / (ticks.length - 1)) + '%' }}>
        <span>{money ? compact(tick) : tick}</span></div>)}
      {plotted.map(({ key, color }) => <Trace key={key} color={color} max={max} values={points.map(p => p[key])} />)}
      {points.map((p, i) => <span key={i} className={'dx-x-label' + (i % 2 && i < last && last >= 8 ? ' dx-x-skip' : '')}
        style={{ left: i * 100 / last + '%' }}>{p.label}</span>)}
      {selected && <span className="dx-crosshair" style={{ left }} />}
      {plotted.map(({ key, color }) => <span key={key} className="dx-marker" style={{
        left, top: (100 - points[hover ?? last][key] * 100 / max) + '%', background: color
      }} />)}
      {selected && <div className="dx-tooltip" style={{ left, transform: hover > last / 2 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)' }}>
        <b>{selected.title}</b>
        {plotted.map(l => <span key={l.key}><span className="dx-dot" style={{ background: l.color }} />{l.label}<strong>{full(selected[l.key])}</strong></span>)}
      </div>}
      <div className="dx-track" role="slider" aria-label="Explore trend" tabIndex={0} aria-valuemin={0}
        aria-valuemax={last} aria-valuenow={hover ?? last}
        aria-valuetext={points[hover ?? last].title + ', ' + plotted.map(l => l.label + ' ' + full(points[hover ?? last][l.key])).join(', ')}
        onPointerMove={pointAt} onPointerDown={pointAt} onPointerLeave={() => setHover(null)}
        onFocus={() => setHover(h => h ?? last)} onBlur={() => setHover(null)}
        onKeyDown={e => {
          if (e.key === 'Escape') return setHover(null)
          if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return
          e.preventDefault()
          setHover(e.key === 'Home' ? 0 : e.key === 'End' ? last :
            Math.max(0, Math.min(last, (hover ?? last) + (e.key === 'ArrowRight' ? 1 : -1))))
        }} />
    </div> : <p className="dx-empty">No activity in this period.</p>}
  </section>
}

function Donut({ title, label, entries, money, open, openLabel }) {
  const [hover, setHover] = useState(null)
  const [pinned, setPinned] = useState(null)
  const total = entries.reduce((n, e) => n + e[1], 0)
  const active = entries[hover ?? pinned]
  const format = value => money ? compact(value) : value
  let offset = 0
  return <section className="dx-panel dx-donut">
    <div className="dx-card-title">
      <h2>{title}</h2><button className="dx-arrow" aria-label={openLabel} onClick={open}><ArrowUpRight size={18} /></button>
    </div>
    {total ? <div className="dx-breakdown">
      <div className="dx-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {entries.map(([key, value], i) => {
            const length = value / total * 100, start = offset
            offset += length
            const gap = length === 100 ? 0 : Math.min(length / 3, 0.65)
            return <circle key={key} cx="60" cy="60" r="49" fill="none" stroke={palette[i]} pathLength="100"
              transform="rotate(-90 60 60)" opacity={!active || active === entries[i] ? 1 : 0.36}
              strokeWidth={active === entries[i] ? 16 : 13} strokeDasharray={(length - gap) + ' 100'} strokeDashoffset={-start}
              onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onClick={() => setPinned(i === pinned ? null : i)} />
          })}
        </svg>
        <div>
          <strong>{format(active ? active[1] : total)}</strong>
          <span>{active ? active[0] : label}</span>
        </div>
      </div>
      <div className="dx-mix-list">
        {entries.map(([name, value], i) => <button key={name} aria-pressed={pinned === i} title={money ? rupees(value) : String(value)}
          onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}
          onFocus={() => setHover(i)} onBlur={() => setHover(null)} onClick={() => setPinned(i === pinned ? null : i)}>
          <span className="dx-dot" style={{ background: palette[i] }} /><span>{name}</span>
          <b>{(100 * value / total).toLocaleString('en-IN', { maximumFractionDigits: 1 })}%</b>
        </button>)}
      </div>
    </div> : <p className="dx-empty">{money ? 'No invoiced or paid sales in this period.' : 'No employees to display.'}</p>}
  </section>
}

function performance(team) {
  const rated = team.filter(r => r.performance != null)
  return rated.length ? Math.round(rated.reduce((n, r) => n + r.performance, 0) / rated.length) + '%' : '—'
}

const tabs = [
  ['sales', ChartNoAxesCombined], ['employees', Users], ['distributors', Handshake],
  ['service', Wrench], ['finance', Wallet], ['inventory', Package]
]

function snapshot(records, role, series) {
  const { current } = series
  const people = byKind(records, 'employees').filter(r => r.status !== 'Inactive')
  const departments = byKind(records, 'departments')
  const directory = new Map(records.map(r => [r.id, r]))
  const orders = byKind(current, 'sales').filter(booked)
  const jobs = byKind(current, 'service').filter(r => r.status !== 'Cancelled')
  const receipts = byKind(current, 'purchases').filter(r => r.status === 'Received')
  const sales = current.filter(billed)
  const categories = new Map()
  const categoryLabels = { Instrument: 'Instruments', 'Spare part': 'Spare parts', Reagent: 'Reagents', Consumable: 'Consumables' }
  for (const sale of sales) {
    const category = categoryLabels[directory.get(sale.productId)?.category] || 'Other'
    categories.set(category, (categories.get(category) || 0) + Math.round(sale.amount * 100))
  }
  const teams = departments.map(dept => ({ dept, members: people.filter(p => p.departmentId === dept.id) }))
    .sort((a, b) => b.members.length - a.members.length)
  const mix = [...categories].map(([label, value]) => [label, value / 100]).sort((a, b) => b[1] - a[1])
  const teamMix = teams.filter(t => t.members.length).map(t => [t.dept.name, t.members.length])
  if (teamMix.length > 4) {
    const rest = teamMix.splice(3)
    teamMix.push(['Other teams', rest.reduce((n, a) => n + a[1], 0)])
  }
  const scores = visibleFields('employees', role).some(f => f.key === 'performance')
  return { people, departments, teams, scores, directory, orders, jobs, receipts, mix, teamMix }
}

function statusTag(r) {
  const tone = ['Paid', 'Completed', 'Active'].includes(r.status) ? 'green' :
    ['Invoiced', 'On leave', 'Open'].includes(r.status) ? 'gold' : 'blue'
  return <span className={'dx-tag ' + tone}>{r.status}</span>
}

function breakdown(kind, model, series, records) {
  const { people, teams, scores, orders, jobs, directory, receipts } = model
  const latest = rows => [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6)
  const name = id => directory.get(id)?.name || '—'
  const item = (r, ...cells) => ({ kind: r.kind, id: r.id, cells: [r.name, ...cells] })
  if (kind === 'sales') return {
    title: 'Recent orders',
    columns: ['Customer', 'Product', 'Invoice date', 'Status', 'Amount'],
    rows: latest(orders).map(r => item(r, name(r.productId), dateText(r.date), statusTag(r), rupees(r.amount)))
  }
  if (kind === 'employees') {
    if (!roles[model.role].read.includes('departments')) return {
      title: 'Current employees',
      columns: ['Employee', 'Job title', 'Territory', 'Status'],
      rows: people.map(r => item(r, r.role, r.territory || '—', statusTag(r)))
    }
    return {
      title: 'Employees by department',
      columns: ['Department', 'Employees', 'Active', 'On leave', ...(scores ? ['Avg. performance'] : [])],
      rows: teams.map(({ dept, members }) => item(dept, members.length, members.filter(r => r.status === 'Active').length,
        members.filter(r => r.status === 'On leave').length, ...(scores ? [performance(members)] : [])))
    }
  }
  if (kind === 'distributors') return {
    title: 'Distributor performance',
    columns: ['Distributor', 'Territory', 'Orders', 'Sales', 'Payments'],
    rows: byKind(records, 'distributors').map(d => {
      const matched = orders.filter(o => o.distributorId === d.id)
      return item(d, d.territory || '—', matched.length, rupees(sum(matched.filter(billed))), rupees(sum(matched.filter(o => o.status === 'Paid'))))
    }).sort((a, b) => b.cells[2] - a.cells[2])
  }
  if (kind === 'service') return {
    title: 'Recent requests',
    summary: jobs.filter(r => r.type === 'Service').length + ' service · ' + jobs.filter(r => r.type === 'Application').length + ' application',
    columns: ['Request', 'Type', 'Engineer', 'Request date', 'Status'],
    rows: latest(jobs).map(r => item(r, r.type, r.employeeId ? name(r.employeeId) : 'Unassigned', dateText(r.date), statusTag(r)))
  }
  if (kind === 'finance') return {
    title: 'Financial summary',
    columns: ['Category', 'Included records', 'Entries', 'Amount'],
    rows: [
      ['sales', 'Sales', 'Invoiced and paid sales', 'sales'],
      ['purchases', 'Purchases', 'Received orders', 'purchases'],
      ['expenses', 'Expenses', 'Paid expenses', 'finance'],
      ['investment', 'Investment', 'Active investments', 'investors']
    ].map(([key, label, details, target]) => {
      const included = series.current.filter(r => financeCategory(r) === key)
      const manual = key !== 'expenses' && included.some(r => r.kind === 'finance')
      return { kind: manual ? 'finance' : target, cells: [label, details + (manual ? ' and paid ledger entries' : ''), included.length, rupees(series.totals[key])] }
    })
  }
  const low = byKind(records, 'inventory').filter(r => r.status === 'Active' && stockOf(r, records) <= (r.reorder || 0))
  return {
    title: 'Inventory purchases',
    summary: low.length + (low.length === 1 ? ' item' : ' items') + ' at or below reorder level',
    columns: ['Source', 'Orders received', 'Units', 'Purchase value'],
    rows: ['Overseas', 'Domestic'].map(origin => {
      const matches = receipts.filter(r => r.origin === origin)
      return { kind: 'purchases', cells: [origin === 'Overseas' ? 'Imported' : origin, matches.length, matches.reduce((n, r) => n + r.quantity, 0), rupees(sum(matches))] }
    })
  }
}

function Detail({ model, records, series, navigate }) {
  const available = tabs.filter(([k]) => roles[model.role].read.includes(k))
  const [chosen, setChosen] = useState(available[0][0])
  const kind = available.find(([k]) => k === chosen)?.[0] || available[0][0]
  const { title, columns, rows, summary } = breakdown(kind, model, series, records)
  return <section className="dx-panel dx-detail" aria-label="Key performance indicators">
    {available.length > 1 && <div className="dx-tabs">
      {available.map(([key, Icon]) => <button key={key} type="button" aria-pressed={kind === key} onClick={() => setChosen(key)}>
        <Icon size={16} />{modules[key].title}
      </button>)}
    </div>}
    <div className="dx-detail-heading">
      <div><h2>{title}</h2>{summary && <span>{summary}</span>}</div>
      <button className="ax-link" onClick={() => navigate(kind)}>View {modules[kind].title.toLowerCase()} <ArrowRight size={15} /></button>
    </div>
    {rows.length ? <div className="dx-table-wrap">
      <table>
        <thead><tr>{columns.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map(({ cells, kind: target, id }) =>
          <tr key={id || cells[0]} onClick={() => navigate(target, id)}>
            <th scope="row"><button>{cells[0]}</button></th>
            {cells.slice(1).map((cell, i) => <td key={i}>{cell}</td>)}
          </tr>
        )}</tbody>
      </table>
    </div> : <p className="dx-empty">No records to show.</p>}
  </section>
}

export default function Dashboard({ state, navigate, onCreate }) {
  const { role } = state.user
  const [period, setPeriod] = useState('12m')
  const today = iso(new Date(Date.now() + 330 * 60000))
  const records = useMemo(() => state.records.filter(r => roles[role].read.includes(r.kind)), [role, state.records])
  const series = useMemo(() => buildSeries(records, period, today), [period, records, today])
  const model = useMemo(() => ({ ...snapshot(records, role, series), role }), [records, role, series])
  const hr = role === 'HR', finance = roles[role].read.includes('finance')
  const { people, departments } = model
  const lines = hr ? [{ key: 'joined', name: 'New employees', label: 'Joined', color: teal }] : [
    { key: 'sales', name: 'Sales', label: 'Sales', color: teal },
    finance ? { key: 'expenses', name: 'expenses', label: 'Expenses', color: indigo } :
      { key: 'purchases', name: 'purchases', label: 'Purchases', color: indigo }
  ]

  const stats = hr ? [
    ['joined', 'New employees', UserCheck, teal, 'employees'],
    ['people', 'Employees', Users, indigo, 'employees', people.length, people.filter(p => p.status === 'On leave').length + ' on leave'],
    ['depts', 'Departments', Building2, blue, 'departments', departments.filter(d => d.status === 'Active').length, 'Active departments'],
    ['score', 'Performance', Star, gold, 'employees', performance(people), 'Average score']
  ] : [
    ['sales', 'Total sales', BadgeIndianRupee, teal, 'sales'],
    finance ? ['expenses', 'Expenses', ReceiptText, indigo, 'finance'] : ['purchases', 'Purchases', ShoppingCart, indigo, 'purchases'],
    ['orders', 'Sales orders', ShoppingBag, blue, 'sales'],
    ['service', 'Service requests', Wrench, gold, 'service']
  ]
  return <section className="dx-dashboard">
    <div className="dx-heading">
      <h1>KPI Dashboard</h1>
      <div className="dx-actions">
        <label className="dx-period" title={series.dates}>
          <CalendarDays size={16} />
          <select aria-label="Reporting period" value={period} onChange={e => setPeriod(e.target.value)}>
            {Object.entries(periods).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
          </select>
          <ChevronDown size={15} />
        </label>
        {roles[role].write.length > 0 && <button className="ax-button ax-primary" onClick={onCreate}><Plus />Add record</button>}
      </div>
    </div>
    <div className="dx-stats">
      {stats.map(([key, label, Icon, color, target, value, text]) => {
        const previous = series.prior[key], total = series.totals[key]
        const money = ['sales', 'expenses', 'purchases'].includes(key)
        const note = text || (previous ? 'vs prior ' + periods[period].slice(5) : 'No prior activity')
        const titleText = text || (series.dates + ' · ' + (money ? rupees(total) : total) + '\n' +
          series.comparison + ' · ' + (money ? rupees(previous) : previous))
        return <Stat key={key} label={label} icon={Icon} color={color} note={note} title={titleText}
          value={value ?? (money ? compact(total) : total.toLocaleString('en-IN'))}
          open={() => navigate(target)} values={text ? null : series.points.map(p => p[key])}
          previous={previous} changed={total - previous} />
      })}
    </div>
    {finance&&<button className="ax-budget ax-card" onClick={()=>navigate('budgets')}>
      <span>Approved budget<strong>{rupees(series.totals.budget)}</strong></span>
      <span>Paid expenses<strong>{rupees(series.totals.expenses)}</strong></span>
      <span>{series.totals.budget>=series.totals.expenses?'Remaining':'Over budget'}<strong>{rupees(Math.abs(series.totals.budget-series.totals.expenses))}</strong></span>
      <span>Budget used<strong>{series.totals.budget?Math.round(series.totals.expenses/series.totals.budget*100)+'%':'No allocation'}</strong></span>
      <progress aria-label="Budget used" max={series.totals.budget||1} value={series.totals.budget?series.totals.expenses:0}/>
    </button>}
    <div className="dx-charts">
      <TrendChart key={period} series={series} lines={lines} money={!hr} />
      <Donut key={period + '-donut'} entries={hr ? model.teamMix : model.mix} money={!hr}
        title={hr ? 'Team size' : 'Sales by category'} label={hr ? 'Employees' : 'Total sales'}
        openLabel={hr ? 'View departments' : 'View sales'} open={() => navigate(hr ? 'departments' : 'sales')} />
    </div>
    <Detail model={model} records={records} series={series} navigate={navigate} />
  </section>
}

