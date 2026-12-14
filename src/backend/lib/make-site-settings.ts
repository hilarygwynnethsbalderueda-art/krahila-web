import { readFileSync } from 'node:fs'
import path from 'node:path'

export type MakeSiteSettings = {
  title?: string
  description?: string
  language?: string
  robots?: {
    index?: boolean
  }
  icons?: {
    icon?: string
  }
  openGraph?: {
    image?: string
  }
  analytics?: {
    googleAnalyticsId?: string
  }
  customScripts?: {
    headStart?: string
    headEnd?: string
    bodyStart?: string
    bodyEnd?: string
  }
  accessibility?: {
    addBypassLinks?: boolean
  }
}

function loadMakeSiteSettings(): MakeSiteSettings {
  try {
    const filePath = path.join(process.cwd(), '.figma', 'make', 'site.json')
    return JSON.parse(readFileSync(filePath, 'utf8')) as MakeSiteSettings
  } catch {
    return {}
  }
}

export const makeSiteSettings: MakeSiteSettings = loadMakeSiteSettings()

export function sanitizeHtmlAttribute(value: string | undefined): string {
  return value?.replace(/[^a-zA-Z0-9_-]/g, '') || ''
}
