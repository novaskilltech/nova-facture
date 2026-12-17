"use client"

import { useState } from "react"
import type { WhatsAppExtractedData } from "@/lib/whatsappParser"

interface WhatsAppAssistantCardProps {
  onApply: (data: WhatsAppExtractedData) => Promise<void> | void
}

export function WhatsAppAssistantCard({ onApply }: WhatsAppAssistantCardProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [rawText, setRawText] = useState("")
  const [loading, setLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState("")
  const [extracted, setExtracted] = useState<WhatsAppExtractedData | null>(null)
  const [appliedSuccess, setAppliedSuccess] = useState(false)

  const handleAnalyze = async () => {
    if (!rawText.trim()) return
    setLoading(true)
    setError("")
    setAppliedSuccess(false)

    try {
      const res = await fetch("/api/ai/parse-whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: rawText }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || "Erreur lors de l'analyse")
      }
      const data: WhatsAppExtractedData = await res.json()
      setExtracted(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur lors de l'analyse")
    } finally {
      setLoading(false)
    }
  }

  const handleApply = async () => {
    if (!extracted) return
    setApplying(true)
    setError("")
    try {
      await onApply(extracted)
      setAppliedSuccess(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur lors du remplissage")
    } finally {
      setApplying(false)
    }
  }

  const updateClientField = (
    field: keyof WhatsAppExtractedData["client"],
    value: string
  ) => {
    if (!extracted) return
    setExtracted({
      ...extracted,
      client: {
        ...extracted.client,
        [field]: value,
      },
    })
  }

  return (
    <div className="mb-6 rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/50 shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white text-sm shadow-sm">
            ✨
          </span>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Assistant IA — Remplissage depuis WhatsApp
            </h3>
            <p className="text-xs text-slate-500">
              Collez le message du client (email, adresse, code postal, ville, voyageurs...) pour pré-remplir la facture.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 shadow-sm hover:bg-indigo-50 transition cursor-pointer"
        >
          {isOpen ? "Masquer l'assistant" : "Coller un message WhatsApp"}
        </button>
      </div>

      {isOpen && (
        <div className="border-t border-indigo-100 bg-white/80 p-4 sm:p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
              Message WhatsApp reçu du client
            </label>
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`Collez ici le texte WhatsApp du client...\nEx: Bonjour, je m'appelle Karim Mansouri\nkarim.mansouri@gmail.com\n06 12 34 56 78\n24 Avenue Jean Jaurès, 69007 Lyon\nChambre double avec petit déjeuner au départ de Lyon`}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={loading || !rawText.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 transition cursor-pointer"
            >
              <span>{loading ? "⏳" : "✨"}</span>
              <span>{loading ? "Analyse en cours..." : "Analyser le message"}</span>
            </button>

            {rawText && (
              <button
                type="button"
                onClick={() => {
                  setRawText("")
                  setExtracted(null)
                  setError("")
                  setAppliedSuccess(false)
                }}
                className="text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                Effacer
              </button>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {extracted && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Informations détectées (modifiables avant application) :
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold border ${
                    extracted.source === "ai"
                      ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                  }`}
                >
                  {extracted.source === "ai" ? "✨ Analyse IA" : "⚡ Extraction intelligente"}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">Prénom</label>
                  <input
                    type="text"
                    value={extracted.client.firstName}
                    onChange={(e) => updateClientField("firstName", e.target.value)}
                    placeholder="Prénom"
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">Nom</label>
                  <input
                    type="text"
                    value={extracted.client.lastName}
                    onChange={(e) => updateClientField("lastName", e.target.value)}
                    placeholder="NOM"
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">Email</label>
                  <input
                    type="email"
                    value={extracted.client.email}
                    onChange={(e) => updateClientField("email", e.target.value)}
                    placeholder="email@exemple.com"
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">Téléphone</label>
                  <input
                    type="text"
                    value={extracted.client.phone}
                    onChange={(e) => updateClientField("phone", e.target.value)}
                    placeholder="06..."
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">Adresse domicile</label>
                  <input
                    type="text"
                    value={extracted.client.address}
                    onChange={(e) => updateClientField("address", e.target.value)}
                    placeholder="Numéro et rue"
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">Code postal</label>
                  <input
                    type="text"
                    value={extracted.client.postalCode}
                    onChange={(e) => updateClientField("postalCode", e.target.value)}
                    placeholder="75001"
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">Ville</label>
                  <input
                    type="text"
                    value={extracted.client.city}
                    onChange={(e) => updateClientField("city", e.target.value)}
                    placeholder="Ville"
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">Pays</label>
                  <input
                    type="text"
                    value={extracted.client.country}
                    onChange={(e) => updateClientField("country", e.target.value)}
                    placeholder="France"
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              {(extracted.invoice.roomType ||
                extracted.invoice.departureAirport ||
                extracted.invoice.includeBreakfast !== undefined ||
                extracted.invoice.travelers.length > 0) && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 text-xs">
                  <span className="font-semibold text-slate-600">Options séjour détectées :</span>
                  {extracted.invoice.roomType && (
                    <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 font-semibold text-indigo-700">
                      Chambre {extracted.invoice.roomType}
                    </span>
                  )}
                  {extracted.invoice.departureAirport && (
                    <span className="rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 font-semibold text-blue-700">
                      Départ {extracted.invoice.departureAirport}
                    </span>
                  )}
                  {extracted.invoice.includeBreakfast !== undefined && (
                    <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 font-semibold text-amber-800">
                      {extracted.invoice.includeBreakfast ? "☕ Petit-déj inclus" : "Sans petit-déj"}
                    </span>
                  )}
                  {extracted.invoice.travelers.length > 0 && (
                    <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-semibold text-emerald-700">
                      {extracted.invoice.travelers.length} voyageur(s)
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleApply}
                  disabled={applying}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition cursor-pointer"
                >
                  <span>{applying ? "⏳" : "✅"}</span>
                  <span>
                    {applying
                      ? "Remplissage en cours..."
                      : "Remplir le payeur et la facture automatiquement"}
                  </span>
                </button>

                {appliedSuccess && (
                  <span className="text-xs font-bold text-emerald-700">
                    ✓ Facture et payeur pré-remplis !
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
