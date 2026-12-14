import { NextResponse } from 'next/server'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { appAuth } from '@backend/lib/app-auth'
import { getReports, getSettings, listOrganizations } from '@backend/data'
import { formatCurrencyExact, formatDateInTimezone } from '@shared/format'
import type { ReportPeriod } from '@shared/types'

const ALLOWED_PERIODS: ReportPeriod[] = ['1m', '3m', '6m', '1y', '2025', '2024', 'all']

function csvCell(value: string | number): string {
  let str = String(value ?? '')
  // Guard against spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function buildCsv(
  title: string,
  summary: Awaited<ReturnType<typeof getReports>>,
  fmtMoney: (n: number) => string,
  generatedAt: string,
): string {
  const rows: string[][] = [
    ['Krahila Management System — Business Report'],
    ['Scope', title],
    ['Period', summary.periodLabel],
    ['Generated', generatedAt],
    [],
    ['KPI', 'Value'],
    ['Total Sales', fmtMoney(summary.totalSales)],
    ['Completed Orders', String(summary.completedOrders)],
    ['Pending Orders', String(summary.pendingOrders)],
    ['Average Order Value', fmtMoney(summary.avgOrderValue)],
    ['Unique Customers', String(summary.uniqueCustomers)],
    ['Active Customers', String(summary.activeCustomers)],
    ['Total Products', String(summary.totalProducts)],
    ['Active Products', String(summary.activeProducts)],
    ['Refund Rate', `${summary.refundRate}%`],
    [],
    ['Monthly Sales', 'Month Key', 'Sales'],
    ...summary.monthlySeries.map((m) => [m.month, m.monthKey, fmtMoney(m.sales)]),
    [],
    ['Top Products', 'SKU', 'Units Sold', 'Est. Sales'],
    ...summary.topProducts.map((p) => [p.name, p.sku, String(p.sales), fmtMoney(p.salesAmount)]),
    [],
    ['Order Status', 'Count', 'Share'],
    ...summary.statusDistribution.map((s) => [s.status, String(s.count), `${s.pct}%`]),
  ]
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
}

async function buildPdf(
  title: string,
  summary: Awaited<ReturnType<typeof getReports>>,
  fmtMoney: (n: number) => string,
  generatedAt: string,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  let page = pdfDoc.addPage([595.28, 841.89]) // A4
  const { width, height } = page.getSize()
  const margin = 44
  let y = height - margin

  const ink = rgb(0.09, 0.13, 0.2)
  const muted = rgb(0.35, 0.4, 0.48)
  const accent = rgb(0.36, 0.27, 0.71)
  const line = rgb(0.88, 0.9, 0.93)

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = pdfDoc.addPage([595.28, 841.89])
      y = height - margin
    }
  }

  const drawText = (
    text: string,
    x: number,
    yPos: number,
    size = 10,
    isBold = false,
    color = ink,
  ) => {
    // Replace peso sign with ASCII PHP and strip characters unsupported by WinAnsi StandardFonts
    const safe = text.replace(/₱/g, 'PHP ').replace(/[^\x20-\x7E]/g, '-')
    page.drawText(safe, {
      x,
      y: yPos,
      size,
      font: isBold ? bold : font,
      color,
    })
  }

  // Header
  drawText('KRAHILA MANAGEMENT SYSTEM', margin, y, 9, true, accent)
  y -= 20
  drawText(title, margin, y, 18, true, ink)
  y -= 16
  drawText(`Period: ${summary.periodLabel}   |   Generated: ${generatedAt}`, margin, y, 9, false, muted)
  y -= 14
  page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 1, color: line })
  y -= 22

  // KPI Grid
  drawText('Key Performance Indicators', margin, y, 12, true, ink)
  y -= 16
  const kpis: Array<[string, string]> = [
    ['Total Sales', fmtMoney(summary.totalSales)],
    ['Completed Orders', String(summary.completedOrders)],
    ['Average Order Value', fmtMoney(summary.avgOrderValue)],
    ['Customers (Active)', `${summary.uniqueCustomers} (${summary.activeCustomers})`],
    ['Products (Active)', `${summary.totalProducts} (${summary.activeProducts})`],
    ['Refund Rate', `${summary.refundRate}%`],
  ]

  for (let i = 0; i < kpis.length; i += 2) {
    ensureSpace(22)
    const [l1, v1] = kpis[i]
    drawText(l1, margin, y, 9, false, muted)
    drawText(v1, margin + 120, y, 10, true, ink)
    if (kpis[i + 1]) {
      const [l2, v2] = kpis[i + 1]
      drawText(l2, margin + 260, y, 9, false, muted)
      drawText(v2, margin + 380, y, 10, true, ink)
    }
    y -= 18
  }

  y -= 10
  // Monthly Sales Table
  ensureSpace(40)
  drawText('Monthly Sales Breakdown', margin, y, 12, true, ink)
  y -= 16
  drawText('Month', margin, y, 9, true, muted)
  drawText('Period Key', margin + 120, y, 9, true, muted)
  drawText('Sales', margin + 260, y, 9, true, muted)
  y -= 8
  page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 0.7, color: line })
  y -= 14

  if (summary.monthlySeries.length === 0) {
    drawText('No monthly sales records in this period.', margin, y, 9, false, muted)
    y -= 16
  } else {
    for (const row of summary.monthlySeries) {
      ensureSpace(18)
      drawText(row.month, margin, y, 9, false, ink)
      drawText(row.monthKey, margin + 120, y, 9, false, muted)
      drawText(fmtMoney(row.sales), margin + 260, y, 9, true, ink)
      y -= 15
    }
  }

  y -= 12
  // Top Products Table
  ensureSpace(40)
  drawText('Top Products', margin, y, 12, true, ink)
  y -= 16
  drawText('Product', margin, y, 9, true, muted)
  drawText('SKU', margin + 210, y, 9, true, muted)
  drawText('Sold', margin + 330, y, 9, true, muted)
  drawText('Est. Sales', margin + 400, y, 9, true, muted)
  y -= 8
  page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 0.7, color: line })
  y -= 14

  if (summary.topProducts.length === 0) {
    drawText('No product sales data available.', margin, y, 9, false, muted)
    y -= 16
  } else {
    for (const p of summary.topProducts) {
      ensureSpace(18)
      drawText(p.name.slice(0, 34), margin, y, 9, false, ink)
      drawText(p.sku, margin + 210, y, 9, false, muted)
      drawText(String(p.sales), margin + 330, y, 9, false, ink)
      drawText(fmtMoney(p.salesAmount), margin + 400, y, 9, true, ink)
      y -= 15
    }
  }

  y -= 12
  // Order Status Distribution
  ensureSpace(40)
  drawText('Order Status Distribution', margin, y, 12, true, ink)
  y -= 16
  for (const st of summary.statusDistribution) {
    ensureSpace(18)
    drawText(st.status, margin, y, 9, false, ink)
    drawText(`${st.count} orders (${st.pct}%)`, margin + 140, y, 9, false, muted)
    y -= 15
  }

  return pdfDoc.save()
}

export async function GET(request: Request) {
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    return NextResponse.json({ error: 'Cross-site requests are not allowed.' }, { status: 403 })
  }

  const user = await appAuth.currentUser()
  const isApiFetch = request.headers.get('X-Krahila-Request') === '1'
  if (!user) {
    if (isApiFetch) {
      return NextResponse.json(
        { error: 'Your session ended. Sign in again to export reports.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    return NextResponse.redirect(new URL('/', request.url))
  }

  const url = new URL(request.url)
  const rawOrg = (url.searchParams.get('org') || 'all').trim().toLowerCase()
  const rawFormat = (url.searchParams.get('format') || 'csv').trim().toLowerCase()
  const rawPeriod = (url.searchParams.get('period') || '6m').trim().toLowerCase() as ReportPeriod

  const format = rawFormat === 'pdf' ? 'pdf' : 'csv'
  const period: ReportPeriod = ALLOWED_PERIODS.includes(rawPeriod) ? rawPeriod : '6m'

  try {
    const [orgs, settings, summary] = await Promise.all([
      listOrganizations(),
      getSettings(),
      getReports(rawOrg, period),
    ])

    const matchedOrg = rawOrg === 'all' ? null : orgs.find((o) => o.id === rawOrg)
    if (rawOrg !== 'all' && !matchedOrg) {
      return NextResponse.json({ error: 'Organization not found.' }, { status: 404 })
    }

    const title = matchedOrg
      ? `${matchedOrg.name} — Performance Report`
      : 'Consolidated Company Report (All Organizations)'
    const fmtMoney = (n: number) => formatCurrencyExact(n, settings.preferences.currency)
    const generatedAt = formatDateInTimezone(new Date().toISOString(), settings.preferences.timezone)
    const filenameBase = `krahila-report-${rawOrg}-${period}-${new Date().toISOString().slice(0, 10)}`

    if (format === 'csv') {
      const csv = `\uFEFF${buildCsv(title, summary, fmtMoney, generatedAt)}`
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filenameBase}.csv"`,
          'Cache-Control': 'no-store',
        },
      })
    }

    const pdfBytes = await buildPdf(title, summary, fmtMoney, generatedAt)
    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filenameBase}.pdf"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch {
    return NextResponse.json(
      { error: 'Could not generate report export.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
