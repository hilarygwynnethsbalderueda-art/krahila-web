import 'dotenv/config'
import fs from 'fs'
import { createRequire } from 'module'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const sqlTemplatePath = path.resolve(rootDir, 'scripts/org-sync-triggers.sql')

const ORG_ENVS = [
  { slug: 'cosmetics', label: 'Krahila Cosmetics', envVar: 'ORG_COSMETICS_DATABASE_URL' },
  { slug: 'clothing', label: 'Krahila Clothing', envVar: 'ORG_CLOTHING_DATABASE_URL' },
  { slug: 'shoes', label: 'Krahila Shoes', envVar: 'ORG_SHOES_DATABASE_URL' },
]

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

function parseUrlArg() {
  const idx = process.argv.findIndex((a) => a === '--url')
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1]
  const eq = process.argv.find((a) => a.startsWith('--url='))
  if (eq) return eq.slice('--url='.length)
  return process.env.NEXT_PUBLIC_SITE_URL || ''
}

function escapeSqlLiteral(val) {
  return String(val).replace(/'/g, "''")
}

async function main() {
  const baseUrl = parseUrlArg().replace(/\/+$/, '')
  const secret = (process.env.ORG_SYNC_SECRET || '').trim()

  if (!baseUrl) {
    console.error('Missing site URL. Set NEXT_PUBLIC_SITE_URL in .env or pass --url https://your-app.com')
    process.exit(1)
  }
  if (!secret) {
    console.error('Missing ORG_SYNC_SECRET in .env. Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"')
    process.exit(1)
  }
  if (baseUrl.includes('localhost') || baseUrl.includes('127.0.0.1')) {
    console.warn(
      'WARNING: Site URL points to localhost. Supabase pg_net webhooks require a publicly reachable URL (e.g. deployed domain or tunnel). Local background polling will still sync automatically.',
    )
  }

  const template = fs.readFileSync(sqlTemplatePath, 'utf8')
  const { Client } = loadPg()

  let installedCount = 0
  for (const org of ORG_ENVS) {
    const connStr = (process.env[org.envVar] || '').trim()
    if (!connStr) {
      console.log(`SKIP [${org.label}]: ${org.envVar} is not set in .env`)
      continue
    }

    const webhookUrl = `${baseUrl}/api/sync/webhook/${org.slug}`
    const sql = template
      .replaceAll('{{WEBHOOK_URL}}', escapeSqlLiteral(webhookUrl))
      .replaceAll('{{ORG_SYNC_SECRET}}', escapeSqlLiteral(secret))

    const isLocal = connStr.includes('localhost') || connStr.includes('127.0.0.1')
    const client = new Client({
      connectionString: connStr,
      ...(isLocal ? {} : { ssl: { rejectUnauthorized: false } }),
    })

    await client.connect()
    try {
      await client.query(sql)
      console.log(`INSTALLED [${org.label}]: real-time pg_net sync triggers -> ${webhookUrl}`)
      installedCount += 1
    } finally {
      await client.end()
    }
  }

  console.log(`Done. Configured triggers on ${installedCount}/3 organization databases.`)
}

main().catch((err) => {
  console.error('Failed to set up organization sync triggers:', err)
  process.exit(1)
})
