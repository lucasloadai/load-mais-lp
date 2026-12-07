// Integração LP → SuperCRM da LOAD+ (canal de entrada "LP LOAD+").
// Só roda no servidor (API routes). A chave nunca vai pro navegador.
//
// CRM_RECEIVE_LEAD_URL  https://<ref>.supabase.co/functions/v1/receive-lead
// CRM_LEAD_API_KEY      api_key da configuração de distribuição "LP LOAD+" no CRM
// CRM_ENRICH_URL        (opcional) endpoint que atualiza Instagram/qualificação do lead já criado.
//                       Sem ele, o enriquecimento vai só no e-mail de aviso.

export const CRM_SOURCE = 'LP LOAD+'

type Result = { ok: true; leadId?: string } | { ok: false; error: string }

async function post(url: string, body: Record<string, unknown>): Promise<Result> {
  const key = process.env.CRM_LEAD_API_KEY
  if (!key) return { ok: false, error: 'CRM_LEAD_API_KEY não configurada' }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    })
    const json = (await res.json().catch(() => ({}))) as { success?: boolean; lead_id?: string; error?: string }
    if (!res.ok || json.success === false) return { ok: false, error: json.error || `CRM respondeu ${res.status}` }
    return { ok: true, leadId: json.lead_id }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'falha de rede' }
  }
}

export type CrmLead = {
  nome: string
  whatsapp: string // só dígitos, com DDD
  email?: string
  utm_source?: string
  utm_medium?: string
  utm_campaign?: string
  utm_content?: string
  utm_term?: string
  fbclid?: string
  gclid?: string
  landing_page?: string
  referrer?: string
}

/** Cria o lead no CRM (dedup por telefone, distribuição e negócio no funil ficam por conta do CRM). */
export function sendLeadToCrm(lead: CrmLead): Promise<Result> {
  const url = process.env.CRM_RECEIVE_LEAD_URL
  if (!url) return Promise.resolve({ ok: false, error: 'CRM_RECEIVE_LEAD_URL não configurada' })
  return post(url, {
    name: lead.nome,
    phone: lead.whatsapp,
    email: lead.email,
    source: CRM_SOURCE,
    form_name: CRM_SOURCE,
    fonte: CRM_SOURCE,
    // Sem UTM (orgânico, link direto, bio) → marca a própria LP, pra o CRM nunca mostrar origem vazia
    utm_source: lead.utm_source || 'lp-loadmais',
    utm_medium: lead.utm_medium,
    utm_campaign: lead.utm_campaign,
    utm_content: lead.utm_content,
    utm_term: lead.utm_term,
    fbclid: lead.fbclid,
    gclid: lead.gclid,
    landing_page: lead.landing_page,
    referrer: lead.referrer,
  })
}

export type CrmEnrichment = {
  whatsapp: string
  instagram?: { username: string; followers?: number; verified?: boolean }
  qualification?: {
    score: number
    tier: 'FRIO' | 'MORNO' | 'QUENTE' | 'PRONTO'
    plan?: string
    answers: { faturamento: string; dor: string; momento: string }
  }
}

/** Atualiza o lead existente com Instagram / qualificação. No-op (ok:false) se o endpoint não existir ainda. */
export function enrichCrmLead(data: CrmEnrichment): Promise<Result> {
  const url = process.env.CRM_ENRICH_URL
  if (!url) return Promise.resolve({ ok: false, error: 'CRM_ENRICH_URL não configurada' })
  return post(url, { source: CRM_SOURCE, phone: data.whatsapp, instagram: data.instagram, qualification: data.qualification })
}
