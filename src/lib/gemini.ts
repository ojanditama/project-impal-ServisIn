/**
 * Google Gemini API Integration Service for ServisIn Vehicle Diagnostics
 */

export interface GeminiBreakdownItem {
  name: string;
  probability: number;
  explanation: string;
}

export interface GeminiDiagnosticReport {
  title: string;
  accuracy: number;
  breakdown: GeminiBreakdownItem[];
  costEstimate: string;
  urgency: string;
  recommendation: string;
  recommendedService: string;
}

export interface GeminiDiagnosticResponse {
  summaryText: string;
  includeDiagnostic: boolean;
  diagnostic?: GeminiDiagnosticReport;
  modelUsed: string;
}

export interface GeminiChatHistoryItem {
  sender: "user" | "ai";
  text: string;
}

export interface VehicleTelemetryContext {
  brand: string;
  model: string;
  year: number;
  licensePlate?: string;
  odometerKm: number;
  healthPercent?: number;
}

export class GeminiApiError extends Error {
  public statusCode: number;
  public code: string;

  constructor(message: string, statusCode = 500, code = "GEMINI_ERROR") {
    super(message);
    this.name = "GeminiApiError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface RawGeminiJsonPayload {
  summaryText?: string;
  includeDiagnostic?: boolean;
  title?: string;
  accuracy?: number;
  breakdown?: GeminiBreakdownItem[];
  costEstimate?: string;
  urgency?: string;
  recommendation?: string;
  recommendedService?: string;
}

export class GeminiService {
  public static async analyzeVehicleTelemetry(params: {
    queryText: string;
    history?: GeminiChatHistoryItem[];
    vehicleContext: VehicleTelemetryContext;
    userName?: string;
  }): Promise<GeminiDiagnosticResponse> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new GeminiApiError(
        "GEMINI_API_KEY belum dikonfigurasi di file .env.local. Tambahkan GEMINI_API_KEY agar ServisBot dapat terhubung ke Google Gemini AI.",
        503,
        "MISSING_API_KEY"
      );
    }

    const { queryText, history = [], vehicleContext, userName = "Pengguna ServisIn" } = params;
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;

    const systemInstructionText = `Anda adalah ServisBot AI, kepala mekanik senior tersertifikasi BNSP dan pakar diagnosa telemetri otomotif di platform ServisIn Indonesia.
Tugas Anda adalah membantu pemilik kendaraan di Indonesia menganalisis keluhan kendaraan secara akurat, ramah, dan terstruktur dalam Bahasa Indonesia.

Konteks Kendaraan Aktif Pengguna:
- Pemilik: ${userName}
- Kendaraan: ${vehicleContext.brand} ${vehicleContext.model} (${vehicleContext.year})
- Plat Nomor: ${vehicleContext.licensePlate || "-"}
- Odometer: ${vehicleContext.odometerKm.toLocaleString("id-ID")} km
- Kesehatan Kendaraan: ${vehicleContext.healthPercent ?? 90}%

Aturan Jawaban (WAJIB DIPATUHI):
1. Selalu gunakan Bahasa Indonesia yang alami, ramah, dan profesional.
2. Jika pengguna menuliskan keluhan, gejala kerusakan, bunyi aneh, getaran, rem, AC, aki, lampu indikator, servis berkala, atau pertanyaan teknis kendaraan:
   - WAJIB set "includeDiagnostic" = true.
   - WAJIB isi "breakdown" dengan 2 sampai 3 kemungkinan penyebab paling relevan (urutan probabilitas tertinggi, setiap item berisi name, probability 1-100, explanation singkat & teknis).
   - WAJIB isi "title" (misal "Hasil Diagnosa AI ServisIn"), "accuracy" (75-98), "costEstimate" (kisaran biaya wajar di Indonesia dalam Rupiah, misal "Rp 150.000 - Rp 350.000"), "urgency" ("Darurat / Segera", "Sedang (1 - 3 Hari)", atau "Rutin (1 - 2 Minggu)"), "recommendation" (langkah perbaikan teknisi), dan "recommendedService" (misal "Servis Rem & Kaki-kaki", "Tune Up & Servis Berkala", "Servis AC & Fan Belt", "Jumper Aki & Kelistrikan", atau "Ganti Oli & Filter").
   - Isi "summaryText" dengan ringkasan analisis yang jelas (jangan bilang "berikut hasil diagnosa" jika breakdown kosong).
3. HANYA jika pengguna sekadar menyapa ("halo", "pagi", "terima kasih") tanpa keluhan kendaraan apa pun:
   - Set "includeDiagnostic" = false dan "breakdown" = [].
   - Isi field lainnya dengan string "-" dan "accuracy" = 0, lalu jawab ramah di "summaryText".`;

    // Build multi-turn conversation ensuring contents starts with a user message
    const normalizedHistory = history
      .filter((item) => item.text && item.text.trim().length > 0)
      .slice(-12);
    const firstUserIdx = normalizedHistory.findIndex((item) => item.sender === "user");
    const validTurns = firstUserIdx >= 0 ? normalizedHistory.slice(firstUserIdx) : [];

    const contents = [
      ...validTurns.map((item) => ({
        role: item.sender === "user" ? "user" : "model",
        parts: [{ text: item.text }],
      })),
      {
        role: "user",
        parts: [{ text: queryText }],
      },
    ];

    const requestBody = {
      systemInstruction: {
        parts: [{ text: systemInstructionText }],
      },
      contents,
      generationConfig: {
        temperature: 0.4,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            summaryText: { type: "STRING" },
            includeDiagnostic: { type: "BOOLEAN" },
            title: { type: "STRING" },
            accuracy: { type: "INTEGER" },
            breakdown: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  name: { type: "STRING" },
                  probability: { type: "INTEGER" },
                  explanation: { type: "STRING" },
                },
                required: ["name", "probability", "explanation"],
              },
            },
            costEstimate: { type: "STRING" },
            urgency: { type: "STRING" },
            recommendation: { type: "STRING" },
            recommendedService: { type: "STRING" },
          },
          required: [
            "summaryText",
            "includeDiagnostic",
            "title",
            "accuracy",
            "breakdown",
            "costEstimate",
            "urgency",
            "recommendation",
            "recommendedService",
          ],
        },
      },
    };

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(requestBody),
      });
    } catch (networkErr: unknown) {
      const msg =
        networkErr instanceof Error ? networkErr.message : "Kesalahan jaringan";
      throw new GeminiApiError(
        `Gagal menghubungi server Google Gemini API: ${msg}`,
        502,
        "NETWORK_ERROR"
      );
    }

    const rawResponseText = await response.text();
    let parsedApiJson: {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
      error?: { message?: string };
      promptFeedback?: { blockReason?: string };
    } | null = null;
    try {
      parsedApiJson = JSON.parse(rawResponseText);
    } catch {
      parsedApiJson = null;
    }

    if (!response.ok) {
      const apiMsg =
        parsedApiJson?.error?.message ||
        `Google Gemini API mengembalikan status HTTP ${response.status}`;
      const code =
        response.status === 401 || response.status === 403
          ? "INVALID_API_KEY"
          : response.status === 429
            ? "QUOTA_EXCEEDED"
            : "UPSTREAM_ERROR";
      throw new GeminiApiError(apiMsg, response.status, code);
    }

    const candidateText: string =
      parsedApiJson?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || "")
        .join("")
        .trim() || "";

    if (!candidateText) {
      const blockReason = parsedApiJson?.promptFeedback?.blockReason;
      throw new GeminiApiError(
        blockReason
          ? `Permintaan diblokir oleh filter keamanan Gemini (${blockReason}).`
          : "Google Gemini API tidak mengembalikan teks jawaban.",
        502,
        "EMPTY_RESPONSE"
      );
    }

    let payload: RawGeminiJsonPayload | null = null;
    try {
      payload = JSON.parse(candidateText);
    } catch {
      const jsonMatch = candidateText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          payload = JSON.parse(jsonMatch[0]);
        } catch {
          payload = null;
        }
      }
    }

    if (!payload || !payload.summaryText) {
      return {
        summaryText: candidateText,
        includeDiagnostic: false,
        modelUsed: model,
      };
    }

    const hasValidBreakdown =
      Array.isArray(payload.breakdown) && payload.breakdown.length > 0;

    if (payload.includeDiagnostic && hasValidBreakdown) {
      return {
        summaryText: payload.summaryText,
        includeDiagnostic: true,
        modelUsed: model,
        diagnostic: {
          title: payload.title || "Hasil Diagnosa AI ServisIn",
          accuracy:
            typeof payload.accuracy === "number"
              ? Math.min(99, Math.max(50, Math.round(payload.accuracy)))
              : 90,
          breakdown: payload.breakdown!.map((b) => ({
            name: b.name || "Komponen Terkait",
            probability:
              typeof b.probability === "number"
                ? Math.min(100, Math.max(1, Math.round(b.probability)))
                : 50,
            explanation: b.explanation || "-",
          })),
          costEstimate: payload.costEstimate || "Perlu inspeksi mekanik",
          urgency: payload.urgency || "Sedang (1 - 3 Hari)",
          recommendation:
            payload.recommendation || "Lakukan pemeriksaan berkala dengan mekanik ServisIn.",
          recommendedService: payload.recommendedService || "Tune Up & Servis Berkala",
        },
      };
    }

    return {
      summaryText: payload.summaryText,
      includeDiagnostic: false,
      modelUsed: model,
    };
  }
}
