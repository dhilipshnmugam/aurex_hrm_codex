import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import JsBarcode from 'jsbarcode'
import {
  ArrowDownLeft, ArrowUpRight, ArrowDown, ArrowUp, ArrowUpDown, Barcode,
  Check, ChevronLeft, ChevronRight, Download, FileText, FileUp, Inbox,
  IndianRupee, Layers3, MapPin, Package, PackageCheck, Pencil, Plus,
  Printer, ReceiptText, Search, Sparkles, Trash2, TriangleAlert, X
} from 'lucide-react'
import {
  applies, financeCategory, financeTotals, invoiceTotals, lockEnd, modules,
  movementOf, roles, stockOf, validateRecord, visibleFields
} from '../shared.js'
import { Modal, dateText, ErrorBox, initials, Wait } from './common.jsx'
import EmployeeLogin from './EmployeeLogin.jsx'
import './records.css'

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 })
const amount = n => money.format(n)
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date())
const present = v => v !== undefined && v !== null && v !== ''
const title = s => s[0].toUpperCase() + s.slice(1)
const customLabels = { balance: 'In stock', people: 'Employees', orders: 'Orders', paid: 'Paid', amount: 'Total' }
const financeLabels = { sales: 'Sales', purchases: 'Purchases', expenses: 'Expenses', investment: 'Investments' }
const groupBy = (list, key) => list.reduce((map, r) => {
  const group = key(r)
  if (!map.has(group)) map.set(group, [])
  map.get(group).push(r)
  return map
}, new Map())

function Status({ value }) {
  const tone = ['Active', 'Paid', 'Received', 'Completed'].includes(value) ? 'ok'
    : ['Draft', 'Inactive', 'Closed', 'Cancelled'].includes(value) ? 'gray'
    : ['Pending', 'On leave', 'Open', 'Invoiced', 'Ordered', 'Quoted'].includes(value) ? 'amber' : 'blue'
  return <span className={'rc-status rc-' + tone}>{value}</span>
}

function reference(r) {
  return r && [r.name, r.serial || r.lot || r.batch || r.model, r.id].filter(Boolean).join(' · ')
}

function formatted(value, type) {
  if (!present(value)) return '—'
  if (type === 'money') return amount(value)
  if (type === 'date') return dateText(value)
  if (type === 'percent') return value + '%'
  return value
}

function csvCell(value) {
  let text = String(value ?? '')
  if (typeof value === 'string' && /^\s*[=+@-]/.test(text)) text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}

function downloadCSV(kind, columns, rows) {
  const lines = [columns.map(c => c.label), ...rows.map(row => columns.map(c => row[c.key]))]
  const csv = '\uFEFF' + lines.map(line => line.map(csvCell).join(',')).join('\r\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  link.download = 'Aurex-' + kind + '-' + today() + '.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}

function buildRows(kind, records, fields) {
  const index = new Map(records.map(r => [r.id, r]))
  const departments = groupBy(records.filter(r => r.kind === 'employees' && r.status !== 'Inactive'), r => r.departmentId)
  const distributors = groupBy(records.filter(r => r.kind === 'sales' && !['Draft', 'Cancelled'].includes(r.status)), r => r.distributorId)
  const movement = new Map()
  if (kind === 'inventory') for (const r of records) {
    const key = r.kind === 'service' ? r.partId : r.productId
    if (key) movement.set(key, (movement.get(key) || 0) + movementOf(r, key))
  }
  return records.filter(r => r.kind === kind).map(record => {
    const row = { id: record.id, updatedAt: record.updatedAt }
    for (const f of fields) {
      const v = record[f.key]
      row[f.key] = f.ref && v ? index.get(v)?.name || (f.key==='departmentId'?'Restricted':v) : v
    }
    if (kind === 'inventory') {
      row.balance = record.stock + (movement.get(record.id) || 0)
      row.low = row.balance <= (record.reorder ?? 0)
      row.expired = record.expiry && record.expiry < today()
    }
    if (kind === 'departments') row.people = departments.get(record.id)?.length || 0
    if (kind === 'distributors') {
      const orders = distributors.get(record.id) || []
      row.orders = orders.length
      row.paid = orders.reduce((sum, r) => sum + (r.status === 'Paid' ? Math.round(r.amount * 100) : 0), 0) / 100
    }
    row.match = Object.values(row).join(' ').toLowerCase()
    return row
  })
}

function Stats({ kind, records, rows, view, onView }) {
  const overview = [
    ['all', 'All items', rows.length, Layers3],
    ['low', 'At or below reorder', rows.filter(r => r.low).length, Package],
    ['expired', 'Expired', rows.filter(r => r.expired).length, TriangleAlert]
  ]
  const totals = financeTotals(records)
  const options = kind === 'inventory' ? overview :
    Object.entries(financeLabels).map(([key, label], i) => [key, label, amount(totals[key]), [ArrowDownLeft, PackageCheck, ArrowUpRight, IndianRupee][i]])
  return <div className="rc-stats">
    {options.map(([key, label, value, Icon]) => <button key={key} aria-pressed={view === key} onClick={() => onView(key === view ? 'all' : key)}>
      <span className="rc-tile"><Icon size={19}/></span><span><small>{label}</small><strong>{value}</strong></span>
    </button>)}
  </div>
}

function linkedRows(rows, category) {
  return rows.filter(r => financeCategory(r) === category).map(r => ({
    id: r.id, name: r.name, updatedAt: r.updatedAt, status: r.status, amount: r.amount,
    kind: r.kind, date: r.date, source: r.kind === 'finance' ? 'Manual entry' : modules[r.kind].title,
    match: [r.name, r.id, r.date, r.status, modules[r.kind].title, r.amount].join(' ').toLowerCase()
  }))
}

const ledgerColumns = [
  { key: 'name', label: 'Description' }, { key: 'source', label: 'Source' }, { key: 'date', label: 'Date', type: 'date' },
  { key: 'amount', label: 'Amount', type: 'money' }, { key: 'status', label: 'Status' }
]

function Directory({ kind, state, navigate, onOpen, api, refresh, notify }) {
  const director = kind==='employees' && state.user.role==='Director'
  const [picker,choose]=useState(null)
  const staff=director?state.records.filter(r=>r.kind==='employees'):[]
  const selected=staff.find(r=>r.id===picker)
  const config = modules[kind]
  const role = state.user.role
  const writable = (state.user.rights??roles[role]).write.includes(kind)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [category, setCategory] = useState('')
  const [view, setView] = useState('all')
  const [sorting, setSort] = useState({ key: 'updatedAt', direction: -1 })
  const [page, setPage] = useState(1)
  const linked = kind === 'finance' && view !== 'all'
  const fields = useMemo(() => {
    const visible = visibleFields(kind, role)
    for (const key of config.columns) if (customLabels[key] && !visible.some(f => f.key === key)) {
      visible.push({ key, label: customLabels[key], type: ['paid', 'amount'].includes(key) ? 'money' : 'integer' })
    }
    return visible
  }, [kind, role, config])
  const columns = linked ? ledgerColumns : ['name', ...config.columns, 'status'].map(key => fields.find(f => f.key === key)).filter(Boolean)
  const filter = !linked && fields.find(f => f.key === config.filter)
  const rows = useMemo(() => buildRows(kind, state.records, fields), [kind, state.records, fields])
  const source = linked ? linkedRows(state.records, view) : rows
  const statuses = linked ? [...new Set(source.map(r => r.status))] : config.statuses
  const results = source.filter(r => (linked || view === 'all' || r[view]) && (!status || r.status === status) &&
    (!category || r[config.filter] === category) && r.match.includes(query.trim().toLowerCase()))
  results.sort((a, b) => {
    const x = a[sorting.key], y = b[sorting.key]
    const order = typeof x === 'number' && typeof y === 'number' ? x - y
      : String(x ?? '').localeCompare(String(y ?? ''), 'en-IN', { numeric: true, sensitivity: 'base' })
    return order * sorting.direction
  })
  const perPage = 12, pages = Math.max(1, Math.ceil(results.length / perPage))
  const current = Math.min(page, pages), start = (current - 1) * perPage
  const changeView = next => {
    setView(next); setStatus(''); setCategory(''); setQuery(''); setPage(1)
    setSort({ key: 'updatedAt', direction: -1 })
  }
  const sort = key => {
    setSort({ key, direction: sorting.key === key ? -sorting.direction : 1 }); setPage(1)
  }
  const visit = row => row.kind && row.kind !== kind ? navigate(row.kind, row.id) : onOpen(row.id)
  const activeSubtitle = linked ? 'Includes qualifying transactions and paid manual entries.' : !writable&&kind==='employees'?'View team members, job titles and territories.':config.summary
  return <section className="ax-page rc-directory">
    <div className="ax-heading">
      <div><h1>{config.title}</h1><p>{activeSubtitle}</p></div>
      <div className="rc-actions">
        <button className="ax-button" disabled={!results.length}
          onClick={() => downloadCSV(linked ? view : kind, [{ key: 'id', label: 'ID' }, ...(linked ? ledgerColumns : fields)], results)}>
          <Download/> Export CSV
        </button>
        {director&&<button className="ax-button ax-login-action" onClick={()=>choose('pick')}>Login access</button>}
        {writable && <button className="ax-button ax-primary" onClick={() => onOpen('new')}><Plus/>Add {config.singular}</button>}
      </div>
    </div>
    {director&&picker&&<Modal wide title="Employee login access" close={()=>choose(null)}>
      {staff.length?<><label className="ax-field">Employee<select value={picker} onChange={e=>choose(e.target.value)}><option value="pick">Choose employee</option>{staff.map(r=><option key={r.id} value={r.id}>{r.name} ({r.id})</option>)}</select></label>
      {selected&&<EmployeeLogin key={selected.id} employee={selected} standalone done={()=>choose(null)} {...{state,api,refresh,notify}}/>}</>:<div className="ax-form"><p>Save an employee first to assign their email, password and permissions.</p><button className="ax-button ax-primary" onClick={()=>{choose(null);onOpen('new')}}>Add employee</button></div>}
    </Modal>}
    {['inventory', 'finance'].includes(kind) && <Stats {...{ kind, records: state.records, rows, view }} onView={changeView}/>}
    <div className="ax-card rc-card">
      {kind === 'finance' && <div className="rc-ledger"><h2>{linked ? financeLabels[view] + ' breakdown' : 'Manual entries'}</h2>
        {linked ? <button className="rc-link" onClick={() => changeView('all')}>View manual entries</button> : <small>Select a total to view linked records</small>}</div>}
      <div className="rc-toolbar">
        <label className="rc-search"><Search size={17}/><input type="search" aria-label={'Search ' + config.title}
          placeholder={'Search ' + (linked ? 'transactions' : config.title.toLowerCase()) + '…'} value={query}
          onChange={e => { setQuery(e.target.value); setPage(1) }}/></label>
        {filter && <select aria-label={filter.label} value={category} onChange={e => { setCategory(e.target.value); setPage(1) }}>
          <option value="">All {filter.key === 'type' ? 'types' : filter.key === 'origin' ? 'sources' : 'categories'}</option>
          {filter.options.map(option => <option key={option}>{option}</option>)}
        </select>}
        <select aria-label="Filter status" value={status} onChange={e => { setStatus(e.target.value); setPage(1) }}>
          <option value="">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}
        </select>
      </div>
      {results.length ? <>
        <div className="rc-grid-wrap">
          <table className="rc-grid" aria-label={config.title}>
            <thead><tr>{columns.map(f => {
              const sorted = sorting.key === f.key
              const Direction = sorted ? (sorting.direction === 1 ? ArrowUp : ArrowDown) : ArrowUpDown
              return <th key={f.key} aria-sort={sorted ? (sorting.direction === 1 ? 'ascending' : 'descending') : undefined}>
                <button onClick={() => sort(f.key)}>{f.label}<Direction size={12}/></button>
              </th>
            })}<th aria-label="Details"/></tr></thead>
            <tbody>{results.slice(start, start + perPage).map(row => <tr key={row.id} onClick={() => visit(row)}>
              {columns.map(f => <td key={f.key} data-label={f.label} data-field={f.key}>
                {f.key === 'name' ? <><button className="rc-name" onClick={e => { e.stopPropagation(); visit(row) }}>
                  {['employees', 'investors'].includes(kind) && <span className="rc-tile">{initials(row.name)}</span>}
                  <span><strong>{row.name}</strong><small>{row.id}{row.expired ? ' · Expired' : ''}</small></span>
                </button>{director&&<button className="ax-link rc-login-link" onClick={e=>{e.stopPropagation();choose(row.id)}}>{state.users.some(u=>u.employeeId===row.id)?'Manage login':'Create login'}</button>}</> : f.key === 'status' ? <Status value={row.status}/> :
                  <span className={f.key === 'balance' && row.low ? 'rc-low' : ''}>
                    {formatted(row[f.key], f.type)}{f.key === 'balance' && row.low ? ' · Low' : ''}
                  </span>}
              </td>)}
              <td className="rc-chevron"><ChevronRight size={16}/></td>
            </tr>)}</tbody>
          </table>
        </div>
        <footer className="rc-pagination"><span>{start + 1}–{Math.min(start + perPage, results.length)} of {results.length}</span>
          <div><button disabled={current === 1} onClick={() => setPage(current - 1)} aria-label="Previous page"><ChevronLeft size={16}/></button>
            <span>Page {current} of {pages}</span>
            <button disabled={current === pages} onClick={() => setPage(current + 1)} aria-label="Next page"><ChevronRight size={16}/></button>
          </div>
        </footer>
      </> : <div className="rc-empty"><span className="rc-tile"><Inbox size={22}/></span>
        <h2>{source.length ? 'No matching records' : 'No records yet'}</h2>
        {source.length || linked ? <button className="rc-link" onClick={() => changeView('all')}>Clear filters</button>
          : writable && <button className="rc-link" onClick={() => onOpen('new')}>Add {config.singular}</button>}</div>}
    </div>
  </section>
}

function BarcodeLabel({ item }) {
  const svg = useRef(null)
  useEffect(() => {
    JsBarcode(svg.current, item.id, { format: 'CODE128', height: 68, margin: 10, width: 2, fontSize: 18 })
  }, [item.id])
  return <div className="rc-barcode"><strong>{item.name}</strong>
    <small>{[item.brand, item.serial || item.batch || item.lot].filter(Boolean).join(' · ')}</small>
    <svg ref={svg} role="img" aria-label={'Code 128 ' + item.id}/>
  </div>
}

function TaxSummary({ data }) {
  const { subtotal, amount: total, cgst, sgst, igst } = invoiceTotals(data)
  const split = data.taxType === 'CGST + SGST'
  return <div className="rc-summary">
    <div>Subtotal<strong>{amount(subtotal)}</strong></div>
    {split ? <><div>CGST ({data.gst / 2}%)<strong>{amount(cgst)}</strong></div>
      <div>SGST ({data.gst / 2}%)<strong>{amount(sgst)}</strong></div></> :
      <div>IGST ({Number(data.gst || 0)}%)<strong>{amount(igst)}</strong></div>}
    <div>Total (INR)<strong>{amount(total)}</strong></div>
  </div>
}

function Paper({ record: r }) {
  if (r.kind === 'inventory') return <BarcodeLabel item={r}/>
  const invoice = r.kind === 'sales'
  const document = invoice ? (['Invoiced', 'Paid'].includes(r.status) ? 'Invoice' : 'Pro forma invoice') : 'Project quotation'
  return <article className="rc-paper">
    <header><div><strong>{invoice ? r.seller : 'Aurex Biotech'}</strong>
      {r.sellerAddress && <p>{r.sellerAddress}</p>}
      {r.sellerGstin && <p>GSTIN {r.sellerGstin}</p>}</div>
      <div><h1>{document}</h1><p>{r.id}</p><p>{dateText(r.date)}</p></div>
    </header>
    <section><div><small>{invoice ? 'Bill to' : 'Prepared for'}</small>
      <strong>{invoice ? r.name : r.owner}</strong>{r.address && <p>{r.address}</p>}
      {r.gstin && <p>GSTIN {r.gstin}</p>}{r.supply && <p>Place of supply · {r.supply}</p>}
      {r.email && <p>{r.email}</p>}{r.phone && <p>{r.phone}</p>}</div>
      <div>{r.due && <><small>{invoice ? 'Payment due' : 'Project due'}</small><p>{dateText(r.due)}</p></>}
        {r.status === 'Paid' && <strong>Paid</strong>}{r.site && <p>{r.site}</p>}</div>
    </section>
    {invoice ? <>
      <table><thead><tr><th>Description</th><th>HSN</th><th>Qty</th><th>Unit price</th><th>Subtotal</th></tr></thead>
        <tbody><tr><td>{r.description}</td><td>{r.hsn}</td><td>{r.quantity}</td><td>{amount(r.price)}</td><td>{amount(invoiceTotals(r).subtotal)}</td></tr></tbody>
      </table>
      <TaxSummary data={r}/>
    </> : <>
      <h2>{r.name}</h2><p>{r.type}</p>{r.description && <p>{r.description}</p>}
      <div className="rc-summary"><div>Quoted value (INR)<strong>{amount(r.amount)}</strong></div></div>
      {r.terms && <><h2>Terms</h2><p>{r.terms}</p></>}
    </>}
    <footer>Authorised signatory</footer>
  </article>
}

function Files({ items, remove }) {
  return items.map((file, i) => <div className="rc-file" key={file.id || i}>
    <FileText size={17}/><div>
      {file.id ? <a href={'/api/files/' + encodeURIComponent(file.id)} download>{file.name}</a> : <b>{file.name}</b>}
      <small>{file.label} · {Math.ceil(file.size / 1024)} KB{!file.id && ' · Ready to attach'}</small>
    </div>
    {remove ? <button type="button" className="ax-icon" aria-label={'Remove ' + file.name} onClick={() => remove(file)}><X size={16}/></button>
      : <a className="ax-icon" aria-label={'Download ' + file.name} href={'/api/files/' + encodeURIComponent(file.id)} download><Download size={16}/></a>}
  </div>)
}

function Related({ record, records, navigate }) {
  const refs = records.filter(r => modules[r.kind]?.fields.some(f => f.ref === record.kind && r[f.key] === record.id))
  if (!refs.length) return null
  return <section className="rc-section"><h3>Linked records · {refs.length}</h3>
    <div className="rc-linked">{refs.map(r => {
      const delta = record.kind === 'inventory' ? movementOf(r, record.id) : 0
      return <button key={r.id} onClick={() => navigate(r.kind, r.id)}>
        <span><b>{r.name}</b><small>{modules[r.kind].title} · {r.id}</small></span>
        {delta ? <strong>{delta > 0 && '+'}{delta}</strong> : present(r.amount) && <strong>{amount(r.amount)}</strong>}
        <Status value={r.status}/><ChevronRight size={15}/>
      </button>
    })}</div>
  </section>
}

function Details({ record: r, state, navigate, fields }) {
  const index = new Map(state.records.map(item => [item.id, item]))
  const info = fields.filter(f => !['name', 'status'].includes(f.key) && present(r[f.key]))
  const groups = groupBy(info, f => f.group || 'Details')
  const printable = ['sales', 'projects', 'inventory'].includes(r.kind) && r.status !== 'Cancelled'
  const hasSite = present(r.latitude) && present(r.longitude)
  const onHand = r.kind === 'inventory' ? stockOf(r, state.records) : null
  return <>
    <div className="rc-identity">
      <div><h2>{r.name}</h2><small>{r.id} · Updated {dateText(r.updatedAt)}</small></div>
      <Status value={r.status}/>
    </div>
    {r.kind === 'inventory' && <div className="rc-summary">
      <div>On hand<strong>{onHand} units{onHand <= (r.reorder ?? 0) && ' · Low stock'}</strong></div>
    </div>}
    {r.kind === 'sales' && <TaxSummary data={r}/>}
    {r.kind === 'purchases' && <div className="rc-summary"><div>Order value<strong>{amount(r.amount)}</strong></div></div>}
    {r.kind === 'investors' && <div className="rc-summary"><div>Lock-in ends<strong>{dateText(lockEnd(r.date, r.lock))}</strong></div></div>}
    {Array.from(groups, ([group, list]) => <section key={group} className="rc-section">
      <h3>{group}</h3><dl className="rc-fields">
        {list.map(f => {
          const target = f.ref && index.get(r[f.key])
          return <div key={f.key} className={f.type === 'textarea' ? 'rc-wide' : ''}>
            <dt>{f.label}</dt>
            <dd>{target ? <button className="rc-link" onClick={() => navigate(target.kind, target.id)}>{target.name}<ArrowUpRight size={14}/></button>
              : formatted(r[f.key], f.type)}</dd>
          </div>
        })}
      </dl>
    </section>)}
    {hasSite && <a className="rc-link" href={'https://www.openstreetmap.org/?mlat=' + r.latitude + '&mlon=' + r.longitude + '#map=16/' + r.latitude + '/' + r.longitude}
      target="_blank" rel="noopener noreferrer"><MapPin size={15}/>View site on OpenStreetMap<ArrowUpRight size={14}/></a>}
    {r.kind === 'inventory' && <section className="rc-section"><h3>Inventory label</h3><BarcodeLabel item={r}/></section>}
    {!!r.files?.length && <section className="rc-section"><h3>Documents</h3><Files items={r.files}/></section>}
    <Related record={r} records={state.records} navigate={navigate}/>
    {printable && createPortal(<div className="rc-print"><Paper record={r}/></div>, document.body)}
  </>
}

function DraftHelper({ kind, api, onInsert }) {
  const [prompt, setPrompt] = useState('')
  const [loading, setLoading] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  async function run() {
    if (!prompt.trim() || loading) return
    setLoading(true); setError('')
    try {
      const response = await api('/api/assist', 'POST', { kind, prompt: prompt.trim() })
      setText(response.text)
    } catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }
  return <details className="rc-ai">
    <summary><Sparkles size={16}/>Draft with AI</summary>
    <p>Only this prompt is sent to the AI provider. Leave out personal and confidential information. Review the draft before using it.</p>
    <textarea rows={3} value={prompt} maxLength={2000} aria-label="AI prompt" onChange={e => setPrompt(e.target.value)}
      placeholder={{ sales: 'Draft a follow-up for a lab equipment quote', marketing: 'Draft an invitation to a product workshop',
        service: 'Draft a maintenance appointment reminder' }[kind]}/>
    <button type="button" className="ax-button" disabled={loading || !prompt.trim()} onClick={run}>{loading && <Wait/>}Generate draft</button>
    <ErrorBox text={error}/>
    {text && <><p>{text}</p><button type="button" className="rc-link" onClick={() => { onInsert(text); setText('') }}>
      Add to {kind === 'marketing' ? 'promotional copy' : 'notes'}</button></>}
  </details>
}

function InputField({ f, value, set, state, locked, required }) {
  const numeric = ['integer', 'percent', 'money', 'coordinate'].includes(f.type)
  const unit = f.type === 'money' ? ' (₹)' : f.type === 'percent' ? ' (%)' : ''
  const props = {
    value: value ?? '', onChange: e => set(f.key, e.target.value),
    required, disabled: locked, id: 'rc-' + f.key, name: f.key
  }
  const options = f.ref && state.records.filter(r => r.kind === f.ref && (r.status === 'Active' || value === r.id) &&
    (!f.category || r.category === f.category)).sort((a, b) => a.name.localeCompare(b.name))
  return <div className={'rc-field' + (f.type === 'textarea' ? ' rc-wide' : '')}>
    <label htmlFor={props.id}>{f.label + unit}{required && <span aria-hidden="true"> *</span>}</label>
    {f.type === 'textarea' ? <textarea {...props} rows={3} maxLength={4000}/>
      : f.ref || f.options ? <select {...props}>
        <option value="">{options && !options.length ? 'None available' : 'Select ' + f.label.toLowerCase()}</option>
        {options ? options.map(r => <option value={r.id} key={r.id}>{reference(r)}</option>)
          : f.options.map(v => <option key={v}>{v}</option>)}
      </select>
        : <input {...props} type={numeric ? 'number' : ['email', 'date', 'tel'].includes(f.type) ? f.type : 'text'}
          inputMode={numeric ? (f.type === 'integer' ? 'numeric' : 'decimal') : ['hsn', 'aadhaar'].includes(f.type) ? 'numeric' : undefined}
          step={numeric ? (f.type === 'integer' ? '1' : f.type === 'coordinate' ? 'any' : '0.01') : undefined}
          min={f.min} max={f.max} maxLength={numeric ? undefined : f.maxLength || 250} placeholder={f.hint}/>}
    {options && !options.length && required && <small>Add an active {modules[f.ref].singular} first.</small>}
    {locked && <small>Fixed after the first stock movement</small>}
  </div>
}

function estimate(kind, data, previous, records) {
  const productId = kind === 'service' ? data.partId : data.productId
  const item = productId && records.find(r => r.kind === 'inventory' && r.id === productId)
  if (!item) return null
  const balance = stockOf(item, records)
  const future = balance - (previous ? movementOf(previous, item.id) : 0) + movementOf({ ...data, kind }, item.id)
  return <small className={'rc-wide rc-preview' + (future < 0 ? ' rc-low' : '')}>
    {item.name} · {balance} on hand{future !== balance && ' → ' + future + ' after saving'}
    {item.expiry && item.expiry < today() && ' · Expired'}
  </small>
}

function requiredFor(f, kind, data) {
  return f.required || (kind === 'sales' && f.key === 'address' && ['Invoiced', 'Paid'].includes(data.status)) ||
    (kind === 'service' && ((f.key === 'employeeId' && ['Assigned', 'In progress', 'Completed'].includes(data.status))
      || (f.key === 'quantity' && !!data.partId))) ||
    (kind === 'projects' && ((f.key === 'longitude' && present(data.latitude)) || (f.key === 'latitude' && present(data.longitude))))
}

function initialData(fields, previous) {
  return Object.fromEntries(fields.map(f => [f.key, previous?.[f.key] ?? (f.today ? today() : f.initial ?? '')]))
}

function uploadFile({ file, label }) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ name: file.name, label, base64: reader.result.split(',')[1] })
    reader.onerror = () => reject(new Error('Could not read ' + file.name + '. Choose the file again.'))
    reader.readAsDataURL(file)
  })
}

const advice = {
  inventory: 'Use opening stock for units already on hand. Record new receipts under Procurement.',
  sales: 'Invoiced and paid sales reduce stock. Check the tax breakdown and seller details before printing.',
  service: 'Completing a request deducts any spare parts used.',
  purchases: 'Mark the order received when the units arrive to add them to stock.',
  finance: 'Enter only transactions recorded outside Sales, Procurement and Investors. Paid entries count towards totals.',
  investors: 'Enter only the last four characters of each ID. Do not attach full identity documents.'
}

function Form({ fields, previous, state, api, kind, save, setError, onDirty, busy, cancel, error }) {
  const config = modules[kind]
  const [data, setData] = useState(() => initialData(fields, previous))
  const [label, setLabel] = useState(config.attachments[0])
  const [uploads, setUploads] = useState([])
  const [deletions, setDeletions] = useState([])
  const fileRef = useRef(null)
  const existing = (previous?.files || []).filter(f => !deletions.includes(f.id))
  const lockStock = kind === 'inventory' && previous && state.records.some(r => movementOf(r, previous.id))
  const groups = groupBy(fields.filter(f => applies(f, data)), f => f.group || 'Details')
  const stockInfo = estimate(kind, data, previous, state.records)
  const change = (key, value) => {
    const next = { ...data, [key]: value }
    const row = state.records.find(r => r.id === value)
    if (key === 'productId' && row && kind === 'sales') {
      next.price = row.price
      next.hsn = row.hsn ?? ''
      next.gst = row.gst ?? ''
      next.description = [row.name, row.model, row.size].filter(Boolean).join(' · ')
    }
    if (key === 'vendorId' && row && kind === 'purchases') next.origin = row.origin
    if (key === 'distributorId' && row) {
      next.name ||= row.name
      next.gstin ||= row.gstin
      next.address ||= row.address
      next.territory ||= row.territory
    }
    if (key === 'employeeId' && row && row.territory) next.territory ||= row.territory
    if (key === 'partId') next.quantity = value ? next.quantity || 1 : ''
    if (key === 'status' && value === 'Completed' && kind === 'projects') next.progress = 100
    setData(next); onDirty(); setError('')
  }
  const addFiles = e => {
    const files = Array.from(e.target.files)
    e.target.value = ''
    if (!files.length) return
    if (uploads.length + files.length > 3) return setError('Attach up to 3 new files at a time.')
    if (existing.length + uploads.length + files.length > 10) return setError('Keep up to 10 files on a record.')
    if (files.some(f => !/\.(pdf|png|jpe?g)$/i.test(f.name) || f.size > 3 * 1024 * 1024 || !f.size)) {
      return setError('Choose a non-empty PDF, PNG or JPEG up to 3 MB.')
    }
    setUploads([...uploads, ...files.map(file => ({ label, file, name: file.name, size: file.size }))])
    onDirty(); setError('')
  }
  const submit = e => {
    e.preventDefault()
    try {
      const clean = validateRecord(kind, data, state.records, previous)
      save(clean, uploads, deletions)
    } catch (err) { setError(err.message) }
  }
  return <form onSubmit={submit} className="rc-form">
    <fieldset className="rc-content" disabled={busy}>
      {advice[kind] && <p className="rc-advice">{advice[kind]}</p>}
      {Array.from(groups, ([name, list]) => <section key={name} className="rc-section">
        <h3>{name}</h3>
        <div className="rc-fields">
          {list.map(f => <InputField key={f.key} {...{ f, state }} value={data[f.key]} set={change}
            locked={f.key === 'stock' && lockStock} required={requiredFor(f, kind, data)}/>)}
          {stockInfo && ['Order & budget', 'Invoice line', 'Service report'].includes(name) && stockInfo}
        </div>
        {name === 'Order & budget' && <div className="rc-summary"><div>Calculated budget<strong>{amount(invoiceTotals(data).amount)}</strong></div></div>}
        {name === 'Invoice line' && <TaxSummary data={data}/>}
      </section>)}
      {config.ai && state.ai && <DraftHelper kind={kind} api={api} onInsert={text => {
        const key = kind === 'marketing' ? 'content' : 'notes'
        change(key, [data[key], text].filter(Boolean).join('\n\n'))
      }}/>}
      <section className="rc-section">
        <h3>Documents</h3>
        <div className="rc-addfiles">
          <select value={label} aria-label="Document type" onChange={e => setLabel(e.target.value)}>
            {config.attachments.map(name => <option key={name}>{name}</option>)}
          </select>
          <input aria-label="Select attachments" type="file" hidden ref={fileRef} accept=".pdf,.jpg,.jpeg,.png" multiple onChange={addFiles}/>
          <button className="ax-button" type="button" onClick={() => fileRef.current.click()}><FileUp/>Add files</button>
        </div>
        <small>PDF, PNG or JPEG · 3 MB each · up to 3 per upload</small>
        <Files items={[...existing, ...uploads]} remove={file => {
          if (file.id) setDeletions([...deletions, file.id])
          else setUploads(uploads.filter(f => f !== file))
          onDirty(); setError('')
        }}/>
        {!!deletions.length && <button type="button" className="rc-link" onClick={() => setDeletions([])}>Undo file removal ({deletions.length})</button>}
      </section>
    </fieldset>
    <footer className="rc-footer">
      <ErrorBox text={error}/>
      <div className="rc-actions"><button type="button" className="ax-button" disabled={busy} onClick={cancel}>Cancel</button>
        <button type="submit" className="ax-button ax-primary" disabled={busy}>{busy ? <Wait/> : <Check/>}{previous ? 'Save changes' : 'Save ' + config.singular}</button>
      </div>
    </footer>
  </form>
}

function RecordPanel(props){
 const {kind,state,open,onOpen,refresh,notify,api}=props
 const dialog=useRef(null),dirty=useRef(false)
 const record=state.records.find(r=>r.id===open&&r.kind===kind)
 const [editing,edit]=useState(open==='new'),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const [original,setOriginal]=useState(record)
 const writable=(state.user.rights??roles[state.user.role]).write.includes(kind)
 const fields=useMemo(()=>visibleFields(kind,state.user.role),[kind,state.user.role])
 useEffect(()=>{const d=dialog.current;d.showModal();const last=document.body.style.overflow;document.body.style.overflow='hidden'
 const guard=e=>{if(dirty.current){e.preventDefault();e.returnValue=''}}
 window.addEventListener('beforeunload',guard)
 return ()=>{d.close();document.body.style.overflow=last;window.removeEventListener('beforeunload',guard)}},[])
 function close(back=false){
  if(busy||dirty.current&&!confirm('Discard unsaved changes?'))return
  dirty.current=false;setError('')
  if(back&&record)edit(false);else onOpen(null)
 }
 async function save(data,files,removeFiles){
  if(busy)return
  setBusy(true);setError('')
  try{
   const result=await api('/api/records/'+kind+(original?'/'+original.id:''),original?'PUT':'POST',{data,version:original?.version,files:await Promise.all(files.map(uploadFile)),removeFiles})
   dirty.current=false;edit(false);onOpen(null);notify('Record saved')
   await refresh();if(result.record)onOpen(result.record.id)
  }catch(e){if(dirty.current)setError(e.message);else notify(e.message,'error')}finally{setBusy(false)}
 }
 async function remove(){
  if(!confirm('Permanently delete '+record.name+' and its attachments?'))return
  setBusy(true)
  try{await api('/api/records/'+kind+'/'+record.id,'DELETE',{version:record.version});onOpen(null);notify('Record deleted');await refresh()}catch(e){setError(e.message)}finally{setBusy(false)}
 }
 const heading=(editing?(original?'Edit ':'Add '):'View ')+modules[kind].singular
 return <dialog ref={dialog} className="rc-panel" aria-label={heading} onCancel={e=>{e.preventDefault();close()}}>
 <header className="rc-head"><h2>{heading}</h2><button className="ax-icon" aria-label="Close" onClick={()=>close()}><X/></button></header>
 {editing&&writable?<Form {...{fields,previous:original,state,api,kind,save,setError,busy,error}} onDirty={()=>dirty.current=true} cancel={()=>close(true)}/>:
 record?<><div className="rc-content">{kind==='employees'&&state.user.role==='Director'&&<EmployeeLogin {...props} employee={record}/>}<Details record={record} state={state} navigate={props.navigate} fields={fields}/></div>
 <footer className="rc-footer"><ErrorBox text={error}/><div className="rc-actions">
 {writable&&<button className="ax-icon rc-low" disabled={busy} aria-label="Delete record" onClick={remove}><Trash2/></button>}
 {['inventory','sales','projects'].includes(kind)&&record.status!=='Cancelled'&&<button className="ax-button" onClick={()=>window.print()}><Printer/>Print {kind==='inventory'?'label':kind==='sales'?'invoice':'quote'}</button>}
 {writable&&<button className="ax-button ax-primary" disabled={busy} onClick={()=>{setOriginal(record);edit(true);setError('')}}><Pencil/>Edit</button>}</div></footer></>:<p className="rc-empty">Record unavailable</p>}
 </dialog>
}
export default function Records(props){
 return <><Directory {...props}/>{props.open&&<RecordPanel key={props.open} {...props}/>}</>
}
