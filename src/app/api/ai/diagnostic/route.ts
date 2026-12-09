import { NextResponse } from "next/server";
import { GeminiApiError, GeminiService } from "@/lib/gemini";
import { dbStore } from "@/lib/store";

export async function GET() {
  const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  return NextResponse.json({
    configured,
    model,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const queryText = typeof body.queryText === "string" ? body.queryText.trim() : "";

    if (!queryText) {
      return NextResponse.json(
        { error: "Keluhan atau pesan tidak boleh kosong.", code: "EMPTY_QUERY" },
        { status: 400 }
      );
    }

    const activeVeh = dbStore.vehicles.find((v) => v.isActive) || dbStore.vehicles[0];
    const vehicleContext = {
      brand: body.vehicleContext?.brand || activeVeh?.brand || "Toyota",
      model: body.vehicleContext?.model || activeVeh?.model || "Avanza",
      year: Number(body.vehicleContext?.year || activeVeh?.year || 2021),
      licensePlate: body.vehicleContext?.licensePlate || activeVeh?.licensePlate,
      odometerKm: Number(body.vehicleContext?.odometerKm ?? activeVeh?.odometerKm ?? 0),
      healthPercent:
        body.vehicleContext?.healthPercent !== undefined
          ? Number(body.vehicleContext.healthPercent)
          : activeVeh?.healthPercent,
    };

    const history = Array.isArray(body.history) ? body.history : [];
    const userName = typeof body.userName === "string" ? body.userName : undefined;

    const result = await GeminiService.analyzeVehicleTelemetry({
      queryText,
      history,
      vehicleContext,
      userName,
    });

    return NextResponse.json({
      success: true,
      summaryText: result.summaryText,
      includeDiagnostic: result.includeDiagnostic,
      diagnostic: result.diagnostic,
      modelUsed: result.modelUsed,
    });
  } catch (err: unknown) {
    if (err instanceof GeminiApiError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    const message =
      err instanceof Error ? err.message : "Terjadi kesalahan pada server AI.";
    return NextResponse.json(
      { error: message, code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
