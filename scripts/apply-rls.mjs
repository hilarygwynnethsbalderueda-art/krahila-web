import 'dotenv/config'
import fs from 'fs'
import { createRequire } from 'module'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const sqlPath = path.resolve(rootDir, 'src/migrations/rls-lockdown.sql')

function loadPg() {
  const require = createRequire(path.join(rootDir, 'package.json'))
  try {
    return require('pg')
  } catch {
    const nested = path.join(rootDir, 'node_modules', '@payloadcms', 'db-postgres', 'node_modules', 'pg')
    if (fs.existsSync(nested)) return require(nested)
    const pnpmDir = path.join(rootDir, 'node_modules', '.pnpm')
    const pgEntry = fs.readdirSync(pnpmDir).find((d) => d.startsWith('pg@'))
    if (pgEntry) return require(path.join(pnpmDir, pgEntry, 'node_modules', 'pg'))
    throw new Error('Could not locate pg package.')
  }
}

async function main() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    console.error('Missing DATABASE_URL in .env')
    process.exit(1)
  }

  const { Client } = loadPg()
  const sql = fs.readFileSync(sqlPath, 'utf8')
  const isLocal = connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
  const client = new Client({
    connectionString,
    ...(isLocal ? {} : { ssl: { rejectUnauthorized: false } }),
  })

  await client.connect()
  try {
    await client.query(sql)
    const res = await client.query(
      `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    )
    console.log(`Enabled RLS on ${res.rows.length} tables in public schema:`)
    for (const row of res.rows) {
      console.log(`  - ${row.tablename}: RLS=${row.rowsecurity}`)
    }
  } finally {
    await client.end()
  }
}

main().catch((err) => {
  console.error('Failed to apply RLS lockdown:', err)
  process.exit(1)
})
