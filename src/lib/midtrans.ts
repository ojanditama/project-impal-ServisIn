import crypto from "crypto";

/**
 * Midtrans Payment Gateway Integration Service (Real Snap API & Core API)
 * Supports Midtrans Sandbox & Production automatically based on key prefix / env.
 */

export interface MidtransCustomerDetails {
  name: string;
  email: string;
  phone: string;
}

export interface MidtransItemDetail {
  id: string;
  price: number;
  quantity: number;
  name: string;
}

export interface MidtransPaymentRequest {
  orderId: string;
  grossAmount: number;
  customerDetails: MidtransCustomerDetails;
  itemDetails?: MidtransItemDetail[];
  paymentMethod?: "wallet" | "qris" | "va" | "cc" | "midtrans";
}

export interface MidtransPaymentResponse {
  snapToken: string;
  redirectUrl: string;
  midtransOrderId: string;
  isProduction: boolean;
  snapJsUrl: string;
  clientKey: string;
  status: "pending" | "settlement";
}

export interface MidtransConfigInfo {
  serverKey: string;
  clientKey: string;
  isProduction: boolean;
  snapBaseUrl: string;
  coreBaseUrl: string;
  snapJsUrl: string;
  configured: boolean;
}

export class MidtransApiError extends Error {
  public statusCode: number;
  public code: string;

  constructor(message: string, statusCode = 500, code = "MIDTRANS_ERROR") {
    super(message);
    this.name = "MidtransApiError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class MidtransService {
  public static getConfig(): MidtransConfigInfo {
    const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim() || "";
    const clientKey = process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY?.trim() || "";

    // Midtrans keys starting with "SB-" are always Sandbox; otherwise Production unless forced false.
    const isSandboxKey =
      serverKey.startsWith("SB-") || clientKey.startsWith("SB-");
    const envProdFlag = process.env.MIDTRANS_IS_PRODUCTION;
    const isProduction = isSandboxKey
      ? false
      : envProdFlag === "false"
        ? false
        : Boolean(serverKey || envProdFlag === "true");

    const snapBaseUrl = isProduction
      ? "https://app.midtrans.com/snap/v1"
      : "https://app.sandbox.midtrans.com/snap/v1";

    const coreBaseUrl = isProduction
      ? "https://api.midtrans.com/v2"
      : "https://api.sandbox.midtrans.com/v2";

    const snapJsUrl = isProduction
      ? "https://app.midtrans.com/snap/snap.js"
      : "https://app.sandbox.midtrans.com/snap/snap.js";

    return {
      serverKey,
      clientKey,
      isProduction,
      snapBaseUrl,
      coreBaseUrl,
      snapJsUrl,
      configured: Boolean(serverKey && clientKey),
    };
  }

  public static async createTransaction(
    req: MidtransPaymentRequest
  ): Promise<MidtransPaymentResponse> {
    const config = this.getConfig();

    if (!config.serverKey) {
      throw new MidtransApiError(
        "MIDTRANS_SERVER_KEY belum dikonfigurasi di .env.local.",
        503,
        "MISSING_SERVER_KEY"
      );
    }

    const grossAmount = Math.max(1000, Math.round(req.grossAmount));
    const uniqueSuffix = Date.now().toString().slice(-6);
    const midtransOrderId = `${req.orderId}-${uniqueSuffix}`.slice(0, 50);

    const normalizedItems: MidtransItemDetail[] =
      req.itemDetails && req.itemDetails.length > 0
        ? req.itemDetails.map((item, idx) => ({
            id: (item.id || `item-${idx + 1}`).slice(0, 50),
            price: Math.round(item.price),
            quantity: Math.max(1, Math.round(item.quantity)),
            name: (item.name || "Layanan ServisIn").slice(0, 50),
          }))
        : [
            {
              id: "servisin-order",
              price: grossAmount,
              quantity: 1,
              name: `Order ServisIn #${req.orderId}`.slice(0, 50),
            },
          ];

    // Ensure Midtrans item_details sum matches gross_amount strictly
    const itemSum = normalizedItems.reduce(
      (acc, item) => acc + item.price * item.quantity,
      0
    );
    if (itemSum !== grossAmount) {
      normalizedItems.length = 0;
      normalizedItems.push({
        id: "servisin-total",
        price: grossAmount,
        quantity: 1,
        name: `Pembayaran ServisIn #${req.orderId}`.slice(0, 50),
      });
    }

    const payload: Record<string, unknown> = {
      transaction_details: {
        order_id: midtransOrderId,
        gross_amount: grossAmount,
      },
      item_details: normalizedItems,
      customer_details: {
        first_name: (req.customerDetails.name || "Pelanggan ServisIn").slice(0, 50),
        email: req.customerDetails.email || "pelanggan@servisin.id",
        phone: req.customerDetails.phone || "081200000000",
      },
    };

    const authHeader =
      "Basic " + Buffer.from(`${config.serverKey}:`).toString("base64");

    let response: Response;
    try {
      response = await fetch(`${config.snapBaseUrl}/transactions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify(payload),
      });
    } catch (networkErr: unknown) {
      const msg =
        networkErr instanceof Error ? networkErr.message : "Kesalahan jaringan";
      throw new MidtransApiError(
        `Gagal menghubungi Midtrans Snap API: ${msg}`,
        502,
        "NETWORK_ERROR"
      );
    }

    const rawText = await response.text();
    let parsed: {
      token?: string;
      redirect_url?: string;
      error?: string;
      error_messages?: string[];
      status_message?: string;
    } = {};

    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = {};
    }

    if (!response.ok || !parsed.token) {
      const midtransDetail =
        parsed.error_messages?.join(", ") ||
        parsed.error ||
        parsed.status_message ||
        `Midtrans mengembalikan status HTTP ${response.status}`;

      if (response.status === 401) {
        throw new MidtransApiError(
          `Otorisasi Midtrans gagal (401 Unauthorized): Server Key "${config.serverKey.slice(
            0,
            14
          )}..." ditolak oleh server ${
            config.isProduction ? "Production" : "Sandbox"
          } Midtrans. Pastikan kunci sesuai mode (Sandbox SB-Mid-* atau Production aktif) di Midtrans Dashboard.`,
          401,
          "UNAUTHORIZED"
        );
      }

      throw new MidtransApiError(
        `Midtrans Snap Error: ${midtransDetail}`,
        response.status || 502,
        "UPSTREAM_ERROR"
      );
    }

    return {
      snapToken: parsed.token,
      redirectUrl: parsed.redirect_url || "",
      midtransOrderId,
      isProduction: config.isProduction,
      snapJsUrl: config.snapJsUrl,
      clientKey: config.clientKey,
      status: "pending",
    };
  }

  public static async getTransactionStatus(midtransOrderId: string): Promise<{
    order_id: string;
    transaction_status: string;
    payment_type?: string;
    gross_amount?: string;
    fraud_status?: string;
    status_code?: string;
  }> {
    const config = this.getConfig();
    if (!config.serverKey) {
      throw new MidtransApiError(
        "MIDTRANS_SERVER_KEY belum dikonfigurasi.",
        503,
        "MISSING_SERVER_KEY"
      );
    }

    const authHeader =
      "Basic " + Buffer.from(`${config.serverKey}:`).toString("base64");

    const response = await fetch(
      `${config.coreBaseUrl}/${encodeURIComponent(midtransOrderId)}/status`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: authHeader,
        },
      }
    );

    const data = await response.json();
    if (!response.ok) {
      throw new MidtransApiError(
        data?.status_message || data?.error || `HTTP ${response.status}`,
        response.status,
        response.status === 401 ? "UNAUTHORIZED" : "STATUS_ERROR"
      );
    }

    return data;
  }

  public static verifyWebhookSignature(
    orderId: string,
    statusCode: string,
    grossAmount: string,
    signatureKey: string
  ): boolean {
    const { serverKey } = this.getConfig();
    if (!serverKey || !orderId || !statusCode || !grossAmount || !signatureKey) {
      return false;
    }

    const expected = crypto
      .createHash("sha512")
      .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
      .digest("hex");

    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(signatureKey, "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
}
