export interface WhatsAppExtractedData {
  client: {
    firstName: string
    lastName: string
    email: string
    phone: string
    address: string
    postalCode: string
    city: string
    country: string
  }
  invoice: {
    roomType?: "single" | "double" | "triple" | "quad" | "quintuple"
    includeBreakfast?: boolean
    departureAirport?: string
    periodStart?: string
    periodEnd?: string
    quantity?: number
    travelers: Array<{
      firstName: string
      lastName: string
      fullName: string
      passportNumber?: string
    }>
    notes?: string
  }
  source: "ai" | "local"
}

const KNOWN_AIRPORTS = [
  "Paris",
  "Marseille",
  "Lyon",
  "Nice",
  "Toulouse",
  "Bordeaux",
  "Bruxelles",
  "Genève",
  "Tanger",
  "Marrakech",
  "Casablanca",
  "Tétouan",
]

/**
 * Parseur intelligent local pour les messages WhatsApp clients
 * (utilisé directement s'il n'y a pas de clé API IA ou en complément)
 */
export function parseWhatsAppTextLocally(text: string): WhatsAppExtractedData {
  const clean = text.trim()
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

  // 1. Email
  const emailMatch = clean.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)
  const email = emailMatch ? emailMatch[0].toLowerCase() : ""

  // 2. Téléphone (FR, BE, CH, MA, international)
  const phoneMatch = clean.match(/(?:\+?\d{1,3}[\s.-]?)?(?:0[1-9](?:[\s.-]?\d{2}){4}|\d{8,14})/)
  const phone = phoneMatch ? phoneMatch[0].trim() : ""

  // 3. Code postal & Ville
  // Recherche un motif français/européen : 5 chiffres suivis d'un nom de ville
  let postalCode = ""
  let city = ""
  let address = ""
  let country = "France"

  const cpCityLineIdx = lines.findIndex((l) => /\b\d{5}\b/.test(l) && !l.includes("@"))
  if (cpCityLineIdx !== -1) {
    const line = lines[cpCityLineIdx]
    const cpMatch = line.match(/\b(\d{5})\b\s*[,;-]?\s*([A-Za-zÀ-ÖØ-öø-ÿ\s'-]{2,})?/)
    if (cpMatch) {
      postalCode = cpMatch[1]
      if (cpMatch[2]) {
        city = cpMatch[2].replace(/[,;.-]+$/, "").trim()
      }
      // Si la ligne contient aussi la rue avant le code postal (ex: "12 rue de la Paix, 75001 Paris")
      const beforeCp = line.slice(0, cpMatch.index).replace(/[,;.-]+$/, "").trim()
      if (beforeCp.length > 4 && !/^(adresse|domicile|habite|rue)\s*:?$/i.test(beforeCp)) {
        address = beforeCp
      } else if (cpCityLineIdx > 0) {
        // Sinon, vérifier si la ligne précédente ressemble à une adresse postale
        const prev = lines[cpCityLineIdx - 1]
        if (
          !prev.includes("@") &&
          (/\d/.test(prev) || /\b(rue|avenue|av\.|boulevard|bd|impasse|allée|allee|chemin|place|résidence|residence|route|lot|apt|appartement)\b/i.test(prev))
        ) {
          address = prev.replace(/^(adresse|domicile)\s*:\s*/i, "").trim()
        }
      }
    }
  }

  // Recherche explicite d'adresse si non trouvée
  if (!address) {
    const addrLine = lines.find((l) =>
      /^(?:adresse|domicile)\s*:/i.test(l) ||
      (/\b\d{1,4}\s+(?:bis|ter)?\s*(?:rue|avenue|av|boulevard|bd|impasse|allée|chemin|place|route)\b/i.test(l) && !l.includes("@"))
    )
    if (addrLine) {
      address = addrLine.replace(/^(?:adresse|domicile)\s*:\s*/i, "").trim()
    }
  }

  // Pays
  if (/\b(maroc|morocco|casablanca|tanger|rabat|marrakech|tétouan|tetouan)\b/i.test(clean) && !postalCode) {
    country = "Maroc"
  } else if (/\b(belgique|belgium|bruxelles|liège|anvers)\b/i.test(clean)) {
    country = "Belgique"
  } else if (/\b(suisse|switzerland|genève|lausanne)\b/i.test(clean)) {
    country = "Suisse"
  }

  // 4. Nom et Prénom du client
  let firstName = ""
  let lastName = ""

  // Recherche étiquetée "Nom : ...", "Prénom : ...", "Client : ..."
  const explicitLast = clean.match(/(?:^|\n)\s*nom\s*(?:de famille)?\s*[:=]\s*([^\n,;]+)/i)
  const explicitFirst = clean.match(/(?:^|\n)\s*pr[ée]nom\s*[:=]\s*([^\n,;]+)/i)
  const explicitFull = clean.match(/(?:^|\n)\s*(?:nom\s*(?:et|&|\/)\s*pr[ée]nom|client|payeur|identit[ée])\s*[:=]\s*([^\n,;]+)/i)

  if (explicitLast) lastName = explicitLast[1].trim().toUpperCase()
  if (explicitFirst) firstName = capitalizeWords(explicitFirst[1].trim())

  if (!lastName && explicitFull) {
    const parts = explicitFull[1].trim().split(/\s+/)
    if (parts.length >= 2) {
      firstName = capitalizeWords(parts[0])
      lastName = parts.slice(1).join(" ").toUpperCase()
    } else if (parts.length === 1) {
      lastName = parts[0].toUpperCase()
    }
  }

  // Heuristique : première ligne courte qui n'est ni une salutation, ni un email, ni une adresse, ni un téléphone
  if (!lastName && !firstName) {
    for (const l of lines) {
      if (
        l.includes("@") ||
        /\d{4,}/.test(l) ||
        /^(bonjour|salam|salem|slm|bonsoir|merci|voici|ci-joint|adresse|téléphone|tel|email|mail)/i.test(l)
      ) {
        continue
      }
      const cleanedLine = l.replace(/^(m\.|mr|mme|mlle|monsieur|madame)\s+/i, "").trim()
      const words = cleanedLine.split(/\s+/)
      if (words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Za-zÀ-ÖØ-öø-ÿ'-]{2,}$/.test(w))) {
        firstName = capitalizeWords(words[0])
        lastName = words.slice(1).join(" ").toUpperCase()
        break
      }
    }
  }

  // 5. Type de chambre
  let roomType: WhatsAppExtractedData["invoice"]["roomType"] = undefined
  const lower = clean.toLowerCase()
  if (/\b(single|individuelle|1\s*pers)\b/i.test(lower)) roomType = "single"
  else if (/\b(double|2\s*pers)\b/i.test(lower)) roomType = "double"
  else if (/\b(triple|3\s*pers)\b/i.test(lower)) roomType = "triple"
  else if (/\b(quadruple|quad|4\s*pers)\b/i.test(lower)) roomType = "quad"
  else if (/\b(quintuple|5\s*pers)\b/i.test(lower)) roomType = "quintuple"

  // 6. Petit-déjeuner
  let includeBreakfast: boolean | undefined = undefined
  if (/petit[\s-]?d[ée]jeuner|ptit\s*d[ée]j|pdj/i.test(lower)) {
    includeBreakfast = !/sans\s+petit[\s-]?d[ée]jeuner|pas\s+de\s+petit/i.test(lower)
  }

  // 7. Aéroport de départ
  let departureAirport: string | undefined = undefined
  for (const airport of KNOWN_AIRPORTS) {
    const regex = new RegExp(`\\b${airport}\\b`, "i")
    if (regex.test(clean)) {
      // Vérifier que le mot trouvé n'est pas juste la ville de domicile
      if (airport.toLowerCase() !== city.toLowerCase() || /a[ée]roport|d[ée]part|vol/i.test(clean)) {
        departureAirport = airport
        break
      }
    }
  }

  // 8. Voyageurs / Passeports mentionnés dans le texte
  const travelers: WhatsAppExtractedData["invoice"]["travelers"] = []
  const passMatches = clean.matchAll(/([A-Za-zÀ-ÖØ-öø-ÿ'-]+\s+[A-Za-zÀ-ÖØ-öø-ÿ'-]+)\s*(?:[-:,]|\()\s*(?:passeport|pass|n°)?\s*[:#]?\s*([A-Z0-9]{6,12})\)?/gi)
  for (const m of passMatches) {
    const parts = m[1].trim().split(/\s+/)
    travelers.push({
      firstName: capitalizeWords(parts[0] || ""),
      lastName: parts.slice(1).join(" ").toUpperCase(),
      fullName: m[1].trim(),
      passportNumber: m[2].toUpperCase(),
    })
  }

  return {
    client: {
      firstName,
      lastName,
      email,
      phone,
      address,
      postalCode,
      city: capitalizeWords(city),
      country,
    },
    invoice: {
      roomType,
      includeBreakfast,
      departureAirport,
      travelers,
    },
    source: "local",
  }
}

function capitalizeWords(str: string): string {
  if (!str) return ""
  return str
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
}
