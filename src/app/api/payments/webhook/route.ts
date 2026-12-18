import { NextResponse } from "next/server";
import { PaymentController } from "@/controllers/PaymentController";
import { MidtransService } from "@/lib/midtrans";
import { SupabaseService } from "@/lib/supabase";

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const rawOrderId = String(payload.order_id || payload.orderId || "");
    const statusCode = String(payload.status_code || "");
    const grossAmount = String(payload.gross_amount || "");
    const signatureKey = String(payload.signature_key || "");
    const transactionStatus = String(payload.transaction_status || "settlement");
    const fraudStatus = String(payload.fraud_status || "accept");
    const paymentType = String(payload.payment_type || "midtrans").toUpperCase();

    if (!rawOrderId) {
      return NextResponse.json(
        { success: false, error: "order_id wajib diisi" },
        { status: 400 }
      );
    }

    // Verify Midtrans SHA-512 webhook signature when Midtrans notification payload includes it
    if (signatureKey) {
      const isValidSig = MidtransService.verifyWebhookSignature(
        rawOrderId,
        statusCode,
        grossAmount,
        signatureKey
      );
      if (!isValidSig) {
        return NextResponse.json(
          { success: false, error: "Invalid Midtrans signature_key" },
          { status: 401 }
        );
      }
    }

    // Extract base ServisIn order ID if suffixed with timestamp (e.g. SRV-8942-123456 -> SRV-8942)
    const baseOrderId = rawOrderId.replace(/-\d{6}$/, "");
    const isSettled =
      transactionStatus === "settlement" ||
      (transactionStatus === "capture" && fraudStatus === "accept");

    const handled = PaymentController.handleWebhookCallback(
      baseOrderId,
      isSettled ? "settlement" : transactionStatus,
      Number(grossAmount) || 0
    );

    if (isSettled) {
      await SupabaseService.recordPayment({
        orderId: baseOrderId,
        amount: Number(grossAmount) || 0,
        method: paymentType,
        status: "SETTLEMENT",
        settledAt: new Date().toISOString(),
      }).catch((e) => console.warn("Webhook Supabase sync notice:", e));
    }

    return NextResponse.json({
      success: true,
      handled,
      orderId: baseOrderId,
      midtransOrderId: rawOrderId,
      status: transactionStatus,
      message: isSettled
        ? "Payment successfully settled and warranty activated."
        : `Transaction status updated: ${transactionStatus}`,
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Webhook processing error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
