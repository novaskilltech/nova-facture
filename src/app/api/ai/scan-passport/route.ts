import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"

const PASSPORT_PROMPT = `Analyse cette image de passeport et extrais uniquement les informations suivantes au format JSON strict (sans markdown, sans texte autour) :
{
  "lastName": "NOM DE FAMILLE EN MAJUSCULES",
  "firstName": "Prénom",
  "passportNumber": "NUMERO DE PASSEPORT EN MAJUSCULES",
  "nationality": "Code pays 3 lettres ou pays"
}
Lis attentivement la zone MRZ en bas du passeport (les 2 lignes commençant par P<) ainsi que les champs imprimés pour garantir 100% d'exactitude sur l'orthographe du nom, du prénom et du numéro de passeport. Si un champ est illisible, mets une chaîne vide "".`

function extractJsonObject(raw: string): Record<string, string> | null {
  try {
    const cleaned = raw.replace(/```json\s*/gi, "").replace(/```/g, "").trim()
    const match = cleaned.match(/\{[\s\S]*\}/)
    if (!match) return null
    return JSON.parse(match[0])
  } catch {
    return null
  }
}

export async function POST(request: Request) {
  const userId = await getSession()
  if (!userId) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 })
  }

  try {
    const { imageBase64, mimeType = "image/jpeg" } = await request.json()
    if (!imageBase64 || typeof imageBase64 !== "string") {
      return NextResponse.json({ error: "Image manquante" }, { status: 400 })
    }

    // Strip data:image/...;base64, prefix if present
    const base64Data = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64
    const dataUrl = imageBase64.startsWith("data:") ? imageBase64 : `data:${mimeType};base64,${base64Data}`

    const geminiKey = process.env.GEMINI_API_KEY
    const openrouterKey = process.env.OPENROUTER_API_KEY
    const openaiKey = process.env.OPENAI_API_KEY

    if (geminiKey) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: PASSPORT_PROMPT },
                  { inline_data: { mime_type: mimeType, data: base64Data } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: "application/json",
            },
          }),
        }
      )

      if (res.ok) {
        const json = await res.json()
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || ""
        const parsed = extractJsonObject(text)
        if (parsed) {
          return NextResponse.json({
            available: true,
            source: "ai_vision",
            firstName: (parsed.firstName || "").trim(),
            lastName: (parsed.lastName || "").trim().toUpperCase(),
            passportNumber: (parsed.passportNumber || "").trim().toUpperCase(),
            nationality: (parsed.nationality || "").trim(),
          })
        }
      }
    }

    if (openrouterKey) {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openrouterKey}`,
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          temperature: 0.1,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: PASSPORT_PROMPT },
                { type: "image_url", image_url: { url: dataUrl } },
              ],
            },
          ],
        }),
      })

      if (res.ok) {
        const json = await res.json()
        const text = json?.choices?.[0]?.message?.content || ""
        const parsed = extractJsonObject(text)
        if (parsed) {
          return NextResponse.json({
            available: true,
            source: "ai_vision",
            firstName: (parsed.firstName || "").trim(),
            lastName: (parsed.lastName || "").trim().toUpperCase(),
            passportNumber: (parsed.passportNumber || "").trim().toUpperCase(),
            nationality: (parsed.nationality || "").trim(),
          })
        }
      }
    }

    if (openaiKey) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.1,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: PASSPORT_PROMPT },
                { type: "image_url", image_url: { url: dataUrl } },
              ],
            },
          ],
        }),
      })

      if (res.ok) {
        const json = await res.json()
        const text = json?.choices?.[0]?.message?.content || ""
        const parsed = extractJsonObject(text)
        if (parsed) {
          return NextResponse.json({
            available: true,
            source: "ai_vision",
            firstName: (parsed.firstName || "").trim(),
            lastName: (parsed.lastName || "").trim().toUpperCase(),
            passportNumber: (parsed.passportNumber || "").trim().toUpperCase(),
            nationality: (parsed.nationality || "").trim(),
          })
        }
      }
    }

    // Aucune clé API Vision configurée -> le client utilisera l'OCR MRZ local (tesseract.js)
    return NextResponse.json({
      available: false,
      reason: "NO_API_KEY",
    })
  } catch (error) {
    console.error("Scan passport error:", error)
    return NextResponse.json({ error: "Erreur lors de l'analyse du passeport" }, { status: 500 })
  }
}
