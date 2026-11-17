"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { useState, useTransition } from "react"

interface InvoiceAdvancedFiltersProps {
  currentRoomType: string
  currentBreakfast: string
  currentDateFrom: string
  currentDateTo: string
  currentDateType: string
  totalCount: number
  filteredCount: number
}

const ROOM_OPTIONS = [
  { value: "all", label: "Toutes les chambres", icon: "🛏️" },
  { value: "quad", label: "Quadruple", icon: "👥👥", color: "indigo" },
  { value: "triple", label: "Triple", icon: "👥👤", color: "amber" },
  { value: "double", label: "Double", icon: "👥", color: "emerald" },
  { value: "single", label: "Single", icon: "👤", color: "blue" },
]

export function InvoiceAdvancedFilters({
  currentRoomType,
  currentBreakfast,
  currentDateFrom,
  currentDateTo,
  currentDateType,
  totalCount,
  filteredCount,
}: InvoiceAdvancedFiltersProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()

  // Local state for dates to allow smooth typing/picking
  const [dateFrom, setDateFrom] = useState(currentDateFrom || "")
  const [dateTo, setDateTo] = useState(currentDateTo || "")
  const [dateType, setDateType] = useState(currentDateType || "stay")

  const updateFilters = (newParams: Record<string, string | null | undefined>) => {
    const params = new URLSearchParams(searchParams.toString())

    for (const [key, value] of Object.entries(newParams)) {
      if (value === null || value === undefined || value === "" || value === "all") {
        params.delete(key)
      } else {
        params.set(key, value)
      }
    }

    params.delete("page") // Reset to page 1 on filter change

    startTransition(() => {
      const q = params.toString()
      router.push(q ? `/dashboard?${q}` : "/dashboard")
    })
  }

  const handleRoomSelect = (roomValue: string) => {
    updateFilters({ roomType: roomValue === currentRoomType ? "all" : roomValue })
  }

  const handleBreakfastSelect = (breakfastValue: string) => {
    updateFilters({ breakfast: breakfastValue === currentBreakfast ? "all" : breakfastValue })
  }

  const handleApplyDates = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    updateFilters({
      dateFrom: dateFrom || null,
      dateTo: dateTo || null,
      dateType: dateType || "stay",
    })
  }

  const handleResetDates = () => {
    setDateFrom("")
    setDateTo("")
    updateFilters({
      dateFrom: null,
      dateTo: null,
      dateType: null,
    })
  }

  const handleResetAll = () => {
    setDateFrom("")
    setDateTo("")
    updateFilters({
      roomType: null,
      breakfast: null,
      dateFrom: null,
      dateTo: null,
      dateType: null,
    })
  }

  const hasActiveFilters =
    (currentRoomType && currentRoomType !== "all") ||
    (currentBreakfast && currentBreakfast !== "all") ||
    Boolean(currentDateFrom) ||
    Boolean(currentDateTo)

  return (
    <div className="bg-slate-50/70 border-b border-slate-100 p-4 sm:p-5 transition-all">
      <div className="space-y-4">
        {/* Ligne 1 : Filtre Type de Chambre & Petit-déjeuner */}
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          {/* Bloc Chambres */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Type de Chambre :
              </span>
              {currentRoomType !== "all" && (
                <span className="text-[11px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                  Filtre actif
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {ROOM_OPTIONS.map((opt) => {
                const isActive = currentRoomType === opt.value || (!currentRoomType && opt.value === "all")
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleRoomSelect(opt.value)}
                    disabled={isPending}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer ${
                      isActive
                        ? "bg-slate-900 text-white shadow-slate-900/10 ring-2 ring-slate-900/20"
                        : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <span>{opt.icon}</span>
                    <span>{opt.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Bloc Petit-déjeuner */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Formule Petit-Déjeuner :
              </span>
              {currentBreakfast !== "all" && (
                <span className="text-[11px] font-semibold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                  Filtre actif
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => handleBreakfastSelect("all")}
                disabled={isPending}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer ${
                  currentBreakfast === "all" || !currentBreakfast
                    ? "bg-slate-900 text-white shadow-slate-900/10 ring-2 ring-slate-900/20"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                Tous
              </button>
              <button
                type="button"
                onClick={() => handleBreakfastSelect("included")}
                disabled={isPending}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer ${
                  currentBreakfast === "included"
                    ? "bg-amber-500 text-white shadow-amber-500/20 ring-2 ring-amber-500/30"
                    : "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
                }`}
              >
                <span>☕</span>
                <span>Petit-déjeuner inclus</span>
              </button>
              <button
                type="button"
                onClick={() => handleBreakfastSelect("none")}
                disabled={isPending}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer ${
                  currentBreakfast === "none"
                    ? "bg-slate-700 text-white shadow-slate-700/20"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                }`}
              >
                Sans petit-déjeuner
              </button>
            </div>
          </div>
        </div>

        {/* Ligne 2 : Plage de Dates & Recherche temporelle */}
        <div className="pt-3 border-t border-slate-200/60 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form
            onSubmit={handleApplyDates}
            className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs"
          >
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-600">Rechercher par :</span>
              <select
                value={dateType}
                onChange={(e) => {
                  setDateType(e.target.value)
                  if (dateFrom || dateTo) {
                    updateFilters({
                      dateType: e.target.value,
                      dateFrom: dateFrom || null,
                      dateTo: dateTo || null,
                    })
                  }
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 shadow-sm focus:border-blue-500 focus:outline-none"
              >
                <option value="stay">Dates du séjour</option>
                <option value="invoice">Date de facture</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-medium">Du</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 shadow-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-medium">au</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 shadow-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-blue-600 px-3 py-1 font-bold text-white shadow-sm hover:bg-blue-700 transition cursor-pointer"
            >
              Filtrer les dates
            </button>

            {(currentDateFrom || currentDateTo || dateFrom || dateTo) && (
              <button
                type="button"
                onClick={handleResetDates}
                disabled={isPending}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                ✕ Effacer dates
              </button>
            )}
          </form>

          {/* Compteur & Réinitialisation globale */}
          <div className="flex items-center justify-between sm:justify-end gap-3 text-xs">
            <div className="text-slate-600 font-medium">
              <span className="font-bold text-slate-900">{filteredCount}</span> facture{filteredCount > 1 ? "s" : ""}{" "}
              trouvée{filteredCount > 1 ? "s" : ""}
              {hasActiveFilters && (
                <span className="text-slate-400 ml-1">
                  (sur {totalCount})
                </span>
              )}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetAll}
                disabled={isPending}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 px-2.5 py-1 font-bold hover:bg-rose-100 transition cursor-pointer"
              >
                <span>↺</span>
                <span>Réinitialiser les filtres</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
