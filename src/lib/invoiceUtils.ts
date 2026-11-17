export type RoomType = "all" | "single" | "double" | "triple" | "quad" | "quintuple" | "other"

export interface InvoiceParsedDetails {
  roomType: RoomType
  roomLabel: string
  hasBreakfast: boolean
  breakfastLabel: string
  stayPeriodLabel: string | null
}

/**
 * Analyse la description d'une facture pour extraire le type de chambre,
 * le statut du petit-déjeuner et les dates de séjour.
 */
export function parseInvoiceDetails(
  description?: string | null,
  periodStart?: Date | string | null,
  periodEnd?: Date | string | null
): InvoiceParsedDetails {
  const desc = description || ""
  const lower = desc.toLowerCase()

  // 1. Détection Type de Chambre
  let roomType: RoomType = "other"
  let roomLabel = "Non spécifié"

  // Capture standard : "Hébergement: chambre <type>" ou "Catégorie d'hébergement : chambre <type>"
  const roomMatch = desc.match(/(?:Hébergement|Catégorie d'hébergement)\s*:\s*chambre\s*([^\r\n,]+)/i)
  if (roomMatch) {
    const raw = roomMatch[1].trim().toLowerCase()
    if (raw.includes("single")) {
      roomType = "single"
      roomLabel = "Single"
    } else if (raw.includes("double")) {
      roomType = "double"
      roomLabel = "Double"
    } else if (raw.includes("triple")) {
      roomType = "triple"
      roomLabel = "Triple"
    } else if (raw.includes("quad")) {
      roomType = "quad"
      roomLabel = "Quadruple"
    } else if (raw.includes("quintuple")) {
      roomType = "quintuple"
      roomLabel = "Quintuple"
    }
  } else {
    // Détection de repli dans l'ensemble de la description
    if (lower.includes("chambre single") || lower.includes("chambre 1 personne") || lower.includes("chambre individuelle")) {
      roomType = "single"
      roomLabel = "Single"
    } else if (lower.includes("chambre double") || lower.includes("chambre 2 personnes")) {
      roomType = "double"
      roomLabel = "Double"
    } else if (lower.includes("chambre triple") || lower.includes("chambre 3 personnes")) {
      roomType = "triple"
      roomLabel = "Triple"
    } else if (lower.includes("chambre quad") || lower.includes("chambre 4 personnes")) {
      roomType = "quad"
      roomLabel = "Quadruple"
    } else if (lower.includes("chambre quintuple") || lower.includes("chambre 5 personnes")) {
      roomType = "quintuple"
      roomLabel = "Quintuple"
    }
  }

  // 2. Détection Petit-déjeuner
  let hasBreakfast = false
  if (
    lower.includes("petit déjeuner: inclus") ||
    lower.includes("petits déjeuners inclus") ||
    lower.includes("petit-déjeuner: inclus") ||
    lower.includes("petit déjeuner inclus") ||
    lower.includes("petit-déjeuner inclus") ||
    lower.includes("petit dejeuner inclus") ||
    lower.includes("formule repas : petits déjeuners inclus")
  ) {
    hasBreakfast = true
  }

  const breakfastLabel = hasBreakfast ? "Inclus" : "Non inclus"

  // 3. Libellé de la période de séjour
  let stayPeriodLabel: string | null = null
  if (periodStart && periodEnd) {
    const s = new Date(periodStart)
    const e = new Date(periodEnd)
    const sStr = s.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })
    const eStr = e.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" })
    stayPeriodLabel = `Du ${sStr} au ${eStr}`
  } else if (periodStart) {
    const s = new Date(periodStart)
    stayPeriodLabel = `À partir du ${s.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" })}`
  }

  return {
    roomType,
    roomLabel,
    hasBreakfast,
    breakfastLabel,
    stayPeriodLabel,
  }
}
