export interface DiagnosticReport {
  title: string;
  accuracy: number;
  breakdown: Array<{ name: string; probability: number; explanation: string }>;
  costEstimate: string;
  urgency: string;
  recommendation: string;
  recommendedService: string;
}

export interface ChatTurnHistory {
  sender: "user" | "ai";
  text: string;
}

export interface ChatbotVehicleContext {
  brand: string;
  model: string;
  year: number;
  licensePlate?: string;
  odometerKm: number;
  healthPercent?: number;
}

export class AIChatbot {
  public id: string;
  public userId: string;
  public queryText: string;
  public responseText: string;
  public diagnosticData?: DiagnosticReport;
  public modelUsed?: string;
  public createdAt: Date;

  constructor(data: {
    id: string;
    userId: string;
    queryText: string;
    responseText?: string;
    diagnosticData?: DiagnosticReport;
    createdAt?: Date;
  }) {
    this.id = data.id;
    this.userId = data.userId;
    this.queryText = data.queryText;
    this.responseText = data.responseText || "";
    this.diagnosticData = data.diagnosticData;
    this.createdAt = data.createdAt || new Date();
  }

  public async sendGeminiPrompt(options?: {
    history?: ChatTurnHistory[];
    vehicleContext?: ChatbotVehicleContext;
    userName?: string;
  }): Promise<string> {
    const response = await fetch("/api/ai/diagnostic", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        queryText: this.queryText,
        history: options?.history || [],
        vehicleContext: options?.vehicleContext,
        userName: options?.userName,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      const error = new Error(
        data?.error || "Gagal mendapatkan respon dari Google Gemini AI."
      ) as Error & { code?: string };
      error.code = data?.code;
      throw error;
    }

    this.responseText = data.summaryText || "";
    this.diagnosticData = data.includeDiagnostic ? data.diagnostic : undefined;
    this.modelUsed = data.modelUsed;

    return this.responseText;
  }
}
