// Memória do lead no navegador (localStorage), válida por 7 dias.
// Guarda nome + resultado da personalização (perfil IG, copy da IA, qualificação)
// para quem volta dentro do prazo ver a página personalizada SEM novas chamadas
// às APIs pagas (Apify / Anthropic). Depois de 7 dias tudo é apagado e o popup volta.

const KEY = 'loadmais_lead'
const TTL_MS = 7 * 24 * 60 * 60 * 1000
// Chaves antigas (antes do cache com validade) — removidas na expiração
const LEGACY_KEYS = ['loadmais_nome', 'loadmais_whatsapp']

export type LeadCache = {
  savedAt: number
  nome: string
  instagramProfile?: unknown
  generatedCopy?: string | null
  recommendedPlan?: string | null
  qualification?: unknown
}

function clearAll() {
  localStorage.removeItem(KEY)
  LEGACY_KEYS.forEach((k) => localStorage.removeItem(k))
}

/** Lê o cache; se expirou, estiver corrompido ou for do formato antigo, apaga e retorna null. */
export function loadLeadCache(): LeadCache | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) {
      // Nome salvo pela versão antiga, sem data: força o popup de novo
      if (localStorage.getItem('loadmais_nome')) clearAll()
      return null
    }
    const data = JSON.parse(raw) as LeadCache
    if (!data?.nome || !data.savedAt || Date.now() - data.savedAt > TTL_MS) {
      clearAll()
      return null
    }
    return data
  } catch {
    clearAll()
    return null
  }
}

/** Salva/atualiza o cache. `resetClock` = true só quando é um lead novo (reinicia os 7 dias). */
export function saveLeadCache(patch: Omit<LeadCache, 'savedAt'>, resetClock = false) {
  if (typeof window === 'undefined') return
  try {
    const prev = resetClock ? null : loadLeadCache()
    const next: LeadCache = { ...prev, ...patch, savedAt: prev?.savedAt ?? Date.now() }
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // localStorage cheio ou bloqueado (modo privado antigo) — segue sem cache
  }
}
