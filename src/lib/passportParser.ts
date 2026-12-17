export interface PassportScanResult {
  firstName: string
  lastName: string
  passportNumber: string
  nationality?: string
  rawMrz?: string
  source: "ai_vision" | "mrz_ocr"
}

/**
 * Calcule le chiffre de contrôle ICAO 9303 (poids 7, 3, 1)
 */
function computeMrzCheckDigit(input: string): number {
  const weights = [7, 3, 1]
  let sum = 0
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    let val = 0
    if (ch >= "0" && ch <= "9") {
      val = ch.charCodeAt(0) - 48
    } else if (ch >= "A" && ch <= "Z") {
      val = ch.charCodeAt(0) - 55 // A=10 .. Z=35
    } else {
      val = 0 // '<' or filler
    }
    sum += val * weights[i % 3]
  }
  return sum % 10
}

/**
 * Nettoie une ligne MRZ issue d'un OCR
 */
function normalizeMrzLine(line: string): string {
  return line
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/[«»‹›()\[\]{}]/g, "<")
}

/**
 * Tente d'extraire Nom, Prénom et Numéro de passeport depuis un texte brut (OCR ou collé)
 * contenant la zone MRZ (TD3 - 2 lignes de 44 caractères).
 */
export function parseMrzFromText(rawText: string): PassportScanResult | null {
  if (!rawText) return null

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => normalizeMrzLine(l))
    .filter((l) => l.length >= 28)

  // Chercher la ligne 1 commençant par P< (ou P suivi d'une lettre et <<)
  let line1Idx = -1
  for (let i = 0; i < lines.length; i++) {
    if (/^P[A-Z<][A-Z0-9<]{3,}/.test(lines[i]) && lines[i].includes("<<")) {
      line1Idx = i
      break
    }
  }

  let lastName = ""
  let firstName = ""
  let passportNumber = ""
  let nationality = ""

  if (line1Idx !== -1) {
    const line1 = lines[line1Idx]
    // Format: P<CCC<NOM<<PRENOM<<<<...
    // Country code is chars 2..5
    const afterPrefix = line1.slice(5)
    const nameParts = afterPrefix.split("<<")
    if (nameParts.length >= 1) {
      lastName = nameParts[0].replace(/</g, " ").trim()
    }
    if (nameParts.length >= 2) {
      // Prendre les prénoms jusqu'à une suite de '<'
      const rawFirst = nameParts.slice(1).join(" ").replace(/</g, " ").trim()
      // Nettoyer les éventuels artefacts OCR en fin de ligne
      firstName = rawFirst.replace(/\s+/g, " ").trim()
    }

    // Chercher la ligne 2 juste après la ligne 1
    if (line1Idx + 1 < lines.length) {
      const line2 = lines[line1Idx + 1]
      const parsedL2 = parseMrzLine2(line2)
      if (parsedL2) {
        passportNumber = parsedL2.passportNumber
        nationality = parsedL2.nationality
      }
    }
  } else {
    // Si la ligne 1 n'a pas été reconnue, tenter quand même de trouver une ligne 2 valide
    for (const line of lines) {
      const parsedL2 = parseMrzLine2(line)
      if (parsedL2) {
        passportNumber = parsedL2.passportNumber
        nationality = parsedL2.nationality
        break
      }
    }
  }

  // Fallback si l'OCR a lu les champs imprimés hors MRZ (ex: "Passport No", "Nom", "Prénom")
  if (!passportNumber) {
    const passMatch = rawText.match(/(?:PASSE?PORT\s*(?:N[°O]?|NO\.?|NUM[ÉE]RO)?\s*[:#]?\s*)([A-Z0-9]{6,12})/i)
    if (passMatch) {
      passportNumber = passMatch[1].toUpperCase()
    }
  }

  if (!lastName && !firstName && !passportNumber) {
    return null
  }

  return {
    firstName: formatProperName(firstName),
    lastName: lastName.toUpperCase(),
    passportNumber: passportNumber.toUpperCase(),
    nationality: nationality || undefined,
    rawMrz: line1Idx !== -1 ? lines.slice(line1Idx, line1Idx + 2).join("\n") : undefined,
    source: "mrz_ocr",
  }
}

function parseMrzLine2(line2: string): { passportNumber: string; nationality: string } | null {
  if (line2.length < 28) return null
  // En TD3 : chars 0..8 = numéro passeport (9 chars), char 9 = check digit, chars 10..12 = nationalité
  // Parfois l'OCR ajoute un caractère parasite au début, on teste offset 0 et offset 1
  for (const offset of [0, 1]) {
    const slice = line2.slice(offset)
    if (slice.length < 28) continue
    const rawNum = slice.slice(0, 9)
    const checkChar = slice[9]
    const nat = slice.slice(10, 13).replace(/</g, "")
    const dob = slice.slice(13, 19)

    if (/^[0-9]$/.test(checkChar) && /^[0-9]{6}$/.test(dob.replace(/O/g, "0"))) {
      const expected = computeMrzCheckDigit(rawNum)
      if (Number(checkChar) === expected || /^[A-Z0-9<]{9}$/.test(rawNum)) {
        return {
          passportNumber: rawNum.replace(/</g, "").trim(),
          nationality: nat,
        }
      }
    }
  }

  // Fallback regex sur ligne 2 : 6 à 9 alphanumériques + chiffre + 3 lettres + 6 chiffres
  const m = line2.match(/^([A-Z0-9<]{9})([0-9])([A-Z<]{3})([0-9O]{6})/)
  if (m) {
    return {
      passportNumber: m[1].replace(/</g, "").trim(),
      nationality: m[3].replace(/</g, ""),
    }
  }
  return null
}

function formatProperName(str: string): string {
  if (!str) return ""
  return str
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
}

/**
 * Formate l'affichage d'un voyageur avec son numéro de passeport optionnel
 * (compatible avec le parseur de description de facture et le PDF)
 */
export function formatTravelerEntry(fullName: string, passportNumber?: string): string {
  const name = fullName.trim()
  const pass = (passportNumber || "").trim().toUpperCase()
  if (!name && !pass) return ""
  if (pass) {
    return `${name || "Voyageur"} (Passeport: ${pass})`
  }
  return name
}

/**
 * Extrait le nom complet et le numéro de passeport depuis une entrée formatée
 * Ex: "DUPONT Jean (Passeport: 19AB12345)" -> { name: "DUPONT Jean", passportNumber: "19AB12345" }
 */
export function parseTravelerEntry(entry: string): { name: string; passportNumber: string } {
  const trimmed = entry.trim()
  const match = trimmed.match(/^(.*?)\s*\(Passeport\s*:\s*([^)]+)\)\s*$/i)
  if (match) {
    return {
      name: match[1].trim(),
      passportNumber: match[2].trim().toUpperCase(),
    }
  }
  return {
    name: trimmed,
    passportNumber: "",
  }
}
