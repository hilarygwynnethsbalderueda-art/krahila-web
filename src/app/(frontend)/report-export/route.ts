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
  const monthlyTotal = summary.monthlySeries.reduce((s, m) => s + m.sales, 0)
  const totalStatusCount = summary.statusDistribution.reduce((s, st) => s + st.count, 0)
  const topUnitsTotal = summary.topProducts.reduce((s, p) => s + p.sales, 0)
  const topSalesTotal = summary.topProducts.reduce((s, p) => s + p.salesAmount, 0)

  const rows: string[][] = [
    ['KRAHILA MANAGEMENT SYSTEM', 'EXECUTIVE BUSINESS REPORT'],
    ['Report Title', title],
    ['Reporting Period', summary.periodLabel],
    ['Generated On', generatedAt],
    [],
    ['1. KEY PERFORMANCE INDICATORS'],
    ['Metric', 'Value', 'Notes'],
    ['Total Sales', fmtMoney(summary.totalSales), summary.periodLabel],
    ['Completed Orders', String(summary.completedOrders), `${summary.pendingOrders} pending`],
    ['Average Order Value', fmtMoney(summary.avgOrderValue), 'Completed customer orders'],
    ['Customers', String(summary.uniqueCustomers), `${summary.activeCustomers} active`],
    ['Products', String(summary.totalProducts), `${summary.activeProducts} active`],
    ['Refund Rate', `${summary.refundRate}%`, `${summary.totalTransactions} total orders`],
    [],
    ['2. MONTHLY SALES BREAKDOWN'],
    ['Month', 'Period Key', 'Sales'],
    ...summary.monthlySeries.map((m) => [m.month, m.monthKey, fmtMoney(m.sales)]),
    ['TOTAL', `${summary.monthlySeries.length} months`, fmtMoney(monthlyTotal)],
    [],
    ['3. TOP SELLING PRODUCTS'],
    ['Rank', 'Product Name', 'SKU', 'Units Sold', 'Est. Sales'],
    ...summary.topProducts.map((p, i) => [
      `#${i + 1}`,
      p.name,
      p.sku,
      String(p.sales),
      fmtMoney(p.salesAmount),
    ]),
    ['TOTAL', `${summary.topProducts.length} top products`, '', String(topUnitsTotal), fmtMoney(topSalesTotal)],
    [],
    ['4. ORDER STATUS DISTRIBUTION'],
    ['Status', 'Orders', 'Share'],
    ...summary.statusDistribution.map((s) => [s.status, String(s.count), `${s.pct}%`]),
    ['TOTAL', String(totalStatusCount), '100%'],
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
  const serifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold)

  const pageWidth = 595.28 // A4
  const pageHeight = 841.89
  const margin = 42
  const contentWidth = pageWidth - margin * 2

  // Editorial palette
  const paper = rgb(0.992, 0.99, 0.986)
  const headerBg = rgb(0.96, 0.953, 0.985)
  const cardBg = rgb(0.978, 0.98, 0.99)
  const tableHeaderBg = rgb(0.945, 0.94, 0.978)
  const zebraBg = rgb(0.984, 0.986, 0.994)
  const ink = rgb(0.09, 0.13, 0.2)
  const muted = rgb(0.4, 0.45, 0.53)
  const subtle = rgb(0.55, 0.59, 0.66)
  const accent = rgb(0.365, 0.275, 0.706) // #5D46B4
  const emerald = rgb(0.078, 0.455, 0.239) // #14743D
  const rose = rgb(0.659, 0.216, 0.357) // #A8375B
  const cobalt = rgb(0.212, 0.337, 0.675) // #3656AC
  const teal = rgb(0.059, 0.463, 0.431) // #0F766E
  const amber = rgb(0.573, 0.314, 0.02) // #925005
  const border = rgb(0.88, 0.895, 0.925)
  const white = rgb(1, 1, 1)

  const safeText = (text: string) =>
    text
      .replace(/₱/g, 'PHP ')
      .replace(/[—–]/g, '-')
      .replace(/[^\x20-\x7E]/g, ' ')

  const pages: ReturnType<typeof pdfDoc.addPage>[] = []
  const addNewPage = () => {
    const p = pdfDoc.addPage([pageWidth, pageHeight])
    // Soft warm paper background
    p.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: paper })
    // Top purple editorial accent stripe
    p.drawRectangle({ x: 0, y: pageHeight - 6, width: pageWidth, height: 6, color: accent })
    pages.push(p)
    return p
  }

  let page = addNewPage()
  let y = pageHeight - margin

  const ensureSpace = (needed: number) => {
    if (y - needed < margin + 32) {
      page = addNewPage()
      y = pageHeight - margin - 10
    }
  }

  const drawText = (
    text: string,
    x: number,
    yPos: number,
    size = 9.5,
    weight: 'regular' | 'bold' | 'serif' = 'regular',
    color = ink,
  ) => {
    const activeFont = weight === 'serif' ? serifBold : weight === 'bold' ? bold : font
    page.drawText(safeText(text), { x, y: yPos, size, font: activeFont, color })
  }

  const drawRightText = (
    text: string,
    rightX: number,
    yPos: number,
    size = 9.5,
    weight: 'regular' | 'bold' = 'regular',
    color = ink,
  ) => {
    const s = safeText(text)
    const activeFont = weight === 'bold' ? bold : font
    const w = activeFont.widthOfTextAtSize(s, size)
    page.drawText(s, { x: rightX - w, y: yPos, size, font: activeFont, color })
  }

  const drawSectionHeading = (num: string, label: string) => {
    ensureSpace(46)
    page.drawRectangle({ x: margin, y: y - 3, width: 3, height: 14, color: accent })
    drawText(`${num}  ${label.toUpperCase()}`, margin + 10, y, 9.5, 'bold', accent)
    page.drawLine({
      start: { x: margin, y: y - 9 },
      end: { x: widthMinusMargin(), y: y - 9 },
      thickness: 0.6,
      color: border,
    })
    y -= 24
  }

  const widthMinusMargin = () => pageWidth - margin

  // ── Header Banner Card ──
  const bannerHeight = 86
  const bannerY = y - bannerHeight
  page.drawRectangle({
    x: margin,
    y: bannerY,
    width: contentWidth,
    height: bannerHeight,
    color: headerBg,
    borderColor: border,
    borderWidth: 0.8,
  })
  // Brand Monogram Badge
  page.drawRectangle({
    x: margin + 16,
    y: bannerY + bannerHeight - 40,
    width: 26,
    height: 26,
    color: accent,
  })
  drawText('K', margin + 24.5, bannerY + bannerHeight - 31, 13, 'bold', white)

  drawText('KRAHILA MANAGEMENT SYSTEM', margin + 50, bannerY + bannerHeight - 25, 8.5, 'bold', accent)
  drawText(title, margin + 50, bannerY + bannerHeight - 45, 16, 'serif', ink)
  drawText(
    `Period: ${summary.periodLabel}   |   Generated: ${generatedAt}`,
    margin + 50,
    bannerY + 14,
    8.5,
    'regular',
    muted,
  )
  y = bannerY - 22

  // ── 1. Executive KPI Cards (3x2 grid) ──
  drawSectionHeading('01', 'Key Performance Indicators')
  const kpiCards: Array<{ label: string; value: string; sub: string; bar: ReturnType<typeof rgb> }> = [
    {
      label: 'TOTAL SALES',
      value: fmtMoney(summary.totalSales),
      sub: summary.periodLabel,
      bar: accent,
    },
    {
      label: 'COMPLETED ORDERS',
      value: String(summary.completedOrders),
      sub: `${summary.pendingOrders} pending`,
      bar: emerald,
    },
    {
      label: 'AVG ORDER VALUE',
      value: fmtMoney(summary.avgOrderValue),
      sub: 'Completed orders',
      bar: cobalt,
    },
    {
      label: 'CUSTOMERS',
      value: String(summary.uniqueCustomers),
      sub: `${summary.activeCustomers} active`,
      bar: rose,
    },
    {
      label: 'PRODUCTS',
      value: String(summary.totalProducts),
      sub: `${summary.activeProducts} active`,
      bar: teal,
    },
    {
      label: 'REFUND RATE',
      value: `${summary.refundRate}%`,
      sub: `${summary.totalTransactions} orders`,
      bar: amber,
    },
  ]

  const cardGap = 10
  const cardW = (contentWidth - cardGap * 2) / 3
  const cardH = 54

  for (let rowIdx = 0; rowIdx < 2; rowIdx++) {
    ensureSpace(cardH + 12)
    for (let colIdx = 0; colIdx < 3; colIdx++) {
      const card = kpiCards[rowIdx * 3 + colIdx]
      const cx = margin + colIdx * (cardW + cardGap)
      const cy = y - cardH
      page.drawRectangle({
        x: cx,
        y: cy,
        width: cardW,
        height: cardH,
        color: cardBg,
        borderColor: border,
        borderWidth: 0.7,
      })
      page.drawRectangle({ x: cx, y: cy, width: 3, height: cardH, color: card.bar })
      drawText(card.label, cx + 11, cy + cardH - 15, 7, 'bold', muted)
      drawText(card.value, cx + 11, cy + 20, 12.5, 'bold', ink)
      drawText(card.sub, cx + 11, cy + 7, 7.5, 'regular', subtle)
    }
    y -= cardH + cardGap
  }

  y -= 10

  // ── 2. Monthly Sales Breakdown ──
  drawSectionHeading('02', 'Monthly Sales Breakdown')
  const colM1 = margin + 10
  const colM2 = margin + 105
  const colMBar = margin + 205
  const maxBarW = 165
  const colMRight = widthMinusMargin() - 10

  // Table header
  page.drawRectangle({ x: margin, y: y - 6, width: contentWidth, height: 20, color: tableHeaderBg })
  drawText('MONTH', colM1, y, 7.5, 'bold', muted)
  drawText('PERIOD', colM2, y, 7.5, 'bold', muted)
  drawText('RELATIVE VOLUME', colMBar, y, 7.5, 'bold', muted)
  drawRightText('SALES', colMRight, y, 7.5, 'bold', muted)
  y -= 22

  if (summary.monthlySeries.length === 0) {
    drawText('No monthly sales records in this period.', colM1, y, 9, 'regular', muted)
    y -= 20
  } else {
    const maxSale = Math.max(1, ...summary.monthlySeries.map((r) => r.sales))
    const totalMonthly = summary.monthlySeries.reduce((s, r) => s + r.sales, 0)
    summary.monthlySeries.forEach((row, idx) => {
      ensureSpace(20)
      if (idx % 2 === 1) {
        page.drawRectangle({ x: margin, y: y - 5, width: contentWidth, height: 18, color: zebraBg })
      }
      drawText(row.month, colM1, y, 9, 'bold', ink)
      drawText(row.monthKey, colM2, y, 8.5, 'regular', muted)
      // Mini progress bar
      page.drawRectangle({
        x: colMBar,
        y: y + 1,
        width: maxBarW,
        height: 5,
        color: border,
      })
      const barW = Math.max(2, (row.sales / maxSale) * maxBarW)
      page.drawRectangle({ x: colMBar, y: y + 1, width: barW, height: 5, color: accent })
      drawRightText(fmtMoney(row.sales), colMRight, y, 9, 'bold', ink)
      y -= 18
    })
    ensureSpace(24)
    page.drawLine({
      start: { x: margin, y: y + 12 },
      end: { x: widthMinusMargin(), y: y + 12 },
      thickness: 0.8,
      color: accent,
    })
    drawText('TOTAL', colM1, y - 2, 8.5, 'bold', accent)
    drawText(`${summary.monthlySeries.length} months`, colM2, y - 2, 8.5, 'regular', muted)
    drawRightText(fmtMoney(totalMonthly), colMRight, y - 2, 9.5, 'bold', accent)
    y -= 22
  }

  y -= 8

  // ── 3. Top Selling Products ──
  drawSectionHeading('03', 'Top Selling Products')
  const colP1 = margin + 10
  const colP2 = margin + 42
  const colP3 = margin + 250
  const colP4 = margin + 365
  const colPRight = widthMinusMargin() - 10

  page.drawRectangle({ x: margin, y: y - 6, width: contentWidth, height: 20, color: tableHeaderBg })
  drawText('#', colP1, y, 7.5, 'bold', muted)
  drawText('PRODUCT', colP2, y, 7.5, 'bold', muted)
  drawText('SKU', colP3, y, 7.5, 'bold', muted)
  drawRightText('SOLD', colP4, y, 7.5, 'bold', muted)
  drawRightText('EST. SALES', colPRight, y, 7.5, 'bold', muted)
  y -= 22

  if (summary.topProducts.length === 0) {
    drawText('No product sales data available.', colP1, y, 9, 'regular', muted)
    y -= 20
  } else {
    summary.topProducts.forEach((p, idx) => {
      ensureSpace(20)
      if (idx % 2 === 1) {
        page.drawRectangle({ x: margin, y: y - 5, width: contentWidth, height: 18, color: zebraBg })
      }
      drawText(`#${idx + 1}`, colP1, y, 8.5, 'bold', idx === 0 ? emerald : muted)
      drawText(p.name.slice(0, 34), colP2, y, 9, 'bold', ink)
      drawText(p.sku, colP3, y, 8.5, 'regular', muted)
      drawRightText(String(p.sales), colP4, y, 9, 'regular', ink)
      drawRightText(fmtMoney(p.salesAmount), colPRight, y, 9, 'bold', ink)
      y -= 18
    })
  }

  y -= 14

  // ── 4. Order Status Distribution ──
  drawSectionHeading('04', 'Order Status Distribution')
  const statusBarX = margin + 120
  const statusBarW = 240
  for (const st of summary.statusDistribution) {
    ensureSpace(20)
    const barColor =
      st.status.toLowerCase() === 'completed'
        ? emerald
        : st.status.toLowerCase() === 'refunded'
          ? rose
          : st.status.toLowerCase() === 'pending'
            ? amber
            : cobalt
    drawText(st.status, margin + 10, y, 9, 'bold', ink)
    page.drawRectangle({ x: statusBarX, y: y + 1, width: statusBarW, height: 6, color: border })
    if (st.pct > 0) {
      page.drawRectangle({
        x: statusBarX,
        y: y + 1,
        width: Math.max(3, (st.pct / 100) * statusBarW),
        height: 6,
        color: barColor,
      })
    }
    drawRightText(`${st.count} orders (${st.pct}%)`, widthMinusMargin() - 10, y, 8.5, 'regular', muted)
    y -= 18
  }

  // ── Editorial Footer on every page ──
  const totalPages = pages.length
  pages.forEach((p, idx) => {
    const footerY = 24
    p.drawLine({
      start: { x: margin, y: footerY + 12 },
      end: { x: pageWidth - margin, y: footerY + 12 },
      thickness: 0.6,
      color: border,
    })
    p.drawText(safeText('Krahila Management System  |  Confidential Business Report'), {
      x: margin,
      y: footerY,
      size: 7.5,
      font,
      color: subtle,
    })
    const pageLabel = `Page ${idx + 1} of ${totalPages}`
    const pw = font.widthOfTextAtSize(pageLabel, 7.5)
    p.drawText(pageLabel, {
      x: pageWidth - margin - pw,
      y: footerY,
      size: 7.5,
      font,
      color: subtle,
    })
  })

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
