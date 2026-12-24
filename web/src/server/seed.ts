/** Sample data. Every company, person and address is invented; domains end in .example. */
import { ALL_TABLES } from './schema'
import { demoData, insertMany, transaction, type Db, type Row } from './db'
import { HttpError } from './http'
import { runBatch } from './pipeline'
import { insertPolicy } from './policies'

type Rng = () => number

function seededRng(seed: number): Rng {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = <T>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)]

// name, industry, region, employees, monthly orders, strategic, customer, open opportunity owner
const ACCOUNTS: [string, string, string, number, number, boolean, boolean, string | null][] = [
  ['Aurora Commerce', 'Beauty', 'MY', 420, 42000, true, false, null],
  ['Tide & Trail', 'Fashion', 'VN', 310, 28000, true, false, null],
  ['Nusantara Living', 'Home & Living', 'ID', 540, 51000, true, false, 'Siti Hartono'],
  ['Lumen Gadgets', 'Electronics', 'SG', 260, 33000, true, false, null],
  ['Pasar Goods', 'Marketplace', 'MY', 95, 12500, false, false, 'Daniel Lim'],
  ['Kopi & Co', 'Food & Beverage', 'SG', 60, 5200, false, false, null],
  ['Batik Lane', 'Fashion', 'ID', 80, 7400, false, false, null],
  ['Manila Kicks', 'Sports', 'PH', 120, 9800, false, false, null],
  ['Siam Skin', 'Beauty', 'TH', 140, 14200, false, false, null],
  ['Little Durian Toys', 'Toys', 'MY', 35, 1800, false, false, null],
  ['Saigon Threads', 'Fashion', 'VN', 70, 6100, false, false, null],
  ['Orchid Wellness', 'Health', 'SG', 55, 3900, false, false, null],
  ['Bangkok Bytes', 'Electronics', 'TH', 90, 8700, false, false, 'Nok Srisai'],
  ['Penang Pantry', 'Food & Beverage', 'MY', 22, 900, false, false, null],
  ['Cebu Craft', 'Home & Living', 'PH', 18, 420, false, false, null],
  ['Rimba Outdoor', 'Sports', 'MY', 48, 3300, false, false, null],
  ['Mekong Home', 'Home & Living', 'VN', 65, 4700, false, false, null],
  ['Jakarta Glow', 'Beauty', 'ID', 110, 10800, false, false, null],
  ['Straits Apparel', 'Fashion', 'SG', 75, 6900, false, true, null],
  ['Harvest Moon Foods', 'Food & Beverage', 'TH', 44, 2600, false, true, null],
]
const ENRICHED: [string, string, string, number, number, boolean][] = [
  ['Coral Cosmetics', 'Beauty', 'PH', 85, 11500, false],
  ['Volt Avenue', 'Electronics', 'MY', 130, 16000, false],
  ['Sunda Supply', 'Home & Living', 'ID', 30, 2100, false],
  ['Hanoi Hustle', 'Fashion', 'VN', 12, 350, false],
  ['SwiftParcel 3PL', 'Logistics', 'MY', 900, 0, true],
  ['KargoKilat', 'Logistics', 'ID', 1500, 0, true],
  ['LionHaul Express', 'Logistics', 'SG', 700, 0, true],
]
const domainOf = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, '')}.example`

const FIRST = ['Aisha', 'Minh', 'Budi', 'Mei Ling', 'Somchai', 'Priya', 'Carlo', 'Farid', 'Linh', 'Dewi', 'Hafiz', 'Ananya', 'Jun', 'Maricel', 'Arif', 'Pim', 'Wei', 'Nadia', 'Rafael', 'Suri']
const LAST = ['Rahman', 'Tran', 'Santoso', 'Tan', 'Wongsa', 'Nair', 'Reyes', 'Ismail', 'Nguyen', 'Putri', 'Lee', 'Chaiyo', 'Cruz', 'Abdullah', 'Lim', 'Kusuma']
const TITLES = ['Head of Operations', 'VP Supply Chain', 'Founder', 'Fulfilment Director', 'E-commerce Manager', 'Logistics Executive', 'Finance Manager', 'Marketing Associate']
const PAGES = ['/peak-season/11-11-capacity', '/pricing/fulfilment', '/peak-season/capacity-planner', '/pricing', '/sla', '/integrations/shopee', '/blog/first-mile-basics', '/careers']
const BROWSER = 'Mozilla/5.0'
const BASES: Record<string, string> = { MY: 'PDPA consent', SG: 'PDPA consent', IN: 'DPDP consent', EU: 'GDPR consent' }

type Batch = { contacts: Row[]; consents: Row[]; visits: Row[] }

/** Invents visits between `from` and `to`, plus the people behind them and their consent records. */
function inventVisits(rng: Rng, count: number, from: Date, to: Date, emails: Set<string>): Batch {
  const batch: Batch = { contacts: [], consents: [], visits: [] }
  const companies = ACCOUNTS.map((a, i) => ({ id: `ACC-${i + 1}`, name: a[0], region: a[2], strategic: a[5] }))
  const weighted = [...companies, ...companies.filter((c) => c.strategic)]
  const daysAgo = (days: number) => new Date(to.getTime() - days * 86_400_000)

  const person = () => {
    const company = pick(rng, weighted)
    const first = pick(rng, FIRST)
    const last = pick(rng, LAST)
    const local = `${first}.${last}`.toLowerCase().replace(/\s+/g, '')
    let email = `${local}@${domainOf(company.name)}`
    for (let n = 2; emails.has(email); n++) email = `${local}${n}@${domainOf(company.name)}`
    emails.add(email)
    const id = `CON-${email}`
    batch.contacts.push({
      id, account_id: company.id, name: `${first} ${last}`, email, title: pick(rng, TITLES), region: company.region,
      do_not_contact: rng() < 0.03, last_contacted_at: rng() < 0.05 ? daysAgo(6) : null,
    })
    const consent = (status: string, recorded: number, region = company.region, expires: number | null = null) =>
      batch.consents.push({
        contact_id: id, region, basis: BASES[region] ?? 'explicit consent', status, recorded_at: daysAgo(recorded),
        expires_at: expires === null ? null : daysAgo(expires),
      })
    const roll = rng()
    if (roll < 0.76) consent('active', 40)
    else if (roll < 0.86) consent('active', 40, pick(rng, ['EU', 'IN'])) // given under another region's law
    else if (roll < 0.92) {
      consent('active', 200)
      consent('withdrawn', 12) // newer than the active record, so it must win
    } else if (roll < 0.96) consent('active', 400, company.region, 35)
    return email
  }

  for (let i = 0; i < count; i++) {
    const roll = rng()
    const visit: Row = {
      email: null,
      company_domain: null,
      url: rng() < 0.75 ? pick(rng, PAGES.slice(0, 5)) : pick(rng, PAGES),
      duration_seconds: Math.round(20 + rng() ** 1.4 * 640),
      country: pick(rng, ['MY', 'SG', 'ID', 'TH', 'VN', 'PH']),
      user_agent: BROWSER,
      created_at: new Date(from.getTime() + rng() * (to.getTime() - from.getTime())),
    }
    if (roll < 0.55) visit.email = person()
    else if (roll < 0.65 && batch.contacts.length) visit.email = pick(rng, batch.contacts).email
    else if (roll < 0.76) visit.company_domain = domainOf(pick(rng, companies).name)
    else if (roll < 0.83) visit.company_domain = domainOf(pick(rng, ENRICHED.filter((e) => !e[5]))[0])
    else if (roll < 0.91) visit.company_domain = domainOf(pick(rng, ENRICHED.filter((e) => e[5]))[0])
    else if (roll < 0.94) {
      visit.company_domain = domainOf(pick(rng, companies).name)
      visit.user_agent = 'PriceCrawler/2.1 (+bot)'
      visit.duration_seconds = 1
    }
    batch.visits.push(visit)
  }
  return batch
}

async function saveBatch(db: Db, b: Batch): Promise<void> {
  await insertMany(db, 'contact', ['id', 'account_id', 'name', 'email', 'title', 'region', 'do_not_contact', 'last_contacted_at'], b.contacts)
  await insertMany(db, 'consent_register', ['contact_id', 'region', 'basis', 'status', 'recorded_at', 'expires_at'], b.consents)
  await insertMany(db, 'visitor_activity', ['email', 'company_domain', 'url', 'duration_seconds', 'country', 'user_agent', 'created_at'], b.visits)
}

const ICP_RULES: [string, string, string, string, number][] = [
  ['E-commerce industry we serve', 'industry', 'contains', 'Beauty,Fashion,Electronics,Home & Living,Health,Toys,Marketplace,Food & Beverage,Sports', 0.15],
  ['Ships 3,000+ orders a month', 'monthly_orders', 'gte', '3000', 0.15],
  ['Ships 10,000+ orders a month', 'monthly_orders', 'gte', '10000', 0.1],
  ['Viewed pricing or capacity', 'page_url', 'contains', 'pricing,capacity', 0.12],
  ['Viewed a peak-season page', 'page_url', 'contains', 'peak-season', 0.08],
  ['Stayed 3 minutes or longer', 'duration_seconds', 'gte', '180', 0.12],
  ['Senior decision maker', 'contact_title', 'contains', 'Head,VP,Founder,Director,Chief', 0.1],
  ['Visiting from Southeast Asia', 'country', 'in', 'MY,SG,ID,TH,VN,PH', 0.08],
  ['50 or more employees', 'employees', 'gte', '50', 0.05],
  ['Within 90 days of a peak sale', 'days_to_peak', 'lte', '90', 0.05],
]

const POLICIES = [
  {
    name: 'Strategic brands get a human first',
    natural_language: 'Hold every strategic account for human review before anyone calls.',
    priority: 5, tags: ['enterprise', 'workbench'],
  },
  {
    name: 'Cross-border consent goes to a person',
    natural_language: 'Hold leads with a cross-border consent conflict for human review.',
    priority: 10, tags: ['consent', 'compliance'],
  },
  {
    name: 'Peak-season fast track',
    description: 'Good leads close to a peak sale skip the ambiguous queue.',
    natural_language: 'Fast-track leads with a score above 0.6 and more than 5,000 orders within 60 days of a peak sale.',
    priority: 20, tags: ['peak-season', 'speed-to-lead'],
  },
  {
    name: 'Small sellers go to nurture',
    natural_language: 'Nurture sellers under 1,000 orders a month.',
    priority: 30, tags: ['smb', 'nurture'],
  },
]

const REPS: [string, string, number, number][] = [
  ['Wei Ho', 'SG', 30, 30], ['Farah Aziz', 'MY', 11, 30], ['Siti Hartono', 'ID', 14, 30],
  ['Nok Srisai', 'TH', 9, 25], ['Quang Pham', 'VN', 12, 25], ['Bea Santos', 'PH', 7, 25],
]

/** Rules and starter policies are always installed. Companies, people and a week of real runs only with sample data. */
export async function seed(db: Db, opts: { sampleData: boolean }): Promise<void> {
  await insertMany(db, 'icp_rules', ['label', 'field', 'operator', 'value', 'weight'],
    ICP_RULES.map(([label, field, operator, value, weight]) => ({ label, field, operator, value, weight })))
  for (const p of POLICIES) await insertPolicy(db, { ...p, policy_type: 'natural_language' })
  if (!opts.sampleData) return

  await insertMany(db, 'account',
    ['id', 'name', 'domain', 'industry', 'region', 'employees', 'monthly_orders', 'is_strategic', 'is_customer', 'open_opportunity_owner'],
    ACCOUNTS.map(([name, industry, region, employees, monthly_orders, is_strategic, is_customer, owner], i) => ({
      id: `ACC-${i + 1}`, name, domain: domainOf(name), industry, region, employees, monthly_orders, is_strategic, is_customer,
      open_opportunity_owner: owner,
    })))
  await insertMany(db, 'enrichment_data', ['domain', 'company_name', 'industry', 'region', 'employees', 'monthly_orders', 'is_competitor'],
    ENRICHED.map(([company_name, industry, region, employees, monthly_orders, is_competitor]) => ({
      domain: domainOf(company_name), company_name, industry, region, employees, monthly_orders, is_competitor,
    })))
  await insertMany(db, 'sdr_roster', ['id', 'name', 'region', 'base_load', 'max_capacity'],
    REPS.map(([name, region, base_load, max_capacity], i) => ({ id: `REP-${i + 1}`, name, region, base_load, max_capacity })))

  // The history on screen comes from the real pipeline, run over a week of sample visits.
  const rng = seededRng(1111)
  const emails = new Set<string>()
  const now = Date.now()
  for (const hoursAgo of [146, 122, 98, 74, 50, 26, 5]) {
    const ranAt = new Date(now - hoursAgo * 3_600_000)
    await saveBatch(db, inventVisits(rng, 22, new Date(ranAt.getTime() - 9 * 60_000), new Date(ranAt.getTime() - 60_000), emails))
    await runBatch(db, ranAt)
  }
  // Left waiting, so the first press of Run Pipeline has something to do.
  await saveBatch(db, inventVisits(rng, 24, new Date(now - 7 * 60_000), new Date(now), emails))
}

function requireDemo(): void {
  if (!demoData()) throw new HttpError(403, 'Sample data is turned off for this deployment.')
}

const MAX_SAMPLE_VISITS = 5_000

export async function simulateVisitors(count: number): Promise<{ added: number }> {
  requireDemo()
  return transaction(async (db) => {
    const [{ n }] = await db.query<{ n: number }>('select count(*)::int as n from visitor_activity')
    if (n >= MAX_SAMPLE_VISITS) throw new HttpError(409, 'The sample store is full. Reset it in Settings.')
    const emails = new Set((await db.query<{ email: string }>('select email from contact where email is not null')).map((r) => r.email))
    const now = new Date()
    await saveBatch(db, inventVisits(Math.random, count, new Date(now.getTime() - 3 * 60_000), now, emails))
    return { added: count }
  })
}

export async function resetSampleData(): Promise<{ ok: true }> {
  requireDemo()
  await transaction(async (db) => {
    await db.query(`truncate ${ALL_TABLES.join(', ')} restart identity cascade`)
    await seed(db, { sampleData: true })
  })
  return { ok: true }
}
