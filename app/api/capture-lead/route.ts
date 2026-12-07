import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { z } from 'zod'
import { sendLeadToCrm, enrichCrmLead } from '@/lib/crm'

const resend = new Resend(process.env.RESEND_API_KEY)

const schema = z.object({
  nome: z.string().min(2).max(100).trim(),
  whatsapp: z.string().min(10).max(20),
  ddd: z.string().length(2),
  email: z.string().email().optional(),
  instagram: z.string().max(50).optional(),
  instagram_followers: z.number().int().min(0).optional(),
  instagram_verified: z.boolean().optional(),
  utm_source: z.string().max(100).optional(),
  utm_medium: z.string().max(100).optional(),
  utm_campaign: z.string().max(100).optional(),
  utm_content: z.string().max(200).optional(),
  utm_term: z.string().max(200).optional(),
  fbclid: z.string().max(500).optional(),
  gclid: z.string().max(500).optional(),
  landing_page: z.string().max(500).optional(),
  referrer: z.string().max(500).optional(),
})

// PATCH = enriquecimento do lead já criado: Instagram (opcional) e/ou qualificação (opcional)
const patchSchema = z.object({
  whatsapp: z.string().min(10).max(20),
  nome: z.string().max(100).optional(),
  instagram: z.string().max(50).optional(),
  instagram_followers: z.number().int().min(0).optional(),
  instagram_verified: z.boolean().optional(),
  faturamento_answer: z.string().optional(),
  dor_answer: z.string().optional(),
  momento_answer: z.string().optional(),
  qualification_score: z.number().int().min(0).max(100).optional(),
  qualification_tier: z.enum(['FRIO', 'MORNO', 'QUENTE', 'PRONTO']).optional(),
  recommended_plan: z.string().max(10).optional(),
})

const TIER_COLOR: Record<string, string> = {
  PRONTO: '#10B981',
  QUENTE: '#3B82F6',
  MORNO:  '#F59E0B',
  FRIO:   '#6B7280',
}

const TIER_LABEL: Record<string, string> = {
  PRONTO: '🟢 Pronto',
  QUENTE: '🔵 Quente',
  MORNO:  '🟡 Morno',
  FRIO:   '⚪ Frio',
}

function buildEmailHtml(data: z.infer<typeof schema>, crmError?: string): string {
  const now = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
  const whatsappLink = `https://wa.me/55${data.whatsapp.replace(/\D/g, '')}`

  const rows = [
    ['Nome', data.nome],
    ['WhatsApp', `<a href="${whatsappLink}" style="color:#1A6BFF">${data.whatsapp}</a>`],
    data.email ? ['E-mail', data.email] : null,
    ['DDD', data.ddd],
    data.instagram ? ['Instagram', `@${data.instagram}`] : null,
    data.instagram_followers != null ? ['Seguidores', data.instagram_followers.toLocaleString('pt-BR')] : null,
    data.instagram_verified ? ['Verificado', '✅ Sim'] : null,
    data.utm_source ? ['Origem', data.utm_source] : null,
    data.utm_medium ? ['Mídia', data.utm_medium] : null,
    data.utm_campaign ? ['Campanha', data.utm_campaign] : null,
    ['Recebido em', now],
  ]
    .filter((x): x is [string, string] => x !== null)
    .map(
      ([label, value]) => `
      <tr>
        <td style="padding:10px 16px;color:#9ca3af;font-size:13px;white-space:nowrap;border-bottom:1px solid #1f2937">${label}</td>
        <td style="padding:10px 16px;color:#f3f4f6;font-size:13px;border-bottom:1px solid #1f2937">${value}</td>
      </tr>`
    )
    .join('')

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0f172a;padding:40px 16px">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">

        <!-- Header -->
        <tr><td style="background:linear-gradient(135deg,#FF6B00,#1A6BFF);border-radius:12px 12px 0 0;padding:3px 0"></td></tr>
        <tr><td style="background:#111827;border-radius:0;padding:28px 32px 20px">
          <p style="margin:0 0 4px;font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:2px;font-weight:700">LOAD+</p>
          <h1 style="margin:0;font-size:22px;font-weight:800;color:#f9fafb">Novo lead recebido 🚀</h1>
          ${crmError ? `<p style="margin:12px 0 0;padding:10px 12px;border-radius:8px;background:#7f1d1d;color:#fecaca;font-size:13px">⚠️ Não entrou no SuperCRM (${crmError}). Cadastre manualmente.</p>` : ''}
        </td></tr>

        <!-- Tabela de dados -->
        <tr><td style="background:#111827;padding:0 32px 24px">
          <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #1f2937;border-radius:10px;overflow:hidden">
            ${rows}
          </table>
        </td></tr>

        <!-- CTA WhatsApp -->
        <tr><td style="background:#111827;padding:0 32px 32px;border-radius:0 0 12px 12px">
          <a href="${whatsappLink}" style="display:block;text-align:center;background:#16a34a;color:#fff;font-weight:700;font-size:14px;padding:14px;border-radius:10px;text-decoration:none">
            💬 Abrir conversa no WhatsApp
          </a>
        </td></tr>

        <!-- Footer -->
        <tr><td style="padding:20px 0 0;text-align:center">
          <p style="margin:0;color:#374151;font-size:11px">LOAD+ · Notificação automática de lead</p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`
}

export async function POST(req: NextRequest) {
  let data: z.infer<typeof schema>
  try {
    data = schema.parse(await req.json())
  } catch {
    return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 })
  }

  const whatsapp = data.whatsapp.replace(/\D/g, '')
  const crm = await sendLeadToCrm({ ...data, whatsapp })
  if (!crm.ok) console.error('[capture-lead] CRM falhou:', crm.error)

  // Quem avisa lead novo é o CRM. E-mail aqui é só rede de segurança quando o CRM falha.
  if (crm.ok) return NextResponse.json({ success: true, crm: true })
  const notifyEmail = process.env.NOTIFY_EMAIL
  if (notifyEmail && process.env.RESEND_API_KEY) {
    await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL ?? 'onboarding@resend.dev',
      to: notifyEmail,
      subject: `⚠️ Novo lead: ${data.nome} (${data.ddd}) — LOAD+ [fora do CRM]`,
      html: buildEmailHtml(data, crm.error),
    }).catch((e) => console.error('[capture-lead] e-mail falhou:', e))
  } else {
    return NextResponse.json({ error: 'Erro ao salvar lead.' }, { status: 502 })
  }

  return NextResponse.json({ success: true, crm: false })
}

// Enriquecimento: Instagram confirmado e/ou qualificação respondida (form da Escada)
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json()
    const data = patchSchema.parse(body)

    const whatsappClean = data.whatsapp.replace(/\D/g, '')
    const tier = data.qualification_tier
    const tierColor = tier ? TIER_COLOR[tier] : ''
    const tierLabel = tier ? TIER_LABEL[tier] : ''

    const crm = await enrichCrmLead({
      whatsapp: whatsappClean,
      instagram: data.instagram
        ? { username: data.instagram, followers: data.instagram_followers, verified: data.instagram_verified }
        : undefined,
      qualification: tier && data.qualification_score != null
        ? {
            score: data.qualification_score, tier, plan: data.recommended_plan,
            answers: { faturamento: data.faturamento_answer ?? '', dor: data.dor_answer ?? '', momento: data.momento_answer ?? '' },
          }
        : undefined,
    })
    if (!crm.ok) console.warn('[capture-lead] enriquecimento no CRM não aplicado:', crm.error)

    // Qualificação gravada no CRM = sem e-mail. E-mail só se o CRM não recebeu (reserva).
    if (!tier || crm.ok) return NextResponse.json({ success: true, crm: crm.ok })
    const lead = {
      nome: data.nome || 'Lead da LP',
      whatsapp: whatsappClean,
      ddd: whatsappClean.slice(0, 2),
      instagram: data.instagram,
      instagram_followers: data.instagram_followers,
    }

    const notifyEmail = process.env.NOTIFY_EMAIL
    const resendApiKey = process.env.RESEND_API_KEY
    if (notifyEmail && resendApiKey) {
      const whatsappLink = `https://wa.me/55${whatsappClean}`
      const faturamentoLabel: Record<string, string> = {
        'ate10k': 'Até R$30k', '10k-50k': 'R$30k – R$60k',
        '50k-150k': 'R$60k – R$120k', 'acima150k': 'Acima de R$120k',
      }
      const dorLabel: Record<string, string> = {
        'generica': 'Não tenho previsibilidade de vendas',
        'moderada': 'Não invisto em marketing e captação no momento',
        'forte': 'Invisto em captação/tráfego, mas não fecho',
        'critica': 'Nunca investi antes nisso',
      }
      const momentoLabel: Record<string, string> = {
        'inicial': 'Estou começando',
        'crescimento': 'Já vendo, mas sem processo',
        'estrutura': 'Tenho vendas/tráfego, quero organizar',
        'escala': 'Quero escalar com previsibilidade',
      }

      await resend.emails.send({
        from: process.env.RESEND_FROM_EMAIL ?? 'onboarding@resend.dev',
        to: notifyEmail,
        subject: `🎯 ${lead.nome} se qualificou — ${tierLabel} — LOAD+`,
        html: `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0f172a;padding:40px 16px">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">

        <tr><td style="background:linear-gradient(135deg,#FF6B00,#1A6BFF);border-radius:12px 12px 0 0;padding:3px 0"></td></tr>
        <tr><td style="background:#111827;padding:28px 32px 16px">
          <p style="margin:0 0 4px;font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:2px;font-weight:700">LOAD+ · Lead Qualificado</p>
          <h1 style="margin:0;font-size:22px;font-weight:800;color:#f9fafb">${lead.nome} 🎯</h1>
        </td></tr>

        <!-- Badge tier -->
        <tr><td style="background:#111827;padding:0 32px 20px">
          <span style="display:inline-block;background:${tierColor}22;border:1px solid ${tierColor}66;color:${tierColor};font-size:13px;font-weight:700;padding:5px 16px;border-radius:999px">
            ${tierLabel} · ${data.qualification_score} pontos
          </span>
        </td></tr>

        <!-- Dados do lead -->
        <tr><td style="background:#111827;padding:0 32px 16px">
          <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #1f2937;border-radius:10px;overflow:hidden">
            <tr>
              <td style="padding:10px 16px;color:#9ca3af;font-size:13px;border-bottom:1px solid #1f2937">WhatsApp</td>
              <td style="padding:10px 16px;color:#f3f4f6;font-size:13px;border-bottom:1px solid #1f2937">
                <a href="${whatsappLink}" style="color:#1A6BFF">${lead.whatsapp}</a>
              </td>
            </tr>
            <tr>
              <td style="padding:10px 16px;color:#9ca3af;font-size:13px;border-bottom:1px solid #1f2937">DDD</td>
              <td style="padding:10px 16px;color:#f3f4f6;font-size:13px;border-bottom:1px solid #1f2937">${lead.ddd}</td>
            </tr>
            ${lead.instagram ? `<tr>
              <td style="padding:10px 16px;color:#9ca3af;font-size:13px;border-bottom:1px solid #1f2937">Instagram</td>
              <td style="padding:10px 16px;color:#f3f4f6;font-size:13px;border-bottom:1px solid #1f2937">@${lead.instagram}${lead.instagram_followers ? ` · ${lead.instagram_followers.toLocaleString('pt-BR')} seguidores` : ''}</td>
            </tr>` : ''}
          </table>
        </td></tr>

        <!-- Qualificação -->
        <tr><td style="background:#111827;padding:0 32px 24px">
          <p style="margin:0 0 10px;font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:1.5px;font-weight:700">Respostas do diagnóstico</p>
          <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #1f2937;border-radius:10px;overflow:hidden">
            <tr>
              <td style="padding:10px 16px;color:#9ca3af;font-size:13px;border-bottom:1px solid #1f2937;white-space:nowrap">Faturamento</td>
              <td style="padding:10px 16px;color:#f3f4f6;font-size:13px;border-bottom:1px solid #1f2937">${faturamentoLabel[data.faturamento_answer ?? ''] ?? data.faturamento_answer ?? '—'}</td>
            </tr>
            <tr>
              <td style="padding:10px 16px;color:#9ca3af;font-size:13px;border-bottom:1px solid #1f2937;white-space:nowrap">Desafio</td>
              <td style="padding:10px 16px;color:#f3f4f6;font-size:13px;border-bottom:1px solid #1f2937">${dorLabel[data.dor_answer ?? ''] ?? data.dor_answer ?? '—'}</td>
            </tr>
            <tr>
              <td style="padding:10px 16px;color:#9ca3af;font-size:13px;white-space:nowrap">Momento</td>
              <td style="padding:10px 16px;color:#f3f4f6;font-size:13px">${momentoLabel[data.momento_answer ?? ''] ?? data.momento_answer ?? '—'}</td>
            </tr>
          </table>
        </td></tr>

        <!-- CTA WhatsApp -->
        <tr><td style="background:#111827;padding:0 32px 32px;border-radius:0 0 12px 12px">
          <a href="${whatsappLink}" style="display:block;text-align:center;background:#16a34a;color:#fff;font-weight:700;font-size:14px;padding:14px;border-radius:10px;text-decoration:none">
            💬 Abrir conversa no WhatsApp
          </a>
        </td></tr>

        <tr><td style="padding:20px 0 0;text-align:center">
          <p style="margin:0;color:#374151;font-size:11px">LOAD+ · Notificação automática de qualificação</p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`,
      }).catch(() => {})
    }

    return NextResponse.json({ success: true, crm: crm.ok })
  } catch {
    return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 })
  }
}
