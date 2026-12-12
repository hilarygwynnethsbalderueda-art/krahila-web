import 'dotenv/config'

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!url || !anonKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in .env')
    process.exit(1)
  }

  const tables = ['products', 'customers', 'transactions', 'organizations', 'staff_members', 'users']
  let failed = false

  for (const table of tables) {
    const endpoint = `${url.replace(/\/$/, '')}/rest/v1/${table}?select=*&limit=1`
    const res = await fetch(endpoint, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
    })

    if (res.status === 401 || res.status === 403 || res.status === 404) {
      console.log(`PASS [${table}]: HTTP ${res.status} (blocked)`)
      continue
    }

    const body = await res.json().catch(() => null)
    if (Array.isArray(body) && body.length === 0) {
      console.log(`PASS [${table}]: HTTP ${res.status} with 0 rows returned (RLS active)`)
    } else {
      console.error(`FAIL [${table}]: HTTP ${res.status} returned data to anon key!`)
      failed = true
    }
  }

  if (failed) process.exit(1)
  console.log('All Supabase RLS checks passed.')
}

main().catch((err) => {
  console.error('RLS verification failed:', err)
  process.exit(1)
})
