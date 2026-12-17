"use client"

import { useRef, useState } from "react"
import { parseMrzFromText, PassportScanResult } from "@/lib/passportParser"

interface PassportScannerButtonProps {
  multiple?: boolean
  label?: string
  compact?: boolean
  onScanned: (results: PassportScanResult[]) => void
  onError?: (message: string) => void
}

async function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      resolve({
        base64: String(reader.result || ""),
        mimeType: file.type || "image/jpeg",
      })
    }
    reader.onerror = () => reject(new Error("Impossible de lire le fichier image"))
    reader.readAsDataURL(file)
  })
}

async function runLocalOcr(file: File): Promise<PassportScanResult | null> {
  const { createWorker } = await import("tesseract.js")
  const worker = await createWorker("eng")
  try {
    const { data } = await worker.recognize(file)
    return parseMrzFromText(data?.text || "")
  } finally {
    await worker.terminate()
  }
}

export function PassportScannerButton({
  multiple = false,
  label,
  compact = false,
  onScanned,
  onError,
}: PassportScannerButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [scanning, setScanning] = useState(false)
  const [progressText, setProgressText] = useState("")

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return

    setScanning(true)
    const results: PassportScanResult[] = []
    const errors: string[] = []

    try {
      const fileArray = Array.from(files)
      for (let idx = 0; idx < fileArray.length; idx++) {
        const file = fileArray[idx]
        setProgressText(
          fileArray.length > 1
            ? `Analyse ${idx + 1}/${fileArray.length}...`
            : "Analyse du passeport..."
        )

        let scanned: PassportScanResult | null = null

        // 1. Tenter l'API Vision IA si une clé API est configurée côté serveur
        try {
          const { base64, mimeType } = await fileToBase64(file)
          const res = await fetch("/api/ai/scan-passport", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ imageBase64: base64, mimeType }),
          })

          if (res.ok) {
            const data = await res.json()
            if (data.available && (data.lastName || data.firstName || data.passportNumber)) {
              scanned = {
                firstName: data.firstName || "",
                lastName: data.lastName || "",
                passportNumber: data.passportNumber || "",
                nationality: data.nationality || undefined,
                source: "ai_vision",
              }
            }
          }
        } catch {
          // Fallback silencieux vers l'OCR local
        }

        // 2. Fallback OCR MRZ local (Tesseract.js) si pas de clé API Vision
        if (!scanned) {
          setProgressText(
            fileArray.length > 1
              ? `OCR MRZ ${idx + 1}/${fileArray.length}...`
              : "Lecture OCR du passeport..."
          )
          scanned = await runLocalOcr(file)
        }

        if (scanned) {
          results.push(scanned)
        } else {
          errors.push(
            `Impossible de lire la zone MRZ sur "${file.name}". Essayez une photo plus nette et bien cadrée sur le bas du passeport.`
          )
        }
      }

      if (results.length > 0) {
        onScanned(results)
      }
      if (errors.length > 0 && onError) {
        onError(errors.join(" "))
      }
    } catch (err) {
      if (onError) {
        onError(err instanceof Error ? err.message : "Erreur lors du scan du passeport")
      }
    } finally {
      setScanning(false)
      setProgressText("")
      if (inputRef.current) {
        inputRef.current.value = ""
      }
    }
  }

  return (
    <div className="inline-flex items-center">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple={multiple}
        onChange={(e) => handleFiles(e.target.files)}
        className="hidden"
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={scanning}
        className={
          compact
            ? "inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 cursor-pointer transition"
            : "inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 shadow-sm hover:bg-indigo-100 disabled:opacity-60 cursor-pointer transition"
        }
        title="Scanner une photo de passeport pour remplir Nom, Prénom et N° de passeport"
      >
        <span>{scanning ? "⏳" : "📷"}</span>
        <span>
          {scanning
            ? progressText || "Scan..."
            : label || (multiple ? "Scanner passeport(s)" : "Scanner")}
        </span>
      </button>
    </div>
  )
}
