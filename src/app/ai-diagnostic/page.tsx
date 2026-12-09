"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AppNavbar from "@/components/AppNavbar";
import CustomerBottomNav from "@/components/CustomerBottomNav";
import { AIChatbot, DiagnosticReport } from "@/models/AIChatbot";
import { dbStore } from "@/lib/store";
import { Vehicle } from "@/models/Vehicle";

interface ChatMessage {
  id: string;
  sender: "ai" | "user";
  text: string;
  time: string;
  diagnostic?: DiagnosticReport;
  isError?: boolean;
}

function formatWibTime() {
  return (
    new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    }) + " WIB"
  );
}

function buildWelcomeMessage(userName: string, vehicle?: Vehicle): ChatMessage {
  const firstName = userName.split(" ")[0] || "Pengguna";
  const vehicleLabel = vehicle
    ? `${vehicle.brand} ${vehicle.model} (${vehicle.year})`
    : "kendaraan Anda";

  return {
    id: "msg-welcome",
    sender: "ai",
    text: `Halo ${firstName}! 👋 Saya ServisBot AI yang terhubung langsung dengan Google Gemini AI. Saat ini saya membaca konteks ${vehicleLabel}. Ceritakan keluhan kendaraan Anda—misalnya bunyi mesin, getaran setir, AC kurang dingin, atau indikator dashboard menyala—dan saya akan bantu diagnosa beserta estimasi biayanya.`,
    time: formatWibTime(),
  };
}

export default function AiDiagnosticPage() {
  const router = useRouter();
  const [userTier, setUserTier] = useState<"Regular" | "VIP">("Regular");
  const [userName, setUserName] = useState<string>("Pengguna");
  const [userId, setUserId] = useState<string>("usr-cst-001");
  const [activeVehicle, setActiveVehicle] = useState<Vehicle | undefined>(undefined);
  const [aiStatus, setAiStatus] = useState<{
    checked: boolean;
    configured: boolean;
    model: string;
  }>({
    checked: false,
    configured: true,
    model: "gemini-3.5-flash-lite",
  });
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);

  useEffect(() => {
    let active = true;

    const loadContext = async () => {
      const curUser = dbStore.getCurrentUser();
      const tier = dbStore.getUserTier(curUser.id);
      const veh = dbStore.getActiveVehicle(curUser.id);

      if (!active) return;
      setUserId(curUser.id);
      setUserName(curUser.name);
      setUserTier(tier);
      setActiveVehicle(veh);
      setMessages([buildWelcomeMessage(curUser.name, veh)]);

      try {
        const res = await fetch("/api/ai/diagnostic");
        const data = await res.json();
        if (!active) return;
        setAiStatus({
          checked: true,
          configured: Boolean(data?.configured),
          model: data?.model || "gemini-3.5-flash-lite",
        });
      } catch {
        if (!active) return;
        setAiStatus((prev) => ({ ...prev, checked: true }));
      }
    };

    void loadContext();
    return () => {
      active = false;
    };
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, thinking]);

  const handleResetChat = () => {
    if (thinking) return;
    setMessages([buildWelcomeMessage(userName, activeVehicle)]);
  };

  const handleSend = async (queryText?: string) => {
    const textToSend = (queryText ?? input).trim();
    if (!textToSend || thinking) return;

    const historySnapshot = messages
      .filter((m) => !m.isError)
      .map((m) => ({ sender: m.sender, text: m.text }));

    const userMsg: ChatMessage = {
      id: "usr-" + Date.now(),
      sender: "user",
      text: textToSend,
      time: formatWibTime(),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!queryText) {
      setInput("");
    }
    setThinking(true);

    const bot = new AIChatbot({
      id: "bot-" + Date.now(),
      userId,
      queryText: textToSend,
    });

    try {
      await bot.sendGeminiPrompt({
        history: historySnapshot,
        userName,
        vehicleContext: activeVehicle
          ? {
              brand: activeVehicle.brand,
              model: activeVehicle.model,
              year: activeVehicle.year,
              licensePlate: activeVehicle.licensePlate,
              odometerKm: activeVehicle.odometerKm,
              healthPercent: activeVehicle.healthPercent,
            }
          : undefined,
      });

      const aiReply: ChatMessage = {
        id: "ai-" + Date.now(),
        sender: "ai",
        text: bot.responseText,
        time: formatWibTime(),
        diagnostic: bot.diagnosticData,
      };
      setMessages((prev) => [...prev, aiReply]);
      setAiStatus((prev) => ({
        ...prev,
        checked: true,
        configured: true,
        model: bot.modelUsed || prev.model,
      }));
    } catch (err: unknown) {
      const apiErr = err as Error & { code?: string };
      const errorReply: ChatMessage = {
        id: "err-" + Date.now(),
        sender: "ai",
        text:
          apiErr?.message ||
          "Terjadi gangguan saat menghubungi Google Gemini API. Pastikan koneksi dan GEMINI_API_KEY valid.",
        time: formatWibTime(),
        isError: true,
      };
      setMessages((prev) => [...prev, errorReply]);
      if (apiErr?.code === "MISSING_API_KEY") {
        setAiStatus((prev) => ({ ...prev, checked: true, configured: false }));
      }
    } finally {
      setThinking(false);
    }
  };

  // =========================================================================
  // 1. NON-VIP USER: SHOW VIP PAYWALL / LOCK SCREEN (RESPONSIVE)
  // =========================================================================
  if (userTier !== "VIP") {
    return (
      <div className="min-h-screen bg-surface flex flex-col selection:bg-primary-fixed selection:text-on-primary-fixed">
        <AppNavbar showBack={true} backHref="/dashboard" title="AI Mechanic Diagnostic" />

        <main className="w-full max-w-7xl mx-auto px-4 md:px-8 py-8 md:py-16 flex-1 flex flex-col items-center justify-center text-center pb-24 md:pb-12">
          <div className="relative">
            <div className="w-24 h-24 rounded-3xl bg-gradient-to-tr from-amber-500 via-primary-container to-primary flex items-center justify-center text-white shadow-2xl">
              <span className="material-symbols-outlined" style={{ fontSize: 48 }}>
                lock
              </span>
            </div>
            <span className="absolute -bottom-2 -right-2 w-10 h-10 rounded-full bg-surface-container-lowest border-2 border-surface flex items-center justify-center text-amber-500 shadow-md">
              <span className="material-symbols-outlined" style={{ fontSize: 22 }}>
                psychology
              </span>
            </span>
          </div>

          <div className="mt-6 max-w-xl">
            <span className="px-3.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-extrabold text-xs uppercase tracking-wider">
              Eksklusif Member ServisIn VIP
            </span>
            <h1 className="font-headline-md text-2xl md:text-3xl font-extrabold text-on-surface mt-3">
              Fitur AI Diagnostic Terkunci
            </h1>
            <p className="font-body-sm text-xs md:text-sm text-on-surface-variant mt-2 leading-relaxed">
              Konsultasi keluhan mesin, analisa telemetri suara/getaran, dan estimasi biaya komponen dengan <strong>Google Gemini AI</strong> hanya dapat diakses secara eksklusif oleh member berstatus <strong>VIP</strong>.
            </p>
          </div>

          {/* Value Preview Cards in 3 Columns on Desktop */}
          <div className="w-full max-w-4xl mt-8 grid grid-cols-1 md:grid-cols-3 gap-4 text-left">
            <div className="bg-surface-container-lowest rounded-2xl p-5 border border-surface-container-high/60 shadow-sm flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-xl bg-tertiary-fixed text-tertiary flex items-center justify-center mb-3">
                  <span className="material-symbols-outlined" style={{ fontSize: 22 }}>
                    analytics
                  </span>
                </div>
                <h3 className="font-bold text-sm text-on-surface">Analisa Cerdas Gemini AI</h3>
                <p className="text-xs text-on-surface-variant mt-1 leading-snug">
                  Mendeteksi kemungkinan kerusakan v-belt, rem aus, aki, hingga overheat berdasarkan gejala nyata kendaraan Anda.
                </p>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-2xl p-5 border border-surface-container-high/60 shadow-sm flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-xl bg-primary-fixed text-primary flex items-center justify-center mb-3">
                  <span className="material-symbols-outlined" style={{ fontSize: 22 }}>
                    payments
                  </span>
                </div>
                <h3 className="font-bold text-sm text-on-surface">Estimasi Biaya Transparan</h3>
                <p className="text-xs text-on-surface-variant mt-1 leading-snug">
                  Dapatkan proyeksi biaya jasa mekanik dan harga suku cadang di Indonesia sebelum memutuskan booking.
                </p>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-2xl p-5 border border-surface-container-high/60 shadow-sm flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-xl bg-secondary-fixed text-secondary flex items-center justify-center mb-3">
                  <span className="material-symbols-outlined" style={{ fontSize: 22 }}>
                    chat
                  </span>
                </div>
                <h3 className="font-bold text-sm text-on-surface">Konsultasi 24 Jam</h3>
                <p className="text-xs text-on-surface-variant mt-1 leading-snug">
                  Tanya jawab keluhan mobil/motor secara interaktif dan kontekstual kapan pun Anda mengalami kendala di jalan.
                </p>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center gap-3 mt-8 w-full max-w-md">
            <button
              onClick={() => router.push("/premium")}
              className="w-full sm:flex-1 h-13 py-3.5 rounded-xl bg-gradient-to-r from-primary via-primary-container to-amber-500 text-on-primary font-bold text-sm flex items-center justify-center gap-2 shadow-xl hover:brightness-105 active:scale-95 transition-all"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
                workspace_premium
              </span>
              <span>Buka Kunci VIP • Mulai Rp 39rb/bln</span>
            </button>

            <button
              onClick={() => router.push("/dashboard")}
              className="w-full sm:w-auto px-6 h-13 py-3.5 rounded-xl bg-surface-container text-on-surface-variant font-bold text-xs hover:bg-surface-container-high"
            >
              Kembali ke Beranda
            </button>
          </div>
        </main>

        <CustomerBottomNav />
      </div>
    );
  }

  // =========================================================================
  // 2. VIP MEMBER: FULL ACCESS TO AI DIAGNOSTIC CHAT (RESPONSIVE)
  // =========================================================================
  return (
    <div className="min-h-screen bg-surface flex flex-col selection:bg-primary-fixed selection:text-on-primary-fixed">
      {/* Universal Responsive Navbar */}
      <AppNavbar showBack={true} backHref="/dashboard" title="AI Mechanic Diagnostic" />

      {/* Main Content Area */}
      <main className="w-full max-w-7xl mx-auto px-4 md:px-8 py-4 md:py-6 flex-1 pb-24 md:pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Telemetry & Vehicle Context (Desktop Sidebar) */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            {/* Active Vehicle & Telemetry Status */}
            <div className="bg-surface-container-lowest rounded-3xl p-5 border border-surface-container-high/60 shadow-sm flex flex-col gap-3">
              <div className="flex items-center justify-between pb-3 border-b border-surface-container-high">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center font-bold text-xs shadow-sm">
                    🚗
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-on-surface">
                      {activeVehicle
                        ? `${activeVehicle.brand} ${activeVehicle.model}`
                        : "Belum Ada Kendaraan"}
                    </h3>
                    <span className="text-xs text-on-surface-variant">
                      {activeVehicle
                        ? `${activeVehicle.licensePlate} • Th ${activeVehicle.year}`
                        : "Tambahkan kendaraan di Garasi"}
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 font-bold text-[10px] flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  Connected
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-surface-container-low p-2.5 rounded-xl">
                  <span className="text-[10px] text-on-surface-variant block">Kesehatan Unit:</span>
                  <span
                    className={`font-bold ${
                      (activeVehicle?.healthPercent ?? 90) >= 85
                        ? "text-emerald-600"
                        : "text-amber-600"
                    }`}
                  >
                    {activeVehicle ? `${activeVehicle.healthPercent}% Optimal` : "-"}
                  </span>
                </div>
                <div className="bg-surface-container-low p-2.5 rounded-xl">
                  <span className="text-[10px] text-on-surface-variant block">Odometer:</span>
                  <span className="font-bold text-on-surface">
                    {activeVehicle
                      ? `${activeVehicle.odometerKm.toLocaleString("id-ID")} km`
                      : "-"}
                  </span>
                </div>
              </div>

              <Link
                href="/vehicles"
                className="text-[11px] font-bold text-primary hover:underline flex items-center justify-end gap-1"
              >
                <span>Ganti kendaraan aktif di Garasi</span>
                <span className="material-symbols-outlined" style={{ fontSize: 14 }}>
                  arrow_forward
                </span>
              </Link>
            </div>

            {/* AI Assistant Spec Card */}
            <div className="bg-surface-container-lowest rounded-3xl p-5 border border-surface-container-high/60 shadow-sm flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-secondary text-on-secondary flex items-center justify-center shadow-md">
                  <span className="material-symbols-outlined" style={{ fontSize: 24 }}>
                    smart_toy
                  </span>
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h4 className="font-bold text-sm text-on-surface">ServisBot AI</h4>
                    <span className="px-1.5 py-0.5 rounded bg-secondary-fixed text-secondary font-bold text-[9px]">
                      {aiStatus.model}
                    </span>
                  </div>
                  <span className="text-xs text-on-surface-variant">
                    Powered by Google Gemini Generative AI
                  </span>
                </div>
              </div>

              {aiStatus.checked && !aiStatus.configured && (
                <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 flex items-start gap-2">
                  <span className="material-symbols-outlined text-red-600 flex-shrink-0" style={{ fontSize: 18 }}>
                    key_off
                  </span>
                  <span>
                    <strong>GEMINI_API_KEY</strong> belum diisi di <code>.env.local</code>. Isi API Key agar AI dapat merespons.
                  </span>
                </div>
              )}

              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-amber-500" style={{ fontSize: 20 }}>
                  workspace_premium
                </span>
                <span>
                  Status: <strong>VIP Unlocked</strong> (Akses Tanpa Batas)
                </span>
              </div>
            </div>

            {/* Quick Consultation Chips (Desktop Sidebar) */}
            <div className="bg-surface-container-lowest rounded-3xl p-5 border border-surface-container-high/60 shadow-sm flex flex-col gap-2.5">
              <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                Pertanyaan Populer:
              </span>
              <button
                onClick={() => handleSend("Rem depan bunyi berdecit saat diinjak pelan.")}
                disabled={thinking}
                className="p-2.5 rounded-xl bg-surface-container-low text-left text-xs font-semibold text-on-surface hover:bg-surface-container hover:text-primary transition-all flex items-center gap-2 disabled:opacity-50"
              >
                <span>🔊</span>
                <span>Rem depan bunyi berdecit pelan</span>
              </button>
              <button
                onClick={() => handleSend("Setir mobil bergetar kencang di kecepatan 80 km/jam.")}
                disabled={thinking}
                className="p-2.5 rounded-xl bg-surface-container-low text-left text-xs font-semibold text-on-surface hover:bg-surface-container hover:text-primary transition-all flex items-center gap-2 disabled:opacity-50"
              >
                <span>📳</span>
                <span>Setir bergetar kencang di tol</span>
              </button>
              <button
                onClick={() => handleSend("Lampu check engine kuning menyala terus di dashboard.")}
                disabled={thinking}
                className="p-2.5 rounded-xl bg-surface-container-low text-left text-xs font-semibold text-on-surface hover:bg-surface-container hover:text-primary transition-all flex items-center gap-2 disabled:opacity-50"
              >
                <span>⚠️</span>
                <span>Lampu check engine menyala</span>
              </button>
              <button
                onClick={() => handleSend("Knalpot mengeluarkan asap putih tipis saat mesin dingin.")}
                disabled={thinking}
                className="p-2.5 rounded-xl bg-surface-container-low text-left text-xs font-semibold text-on-surface hover:bg-surface-container hover:text-primary transition-all flex items-center gap-2 disabled:opacity-50"
              >
                <span>💨</span>
                <span>Asap knalpot putih saat dingin</span>
              </button>
            </div>
          </div>

          {/* Right Column: Chat Interactive Container */}
          <div className="lg:col-span-8 flex flex-col bg-surface-container-lowest rounded-3xl border border-surface-container-high/60 shadow-lg overflow-hidden h-[78vh]">
            {/* Chat Top Banner */}
            <div className="px-5 py-3.5 bg-surface-container-low border-b border-surface-container-high flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-secondary text-on-secondary flex items-center justify-center font-bold text-xs shadow-sm">
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                    psychology
                  </span>
                </div>
                <div>
                  <h3 className="font-bold text-sm text-on-surface">Ruang Konsultasi Diagnostik</h3>
                  {aiStatus.checked && !aiStatus.configured ? (
                    <span className="text-[11px] text-red-600 flex items-center gap-1 font-semibold">
                      <span className="w-2 h-2 rounded-full bg-red-500"></span>
                      Menunggu Konfigurasi GEMINI_API_KEY
                    </span>
                  ) : (
                    <span className="text-[11px] text-emerald-600 flex items-center gap-1 font-semibold">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      Google Gemini AI Online &amp; Siap Menganalisis
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleResetChat}
                  disabled={thinking}
                  title="Mulai percakapan baru"
                  className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant hover:bg-surface-container-high font-semibold text-[11px] flex items-center gap-1 disabled:opacity-40 transition-colors"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 14 }}>
                    refresh
                  </span>
                  <span>Reset</span>
                </button>
                <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full bg-amber-400 text-amber-950 font-bold text-[10px]">
                  VIP PRIORITY
                </span>
              </div>
            </div>

            {/* Chat Messages Stream */}
            <div className="flex-1 px-5 py-4 flex flex-col gap-4 overflow-y-auto">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.sender === "user" ? "items-end" : "items-start"}`}
                >
                  {msg.sender === "ai" ? (
                    <div className="flex items-start gap-3 max-w-[90%] md:max-w-[80%]">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5 ${
                          msg.isError
                            ? "bg-red-100 text-red-700"
                            : "bg-secondary-container text-on-secondary-container"
                        }`}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                          {msg.isError ? "error" : "psychology"}
                        </span>
                      </div>
                      <div className="flex flex-col gap-2">
                        <div
                          className={`p-4 rounded-2xl rounded-tl-sm text-xs md:text-sm leading-relaxed shadow-sm whitespace-pre-line ${
                            msg.isError
                              ? "bg-red-50 border border-red-200 text-red-800"
                              : "bg-surface-container text-on-surface"
                          }`}
                        >
                          {msg.text}
                        </div>

                        {/* Rich Diagnostic Report Card */}
                        {msg.diagnostic && (
                          <div className="bg-surface-container-lowest rounded-2xl p-4 md:p-5 border border-secondary/30 shadow-md flex flex-col gap-3.5">
                            <div className="flex items-center justify-between pb-2 border-b border-surface-container-high/60">
                              <div className="flex items-center gap-2">
                                <span className="material-symbols-outlined text-secondary" style={{ fontSize: 22 }}>
                                  analytics
                                </span>
                                <span className="font-bold text-sm text-on-surface">
                                  {msg.diagnostic.title}
                                </span>
                              </div>
                              <span className="px-2.5 py-0.5 rounded-full bg-tertiary-fixed text-tertiary font-bold text-xs">
                                {msg.diagnostic.accuracy}% Akurasi
                              </span>
                            </div>

                            {/* Breakdown List */}
                            <div className="space-y-2.5">
                              {msg.diagnostic.breakdown.map((item, idx) => (
                                <div key={idx} className="bg-surface-container-low rounded-xl p-3">
                                  <div className="flex items-center justify-between text-xs md:text-sm font-bold text-on-surface">
                                    <span>{item.name}</span>
                                    <span className="text-secondary font-extrabold">{item.probability}%</span>
                                  </div>
                                  <div className="w-full bg-surface-container-highest rounded-full h-2 mt-2 overflow-hidden">
                                    <div
                                      className="bg-secondary h-full rounded-full transition-all duration-500"
                                      style={{ width: `${item.probability}%` }}
                                    ></div>
                                  </div>
                                  <p className="text-xs text-on-surface-variant mt-2 leading-relaxed">
                                    {item.explanation}
                                  </p>
                                </div>
                              ))}
                            </div>

                            {/* Pricing and Urgency */}
                            <div className="grid grid-cols-2 gap-3 bg-surface-container-low p-3 rounded-xl">
                              <div>
                                <span className="text-[11px] text-on-surface-variant block">
                                  Estimasi Biaya:
                                </span>
                                <span className="text-xs md:text-sm font-bold text-primary mt-0.5 block">
                                  {msg.diagnostic.costEstimate}
                                </span>
                              </div>
                              <div>
                                <span className="text-[11px] text-on-surface-variant block">
                                  Tingkat Urgensi:
                                </span>
                                <span className="text-xs md:text-sm font-bold text-tertiary mt-0.5 block">
                                  {msg.diagnostic.urgency}
                                </span>
                              </div>
                            </div>

                            {/* Recommendation */}
                            {msg.diagnostic.recommendation && (
                              <div className="bg-secondary-container/30 p-3 rounded-xl text-xs text-on-surface leading-relaxed">
                                <span className="font-bold block mb-0.5 text-secondary">
                                  Rekomendasi Teknisi:
                                </span>
                                {msg.diagnostic.recommendation}
                              </div>
                            )}

                            {/* Direct Booking CTA */}
                            <button
                              onClick={() =>
                                router.push(
                                  `/booking?service=${encodeURIComponent(
                                    msg.diagnostic?.recommendedService || "Tune Up"
                                  )}`
                                )
                              }
                              className="w-full h-12 rounded-xl bg-primary text-on-primary font-bold text-xs md:text-sm flex items-center justify-center gap-2 shadow-md hover:brightness-105 active:scale-95 transition-all"
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
                                handyman
                              </span>
                              <span>Pesan Servis: {msg.diagnostic.recommendedService}</span>
                            </button>
                          </div>
                        )}

                        <span className="text-[10px] text-on-surface-variant px-1">{msg.time}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-end gap-1 max-w-[85%] md:max-w-[70%]">
                      <div className="bg-primary text-on-primary p-3.5 rounded-2xl rounded-tr-sm text-xs md:text-sm leading-relaxed shadow-sm">
                        {msg.text}
                      </div>
                      <span className="text-[10px] text-on-surface-variant px-1">{msg.time}</span>
                    </div>
                  )}
                </div>
              ))}

              {/* AI Typing Indicator */}
              {thinking && (
                <div className="flex items-start gap-3 max-w-[80%]">
                  <div className="w-8 h-8 rounded-xl bg-secondary-container flex items-center justify-center text-on-secondary-container flex-shrink-0">
                    <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                      psychology
                    </span>
                  </div>
                  <div className="bg-surface-container p-3.5 rounded-2xl flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-secondary animate-bounce"></div>
                    <div className="w-2 h-2 rounded-full bg-secondary animate-bounce [animation-delay:0.2s]"></div>
                    <div className="w-2 h-2 rounded-full bg-secondary animate-bounce [animation-delay:0.4s]"></div>
                    <span className="text-xs text-on-surface-variant ml-1">
                      Menganalisis dengan Gemini AI...
                    </span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Mobile Quick Chips (Only visible on small screens) */}
            <div className="lg:hidden px-4 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar border-t border-surface-container-high/40">
              <button
                onClick={() => handleSend("Rem depan bunyi berdecit saat diinjak pelan.")}
                disabled={thinking}
                className="px-3 py-1.5 rounded-full bg-surface-container-low border border-surface-container-high/60 text-xs font-semibold text-on-surface whitespace-nowrap hover:bg-surface-container disabled:opacity-50"
              >
                🔊 Rem berdecit
              </button>
              <button
                onClick={() => handleSend("Setir mobil bergetar kencang di kecepatan 80 km/jam.")}
                disabled={thinking}
                className="px-3 py-1.5 rounded-full bg-surface-container-low border border-surface-container-high/60 text-xs font-semibold text-on-surface whitespace-nowrap hover:bg-surface-container disabled:opacity-50"
              >
                📳 Setir bergetar
              </button>
              <button
                onClick={() => handleSend("Lampu check engine kuning menyala.")}
                disabled={thinking}
                className="px-3 py-1.5 rounded-full bg-surface-container-low border border-surface-container-high/60 text-xs font-semibold text-on-surface whitespace-nowrap hover:bg-surface-container disabled:opacity-50"
              >
                ⚠️ Check engine
              </button>
            </div>

            {/* Input Form Bar */}
            <div className="p-4 bg-surface-container-lowest border-t border-surface-container-high/60">
              <div className="flex items-center gap-2 bg-surface-container-low rounded-2xl px-4 py-2 border border-surface-container-high focus-within:ring-2 focus-within:ring-secondary">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSend()}
                  disabled={thinking}
                  placeholder="Ketik keluhan bunyi, getaran setir, atau gejala mesin..."
                  className="flex-1 bg-transparent text-xs md:text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none py-1.5 disabled:opacity-60"
                />
                <button
                  onClick={() => handleSend()}
                  disabled={!input.trim() || thinking}
                  className="w-10 h-10 rounded-xl bg-secondary text-on-secondary flex items-center justify-center disabled:opacity-40 hover:brightness-105 active:scale-95 transition-all shadow-sm"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
                    send
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Mobile Customer Bottom Nav (Auto hidden on desktop via md:hidden) */}
      <CustomerBottomNav />
    </div>
  );
}
