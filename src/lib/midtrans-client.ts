export interface MidtransSnapResult {
  status_code?: string;
  status_message?: string;
  transaction_id?: string;
  order_id?: string;
  gross_amount?: string;
  payment_type?: string;
  transaction_status?: string;
  va_numbers?: Array<{ bank: string; va_number: string }>;
}

interface SnapWindow extends Window {
  snap?: {
    pay: (
      snapToken: string,
      callbacks?: {
        onSuccess?: (result: MidtransSnapResult) => void;
        onPending?: (result: MidtransSnapResult) => void;
        onError?: (result: MidtransSnapResult) => void;
        onClose?: () => void;
      }
    ) => void;
  };
}

export interface CreateSnapTxPayload {
  orderId: string;
  amount: number;
  itemName: string;
  paymentMethod?: "qris" | "va" | "cc" | "midtrans";
  customerDetails: {
    name: string;
    email: string;
    phone: string;
  };
}

export async function loadMidtransSnapScript(
  snapJsUrl: string,
  clientKey: string
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const w = window as SnapWindow;
  if (w.snap) return true;

  const existing = document.getElementById(
    "midtrans-snap-script"
  ) as HTMLScriptElement | null;
  if (existing) {
    if (existing.dataset.loaded === "true" && w.snap) return true;
    return new Promise((resolve) => {
      existing.addEventListener("load", () => resolve(Boolean(w.snap)));
      existing.addEventListener("error", () => resolve(false));
    });
  }

  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.id = "midtrans-snap-script";
    script.src = snapJsUrl;
    script.setAttribute("data-client-key", clientKey);
    script.async = true;
    script.onload = () => {
      script.dataset.loaded = "true";
      resolve(Boolean(w.snap));
    };
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export async function startMidtransSnapPayment(
  payload: CreateSnapTxPayload,
  callbacks: {
    onSuccess: (result: MidtransSnapResult, midtransOrderId: string) => void;
    onPending: (
      result: MidtransSnapResult,
      midtransOrderId: string,
      redirectUrl: string
    ) => void;
    onError: (message: string) => void;
    onClose?: () => void;
  }
): Promise<void> {
  const res = await fetch("/api/payments/midtrans", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await res.json();
  if (!res.ok || !data?.success || !data?.transaction?.snapToken) {
    throw new Error(
      data?.error || "Gagal membuat transaksi di Midtrans Gateway."
    );
  }

  const tx = data.transaction as {
    snapToken: string;
    redirectUrl: string;
    midtransOrderId: string;
    snapJsUrl: string;
    clientKey: string;
  };

  const snapLoaded = await loadMidtransSnapScript(tx.snapJsUrl, tx.clientKey);
  const w = window as SnapWindow;

  if (snapLoaded && w.snap) {
    w.snap.pay(tx.snapToken, {
      onSuccess: (result) => callbacks.onSuccess(result, tx.midtransOrderId),
      onPending: (result) =>
        callbacks.onPending(result, tx.midtransOrderId, tx.redirectUrl),
      onError: (result) =>
        callbacks.onError(
          result?.status_message || "Pembayaran gagal diproses oleh Midtrans."
        ),
      onClose: () => callbacks.onClose?.(),
    });
  } else if (tx.redirectUrl) {
    window.open(tx.redirectUrl, "_blank", "noopener,noreferrer");
    callbacks.onPending(
      { order_id: tx.midtransOrderId, transaction_status: "pending" },
      tx.midtransOrderId,
      tx.redirectUrl
    );
  } else {
    throw new Error("Snap.js Midtrans gagal dimuat di browser.");
  }
}
