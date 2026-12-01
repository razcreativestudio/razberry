import fs from 'node:fs'
import path from 'node:path'

export interface HistorySection {
  heading: string
  bullets: string[]
}

export interface RazHistoryEntry {
  date: string
  filename: string
  title: string
  version: string
  sections: HistorySection[]
  rawMarkdown: string
}

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

export function formatInlineMarkdown(text: string): string {
  let out = escapeHtml(text)
  out = out.replace(/`([^`]+)`/g, '<code class="rounded bg-black/40 px-1.5 py-0.5 text-xs text-[#FF80AB]">$1</code>')
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-white">$1</strong>')
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>')
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer" class="underline text-[#FF4081] hover:text-[#FF80AB]">$1</a>'
  )
  return out
}

export function parseHistoryMarkdown(filename: string, raw: string): RazHistoryEntry {
  const dateMatch = /RAZUpdateHistory_(\d{4}-\d{2}-\d{2})\.md/i.exec(filename)
  const date = dateMatch ? dateMatch[1] : filename

  const lines = raw.split(/\r?\n/)
  let title = `Update ${date}`
  let version = ''
  const sections: HistorySection[] = []
  let currentSection: HistorySection = { heading: 'Pembaruan', bullets: [] }

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed === '---') continue

    if (trimmed.startsWith('# ')) {
      title = trimmed.slice(2).trim()
      continue
    }

    const verMatch = /\*\*Versi\*\*:\s*(.+)/i.exec(trimmed)
    if (verMatch) {
      version = verMatch[1].trim()
      continue
    }

    if (/^\*\*(Tanggal|Author)\*\*:/i.test(trimmed)) {
      continue
    }

    if (trimmed.startsWith('## ') || trimmed.startsWith('### ')) {
      if (currentSection.bullets.length > 0) {
        sections.push(currentSection)
      }
      currentSection = {
        heading: trimmed.replace(/^#{2,3}\s+/, '').trim(),
        bullets: [],
      }
      continue
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || /^\d+\.\s+/.test(trimmed)) {
      const cleanBullet = trimmed.replace(/^([-*]|\d+\.)\s+/, '').trim()
      currentSection.bullets.push(cleanBullet)
    } else {
      currentSection.bullets.push(trimmed)
    }
  }

  if (currentSection.bullets.length > 0) {
    sections.push(currentSection)
  }

  return {
    date,
    filename,
    title,
    version,
    sections,
    rawMarkdown: raw,
  }
}

export function loadLocalUpdateHistories(): RazHistoryEntry[] {
  const docsDir = path.resolve(process.cwd(), '..', 'docs')
  if (!fs.existsSync(docsDir)) return []

  const files = fs
    .readdirSync(docsDir)
    .filter(f => /^RAZUpdateHistory_\d{4}-\d{2}-\d{2}\.md$/i.test(f))
    .sort((a, b) => b.localeCompare(a))

  return files.map(filename => {
    const raw = fs.readFileSync(path.join(docsDir, filename), 'utf-8')
    return parseHistoryMarkdown(filename, raw)
  })
}
