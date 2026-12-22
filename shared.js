// The client and the API share this data dictionary. Only the API grants access.
const field = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...extra })
const required = { required: true }
const internal = { read: ['Director', 'HR'], sensitive: true }
const privateField = { sensitive: true }
const choice = (key, label, options, extra = {}) => field(key, label, 'select', { options, ...extra })
const ref = (key, label, kind, extra = {}) => field(key, label, 'ref', { ref: kind, ...extra })
const memo = (key, label, extra) => field(key, label, 'textarea', extra)
const numeric = (key, label, type = 'number', extra = {}) => field(key, label, type, { min: 0, ...extra })
const currency = (key, label, extra = {}) => numeric(key, label, 'money', extra)
const date = (label) => field('date', label, 'date', { ...required, today: true })
const email = (extra = {}) => field('email', 'Email', 'email', { ...privateField, ...extra })
const phone = (extra = {}) => field('phone', 'Phone', 'tel', { ...privateField, ...extra })
const origin = choice('origin', 'Source', ['Domestic', 'Overseas'], required)
const territory = field('territory', 'Territory')
const address = memo('address', 'Address', privateField)
const gstin = field('gstin', 'GSTIN', 'gstin', privateField)
const hsn = field('hsn', 'HSN code', 'hsn', { hint: '4, 6 or 8 digits' })
const quantity = numeric('quantity', 'Quantity', 'integer', { ...required, min: 1, initial: 1 })
const price = currency('price', 'Unit price', required)
const notes = memo('notes', 'Notes', privateField)
const active = ['Active', 'Inactive']
const registration = ['Active', 'Pending', 'Inactive']
const categories = ['Instrument', 'Spare part', 'Reagent', 'Consumable']
const groups = (title, ...fields) => fields.map(f => ({ ...f, group: title }))
const define = (title, singular, prefix, label, statuses, fields, extras = {}) => ({
  title, singular, prefix, statuses, attachments: ['Document'], ...extras,
  fields: [
    field('name', label, 'text', { ...required, maxLength: 160 }),
    choice('status', 'Status', statuses, { ...required, initial: statuses[0] }),
    ...fields,
    { ...notes, ...(prefix === 'EMP' ? internal : {}), group: 'Additional details' }
  ]
})

export const modules = {
  departments: define('Departments', 'department', 'DEP', 'Department name', active, [
    field('lead', 'Department head'),
    field('scope', 'Scope', 'text', { hint: 'e.g. Domestic procurement' }),
    memo('responsibilities', 'Responsibilities')
  ], {
    summary: 'Organise teams, department leads and responsibilities.',
    columns: ['lead', 'scope', 'people']
  }),
  employees: define('Employees', 'employee', 'EMP', 'Full name', ['Active', 'On leave', 'Inactive'], [
    ref('departmentId', 'Department', 'departments', required),
    field('role', 'Job title', 'text', required),
    email(internal), phone(internal), territory, field('date', 'Joining date', 'date'),
    ...groups('Role & compensation',
      currency('package', 'Annual package', internal),
      numeric('performance', 'Performance score', 'percent', { max: 100, ...internal }),
      memo('responsibilities', 'Responsibilities'))
  ], {
    summary: 'Manage team members, roles and performance across departments.',
    columns: ['departmentId', 'role', 'territory', 'performance'],
    attachments: ['Offer letter', 'Contract', 'Review', 'Document']
  }),
  vendors: define('Vendors', 'vendor', 'VEN', 'Vendor name', registration, [
    origin, field('contact', 'Contact person'), email(), phone(), address,
    ...groups('Registration & agreements',
      field('certification', 'Certification name'),
      choice('regulation', 'Regulatory document', ['CDSCO registration', 'Manufacturer certification', 'Both']),
      choice('agreement', 'Agreement type', ['Exclusive', 'Non-exclusive']),
      field('validUntil', 'Agreement expiry', 'date'),
      memo('instruments', 'Instruments'), memo('reagents', 'Reagents'))
  ], {
    summary: 'Register suppliers and track certifications, products and agreements.',
    columns: ['origin', 'contact', 'agreement', 'validUntil'], filter: 'origin',
    attachments: ['Certification', 'CDSCO registration', 'Manufacturer certification', 'Agreement', 'Document']
  }),
  inventory: define('Inventory', 'item', 'INV', 'Item name', active, [
    choice('category', 'Category', categories, required),
    ref('vendorId', 'Vendor', 'vendors'),
    field('brand', 'Brand'),
    field('model', 'Model', 'text', { categories: ['Instrument'] }),
    field('serial', 'Serial number', 'text', { categories: categories.slice(0, 2) }),
    field('partFor', 'Compatible instrument', 'text', { categories: ['Spare part'] }),
    field('warranty', 'Warranty details', 'text', { categories: categories.slice(0, 2) }),
    ...[field('size', 'Pack size'), field('batch', 'Batch number'), field('lot', 'Lot number'),
      field('expiry', 'Expiry date', 'date')].map(f => ({ ...f, categories: categories.slice(2) })),
    ...groups('Stock & pricing',
      numeric('stock', 'Opening stock', 'integer', { ...required, initial: 0 }),
      numeric('reorder', 'Reorder level', 'integer', { initial: 0 }),
      currency('price', 'Sale price', required),
      numeric('gst', 'GST rate', 'percent', { max: 100 }),
      hsn, field('invoice', 'Invoice reference'))
  ], {
    summary: 'Track instruments, spare parts, reagents and consumables.',
    columns: ['category', 'brand', 'balance', 'price'], filter: 'category',
    attachments: ['Invoice', 'Warranty', 'Specification', 'Document']
  }),
  purchases: define('Procurement', 'purchase', 'PO', 'Order reference', ['Draft', 'Ordered', 'Received', 'Cancelled'], [
    ref('vendorId', 'Vendor', 'vendors', required), origin,
    ref('productId', 'Product', 'inventory', required), date('Order date'),
    ...groups('Order & budget', quantity, price, field('terms', 'Payment terms', 'text', required),
      field('invoice', 'Vendor invoice'))
  ], {
    summary: 'Plan purchases, review payment terms and record deliveries.',
    columns: ['vendorId', 'productId', 'date', 'amount'], filter: 'origin',
    attachments: ['Purchase order', 'Quote', 'Invoice', 'Document']
  }),
  distributors: define('Distributors', 'distributor', 'DIS', 'Distributor name', registration, [
    field('contact', 'Contact person'), territory, email(), phone(), gstin, address,
    memo('products', 'Products handled')
  ], {
    summary: 'Manage distribution partners, territories, orders and payments.',
    columns: ['territory', 'contact', 'orders', 'paid'],
    attachments: ['Agreement', 'Registration', 'Document']
  }),
  sales: define('Sales', 'sale', 'SAL', 'Buyer name', ['Draft', 'Confirmed', 'Invoiced', 'Paid', 'Cancelled'], [
    ref('productId', 'Product', 'inventory', required), date('Invoice date'),
    ref('distributorId', 'Distributor', 'distributors'),
    ref('employeeId', 'Sales representative', 'employees'), territory,
    ...groups('Invoice line', quantity, price, { ...hsn, required: true },
      numeric('gst', 'GST rate', 'percent', { ...required, max: 100 }),
      choice('taxType', 'Tax breakdown', ['IGST', 'CGST + SGST'], { ...required, initial: 'IGST' }),
      field('due', 'Payment due', 'date'), memo('description', 'Product description')),
    ...groups('Billing details',
      { ...gstin, label: 'Buyer GSTIN' }, { ...address, label: 'Buyer address' },
      field('seller', 'Seller name', 'text', { initial: 'Aurex Biotech', required: true }),
      field('sellerGstin', 'Seller GSTIN', 'gstin', privateField),
      memo('sellerAddress', 'Seller address', privateField),
      field('supply', 'Place of supply'))
  ], {
    summary: 'Manage orders, issue invoices and track customer payments.',
    columns: ['productId', 'date', 'territory', 'amount'],
    attachments: ['Purchase order', 'Invoice', 'Payment receipt', 'Document'], ai: true
  }),
  service: define('Service', 'service request', 'SRV', 'Request title', ['Open', 'Assigned', 'In progress', 'Completed', 'Cancelled'], [
    choice('type', 'Request type', ['Service', 'Application'], required),
    date('Request date'), field('customer', 'Customer'), territory,
    ref('productId', 'Instrument or product', 'inventory'),
    ref('employeeId', 'Assigned engineer', 'employees'),
    ...groups('Service report', ref('partId', 'Spare part used', 'inventory', { category: 'Spare part' }),
      numeric('quantity', 'Parts used', 'integer', { min: 1 }),
      memo('details', 'Issue or application'), memo('resolution', 'Work completed'))
  ], {
    summary: 'Assign engineers, schedule visits and record spare parts used.',
    columns: ['type', 'employeeId', 'territory', 'date'], filter: 'type',
    attachments: ['Service report', 'Application note', 'Photo', 'Document'], ai: true
  }),
  marketing: define('Marketing', 'campaign', 'MKT', 'Campaign name', ['Planned', 'Active', 'Completed', 'Cancelled'], [
    date('Start date'), field('due', 'End date', 'date'),
    field('team', 'Campaign team'), field('channel', 'Channel'),
    currency('budget', 'Budget'), ref('employeeId', 'Team lead', 'employees'),
    memo('content', 'Promotional copy'), memo('results', 'Results')
  ], {
    summary: 'Coordinate teams, promotional material and campaign delivery.',
    columns: ['team', 'channel', 'date', 'budget'],
    attachments: ['Promotional media', 'Creative brief', 'Report', 'Document'], ai: true
  }),
  budgets: define('Budget','budget allocation','BGT','Allocation name',['Draft','Approved','Cancelled'],[
    date('Allocation date'),currency('amount','Budget amount',required),field('team','Team or cost centre'),field('owner','Budget owner')
  ],{columns:['date','team','owner','amount'],summary:'Only approved allocations count towards the budget on the KPI Dashboard.'}),
  finance: define('Finance', 'entry', 'FIN', 'Description', ['Pending', 'Paid', 'Cancelled'], [
    choice('type', 'Category', ['Expense', 'Purchase', 'Sale', 'Investment'], required),
    date('Transaction date'), currency('amount', 'Amount', required),
    field('invoice', 'Bill reference'), field('party', 'Counterparty'),
    field('payment', 'Payment reference')
  ], {
    summary: 'Review linked transactions and enter separate bills and expenses.',
    columns: ['type', 'date', 'party', 'amount'], filter: 'type',
    attachments: ['Input bill', 'Receipt', 'Statement', 'Document']
  }),
  investors: define('Investors', 'investor', 'INR', 'Investor name', ['Pending', 'Active', 'Closed'], [
    email(required), phone(), numeric('age', 'Age', 'integer', { min: 1, max: 120, ...privateField }),
    field('education', 'Qualification', 'text', privateField), address,
    field('aadhaar', 'Aadhaar · last 4 digits', 'aadhaar', { ...privateField, maxLength: 4 }),
    field('pan', 'PAN · last 4 characters', 'pan', { ...privateField, maxLength: 4 }),
    ...groups('Investment',
      choice('type', 'Investment type', ['Shareholding', 'Channel partner', 'Distributor'], required),
      choice('lock', 'Lock-in period', ['3 years', '4 years', '5 years'], required),
      currency('amount', 'Investment amount', required), date('Investment date'))
  ], {
    summary: 'Manage investments, lock-in periods and share certificates.',
    columns: ['type', 'date', 'lock', 'amount'], filter: 'type',
    attachments: ['Share certificate', 'Agreement', 'Statement', 'Document']
  }),
  projects: define('Projects', 'project', 'PRJ', 'Project name', ['Draft', 'Quoted', 'Agreed', 'In progress', 'Completed', 'Cancelled'], [
    field('owner', 'Owner or company', 'text', required), gstin, email(), phone(), address,
    ...groups('Project & quotation',
      choice('type', 'Project type', ['Construction', 'Instrument integration', 'Turnkey solution',
        'Pre-project management', 'Post-project management'], required),
      currency('amount', 'Quote value', required), date('Quote date'), field('due', 'Project due', 'date'),
      memo('description', 'Scope of work'), memo('terms', 'Quote & agreement terms')),
    ...groups('Site & progress',
      field('site', 'Project site'), numeric('progress', 'Progress', 'percent', { max: 100, initial: 0 }),
      numeric('latitude', 'Latitude', 'coordinate', { min: -90, max: 90 }),
      numeric('longitude', 'Longitude', 'coordinate', { min: -180, max: 180 }),
      memo('insights', 'Project updates'))
  ], {
    summary: 'Prepare quotes and manage agreements, sites and progress.',
    columns: ['owner', 'due', 'progress', 'amount'], filter: 'type',
    attachments: ['Project insight', 'Agreement', 'Site photo', 'Quote', 'Document']
  })
}

const all = Object.keys(modules)
const operations = ['vendors', 'inventory', 'purchases', 'distributors', 'sales', 'service', 'marketing', 'projects']
export const roles = {
  Director: { read: all, write: all },
  HR: { read: ['departments', 'employees'], write: ['departments', 'employees'] },
  Operations: { read: ['departments', 'employees', ...operations], write: operations },
  Finance: { read: all.filter(k => !['departments', 'marketing'].includes(k)), write: ['budgets', 'finance', 'sales', 'investors'] },
  Investor: { read: ['investors'], write: [] }
}

export function visibleFields(kind, role) {
  if (role!=='Employee' && !roles[role]?.read?.includes(kind)) return []
  return modules[kind].fields.filter(f => !f.read || f.read.includes(role))
}

export function applies(field, data) {
  return !field.categories || field.categories.includes(data.category)
}

// Transactions are never applied twice. Derive the balance from their current state.
export function movementOf(row, productId) {
  if (row.kind === 'purchases' && row.productId === productId && row.status === 'Received') return +row.quantity
  if (row.kind === 'sales' && row.productId === productId && ['Invoiced', 'Paid'].includes(row.status)) return -row.quantity
  if (row.kind === 'service' && row.partId === productId && row.status === 'Completed') return -row.quantity
  return 0
}

export function stockOf(item, records) {
  return records.reduce((sum, r) => sum + movementOf(r, item.id), Number(item.stock || 0))
}

const ledger = { Sale: 'sales', Purchase: 'purchases', Investment: 'investment', Expense: 'expenses' }
export function financeCategory(row) {
  if (row.kind === 'finance' && row.status === 'Paid') return ledger[row.type]
  if (row.kind === 'sales' && ['Invoiced', 'Paid'].includes(row.status)) return 'sales'
  if (row.kind === 'purchases' && row.status === 'Received') return 'purchases'
  if (row.kind === 'investors' && row.status === 'Active') return 'investment'
}

export function financeTotals(records) {
  const totals = { sales: 0, purchases: 0, expenses: 0, investment: 0 }
  for (const row of records) {
    const key = financeCategory(row)
    if (key && Object.hasOwn(totals, key)) totals[key] += Math.round(row.amount * 100)
  }
  for (const key of Object.keys(totals)) totals[key] /= 100
  return totals
}

// Round the tax once, in paise. If split, assign the residual paisa to SGST.
export function invoiceTotals({ price, quantity, gst, taxType }) {
  const base = Math.round(Number(price || 0) * 100) * Number(quantity || 0)
  const tax = Math.round(base * Math.round(Number(gst || 0) * 100) / 10000)
  const cgst = Math.floor(tax / 2)
  return {
    subtotal: base / 100, tax: tax / 100, amount: (base + tax) / 100,
    ...(taxType === 'CGST + SGST' ? { cgst: cgst / 100, sgst: (tax - cgst) / 100 } : { igst: tax / 100 })
  }
}

export function lockEnd(date, lock) {
  if (!date || !lock) return ''
  const end = new Date(date + 'T00:00:00Z')
  end.setUTCFullYear(end.getUTCFullYear() + parseInt(lock, 10))
  if (end.getUTCDate() !== Number(date.slice(-2))) end.setUTCDate(0)
  return end.toISOString().slice(0, 10)
}

const fail = message => { throw new Error(message) }

function parseValue(f, value) {
  if (value == null) value = ''
  if (!['string', 'number'].includes(typeof value)) fail('Check the value for ' + f.label + '.')
  const text = String(value).trim()
  if (!text) {
    if (f.required) fail(f.label + ' is required.')
    return
  }
  if (text.length > (f.maxLength || (f.type === 'textarea' ? 4000 : 250))) fail(f.label + ' is too long.')
  if (f.type === 'select' && !f.options.includes(text)) fail('Choose a valid option for ' + f.label + '.')
  if (f.type === 'date') {
    const n = Date.parse(text)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(n) || new Date(n).toISOString().slice(0, 10) !== text) {
      fail('Enter a valid date for ' + f.label + '.')
    }
  }
  if (f.type === 'email') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(text)) fail('Enter a valid email address.')
    return text.toLowerCase()
  }
  if (f.type === 'tel' && !/^\+?[\d ()-]{6,24}$/.test(text)) fail('Enter a valid phone number.')
  if (f.type === 'aadhaar' && !/^\d{4}$/.test(text)) fail('Enter only the last 4 digits of Aadhaar.')
  if (f.type === 'pan' && !/^[a-z0-9]{4}$/i.test(text)) fail('Enter only the last 4 characters of PAN.')
  if (f.type === 'hsn' && !/^\d{4}(?:\d{2}){0,2}$/.test(text)) fail('HSN codes must have 4, 6 or 8 digits.')
  if (f.type === 'gstin' && !/^[a-z\d]{15}$/i.test(text)) fail(f.label + ' must have 15 letters or digits.')
  if (['integer', 'percent', 'money', 'coordinate', 'number'].includes(f.type)) {
    const number = Number(text)
    const digits = f.type === 'integer' ? 0 : f.type === 'coordinate' ? 7 : 2
    if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(text) || (text.split('.')[1] || '').length > digits) {
      fail(f.label + (digits === 0 ? ' must be a whole number.' : ' allows up to ' + digits + ' decimal places.'))
    }
    const max = f.max ?? (f.type === 'money' ? 99999999999.99 : 999999999)
    if (!Number.isFinite(number) || number < f.min || number > max) fail(f.label + ' must be between ' + f.min + ' and ' + max + '.')
    return number
  }
  if (['pan', 'gstin'].includes(f.type)) return text.toUpperCase()
  return text
}

function checkStock(records, before, after) {
  const affected = new Set()
  for (const r of [before, after]) {
    if (!r) continue
    const key = r.kind === 'service' ? r.partId : r.productId
    if (key && movementOf(r, key)) affected.add(key)
  }
  for (const key of affected) {
    const item = records.find(r => r.kind === 'inventory' && r.id === key)
    if (!item) fail('The linked item is unavailable. Refresh and try again.')
    const available = stockOf(item, records) - (before ? movementOf(before, key) : 0)
    if (available + (after ? movementOf(after, key) : 0) < 0) {
      fail('Insufficient stock for ' + item.name + '. This change would take the balance below zero.')
    }
  }
}

export function validateRecord(kind, data, records, previous) {
  if (!Object.hasOwn(modules, kind) || !data || typeof data !== 'object' || Array.isArray(data)) fail('Invalid record.')
  const clean = {}, references = {}
  const source = { ...data }
  if (kind === 'sales') {
    const product = records.find(r => r.kind === 'inventory' && r.id === source.productId)
    source.hsn ||= product?.hsn
    source.description ||= product?.name
    source.gst ??= product?.gst
  }
  for (const f of modules[kind].fields) {
    if (!applies(f, source)) continue
    const value = parseValue(f, source[f.key] ?? f.initial)
    if (value === undefined) continue
    if (f.ref) {
      const target = records.find(r => r.kind === f.ref && r.id === value)
      if (!target || (f.category && target.category !== f.category)) fail('Choose a valid ' + f.label.toLowerCase() + '.')
      if (target.status !== 'Active' && value !== previous?.[f.key]) fail(f.label + ' must be active.')
      references[f.key] = target
    }
    clean[f.key] = value
  }
  const duplicate = (key, label) => {
    if (clean[key] && records.some(r => r.kind === kind && (!previous || r.id !== previous.id)
      && r[key]?.toLowerCase() === clean[key].toLowerCase())) fail(label + ' is already in use.')
  }
  if (kind === 'departments') duplicate('name', 'Department name')
  if (kind === 'employees') duplicate('email', 'Employee email')
  if (clean.due && clean.date && clean.due < clean.date) fail('The end or due date cannot precede the start date.')
  if (kind === 'inventory') {
    duplicate('serial', 'Serial number')
    if (previous) {
      if (clean.stock !== previous.stock && records.some(r => movementOf(r, previous.id))) {
        fail('Opening stock is fixed once there are stock movements. Check receipts and dispatches.')
      }
      if (clean.category !== previous.category && records.some(r => r.productId === previous.id || r.partId === previous.id)) {
        fail('The category is fixed while this item is linked to other records.')
      }
    }
  }
  if (kind === 'sales') {
    if (['Invoiced', 'Paid'].includes(clean.status) && !clean.address) fail('Enter the buyer address before issuing the invoice.')
    clean.amount = invoiceTotals(clean).amount
  }
  if (kind === 'purchases') {
    if (clean.origin !== references.vendorId.origin &&
      (clean.vendorId !== previous?.vendorId || clean.origin !== previous?.origin)) fail('Source must match the selected vendor.')
    clean.amount = invoiceTotals(clean).amount
  }
  if (clean.amount > 99999999999.99) fail('The total amount exceeds the supported range.')
  if (kind === 'service') {
    if (['Assigned', 'In progress', 'Completed'].includes(clean.status) && !clean.employeeId) fail('Assign an engineer first.')
    if (Boolean(clean.partId) !== Boolean(clean.quantity)) fail('Enter both the spare part and the quantity used.')
  }
  if (kind === 'projects') {
    if ((clean.latitude == null) !== (clean.longitude == null)) fail('Enter both latitude and longitude.')
    if (clean.status === 'Completed') clean.progress = 100
  }
  checkStock(records, previous, { ...clean, kind })
  return clean
}

export function validateDelete(record, records) {
  const linked = records.find(r => modules[r.kind]?.fields.some(f => f.ref === record.kind && r[f.key] === record.id))
  if (linked) fail('This record is used by ' + modules[linked.kind].title + '. Remove the link first.')
  checkStock(records, record, null)
}
