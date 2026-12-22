// Fictional demo company. Keep record identities stable across demo resets.
export function seedRecords() {
  const rows = []
  const today = new Date(Date.now() + 330 * 60_000)
  const year = today.getUTCFullYear(), month = today.getUTCMonth()
  const iso = d => d.toISOString().slice(0, 10)
  const daysAgo = n => iso(new Date(Date.UTC(year, month, today.getUTCDate() - n)))
  function monthDate(offset, fraction) {
    const end = offset === 0 ? today.getUTCDate() : new Date(Date.UTC(year, month + offset + 1, 0)).getUTCDate()
    return iso(new Date(Date.UTC(year, month + offset, 1 + Math.floor((end - 1) * fraction))))
  }
  const seq = n => String(n).padStart(3, '0')
  function add(kind, id, name, status, fields, created = fields.date || daysAgo(800)) {
    const timestamp = new Date((created > iso(today) ? iso(today) : created) + 'T00:00:00+05:30').toISOString()
    const row = { id, kind, name, status, ...fields, version: 1, files: [], createdAt: timestamp, updatedAt: timestamp }
    rows.push(row)
    return row
  }
  const departments = [
    ['Sales', 'Kavya Nair', 'Hospital accounts, laboratory partnerships and territory planning'],
    ['Service', 'Vikram Rao', 'Installations, applications training and field support'],
    ['Administration', 'Janani Raman', 'Hiring, onboarding and staff development'],
    ['Procurement', 'Deepak Menon', 'Overseas imports and domestic sourcing'],
    ['Regulatory affairs', 'Divya Nambiar', 'Product registrations and supplier compliance'],
    ['Marketing', 'Shruti Dev', 'Campaigns, conferences and trade programmes'],
    ['Finance', 'Suresh Pillai', 'Billing, vendor accounts and investments'],
    ['Distribution', 'Gayathri Raj', 'Channel partner onboarding and account management']
  ].map(([name, lead, scope], i) => add('departments', 'DEP-' + seq(i + 1), name, 'Active', { lead, scope }, daysAgo(1540)))

  const staff = [
    ['Kavya Nair', 0, 'Sales lead', 'Tamil Nadu', 94, 1380000, 'Coordinate key accounts across the south region.'],
    ['Sandeep Reddy', 0, 'Territory manager', 'Telangana', 91, 972000, 'Manage renewals and laboratory accounts.'],
    ['Priya Madhavan', 0, 'Account manager', 'Kerala', 86, 890000, 'Maintain partner forecasts and quotations.'],
    ['Akash Gowda', 0, 'Sales executive', 'Karnataka', 89, 750000, 'Coordinate demonstrations and follow up on new orders.'],
    ['Vikram Rao', 1, 'Service lead', 'Karnataka', 96, 1260000, 'Schedule equipment installations and review service quality.'],
    ['Harini Kumar', 1, 'Field engineer', 'Tamil Nadu', 88, 836000, 'Commission and maintain laboratory instruments.'],
    ['Arun Varghese', 1, 'Field engineer', 'Kerala', 90, 828000, 'Coordinate service visits and spare part replacements.'],
    ['Nithya Raju', 1, 'Application specialist', 'Telangana', 92, 890000, 'Run operator workshops and follow up on application requests.'],
    ['Janani Raman', 2, 'HR manager', 'Chennai', 93, 1080000, 'Maintain the employee directory and coordinate reviews.'],
    ['Deepak Menon', 3, 'Procurement manager', 'Chennai', 87, 1120000, 'Review supplier offers and approve order schedules.'],
    ['Divya Nambiar', 4, 'Regulatory lead', 'Chennai', 95, 1220000, 'Coordinate regulatory submissions and maintain registrations.'],
    ['Shruti Dev', 5, 'Marketing lead', 'Bengaluru', 90, 1100000, 'Own the events calendar and track campaign budgets.'],
    ['Suresh Pillai', 6, 'Finance manager', 'Chennai', 94, 1390000, 'Oversee reconciliations and monthly reporting.'],
    ['Gayathri Raj', 7, 'Channel manager', 'Kochi', 91, 1080000, 'Maintain distributor agreements and regional forecasts.'],
    ['Dinesh Babu', 1, 'Service engineer', 'Tamil Nadu', 84, 720000, 'Handle field visits, parts and service documentation.'],
    ['Merin Thomas', 2, 'HR coordinator', 'Chennai', 87, 620000, 'Coordinate induction, leave and training.'],
    ['Teja Krishna', 0, 'Sales executive', 'Andhra Pradesh', 89, 710000, 'Prepare proposals and maintain records of new leads.'],
    ['Revathi Iyer', 6, 'Accounts officer', 'Chennai', 88, 720000, 'Review purchase invoices and supplier payments.'],
    ['Kishore Das', 5, 'Events coordinator', 'Bengaluru', 82, 680000, 'Coordinate partner events and trade shows.'],
    ['Asha Narayanan', 3, 'Buyer', 'Coimbatore', 86, 730000, 'Prepare purchase orders and track deliveries.']
  ].map(([name, dep, role, territory, performance, annual, responsibilities], i) =>
    add('employees', 'EMP-' + seq(i + 1), name, [14, 18].includes(i) ? 'On leave' : 'Active', {
      departmentId: departments[dep].id, role, territory, performance, package: annual,
      email: name.toLowerCase().replace(' ', '.') + '@aurex.example', responsibilities,
      date: daysAgo(i < 14 ? 1480 - i * 43 : 325 - 61 * (i - 14))
    }))

  const vendors = [
    ['Nila Precision Systems', 'Domestic', 'Prakash Balaji', 'Exclusive', 'Manufacturer documentation received'],
    ['Kaveri BioReagents', 'Domestic', 'Anjali Ram', 'Non-exclusive', 'Registration documents on file'],
    ['Meridian Labwerke', 'Overseas', 'Eva Lang', 'Exclusive', 'Manufacturer documentation received'],
    ['Orivi Life Science', 'Overseas', 'Ken Ito', 'Non-exclusive', 'Import documents on file'],
    ['Malabar Lab Plastics', 'Domestic', 'Ajith Joseph', 'Non-exclusive', 'Supplier file reviewed'],
    ['Seika Optical Systems', 'Overseas', 'Erin Tan', 'Non-exclusive', 'Manufacturer review in progress']
  ].map(([name, origin, contact, agreement, certification], i) =>
    add('vendors', 'VEN-' + seq(i + 1), name, i === 5 ? 'Pending' : 'Active',
      { origin, contact, agreement, certification, validUntil: daysAgo(-120 - i * 43), email: 'orders@' + name.split(' ')[0].toLowerCase() + '.example' }))

  const partners = [
    ['Coral Lab Solutions', 'Chennai', 'Tamil Nadu', 'Sanjay Anand'],
    ['Deccan Medisystems', 'Hyderabad', 'Telangana', 'Hema Prasad'],
    ['Backwater Diagnostics', 'Kochi', 'Kerala', 'Akhil Mathew'],
    ['Prism Biolabs', 'Bengaluru', 'Karnataka', 'Kavitha Shetty'],
    ['Vaigai Lab Supplies', 'Madurai', 'Tamil Nadu', 'Rajesh Sivan'],
    ['Crescent Scientific', 'Coimbatore', 'Tamil Nadu', 'Meera Vel'],
    ['Eastern BioTrade', 'Visakhapatnam', 'Andhra Pradesh', 'Manoj Teja'],
    ['Highland Instruments', 'Mysuru', 'Karnataka', 'Anil Prakash']
  ].map(([name, city, territory, contact], i) => add('distributors', 'DIS-' + seq(i + 1), name, i === 7 ? 'Pending' : 'Active', {
    contact, territory, email: 'team@' + name.split(' ')[0].toLowerCase() + '.example',
    products: i === 7 ? 'Instruments and spare parts' : 'Instruments, spare parts, reagents and consumables', notes: 'Based in ' + city
  }))

  // Opening balances and receipts cover the full sales and service history.
  const products = [
    ['Clinical chemistry analyser', 'Instrument', 2, 'ML-420', 312000, 902780, 4, 2],
    ['Benchtop centrifuge', 'Instrument', 0, 'NC-18', 148000, 842119, 7, 3],
    ['Immunoassay analyser', 'Instrument', 3, 'OR-250', 264000, 902780, 3, 2],
    ['Digital plate reader', 'Instrument', 2, 'ML-96', 185000, 902780, 2, 2],
    ['Sample probe assembly', 'Spare part', 2, 'ML-P4', 16800, 902790, 12, 5],
    ['Rotor assembly', 'Spare part', 0, 'NC-R8', 13750, 842191, 7, 5],
    ['Optical lamp module', 'Spare part', 3, 'OR-L2', 9400, 902790, 4, 6],
    ['Glucose reagent kit', 'Reagent', 1, 'KB-GLU', 4850, 382219, 68, 30],
    ['Lipid profile kit', 'Reagent', 1, 'KB-LIP', 6700, 382219, 34, 25],
    ['Control serum set', 'Reagent', 3, 'OR-CS', 3780, 382219, 48, 20],
    ['Filtered pipette tips', 'Consumable', 4, 'MP-200', 1180, 392690, 84, 60],
    ['Sample cups', 'Consumable', 4, 'MP-S2', 840, 392690, 40, 45],
    ['Reaction cuvettes', 'Consumable', 0, 'NC-C5', 1740, 392690, 96, 40]
  ].map(([name, category, vendor, model, price, hsn, stock, reorder], i) => {
    const supplier = vendors[vendor]
    const extra = i < 7 ? {
      serial: model + '-820' + i, warranty: i < 4 ? '24 months' : '12 months',
      ...(i >= 4 && { partFor: ['ML-420', 'NC-18', 'OR-250'][i - 4] })
    } : {
      batch: 'B-' + (742 + i), lot: 'LT-' + (1189 + i), expiry: daysAgo(i === 8 ? -24 : -120 - 16 * i),
      size: ['100 tests', '60 tests', '6 vials', '960 tips', '500 cups', '250 cuvettes'][i - 7]
    }
    return add('inventory', 'INV-' + seq(i + 1), name, 'Active', {
      category, brand: supplier.name.split(' ')[0], vendorId: supplier.id, ...(i < 4 && { model }), price, stock, reorder,
      hsn: String(hsn), gst: category === 'Reagent' ? 12 : 18, ...extra
    })
  })

  const buyers = [
    ['Asteria Diagnostics', 'Chennai', 0], ['Veda Medical Centre', 'Hyderabad', 1],
    ['Palm Coast Labs', 'Kochi', 2], ['Cauvery Research Centre', 'Bengaluru', 3],
    ['Lotus Clinical Labs', 'Madurai', 0], ['Kovai Care Hospital', 'Coimbatore', 0],
    ['Harbour Diagnostics', 'Chennai', 0], ['Indigo Speciality Labs', 'Bengaluru', 3]
  ]
  const orders = [5, 4, 6, 5, 6, 5, 7, 5, 6, 7, 6, 7, 5, 6, 7, 5, 7, 8, 6, 7, 6, 8, 7, 9]
  const instruments = [1, 0, 2, 3, 0, 2, 0, 1, 2, 0, 3, 0, 1, 0, 2, 3, 2, 0, 1, 0, 3, 2, 0, 0]
  const units = [1, 1, 2, 1, 2, 1, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 4, 3, 4, 4, 3, 4]
  const runningCosts = [22, 27, 25, 32, 35, 29, 33, 36, 34, 42, 38, 46, 36, 42, 47, 40, 48, 57, 51, 55, 48, 63, 56, 65]
  const requests = [2, 1, 2, 3, 2, 3, 4, 3, 2, 4, 4, 3, 3, 4, 2, 4, 3, 5, 3, 4, 5, 3, 5, 4]
  const jobs = ['Annual maintenance', 'Operator training', 'Calibration visit', 'Installation check', 'Application review', 'Repair visit']
  let sale = 0, service = 0, expense = 0, purchase = 0
  for (let i = 0; i < 24; i++) {
    const when = fraction => monthDate(i - 23, fraction)
    const productIds = [instruments[i], 4 + i % 3, 7 + i % 3, 10 + i % 3, 7 + (i + 1) % 3,
      10 + (i + 1) % 3, 4 + (i + 1) % 3, 7 + (i + 2) % 3, 1]
    const quantities = [units[i], 5 + i % 6, 28 + i % 9, 74 + i % 37, 18 + i % 8, 52 + i % 17, 6, 38, 1]
    for (let j = 0; j < orders[i]; j++) {
      const product = products[productIds[j]], quantity = quantities[j]
      const [name, city, rep] = buyers[(i * 3 + j) % buyers.length]
      const employee = staff[rep]
      const status = i === 23 && j > 4 ? ['Invoiced', 'Paid', 'Invoiced', 'Confirmed'][j - 5] :
        i === 22 && j === 6 ? 'Invoiced' : 'Paid'
      const amount = Math.round(product.price * quantity * (100 + product.gst)) / 100
      const order = {
        date: when((j + 1) / orders[i]), quantity, price: product.price, gst: product.gst, amount,
        address: [city, employee.territory, 'India'].join(', '), hsn: product.hsn, employeeId: employee.id,
        territory: employee.territory, productId: product.id, description: product.name,
        seller: 'Aurex Biotech', sellerAddress: 'Chennai, Tamil Nadu, India', supply: employee.territory,
        taxType: employee.territory === 'Tamil Nadu' ? 'CGST + SGST' : 'IGST'
      }
      if ((i + j) % 4 !== 0) order.distributorId = partners[rep === 0 ? [0, 4, 5][i % 3] : rep].id
      add('sales', 'SAL-' + seq(++sale), name, status, order)
      if (status !== 'Confirmed') product.stock += quantity
    }
    for (let j = 0; j < requests[i]; j++) {
      const job = service % jobs.length
      const [customer, , rep] = buyers[(i + j) % buyers.length]
      const isApplication = job === 1 || job === 4
      const status = i < 23 ? 'Completed' : ['Completed', 'In progress', 'Assigned', 'Open'][j]
      const fields = {
        date: when((j + 1) / requests[i]), customer, productId: products[job % 3].id, territory: staff[rep].territory,
        type: isApplication ? 'Application' : 'Service'
      }
      if (status !== 'Open') fields.employeeId = staff[isApplication ? 7 : 4 + rep % 3].id
      if (job === 5 && status === 'Completed') {
        const part = products[4 + job % 3]
        fields.partId = part.id
        fields.quantity = 1
        part.stock++
      }
      add('service', 'SRV-' + seq(++service), jobs[job] + ' · ' + customer, status, fields)
    }
    for (const [item, fraction, amount] of [
      ['Office and warehouse lease', .09, 132000 + 4500 * Math.floor(i / 6)],
      ['Logistics and field support', .83, runningCosts[i] * 10000 - 132000 - 4500 * Math.floor(i / 6)]
    ]) {
      add('finance', 'FIN-' + seq(++expense), item, 'Paid', { type: 'Expense', date: when(fraction), amount })
    }
    for (const index of [instruments[i], 4 + i % 9]) {
      const product = products[index], vendor = vendors.find(v => v.id === product.vendorId)
      const quantity = Math.min(product.stock - product.reorder, index < 4 ? units[i] : index < 7 ? 5 : index < 10 ? 26 : 54)
      if (quantity <= 0) continue
      const price = Math.round(product.price * .62)
      add('purchases', 'PO-' + seq(++purchase), product.name, 'Received', {
        origin: vendor.origin, vendorId: vendor.id, productId: product.id, date: when(.04),
        quantity, price, amount: price * quantity, terms: 'Net 30 days'
      })
      product.stock -= quantity
    }
  }
  for (const [index, quantity] of [[3,4], [6,12], [11,120]]) {
    const product = products[index], vendor = vendors.find(v => v.id === product.vendorId)
    const price = Math.round(product.price * .62)
    add('purchases', 'PO-' + seq(++purchase), product.name, 'Ordered', {
      origin: vendor.origin, vendorId: vendor.id, productId: product.id, date: daysAgo(index - 3),
      quantity, price, amount: price * quantity, terms: 'Net 30 days'
    })
  }
  add('finance', 'FIN-' + seq(++expense), 'Conference stand hire', 'Pending', { type: 'Expense', date: daysAgo(2), amount: 68000 })
  ;[
    ['South region laboratory forum', 'Active', 15, 'Events', 280000],
    ['Distributor training series', 'Active', 35, 'Channel marketing', 135000],
    ['Bengaluru diagnostics showcase', 'Planned', -18, 'Events', 340000],
    ['Chemistry analyser launch', 'Completed', 89, 'Product marketing', 215000],
    ['Kochi user workshop', 'Completed', 143, 'Applications', 114000]
  ].forEach(([name, status, ago, team, budget], i) =>
    add('marketing', 'MKT-' + seq(i + 1), name, status, { date: daysAgo(ago), team, budget,
      channel: ['Conference', 'Webinar', 'Exhibition', 'Digital', 'Workshop'][i], employeeId: staff[11].id }))
  ;[
    ['Ananya Krishnan', 'Shareholding', 4200000, 161, '5 years'],
    ['Karthik Subramaniam', 'Distributor', 1600000, 264, '3 years'],
    ['Veena Menon', 'Channel partner', 2500000, 412, '4 years'],
    ['Arvind Rao', 'Shareholding', 3300000, 12, '5 years']
  ].forEach(([name, type, amount, ago, lock], i) =>
    add('investors', 'INR-' + seq(i + 1), name, i === 3 ? 'Pending' : 'Active', {
      email: name.toLowerCase().replace(' ', '.') + '@example.com', type, amount, date: daysAgo(ago), lock
    }))
  ;[
    ['Chennai diagnostics wing', 'In progress', 'Turnkey solution', 0, 4680000, 64, 120, 46, 'Site preparation complete. Instrument delivery is scheduled.'],
    ['Kochi analyser upgrade', 'In progress', 'Instrument integration', 2, 1680000, 82, 81, 19, 'Two analysers installed. Operator training is next.'],
    ['Bengaluru sample centre', 'Agreed', 'Construction', 3, 3350000, 10, 21, 142, 'Layout and timeline approved.'],
    ['Madurai laboratory expansion', 'Quoted', 'Pre-project management', 4, 730000, 0, 12, 102, 'Site assessment sent to the buyer.'],
    ['Hyderabad handover', 'Completed', 'Post-project management', 1, 480000, 100, 188, -45, 'Client accepted the handover.']
  ].forEach(([name, status, type, buyer, amount, progress, ago, due, insights], i) =>
    add('projects', 'PRJ-' + seq(i + 1), name, status, {
      owner: buyers[buyer][0], site: buyers[buyer][1], date: daysAgo(ago), due: daysAgo(-due), type, amount, progress, insights
    }))
  // Keep initialisation valid even when the store validates one insert at a time.
  const rank = { purchases: 1, sales: 2, service: 3 }
  return rows.sort((a, b) => (rank[a.kind] || 0) - (rank[b.kind] || 0))
}
