import { requireAuth } from "@/lib/auth"
import { prisma } from "@/lib/db"
import Link from "next/link"
import { AppHeader } from "@/components/AppHeader"
import { StatusFilter } from "@/components/StatusFilter"
import { Prisma } from "@prisma/client"
import { EntityFilter } from "@/components/EntityFilter"
import { SearchInput } from "@/components/SearchInput"
import { InvoiceAdvancedFilters } from "@/components/InvoiceAdvancedFilters"
import { parseInvoiceDetails } from "@/lib/invoiceUtils"

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    sortBy?: string
    sortOrder?: string
    status?: string
    entityId?: string
    page?: string
    search?: string
    roomType?: string
    breakfast?: string
    dateFrom?: string
    dateTo?: string
    dateType?: string
  }>
}) {
  await requireAuth()

  const {
    sortBy,
    sortOrder,
    status,
    entityId,
    page: pageParam,
    search,
    roomType,
    breakfast,
    dateFrom,
    dateTo,
    dateType,
  } = await searchParams

  const orderField = sortBy || "createdAt"
  const orderDirection = sortOrder === "asc" ? "asc" : "desc"
  const filterStatus = status || "all"
  const filterEntityId = entityId || "all"
  const filterRoomType = roomType || "all"
  const filterBreakfast = breakfast || "all"
  const filterDateFrom = dateFrom || ""
  const filterDateTo = dateTo || ""
  const filterDateType = dateType || "stay"
  const currentPage = Number(pageParam) || 1
  const searchQuery = search || ""

  const activeEntities = await prisma.entity.findMany({
    where: { isActive: true },
    select: { id: true, commercialName: true },
    orderBy: { commercialName: "asc" },
  })

  let orderByInput: Prisma.InvoiceOrderByWithRelationInput | Prisma.InvoiceOrderByWithRelationInput[] = { createdAt: "desc" }
  if (orderField === "number") {
    orderByInput = { number: orderDirection }
  } else if (orderField === "date") {
    orderByInput = { date: orderDirection }
  } else if (orderField === "totalTTC") {
    orderByInput = { totalTTC: orderDirection }
  } else if (orderField === "status") {
    orderByInput = { status: orderDirection }
  } else if (orderField === "createdAt") {
    orderByInput = { createdAt: orderDirection }
  }

  // Filtrage par recherche
  const whereInput: Prisma.InvoiceWhereInput = {}
  if (searchQuery) {
    whereInput.OR = [
      { number: { contains: searchQuery } },
      { client: { lastName: { contains: searchQuery } } },
      { client: { firstName: { contains: searchQuery } } },
      { client: { email: { contains: searchQuery } } },
      { client: { phone: { contains: searchQuery } } },
      { client: { company: { contains: searchQuery } } }
    ]
  }

  const allInvoices = await prisma.invoice.findMany({
    where: whereInput,
    include: {
      entity: true,
      client: true,
      creditNotes: {
        include: { refunds: true },
      },
    },
    orderBy: orderByInput,
  })

  // Récupération de tous les avoirs pour le périmètre sélectionné
  const creditNoteWhere: Prisma.CreditNoteWhereInput = {}
  if (filterEntityId !== "all") {
    creditNoteWhere.entityId = filterEntityId
  }
  const allCreditNotes = await prisma.creditNote.findMany({
    where: creditNoteWhere,
    include: { refunds: true },
  })

  const entityFilteredInvoices = filterEntityId === "all"
    ? allInvoices
    : allInvoices.filter((i) => i.entityId === filterEntityId)

  const totalCreditNotesAmount = allCreditNotes.reduce((sum, cn) => sum + cn.totalTTC, 0)
  const totalRefundedAmount = allCreditNotes.reduce((sum, cn) => {
    return sum + cn.refunds.reduce((rSum, r) => rSum + r.amount, 0)
  }, 0)
  const remainingToRefundAmount = Math.max(0, totalCreditNotesAmount - totalRefundedAmount)

  const stats = {
    total: entityFilteredInvoices.length,
    draft: entityFilteredInvoices.filter((i) => i.status === "draft").length,
    emitted: entityFilteredInvoices.filter((i) => i.status === "emitted").length,
    paid: entityFilteredInvoices.filter((i) => i.status === "paid").length,
    late: entityFilteredInvoices.filter((i) => i.status === "late").length,
    cancelled: entityFilteredInvoices.filter((i) => i.status === "cancelled").length,
    credited: entityFilteredInvoices.filter((i) => i.status === "credited" || i.status === "partial_credit_note").length,
    totalGrossAmount: entityFilteredInvoices
      .filter((i) => i.status !== "cancelled")
      .reduce((sum, i) => sum + i.totalTTC, 0),
    totalCreditNotes: totalCreditNotesAmount,
    netTurnover: Math.max(
      0,
      entityFilteredInvoices
        .filter((i) => i.status !== "cancelled")
        .reduce((sum, i) => sum + i.totalTTC, 0) - totalCreditNotesAmount
    ),
    paidAmount: entityFilteredInvoices
      .filter((i) => i.status === "paid")
      .reduce((sum, i) => sum + i.totalTTC, 0),
    pendingAmount: entityFilteredInvoices
      .filter((i) => i.status === "emitted" || i.status === "late")
      .reduce((sum, i) => sum + i.totalTTC, 0),
    totalRefunded: totalRefundedAmount,
    remainingToRefund: remainingToRefundAmount,
  }

  // Enrichissement de chaque facture avec les détails analysés (chambre, petit-déj, séjour)
  const enrichedInvoices = entityFilteredInvoices.map((inv) => ({
    ...inv,
    details: parseInvoiceDetails(inv.description, inv.periodStart, inv.periodEnd),
  }))

  // Préparation des bornes de dates pour le filtrage
  let fromDateObj: Date | null = null
  let toDateObj: Date | null = null
  if (filterDateFrom) {
    fromDateObj = new Date(filterDateFrom)
    fromDateObj.setHours(0, 0, 0, 0)
  }
  if (filterDateTo) {
    toDateObj = new Date(filterDateTo)
    toDateObj.setHours(23, 59, 59, 999)
  }

  // Filtrage combiné : Statut + Chambre + Petit-déjeuner + Dates
  const filteredInvoices = enrichedInvoices.filter((inv) => {
    // 1. Filtre Statut
    if (filterStatus !== "all" && inv.status !== filterStatus) {
      return false
    }

    // 2. Filtre Type de Chambre
    if (filterRoomType !== "all") {
      if (inv.details.roomType !== filterRoomType) {
        return false
      }
    }

    // 3. Filtre Formule Petit-Déjeuner
    if (filterBreakfast === "included") {
      if (!inv.details.hasBreakfast) return false
    } else if (filterBreakfast === "none") {
      if (inv.details.hasBreakfast) return false
    }

    // 4. Filtre Plage de Dates
    if (fromDateObj || toDateObj) {
      if (filterDateType === "stay") {
        if (inv.periodStart) {
          const pStart = new Date(inv.periodStart)
          const pEnd = inv.periodEnd ? new Date(inv.periodEnd) : pStart

          if (fromDateObj && toDateObj) {
            if (pStart > toDateObj || pEnd < fromDateObj) return false
          } else if (fromDateObj) {
            if (pEnd < fromDateObj) return false
          } else if (toDateObj) {
            if (pStart > toDateObj) return false
          }
        } else {
          // Repli sur date de facture si la facture n'a pas de dates de séjour enregistrées
          const invDate = new Date(inv.date)
          if (fromDateObj && invDate < fromDateObj) return false
          if (toDateObj && invDate > toDateObj) return false
        }
      } else {
        // Filtrage strict par date de facture
        const invDate = new Date(inv.date)
        if (fromDateObj && invDate < fromDateObj) return false
        if (toDateObj && invDate > toDateObj) return false
      }
    }

    return true
  })

  const limit = 20
  const totalInvoices = filteredInvoices.length
  const totalPages = Math.ceil(totalInvoices / limit) || 1
  const page = Math.min(Math.max(1, currentPage), totalPages)
  const skip = (page - 1) * limit
  const invoices = filteredInvoices.slice(skip, skip + limit)

  const selectedEntity = activeEntities.find((e) => e.id === filterEntityId)

  const buildUrl = (newParams: Record<string, string | number | undefined | null>) => {
    const params = new URLSearchParams()
    if (sortBy) params.set("sortBy", sortBy)
    if (sortOrder) params.set("sortOrder", sortOrder)
    if (status && status !== "all") params.set("status", status)
    if (entityId && entityId !== "all") params.set("entityId", entityId)
    if (searchQuery) params.set("search", searchQuery)
    if (roomType && roomType !== "all") params.set("roomType", roomType)
    if (breakfast && breakfast !== "all") params.set("breakfast", breakfast)
    if (dateFrom) params.set("dateFrom", dateFrom)
    if (dateTo) params.set("dateTo", dateTo)
    if (dateType && dateType !== "stay") params.set("dateType", dateType)
    if (page > 1) params.set("page", String(page))

    for (const [key, value] of Object.entries(newParams)) {
      if (value === undefined || value === null || value === "" || value === "all") {
        params.delete(key)
      } else {
        params.set(key, String(value))
      }
    }
    const queryStr = params.toString()
    return queryStr ? `/dashboard?${queryStr}` : "/dashboard"
  }

  const paidPercentage = stats.totalGrossAmount > 0 
    ? (stats.paidAmount / stats.totalGrossAmount) * 100 
    : 0;

  return (
    <div className="min-h-screen bg-slate-50/50">
      <AppHeader
        links={[
          { href: "/invoices/new", label: "Nouvelle facture" },
          { href: "/credit-notes", label: "Avoirs" },
          { href: "/clients", label: "Payeurs" },
          { href: "/entities", label: "Sociétés" },
        ]}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
        {/* Entête de Bienvenue */}
        <div className="mb-8 flex flex-col gap-4 sm:mb-10 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Espace de Facturation
            </h1>
            <p className="text-sm text-slate-500">
              Bienvenue. Voici le statut de votre facturation d&apos;équipe en temps réel.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:flex sm:items-center">
            <Link
              href="/credit-notes"
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-center text-sm font-semibold text-slate-700 shadow-premium transition-premium hover:bg-slate-50 cursor-pointer sm:py-2"
            >
              Gérer les avoirs
            </Link>
            <a href="/api/export/csv" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-center text-sm font-semibold text-slate-700 shadow-premium transition-premium hover:bg-slate-50 cursor-pointer sm:py-2">
              Exporter (CSV)
            </a>
            <Link href="/invoices/new" className="rounded-xl bg-blue-600 px-4 py-2.5 text-center text-sm font-semibold text-white shadow-premium shadow-blue-500/10 transition-premium hover:bg-blue-700 sm:py-2">
              Nouvelle facture
            </Link>
          </div>
        </div>

        {/* Cartes Métriques Premium */}
        <div className="grid grid-cols-2 gap-3 mb-6 sm:gap-6 sm:mb-8 lg:grid-cols-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-premium transition-premium hover:shadow-card-hover group sm:p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Total Factures</p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-slate-900 sm:text-3xl">{stats.total}</span>
              <span className="text-xs font-medium text-slate-500">émises</span>
            </div>
            <div className="mt-4 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-slate-400 rounded-full" style={{ width: '100%' }}></div>
            </div>
          </div>
          
          <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-premium transition-premium hover:shadow-card-hover group sm:p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Brouillons</p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-amber-500 sm:text-3xl">{stats.draft}</span>
              <span className="text-xs font-medium text-slate-500">en attente</span>
            </div>
            <div className="mt-4 h-1.5 w-full bg-amber-50 rounded-full overflow-hidden">
              <div className="h-full bg-amber-400 rounded-full" style={{ width: stats.total > 0 ? `${(stats.draft/stats.total)*100}%` : '0%' }}></div>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-premium transition-premium hover:shadow-card-hover group sm:p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Émises / En Cours</p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-blue-600 sm:text-3xl">{stats.emitted}</span>
              <span className="text-xs font-medium text-slate-500">à percevoir</span>
            </div>
            <div className="mt-4 h-1.5 w-full bg-blue-50 rounded-full overflow-hidden">
              <div className="h-full bg-blue-500 rounded-full" style={{ width: stats.total > 0 ? `${(stats.emitted/stats.total)*100}%` : '0%' }}></div>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-premium transition-premium hover:shadow-card-hover group sm:p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Payées</p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-emerald-600 sm:text-3xl">{stats.paid}</span>
              <span className="text-xs font-medium text-slate-500">encaissées</span>
            </div>
            <div className="mt-4 h-1.5 w-full bg-emerald-50 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-500 rounded-full" style={{ width: stats.total > 0 ? `${(stats.paid/stats.total)*100}%` : '0%' }}></div>
            </div>
          </div>
        </div>

        {/* Module Récapitulatif Financier Moderne (CA Brut, Avoirs, CA Net, Remboursements) */}
        <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-premium mb-8 sm:p-8 sm:mb-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-slate-900">
                Flux Financier &amp; Trésorerie {selectedEntity ? `— ${selectedEntity.commercialName}` : "Global"}
              </h2>
              <p className="text-sm text-slate-400">
                {selectedEntity
                  ? `Synthèse financière et encaissements pour ${selectedEntity.commercialName}.`
                  : "Synthèse financière prenant en compte le volume facturé, les avoirs déduits et les remboursements."}
              </p>
            </div>
            
            <div className="grid w-full grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-6 lg:w-auto lg:flex lg:flex-wrap lg:items-center lg:gap-8">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">CA Brut Facturé</p>
                <p className="break-words text-xl font-black text-slate-900 sm:text-2xl">
                  {stats.totalGrossAmount.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €
                </p>
              </div>

              <div className="h-10 w-[1px] bg-slate-200 hidden md:block"></div>

              <div className="min-w-0">
                <p className="text-xs font-bold text-rose-500 uppercase tracking-wider mb-1">Avoirs Émis</p>
                <p className="break-words text-xl font-black text-rose-600 sm:text-2xl">
                  -{stats.totalCreditNotes.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €
                </p>
              </div>

              <div className="h-10 w-[1px] bg-slate-200 hidden md:block"></div>

              <div className="min-w-0">
                <p className="text-xs font-bold text-indigo-600 uppercase tracking-wider mb-1">CA Net Rectifié</p>
                <p className="break-words text-xl font-black text-indigo-700 sm:text-2xl">
                  {stats.netTurnover.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €
                </p>
              </div>

              <div className="h-10 w-[1px] bg-slate-200 hidden md:block"></div>

              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-500 uppercase tracking-wider mb-1">Total Encaissé</p>
                <p className="break-words text-xl font-black text-emerald-600 sm:text-2xl">
                  {stats.paidAmount.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €
                </p>
              </div>
            </div>
          </div>

          {/* Deuxième ligne : Trésorerie des remboursements */}
          {stats.totalCreditNotes > 0 && (
            <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-600">Suivi des décaissements / remboursements :</span>
                <span className="text-emerald-600 font-bold bg-emerald-50 px-2 py-0.5 rounded">
                  Remboursé : {stats.totalRefunded.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €
                </span>
                <span className="text-amber-600 font-bold bg-amber-50 px-2 py-0.5 rounded">
                  Reste à décaisser : {stats.remainingToRefund.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €
                </span>
              </div>
              <Link href="/credit-notes" className="font-bold text-blue-600 hover:underline">
                Accéder au journal des avoirs ➔
              </Link>
            </div>
          )}

          <div className="mt-6">
            <div className="flex flex-col gap-1 text-xs font-bold mb-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-emerald-600">Progression des Encaissements : {paidPercentage.toFixed(1)}%</span>
              <span className="text-slate-400">Reste à percevoir : {stats.pendingAmount.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €</span>
            </div>
            <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden flex">
              <div className="h-full bg-emerald-500 transition-all duration-500" style={{ width: `${paidPercentage}%` }}></div>
              <div className="h-full bg-blue-500 transition-all duration-500" style={{ width: stats.totalGrossAmount > 0 ? `${(stats.pendingAmount/stats.totalGrossAmount)*100}%` : '0%' }}></div>
            </div>
          </div>
        </div>

        {/* Tableau des Factures Épuré avec Filtres Avancés */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-premium overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col gap-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between lg:gap-3">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              <h2 className="text-lg font-bold text-slate-900">Dernières Factures</h2>
              <EntityFilter entities={activeEntities} currentEntityId={filterEntityId} />
              <StatusFilter currentStatus={filterStatus} />
            </div>
            <div className="flex flex-wrap items-center gap-3 lg:justify-end">
              <SearchInput defaultValue={searchQuery} />
              <Link href="/invoices/new" className="text-xs font-bold text-blue-600 hover:text-blue-700 transition-premium whitespace-nowrap">
                Créer une facture ➔
              </Link>
            </div>
          </div>

          {/* Module Filtres Avancés : Type de Chambre, Petits-déjeuners, Dates de séjour */}
          <InvoiceAdvancedFilters
            currentRoomType={filterRoomType}
            currentBreakfast={filterBreakfast}
            currentDateFrom={filterDateFrom}
            currentDateTo={filterDateTo}
            currentDateType={filterDateType}
            totalCount={entityFilteredInvoices.length}
            filteredCount={filteredInvoices.length}
          />
          
          <div className="p-4 md:hidden flex flex-wrap items-center gap-2 bg-slate-50/50 border-b border-slate-100 text-xs text-slate-500">
            <span className="font-semibold mr-1">Trier :</span>
            <Link href={buildUrl({ sortBy: "date", sortOrder: orderField === 'date' && orderDirection === 'desc' ? 'asc' : 'desc', page: 1 })} className={`px-2.5 py-1 rounded-md bg-white border shadow-sm ${orderField === 'date' ? 'text-blue-600 border-blue-200 bg-blue-50/20 font-bold' : 'border-slate-200'}`}>
              Date {orderField === 'date' ? (orderDirection === 'asc' ? '▲' : '▼') : ''}
            </Link>
            <Link href={buildUrl({ sortBy: "totalTTC", sortOrder: orderField === 'totalTTC' && orderDirection === 'desc' ? 'asc' : 'desc', page: 1 })} className={`px-2.5 py-1 rounded-md bg-white border shadow-sm ${orderField === 'totalTTC' ? 'text-blue-600 border-blue-200 bg-blue-50/20 font-bold' : 'border-slate-200'}`}>
              Montant {orderField === 'totalTTC' ? (orderDirection === 'asc' ? '▲' : '▼') : ''}
            </Link>
            <Link href={buildUrl({ sortBy: "number", sortOrder: orderField === 'number' && orderDirection === 'desc' ? 'asc' : 'desc', page: 1 })} className={`px-2.5 py-1 rounded-md bg-white border shadow-sm ${orderField === 'number' ? 'text-blue-600 border-blue-200 bg-blue-50/20 font-bold' : 'border-slate-200'}`}>
              Numéro {orderField === 'number' ? (orderDirection === 'asc' ? '▲' : '▼') : ''}
            </Link>
          </div>
          
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[960px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-bold text-slate-400 uppercase tracking-wider bg-slate-50/50">
                  <th className="p-4 pl-6">
                    <Link href={buildUrl({ sortBy: "number", sortOrder: orderField === 'number' && orderDirection === 'asc' ? 'desc' : 'asc', page: 1 })} className="hover:underline flex items-center gap-1 select-none">
                      Numéro {orderField === 'number' ? (orderDirection === 'asc' ? '▲' : '▼') : ''}
                    </Link>
                  </th>
                  <th className="p-4">Société Émettrice</th>
                  <th className="p-4">Client / Payeur</th>
                  <th className="p-4">Chambre &amp; Formule</th>
                  <th className="p-4">
                    <Link href={buildUrl({ sortBy: "date", sortOrder: orderField === 'date' && orderDirection === 'asc' ? 'desc' : 'asc', page: 1 })} className="hover:underline flex items-center gap-1 select-none">
                      Dates {orderField === 'date' ? (orderDirection === 'asc' ? '▲' : '▼') : ''}
                    </Link>
                  </th>
                  <th className="p-4 text-right">
                    <Link href={buildUrl({ sortBy: "totalTTC", sortOrder: orderField === 'totalTTC' && orderDirection === 'asc' ? 'desc' : 'asc', page: 1 })} className="hover:underline flex items-center gap-1 justify-end select-none">
                      Montant TTC {orderField === 'totalTTC' ? (orderDirection === 'asc' ? '▲' : '▼') : ''}
                    </Link>
                  </th>
                  <th className="p-4 text-center">
                    <Link href={buildUrl({ sortBy: "status", sortOrder: orderField === 'status' && orderDirection === 'asc' ? 'desc' : 'asc', page: 1 })} className="hover:underline flex items-center gap-1 justify-center select-none">
                      Statut {orderField === 'status' ? (orderDirection === 'asc' ? '▲' : '▼') : ''}
                    </Link>
                  </th>
                  <th className="p-4 pr-6 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm font-medium">
                {invoices.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-12 text-center text-slate-400">
                      Aucune facture trouvée pour ces critères de recherche.
                    </td>
                  </tr>
                ) : (
                  invoices.map((invoice) => (
                    <tr key={invoice.id} className="hover:bg-slate-50/50 transition-premium">
                      <td className="p-4 pl-6 font-semibold text-slate-900">{invoice.number}</td>
                      <td className="p-4 text-slate-700">{invoice.entity.commercialName}</td>
                      <td className="p-4 text-slate-600">
                        {invoice.client.company || (invoice.client.firstName
                          ? `${invoice.client.firstName} ${invoice.client.lastName}`
                          : invoice.client.lastName)}
                      </td>
                      <td className="p-4">
                        <div className="flex flex-col gap-1 items-start">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <RoomBadge roomType={invoice.details.roomType} label={invoice.details.roomLabel} />
                            {invoice.details.hasBreakfast ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                ☕ Petit déj. inclus
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">Sans petit-déj.</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-4 text-slate-500">
                        <div className="leading-tight">
                          <p>{new Date(invoice.date).toLocaleDateString("fr-FR", { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                          {invoice.details.stayPeriodLabel && (
                            <p className="text-[11px] text-blue-600 font-semibold mt-0.5 whitespace-nowrap">
                              ✈️ {invoice.details.stayPeriodLabel}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="p-4 text-right font-bold text-slate-900">
                        {invoice.totalTTC.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €
                      </td>
                      <td className="p-4 text-center">
                        <StatusBadge status={invoice.status} />
                      </td>
                      <td className="p-4 pr-6 text-center">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="px-3 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-premium inline-block cursor-pointer"
                        >
                          Gérer
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-slate-100 md:hidden">
            {invoices.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-400">
                Aucune facture trouvée pour ces critères de recherche.
              </p>
            ) : (
              invoices.map((invoice) => (
                <Link
                  key={invoice.id}
                  href={`/invoices/${invoice.id}`}
                  className="block p-4 transition-premium hover:bg-slate-50"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900">{invoice.number}</p>
                      <p className="truncate text-sm text-slate-600">
                        {invoice.client.company || (invoice.client.firstName
                          ? `${invoice.client.firstName} ${invoice.client.lastName}`
                          : invoice.client.lastName)}
                      </p>
                    </div>
                    <StatusBadge status={invoice.status} />
                  </div>

                  {/* Badges Chambre & Petit déjeuner sur Mobile */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <RoomBadge roomType={invoice.details.roomType} label={invoice.details.roomLabel} />
                    {invoice.details.hasBreakfast && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                        ☕ Petit déj. inclus
                      </span>
                    )}
                    {invoice.details.stayPeriodLabel && (
                      <span className="text-[11px] text-blue-600 font-semibold">
                        ✈️ {invoice.details.stayPeriodLabel}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex items-end justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="truncate text-slate-500">{invoice.entity.commercialName}</p>
                      <p className="text-slate-400">
                        {new Date(invoice.date).toLocaleDateString("fr-FR", { day: 'numeric', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                    <p className="shrink-0 font-black text-slate-900">
                      {invoice.totalTTC.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €
                    </p>
                  </div>
                </Link>
              ))
            )}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="p-4 border-t border-slate-100 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between bg-slate-50/30">
              <p className="text-xs font-semibold text-slate-500 text-center sm:text-left">
                Affichage de <span className="text-slate-900 font-bold">{skip + 1}</span> à{" "}
                <span className="text-slate-900 font-bold">{Math.min(skip + limit, totalInvoices)}</span> sur{" "}
                <span className="text-slate-900 font-bold">{totalInvoices}</span> factures
              </p>
              <div className="flex items-center justify-center gap-2">
                {page > 1 ? (
                  <Link
                    href={buildUrl({ page: page - 1 })}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-premium transition-premium hover:bg-slate-50 cursor-pointer"
                  >
                    ◀ Précédent
                  </Link>
                ) : (
                  <button
                    disabled
                    className="rounded-xl border border-slate-100 bg-slate-50/50 px-3.5 py-2 text-xs font-bold text-slate-400 cursor-not-allowed opacity-50"
                  >
                    ◀ Précédent
                  </button>
                )}

                <span className="text-xs font-bold text-slate-600 px-2 select-none">
                  Page {page} sur {totalPages}
                </span>

                {page < totalPages ? (
                  <Link
                    href={buildUrl({ page: page + 1 })}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-premium transition-premium hover:bg-slate-50 cursor-pointer"
                  >
                    Suivant ▶
                  </Link>
                ) : (
                  <button
                    disabled
                    className="rounded-xl border border-slate-100 bg-slate-50/50 px-3.5 py-2 text-xs font-bold text-slate-400 cursor-not-allowed opacity-50"
                  >
                    Suivant ▶
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

function RoomBadge({ roomType, label }: { roomType: string; label: string }) {
  if (!roomType || roomType === "other") return null

  const styles: Record<string, string> = {
    single: "bg-blue-50 text-blue-700 border-blue-200/80",
    double: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
    triple: "bg-amber-50 text-amber-700 border-amber-200/80",
    quad: "bg-indigo-50 text-indigo-700 border-indigo-200/80",
    quintuple: "bg-purple-50 text-purple-700 border-purple-200/80",
  }

  const icons: Record<string, string> = {
    single: "👤 Single",
    double: "👥 Double",
    triple: "👥👤 Triple",
    quad: "👥👥 Quadruple",
    quintuple: "👥👥👤 Quintuple",
  }

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-bold border ${
        styles[roomType] || "bg-slate-50 text-slate-700 border-slate-200"
      }`}
    >
      {icons[roomType] || label}
    </span>
  )
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    draft: "bg-amber-50 text-amber-700 border-amber-200/50",
    emitted: "bg-blue-50 text-blue-700 border-blue-200/50",
    paid: "bg-emerald-50 text-emerald-700 border-emerald-200/50",
    late: "bg-rose-50 text-rose-700 border-rose-200/50",
    cancelled: "bg-slate-100 text-slate-600 border-slate-200/50",
    partial_credit_note: "bg-amber-50 text-amber-700 border-amber-200/50",
    credited: "bg-rose-50 text-rose-700 border-rose-200/50",
  }
  const labels: Record<string, string> = {
    draft: "Brouillon",
    emitted: "Émise",
    paid: "Payée",
    late: "En retard",
    cancelled: "Annulée",
    partial_credit_note: "Avoir partiel",
    credited: "Annulée par avoir",
  }
  
  return (
    <span className={`px-2.5 py-1 rounded-full text-xs font-bold border inline-block ${styles[status] || "bg-slate-100 text-slate-600 border-slate-200/50"}`}>
      {labels[status] || status}
    </span>
  )
}
