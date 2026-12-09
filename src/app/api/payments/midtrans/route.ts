import { NextResponse } from "next/server";
import { MidtransApiError, MidtransService } from "@/lib/midtrans";
import { dbStore } from "@/lib/store";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const orderId = searchParams.get("orderId")?.trim();

    if (orderId) {
      const statusData = await MidtransService.getTransactionStatus(orderId);
      return NextResponse.json({
        success: true,
        status: statusData,
      });
    }

    const config = MidtransService.getConfig();
    return NextResponse.json({
      configured: config.configured,
      clientKey: config.clientKey,
      isProduction: config.isProduction,
      snapJsUrl: config.snapJsUrl,
    });
  } catch (err: unknown) {
    if (err instanceof MidtransApiError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    const msg =
      err instanceof Error ? err.message : "Gagal memeriksa status Midtrans.";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const order =
      dbStore.orders.find((o) => o.id === body.orderId) || dbStore.orders[0];

    const orderId =
      typeof body.orderId === "string" && body.orderId.trim()
        ? body.orderId.trim()
        : order?.id || `SRV-${Date.now().toString().slice(-5)}`;

    const grossAmount = Number(body.amount ?? order?.totalCost ?? 0);
    if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
      return NextResponse.json(
        { success: false, error: "Nominal transaksi harus lebih dari Rp 0." },
        { status: 400 }
      );
    }

    const customerDetails = {
      name: body.customerDetails?.name || "Pelanggan ServisIn",
      email: body.customerDetails?.email || "pelanggan@servisin.id",
      phone: body.customerDetails?.phone || "081298453210",
    };

    const itemDetails = Array.isArray(body.itemDetails)
      ? body.itemDetails
      : [
          {
            id: orderId,
            price: grossAmount,
            quantity: 1,
            name: body.itemName || order?.serviceType || "Layanan ServisIn",
          },
        ];

    const transaction = await MidtransService.createTransaction({
      orderId,
      grossAmount,
      customerDetails,
      itemDetails,
      paymentMethod: body.paymentMethod || "midtrans",
    });

    return NextResponse.json({
      success: true,
      transaction,
    });
  } catch (err: unknown) {
    if (err instanceof MidtransApiError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    const msg =
      err instanceof Error
        ? err.message
        : "Gagal membuat transaksi Midtrans Snap.";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
