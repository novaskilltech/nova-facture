import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { parseWhatsAppTextLocally, WhatsAppExtractedData } from "@/lib/whatsappParser"

const WHATSAPP_PROMPT = `Tu es un assistant IA spécialisé dans la facturation de séjours Omra.
Analyse le message WhatsApp reçu d'un client ci-dessous et extrais toutes les informations disponibles au format JSON strict (sans markdown, sans texte autour) :
{
  "client": {
    "firstName": "Prénom du payeur (ou chaîne vide)",
    "lastName": "NOM DE FAMILLE EN MAJUSCULES du payeur (ou chaîne vide)",
    "email": "email@exemple.com (ou chaîne vide)",
    "phone": "numéro de téléphone (ou chaîne vide)",
    "address": "numéro et rue du domicile (ou chaîne vide)",
    "postalCode": "code postal (ou chaîne vide)",
    "city": "Ville (ou chaîne vide)",
    "country": "Pays (France par défaut si code postal français)"
  },
  "invoice": {
    "roomType": "single | double | triple | quad | quintuple (ou null si non mentionné)",
    "includeBreakfast": true | false | null,
    "departureAirport": "Paris | Marseille | Lyon | Nice | Toulouse | Bordeaux | Bruxelles | Genève | Tanger | Marrakech | Casablanca | Tétouan (ou autre ville si précisée, sinon null)",
    "periodStart": "YYYY-MM-DD (ou null)",
    "periodEnd": "YYYY-MM-DD (ou null)",
    "quantity": nombre entier de voyageurs si mentionné ou null,
    "travelers": [
      {
        "firstName": "Prénom",
        "lastName": "NOM",
        "fullName": "Prénom NOM",
        "passportNumber": "N° passeport si présent ou chaîne vide"
      }
    ],
    "notes": "éventuelles remarques importantes ou chaîne vide"
  }
}

Message WhatsApp du client :
`

function extractJson(raw: string): any | null {
  try {
    const cleaned = raw.replace(/```json\s*/gi, "").replace(/```/g, "").trim()
    const match = cleaned.match(/\{[\s\S]*\}/)
    if (!match) return null
    return JSON.parse(match[0])
  } catch {
    return null
  }
}

function normalizeAiResult(parsed: any): WhatsAppExtractedData {
  const c = parsed?.client || {}
  const inv = parsed?.invoice || {}
  const travelers = Array.isArray(inv.travelers)
    ? inv.travelers.map((t: any) => ({
        firstName: String(t.firstName || "").trim(),
        lastName: String(t.lastName || "").trim().toUpperCase(),
        fullName:
          String(t.fullName || "").trim() ||
          [t.firstName, t.lastName].filter(Boolean).join(" ").trim(),
        passportNumber: String(t.passportNumber || "").trim().toUpperCase(),
      }))
    : []

  return {
    client: {
      firstName: String(c.firstName || "").trim(),
      lastName: String(c.lastName || "").trim().toUpperCase(),
      email: String(c.email || "").trim().toLowerCase(),
      phone: String(c.phone || "").trim(),
      address: String(c.address || "").trim(),
      postalCode: String(c.postalCode || "").trim(),
      city: String(c.city || "").trim(),
      country: String(c.country || "France").trim() || "France",
    },
    invoice: {
      roomType: inv.roomType || undefined,
      includeBreakfast: typeof inv.includeBreakfast === "boolean" ? inv.includeBreakfast : undefined,
      departureAirport: inv.departureAirport || undefined,
      periodStart: inv.periodStart || undefined,
      periodEnd: inv.periodEnd || undefined,
      quantity: typeof inv.quantity === "number" ? inv.quantity : undefined,
      travelers,
      notes: String(inv.notes || "").trim() || undefined,
    },
    source: "ai",
  }
}

export async function POST(request: Request) {
  const userId = await getSession()
  if (!userId) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 })
  }

  try {
    const { text } = await request.json()
    if (!text || typeof text !== "string" || !text.trim()) {
      return NextResponse.json({ error: "Texte manquant" }, { status: 400 })
    }

    const geminiKey = process.env.GEMINI_API_KEY
    const openrouterKey = process.env.OPENROUTER_API_KEY
    const openaiKey = process.env.OPENAI_API_KEY

    if (geminiKey) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: WHATSAPP_PROMPT + text }] }],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: "application/json",
              },
            }),
          }
        )
        if (res.ok) {
          const json = await res.json()
          const content = json?.candidates?.[0]?.content?.parts?.[0]?.text || ""
          const parsed = extractJson(content)
          if (parsed) {
            return NextResponse.json(normalizeAiResult(parsed))
          }
        }
      } catch (e) {
        console.warn("Gemini WhatsApp parse fallback:", e)
      }
    }

    if (openrouterKey) {
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${openrouterKey}`,
          },
          body: JSON.stringify({
            model: "google/gemini-3.8-flash",
            temperature: 0.1,
            messages: [{ role: "user", content: WHATSAPP_PROMPT + text }],
          }),
        })
        if (res.ok) {
          const json = await res.json()
          const content = json?.choices?.[0]?.message?.content || ""
          const parsed = extractJson(content)
          if (parsed) {
            return NextResponse.json(normalizeAiResult(parsed))
          }
        }
      } catch (e) {
        console.warn("OpenRouter WhatsApp parse fallback:", e)
      }
    }

    if (openaiKey) {
      try {
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${openaiKey}`,
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            temperature: 0.1,
            messages: [{ role: "user", content: WHATSAPP_PROMPT + text }],
          }),
        })
        if (res.ok) {
          const json = await res.json()
          const content = json?.choices?.[0]?.message?.content || ""
          const parsed = extractJson(content)
          if (parsed) {
            return NextResponse.json(normalizeAiResult(parsed))
          }
        }
      } catch (e) {
        console.warn("OpenAI WhatsApp parse fallback:", e)
      }
    }

    // Fallback local intelligent (zéro clé requise)
    const localResult = parseWhatsAppTextLocally(text)
    return NextResponse.json(localResult)
  } catch (error) {
    console.error("Parse WhatsApp error:", error)
    return NextResponse.json({ error: "Erreur lors de l'analyse du message" }, { status: 500 })
  }
}
