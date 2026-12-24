import type { PGlite } from '@electric-sql/pglite'
import type { Pool } from 'pg'
import { SCHEMA } from './schema'
import { seed } from './seed'

export type Row = Record<string, unknown>

export interface Db {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>
}

interface Driver {
  root: Db
  exec(sql: string): Promise<void>
  transaction<T>(fn: (db: Db) => Promise<T>): Promise<T>
}

const databaseUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || ''

/** False when no database is connected: data then lives in this server instance's memory only. */
export const isPersistent = () => databaseUrl() !== ''

/** Sample data is on unless DEMO_DATA=false. It controls seeding, visitor simulation and reset. */
export const demoData = () => process.env.DEMO_DATA !== 'false'

// Two unrelated advisory-lock keys: one for bootstrap, one for pipeline runs.
const BOOTSTRAP_LOCK = 7311001
export const PIPELINE_LOCK = 7311002

async function postgresDriver(url: string): Promise<Driver> {
  const { Pool } = await import('pg')
  const pool: Pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 5_000 })
  pool.on('error', (err) => console.error('[db] idle client error', err))
  const wrap = (client: Pick<Pool, 'query'>): Db => ({
    query: async <T>(sql: string, params: unknown[] = []) =>
      (await client.query(sql, params)).rows as T[],
  })
  return {
    root: wrap(pool),
    exec: async (sql) => void (await pool.query(sql)),
    transaction: async (fn) => {
      const client = await pool.connect()
      try {
        await client.query('begin')
        const result = await fn(wrap(client as unknown as Pool))
        await client.query('commit')
        return result
      } catch (err) {
        await client.query('rollback').catch(() => {})
        throw err
      } finally {
        client.release()
      }
    },
  }
}

async function memoryDriver(): Promise<Driver> {
  const { PGlite } = await import('@electric-sql/pglite')
  const pg: PGlite = await PGlite.create()
  return {
    root: { query: async <T>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows },
    exec: async (sql) => void (await pg.exec(sql)),
    transaction: (fn) =>
      pg.transaction((tx) =>
        fn({ query: async <T>(sql: string, params: unknown[] = []) => (await tx.query<T>(sql, params)).rows }),
      ),
  }
}

async function connect(): Promise<Driver> {
  const url = databaseUrl()
  const driver = url ? await postgresDriver(url) : await memoryDriver()
  await driver.transaction(async (tx) => {
    // Two cold instances may boot at once: the second waits here, then finds the work done.
    await tx.query('select pg_advisory_xact_lock($1)', [BOOTSTRAP_LOCK])
    for (const statement of SCHEMA.split(';')) {
      if (statement.trim()) await tx.query(statement)
    }
    const [{ n }] = await tx.query<{ n: number }>('select count(*)::int as n from icp_rules')
    if (n === 0) await seed(tx, { sampleData: demoData() })
  })
  return driver
}

// On globalThis so every route bundle and dev hot-reload shares one connection.
const store = globalThis as unknown as { __firstmileDb?: Promise<Driver> }

function driver(): Promise<Driver> {
  store.__firstmileDb ??= connect().catch((err) => {
    store.__firstmileDb = undefined // let the next request retry
    throw err
  })
  return store.__firstmileDb
}

export async function query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await driver()).root.query<T>(sql, params)
}

export async function transaction<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return (await driver()).transaction(fn)
}

/** Multi-row insert. Objects and arrays are written as JSON; column names must come from code. */
export async function insertMany(db: Db, table: string, columns: string[], rows: Row[]): Promise<void> {
  const chunkSize = 200
  for (let start = 0; start < rows.length; start += chunkSize) {
    const params: unknown[] = []
    const tuples = rows.slice(start, start + chunkSize).map((row) => {
      const slots = columns.map((column) => {
        const value = row[column] ?? null
        params.push(
          value instanceof Date
            ? value.toISOString()
            : typeof value === 'object' && value !== null
              ? JSON.stringify(value)
              : value,
        )
        return `$${params.length}`
      })
      return `(${slots.join(',')})`
    })
    await db.query(`insert into ${table} (${columns.join(',')}) values ${tuples.join(',')}`, params)
  }
}
