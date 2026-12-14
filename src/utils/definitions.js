import { dateNow } from './format'
export const kva = [25, 60, 90, 100, 125, 150, 200, 250, 300, 350].map(value => ({ value, label: value + ' KVA' }))
export const generatorStatuses = ['Monthly', 'Maintenance', 'Daily']
export const payments = ['Paid', 'Unpaid', 'Overdue']
const statuses = [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]
const accountRoles = ['Staff', 'Sub Admin']
const field = (key, label, props = {}) => ({ key, label, required: true, maxLength: 160, ...props })
const amount = (key, label, required = true) => field(key, label + ' (Rs.)', { type: 'number', min: 0, max: 999999999, step: .01, required })
const docFields = [field('date','Date', { type: 'date' }), field('client','Client name')]
export const definitions = {
  generators: {
    title: 'Generators', singular: 'generator', description: 'Track generator capacity and rental status.',
    search: 'Search by generator name', button: 'Add generator', fields: [
      field('name', 'Generator name'), field('kva', 'Generator KVA', { options: kva, number: true }),
      field('status', 'Status', { options: generatorStatuses }),
    ],
  },
  expenses: {
    title: 'Daily Expenses', singular: 'expense', description: 'Review expenses by generator and reporting period.',
    search: 'Search by item or generator', button: 'Add expense', dated: true, fields: [
      field('date','Date', { type: 'date' }), field('generator','Generator', { generators: true }),
      field('item','Item / Expense'), amount('rate','Rate'),
    ],
  },
  bills: {
    title: 'Bills', singular: 'bill', description: 'Create rental bills and track payment status.',
    search: 'Search by client or bill number', button: 'Create bill', dated: true, pdf: true, fields: [
      ...docFields, field('status','Payment status', { options: payments }),
      field('description','Description', { multiline: true, maxLength: 3000, required: false }),
    ],
  },
  agreements: {
    title: 'Generator Rental Agreements', singular: 'agreement', description: 'Prepare and manage signed rental documents.',
    search: 'Search by client or agreement number', button: 'Create agreement', dated: true, pdf: true, fields: [
      ...docFields, field('location','Location', { maxLength: 240 }), field('generator','Generator'),
      field('usage','Generator usage', { options: ['Standby','Prime / Regular Use','Continuous'] }),
      amount('monthlyRent','Monthly rent'), amount('transportDrop','Transport – Utarna / Delivery', false),
      amount('transportReturn','Transport – Wapsi Uthana / Collection', false),
    ],
  },
  users: {
    title: 'User Management', singular: 'account', description: 'Manage staff and Sub Admin access.',
    search: 'Search by name or email', button: 'Create account', fields: [
      field('name','Full name'), field('email','Email address', { type: 'email', maxLength: 254 }),
      field('password','Password', { type: 'password', minLength: 12, maxLength: 72, autoComplete: 'new-password', createOnly: true }),
      field('role','Account role', { options: accountRoles }),
      field('active','Account status', { options: statuses, boolean: true }),
    ],
  },
}
const defaults = {
  generators: { kva: '', status: 'Monthly' }, expenses: { generator: '' },
  bills: { status: 'Unpaid' },
  agreements: { usage: 'Standby', transportDrop: 0, transportReturn: 0 },
  users: { active: true, role: 'Staff' },
}
export function initialForm(type, row) {
  if (type === 'bills') {
    const generators = row?.generators?.length
      ? row.generators
      : row?.generator ? [{ name: row.generator, amount: row.base || 0 }] : [{ name: '', amount: '' }]
    return {
      date: row?.date || dateNow(), client: row?.client || '', generators: generators.map(line => ({
        name: line.name || '', amount: line.amount ?? ''
      })), transport: row?.transport ?? 0, fuelLitres: row?.fuelLitres || '',
      fuelAmount: row?.fuelAmount || '', advancePayment: row?.advancePayment ?? 0,
      status: row?.status || 'Unpaid', description: row?.description || ''
    }
  }
  const config = definitions[type]
  return Object.fromEntries(config.fields.filter(field => !row || !field.createOnly).map(field => [
    field.key, (field.generators ? row?.generator?._id : row?.[field.key]) ?? (field.key === 'date' ? dateNow() : defaults[type][field.key] ?? ''),
  ]))
}
export function billFormPayload(form) {
  return {
    date: form.date,
    client: form.client,
    generators: form.generators.map(line => ({
      name: line.name,
      ...(line.amount === '' ? {} : { amount: Number(line.amount) }),
    })),
    transport: Number(form.transport || 0),
    ...(form.fuelLitres === '' ? {} : { fuelLitres: Number(form.fuelLitres) }),
    ...(form.fuelAmount === '' ? {} : { fuelAmount: Number(form.fuelAmount) }),
    advancePayment: Number(form.advancePayment || 0),
    status: form.status,
    description: form.description,
  }
}
export function formPayload(type, form) {
  const fields = definitions[type].fields
  return Object.fromEntries(fields.filter(field => field.key in form && form[field.key] !== '')
    .map(field => [field.key, field.type === 'number' || field.number ? Number(form[field.key]) : form[field.key]]))
}
