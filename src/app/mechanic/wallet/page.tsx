"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import MechanicBottomNav from "@/components/MechanicBottomNav";
import { dbStore, MechanicWalletData } from "@/lib/store";
import { SupabaseService } from "@/lib/supabase";

const DEFAULT_MECHANIC_AVATAR =
  "https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=120&h=120&q=80";

export default function MechanicWalletPage() {
  const [showBalance, setShowBalance] = useState(true);
  const [filter, setFilter] = useState<"all" | "completed" | "payout">("all");
  const [isPayoutModalOpen, setIsPayoutModalOpen] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState("50000");
  const [payoutSuccess, setPayoutSuccess] = useState(false);
  const [mechanicId, setMechanicId] = useState("usr-mec-001");
  const [mechanicName, setMechanicName] = useState("Mitra Mekanik");
  const [mechanicAvatar, setMechanicAvatar] = useState(DEFAULT_MECHANIC_AVATAR);
  const [walletData, setWalletData] = useState<MechanicWalletData>(() =>
    dbStore.getMechanicWalletData("usr-mec-001")
  );

  useEffect(() => {
    const curUser = dbStore.getCurrentUser();
    const mech =
      curUser.role === "Mechanic"
        ? curUser
        : dbStore.getUsers().find((u) => u.role === "Mechanic");
    const targetId = mech?.id || "usr-mec-001";

    const syncWallet = () => {
      setMechanicId(targetId);
      if (mech?.name) setMechanicName(mech.name);
      if (mech?.avatarUrl) setMechanicAvatar(mech.avatarUrl);
      setWalletData(dbStore.getMechanicWalletData(targetId));
    };

    syncWallet();

    // Sync from Supabase Wallet if available
    const syncRemote = () => {
      SupabaseService.getWallet(targetId)
        .then((remote) => {
          if (remote && typeof remote.balance === "number") {
            const local = dbStore.getMechanicWalletData(targetId);
            if (remote.balance > local.balance) {
              const updated = { ...local, balance: remote.balance };
              setWalletData(updated);
            }
          }
        })
        .catch(() => {});
    };
    syncRemote();

    const interval = setInterval(() => {
      syncWallet();
      syncRemote();
    }, 2500);

    const onStorage = (e: StorageEvent) => {
      if (e.key?.includes("servisin")) {
        syncWallet();
      }
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener("servisin_mechanic_wallet_updated", syncWallet);

    return () => {
      clearInterval(interval);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("servisin_mechanic_wallet_updated", syncWallet);
    };
  }, []);

  const balance = walletData.balance;

  const filteredTransactions = walletData.history.filter((tx) => {
    if (filter === "completed") return tx.type === "EARNING";
    if (filter === "payout") return tx.type === "PAYOUT";
    return true;
  });

  const handleWithdraw = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(payoutAmount);
    const res = dbStore.withdrawMechanicWallet(mechanicId, amount);
    if (!res.success) {
      alert(res.message || "Saldo tidak mencukupi");
      return;
    }
    setWalletData(res.wallet);
    setIsPayoutModalOpen(false);
    setPayoutSuccess(true);
  };

  return (
    <div className="w-full min-h-screen bg-surface flex flex-col pb-20 md:pb-8 selection:bg-primary-fixed selection:text-on-primary-fixed relative">
      {/* Top Header (Mobile only, desktop uses top nav) */}
      <header className="md:hidden sticky top-0 z-30 bg-surface/85 backdrop-blur-xl border-b border-surface-container-high/40 px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Link
            href="/mechanic/dashboard"
            className="w-9 h-9 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface hover:bg-surface-container transition-colors"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
              arrow_back
            </span>
          </Link>
          <div className="flex items-center gap-1.5">
            <span className="font-headline-sm text-headline-sm font-bold text-on-surface">
              ServisIn
            </span>
            <span className="px-1.5 py-0.2 rounded bg-secondary text-on-secondary font-bold text-[10px]">
              MITRA
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-tertiary font-bold text-[10px]">
            BNSP
          </span>
          <img
            src={mechanicAvatar}
            alt="Mekanik"
            className="w-8 h-8 rounded-full object-cover ring-2 ring-primary-container/40"
          />
        </div>
      </header>

      {/* Main Content Container */}
      <div className="w-full max-w-5xl mx-auto px-4 md:px-8 py-3 md:py-6 flex flex-col gap-4">
        {/* Profile Bar */}
        <div>
        <div className="bg-surface-container-lowest rounded-2xl p-3 border border-surface-container-high/60 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative">
              <img
                src={mechanicAvatar}
                alt={mechanicName}
                className="w-11 h-11 rounded-full object-cover"
              />
              <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-tertiary text-white flex items-center justify-center text-[9px]">
                ✓
              </span>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="font-label-lg text-label-lg font-bold text-on-surface">
                  {mechanicName}
                </h2>
                <span className="text-tertiary text-xs">✓</span>
              </div>
              <span className="text-[11px] text-on-surface-variant font-mono">
                ID Mitra: #SVI-8842 • Bengkel Keliling
              </span>
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-500 to-primary-container text-white font-bold text-[10px] shadow-sm flex items-center gap-1">
            <span className="material-symbols-outlined" style={{ fontSize: 13 }}>
              workspace_premium
            </span>
            Senior Tech
          </span>
        </div>
      </div>

        {/* Top Grid: Saldo Utama & Performa */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Dompet Saldo Utama Card (Dark Luxury) */}
          <div>
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 p-5 text-white shadow-xl border border-slate-800 h-full flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-primary-container flex items-center justify-center text-white">
                <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
                  account_balance_wallet
                </span>
              </div>
              <span className="font-label-sm text-[11px] uppercase tracking-wider text-slate-300 font-bold">
                DOMPET SALDO UTAMA
              </span>
            </div>

            <span className="px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-400 font-bold text-[9px] flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              Proteksi Garansi
            </span>
          </div>

          {/* Saldo amount with eye toggle */}
          <div className="mt-3">
            <span className="text-[11px] text-slate-400 block font-medium">Saldo Siap Ditarik</span>
            <div className="flex items-center gap-2.5 mt-0.5">
              <span className="font-headline-lg text-headline-lg font-black tracking-tight text-white">
                {showBalance ? `Rp ${balance.toLocaleString()}` : "••••••••••"}
              </span>
              <button
                type="button"
                onClick={() => setShowBalance(!showBalance)}
                className="text-slate-400 hover:text-white"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
                  {showBalance ? "visibility" : "visibility_off"}
                </span>
              </button>
            </div>
          </div>

          {/* Escrow pill */}
          <div className="mt-3 p-2 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-slate-300">
              <span className="material-symbols-outlined text-amber-400" style={{ fontSize: 16 }}>
                lock_clock
              </span>
              Dalam Pengerjaan (ESCROW)
            </span>
            <span className="font-bold text-amber-300 font-mono">
              Rp {walletData.escrow.toLocaleString("id-ID")}
            </span>
          </div>

          {/* Action buttons */}
          <div className="grid grid-cols-2 gap-2 mt-4">
            <button
              type="button"
              onClick={() => setIsPayoutModalOpen(true)}
              className="h-11 rounded-xl bg-primary-container text-on-primary font-label-md text-label-md font-bold flex items-center justify-center gap-1.5 shadow-lg hover:brightness-105 active:scale-95 transition-all"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                payments
              </span>
              <span>Tarik Dana</span>
            </button>

            <button
              type="button"
              onClick={() => alert("Mengunduh laporan rekap fee mingguan PDF...")}
              className="h-11 rounded-xl bg-white/10 hover:bg-white/20 text-white font-label-md text-label-md font-bold flex items-center justify-center gap-1.5 transition-all"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                receipt
              </span>
              <span>Laporan</span>
            </button>
          </div>

          {/* Bank destination */}
          <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <span className="material-symbols-outlined" style={{ fontSize: 14 }}>
                account_balance
              </span>
              BCA •••• 8291 (Bambang S.)
            </span>
            <span className="text-emerald-400 font-semibold flex items-center gap-0.5">
              ⚡ Payout Instan 2 Menit
            </span>
          </div>
          </div>
          </div>

          {/* Performa & Insentif */}
          <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-headline-sm text-headline-sm font-bold text-on-surface">
            <span className="material-symbols-outlined text-primary-container" style={{ fontSize: 20 }}>
              trending_up
            </span>
            <span>Performa &amp; Insentif</span>
          </div>
          <span className="text-xs text-on-surface-variant">Bulan Berjalan</span>
        </div>

        {/* Target harian bar */}
        <div className="bg-surface-container-lowest rounded-2xl p-3.5 border border-surface-container-high/60 shadow-sm flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] text-on-surface-variant uppercase font-bold block">
                TARGET HARIAN
              </span>
              <span className="font-label-lg text-label-lg font-bold text-on-surface">
                {walletData.dailyCompleted} dari {walletData.dailyTarget} Order Selesai
              </span>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
              +Rp {walletData.todayEarnings.toLocaleString("id-ID")}
            </span>
          </div>

          <div className="w-full h-2 bg-surface-container rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all duration-500"
              style={{
                width: `${Math.min(
                  100,
                  Math.round((walletData.dailyCompleted / Math.max(1, walletData.dailyTarget)) * 100)
                )}%`,
              }}
            ></div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span className="text-tertiary font-semibold">
              ✓ {Math.min(100, Math.round((walletData.dailyCompleted / Math.max(1, walletData.dailyTarget)) * 100))}% Tercapai
            </span>
            <span>
              {walletData.dailyCompleted >= walletData.dailyTarget
                ? "Target harian tercapai!"
                : `Butuh ${walletData.dailyTarget - walletData.dailyCompleted} order lagi hari ini`}
            </span>
          </div>
        </div>

        {/* 2-col Metrics */}
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-surface-container-lowest p-3 rounded-2xl border border-surface-container-high/60 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-on-surface-variant font-medium">Kepuasan Pelanggan</span>
              <span className="material-symbols-outlined text-amber-500" style={{ fontSize: 18 }}>
                star
              </span>
            </div>
            <span className="font-headline-md text-headline-md font-bold text-on-surface block mt-1">
              4.92<span className="text-xs font-normal text-on-surface-variant">/5.0</span>
            </span>
            <span className="text-[10px] text-on-surface-variant block">438 ulasan bintang lima</span>
            <span className="px-1.5 py-0.2 mt-1.5 rounded bg-tertiary-fixed text-tertiary font-bold text-[9px] inline-block">
              0 komplain 7 hari
            </span>
          </div>

          <div className="bg-surface-container-lowest p-3 rounded-2xl border border-surface-container-high/60 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-on-surface-variant font-medium">Lisensi Resmi</span>
              <span className="material-symbols-outlined text-secondary" style={{ fontSize: 18 }}>
                verified
              </span>
            </div>
            <span className="font-headline-md text-headline-md font-bold text-on-surface block mt-1">
              BNSP Otomotif
            </span>
            <span className="text-[10px] text-on-surface-variant block">Level IV • Senior</span>
            <span className="px-1.5 py-0.2 mt-1.5 rounded bg-secondary-fixed text-secondary font-bold text-[9px] inline-block">
              Terakreditasi
            </span>
          </div>
        </div>
        </div>
      </div>

      {/* Armada & Toolkit Standar BNSP */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-headline-sm text-headline-sm font-bold text-on-surface">
            <span className="material-symbols-outlined text-primary-container" style={{ fontSize: 20 }}>
              home_repair_service
            </span>
            <span>Armada &amp; Toolkit Standar BNSP</span>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
            Siap Tanggap
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="relative rounded-2xl overflow-hidden h-28 shadow-sm border border-surface-container-high/60">
            <img
              src="https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80"
              alt="Toolkit"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-2 text-white">
              <span className="text-xs font-bold">Jumper &amp; Scanner Pro</span>
            </div>
          </div>

          <div className="relative rounded-2xl overflow-hidden h-28 shadow-sm border border-surface-container-high/60">
            <img
              src="https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=400&q=80"
              alt="Motor Reaksi Cepat"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-2 text-white">
              <span className="text-xs font-bold">Unit Reaksi Cepat</span>
            </div>
          </div>
        </div>
      </div>

      {/* Aktivitas Transaksi */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-headline-sm text-headline-sm font-bold text-on-surface">
            <span className="material-symbols-outlined text-primary-container" style={{ fontSize: 20 }}>
              history
            </span>
            <span>Aktivitas Transaksi</span>
          </div>
          <button
            type="button"
            onClick={() => alert("Menampilkan semua riwayat transaksi.")}
            className="text-xs text-secondary font-bold hover:underline"
          >
            Lihat Semua
          </button>
        </div>

        {/* Filter chips */}
        <div className="flex gap-2 text-xs">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-3 py-1.5 rounded-full font-bold transition-all ${
              filter === "all"
                ? "bg-primary text-on-primary shadow-sm"
                : "bg-surface-container-low text-on-surface"
            }`}
          >
            Semua ({walletData.history.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("completed")}
            className={`px-3 py-1.5 rounded-full font-bold transition-all ${
              filter === "completed"
                ? "bg-primary text-on-primary shadow-sm"
                : "bg-surface-container-low text-on-surface"
            }`}
          >
            Order Selesai
          </button>
          <button
            type="button"
            onClick={() => setFilter("payout")}
            className={`px-3 py-1.5 rounded-full font-bold transition-all ${
              filter === "payout"
                ? "bg-primary text-on-primary shadow-sm"
                : "bg-surface-container-low text-on-surface"
            }`}
          >
            Pencairan Dana
          </button>
        </div>

        {/* Transactions list */}
        <div className="flex flex-col gap-2">
          {filteredTransactions.length === 0 ? (
            <div className="bg-surface-container-lowest p-6 rounded-2xl border border-dashed border-surface-container-high text-center flex flex-col items-center gap-2">
              <span className="material-symbols-outlined text-3xl text-on-surface-variant">
                account_balance_wallet
              </span>
              <span className="text-xs font-bold text-on-surface">
                Belum Ada Transaksi Dompet
              </span>
              <p className="text-[11px] text-on-surface-variant max-w-sm">
                Saldo dompet mekanik dimulai dari Rp 0 dan akan bertambah otomatis ketika pelanggan menyelesaikan pembayaran servis.
              </p>
            </div>
          ) : (
            filteredTransactions.map((tx) => (
              <div
                key={tx.id}
                className="bg-surface-container-lowest p-3 rounded-2xl border border-surface-container-high/60 shadow-sm flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      tx.type === "EARNING"
                        ? "bg-tertiary-fixed text-tertiary"
                        : "bg-surface-container text-on-surface"
                    }`}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 22 }}>
                      {tx.type === "EARNING" ? "payments" : "outbox"}
                    </span>
                  </div>
                  <div>
                    <h4 className="font-label-md text-label-md font-bold text-on-surface">
                      {tx.description}
                    </h4>
                    <span className="text-[11px] text-on-surface-variant block">
                      {tx.timestamp}
                    </span>
                    <span className="text-[10px] text-tertiary font-semibold">
                      {tx.type === "EARNING" ? "✓ Pembayaran Pelanggan Masuk" : "✓ Penarikan Dana"}
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span
                    className={`font-headline-sm text-sm font-bold block ${
                      tx.type === "EARNING" ? "text-tertiary" : "text-on-surface"
                    }`}
                  >
                    {tx.type === "EARNING"
                      ? `+Rp ${tx.amount.toLocaleString("id-ID")}`
                      : `-Rp ${Math.abs(tx.amount).toLocaleString("id-ID")}`}
                  </span>
                  <span className="text-[10px] text-on-surface-variant">
                    {tx.type === "EARNING" ? "Pendapatan Jasa" : "Payout"}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Legalitas & Sertifikasi */}
      <div className="pb-4 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-headline-sm text-headline-sm font-bold text-on-surface">
            <span className="material-symbols-outlined text-tertiary" style={{ fontSize: 20 }}>
              assignment_turned_in
            </span>
            <span>Legalitas &amp; Sertifikasi</span>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
            100% Sah
          </span>
        </div>

        <div className="flex flex-col gap-2 text-xs">
          <div className="bg-surface-container-lowest p-3 rounded-xl border border-surface-container-high/60 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-secondary" style={{ fontSize: 20 }}>
                badge
              </span>
              <div>
                <span className="font-bold text-on-surface block">KTP Teknisi Indonesia</span>
                <span className="text-[10px] text-on-surface-variant">NIK terdaftar resmi Dukcapil</span>
              </div>
            </div>
            <span className="text-tertiary font-bold text-[11px]">✓ Terverifikasi</span>
          </div>

          <div className="bg-surface-container-lowest p-3 rounded-xl border border-surface-container-high/60 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-tertiary" style={{ fontSize: 20 }}>
                workspace_premium
              </span>
              <div>
                <span className="font-bold text-on-surface block">Sertifikat Keahlian BNSP</span>
                <span className="text-[10px] text-on-surface-variant">Mekanik Roda 4 &amp; Kelistrikan</span>
              </div>
            </div>
            <span className="px-1.5 py-0.2 rounded bg-surface-container text-on-surface font-mono font-bold text-[10px]">
              s/d 2026
            </span>
          </div>
        </div>
      </div>
      </div>

      {/* Payout Modal */}
      {isPayoutModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-surface-container-lowest w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl flex flex-col gap-4 animate-in slide-in-from-bottom">
            <div className="flex items-center justify-between border-b border-surface-container-high/60 pb-3">
              <h3 className="font-headline-sm text-headline-sm font-bold text-on-surface">
                Tarik Saldo ke Rekening Bank
              </h3>
              <button
                onClick={() => setIsPayoutModalOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleWithdraw} className="flex flex-col gap-3">
              <div className="bg-surface-container-low p-3 rounded-xl text-xs">
                <span className="text-on-surface-variant block">Rekening Tujuan:</span>
                <span className="font-bold text-on-surface text-sm">
                  Bank Central Asia (BCA) - 829100293
                </span>
                <span className="text-[11px] text-slate-500 block">a.n. Bambang Sudiro</span>
              </div>

              <div>
                <label className="font-label-md text-label-md text-on-surface block mb-1">
                  Nominal Penarikan (Rp)
                </label>
                <input
                  type="number"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  max={balance}
                  min={50000}
                  required
                  className="w-full h-12 px-3 bg-surface-container-low rounded-xl text-on-surface font-headline-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary-container"
                />
                <span className="text-[11px] text-on-surface-variant block mt-1">
                  Maksimal saldo siap ditarik: Rp {balance.toLocaleString()}
                </span>
              </div>

              <button
                type="submit"
                className="w-full h-12 mt-2 rounded-xl bg-primary-container text-on-primary font-label-lg text-label-lg font-bold shadow-md hover:brightness-105"
              >
                Konfirmasi Penarikan Sekarang
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Payout Success Toast */}
      {payoutSuccess && (
        <div className="fixed bottom-20 left-4 right-4 max-w-md mx-auto z-50 bg-slate-900 text-white rounded-2xl p-4 shadow-2xl flex items-center justify-between animate-in slide-in-from-bottom">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-emerald-400" style={{ fontSize: 24 }}>
              check_circle
            </span>
            <div className="text-xs">
              <strong className="block font-bold">Penarikan Berhasil Dikirim!</strong>
              <span>Dana telah masuk ke rekening BCA Anda secara instan.</span>
            </div>
          </div>
          <button onClick={() => setPayoutSuccess(false)} className="text-slate-400 hover:text-white">
            ✕
          </button>
        </div>
      )}

      <MechanicBottomNav />
    </div>
  );
}
