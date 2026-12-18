"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import MechanicBottomNav from "@/components/MechanicBottomNav";
import { dbStore } from "@/lib/store";
import { SupabaseService } from "@/lib/supabase";
import { ServiceOrder } from "@/models/ServiceOrder";

export default function MechanicDashboardPage() {
  const router = useRouter();
  const [isOnline, setIsOnline] = useState(true);
  const [countdown, setCountdown] = useState(30);
  const [hasIncoming, setHasIncoming] = useState(false);
  const [activeOrder, setActiveOrder] = useState<ServiceOrder | null>(null);
  const [walletStats, setWalletStats] = useState(() => dbStore.getMechanicWalletData());
  const [mechanicAvatar, setMechanicAvatar] = useState(
    "https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=120&h=120&q=80"
  );

  const checkIncomingOrders = (currentActiveId?: string) => {
    const orders = dbStore.getOrders();
    // Prioritize active incoming dispatch requests (Dispatched / Pending)
    const incoming = orders.find(
      (o) => o.status === "Dispatched" || o.status === "Pending"
    );

    if (incoming) {
      if (!currentActiveId || currentActiveId !== incoming.id) {
        setActiveOrder(incoming);
        setHasIncoming(true);
        setCountdown(30);
      }
    } else {
      setHasIncoming(false);
      const ongoing = orders.find(
        (o) => o.status === "Accepted" || o.status === "Arrived" || o.status === "InProgress"
      );
      setActiveOrder(ongoing || null);
    }
  };

  useEffect(() => {
    const curUser = dbStore.getCurrentUser();
    const mech =
      curUser.role === "Mechanic"
        ? curUser
        : dbStore.getUsers().find((u) => u.role === "Mechanic");
    const mechId = mech?.id || "usr-mec-001";

    const syncWallet = () => {
      if (mech?.avatarUrl) {
        setMechanicAvatar(mech.avatarUrl);
      }
      setWalletStats(dbStore.getMechanicWalletData(mechId));
    };

    const initialTimer = setTimeout(() => {
      syncWallet();
      checkIncomingOrders(activeOrder?.id);
    }, 0);

    const sessionStartedAt = Date.now() - 2 * 60 * 1000;

    // Poll every 2.5s for new incoming orders created by customers
    const interval = setInterval(() => {
      checkIncomingOrders(activeOrder?.id);
      syncWallet();

      // Sync recent orders from Supabase in background (ignore stale historical test orders)
      SupabaseService.getOrders()
        .then((sbOrders) => {
          if (Array.isArray(sbOrders) && sbOrders.length > 0) {
            const localIds = new Set(dbStore.getOrders().map((o) => o.id));
            sbOrders.forEach((so) => {
              const createdMs = so.createdAt ? new Date(so.createdAt).getTime() : 0;
              const isRecentDispatch =
                createdMs >= sessionStartedAt &&
                (so.status === "DISPATCHED" || so.status === "PENDING");
              if (localIds.has(so.id) || isRecentDispatch) {
                dbStore.addOrder(
                  new ServiceOrder({
                    id: so.id,
                    customerId: so.customerId,
                    mechanicId: so.mechanicId,
                    vehicleId: so.vehicleId,
                    serviceType: so.serviceType,
                    status: so.status,
                    totalCost: so.totalCost,
                    isEmergency: so.isEmergency,
                    isVIP: so.isVIP,
                    locationCoord: {
                      lat: so.pickupLat,
                      lng: so.pickupLng,
                      address: so.pickupAddress,
                    },
                    items: so.itemsJson || [],
                    notes: so.diagnosticNotes || "",
                  })
                );
              }
            });
            checkIncomingOrders(activeOrder?.id);
          }
        })
        .catch(() => {});
    }, 2500);

    const onStorage = (e: StorageEvent) => {
      if (e.key?.includes("servisin")) {
        checkIncomingOrders(activeOrder?.id);
        syncWallet();
      }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("servisin_mechanic_wallet_updated", syncWallet);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("servisin_mechanic_wallet_updated", syncWallet);
    };
  }, [activeOrder?.id]);

  useEffect(() => {
    if (!hasIncoming || countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [hasIncoming, countdown]);

  const handleAcceptOrder = () => {
    if (activeOrder) {
      dbStore.updateOrderStatus(activeOrder.id, "Accepted");
      SupabaseService.updateOrderStatus(activeOrder.id, "ACCEPTED").catch(() => {});
      router.push(`/mechanic/navigation?id=${activeOrder.id}`);
    } else {
      router.push("/mechanic/navigation");
    }
  };

  const handleDeclineOrder = () => {
    if (activeOrder) {
      dbStore.updateOrderStatus(activeOrder.id, "Cancelled");
      SupabaseService.updateOrderStatus(activeOrder.id, "CANCELLED").catch(() => {});
    }
    setHasIncoming(false);
  };

  const customer = activeOrder
    ? dbStore.getUsers().find((u) => u.id === activeOrder.customerId) || dbStore.users[0]
    : null;

  const vehicle = activeOrder
    ? dbStore.getVehicles().find((v) => v.id === activeOrder.vehicleId) || null
    : null;

  return (
    <div className="w-full min-h-screen bg-surface flex flex-col pb-20 md:pb-8 selection:bg-primary-fixed selection:text-on-primary-fixed relative">
      {/* Mobile Header (hidden on desktop where MechanicBottomNav provides top nav) */}
      <header className="sticky top-0 z-30 md:hidden bg-surface/85 backdrop-blur-xl border-b border-surface-container-high/40 px-4 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-primary to-primary-container flex items-center justify-center text-on-primary shadow-sm">
            <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
              car_repair
            </span>
          </div>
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
          <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-tertiary font-bold text-[10px] flex items-center gap-1">
            <span className="material-symbols-outlined" style={{ fontSize: 13 }}>
              verified
            </span>
            BNSP
          </span>
          <button
            type="button"
            className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
              light_mode
            </span>
          </button>
          <Link href="/mechanic/profile" className="relative">
            <img
              src={mechanicAvatar}
              alt="Mekanik"
              className="w-9 h-9 rounded-full object-cover ring-2 ring-primary-container/40"
            />
            <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-tertiary rounded-full ring-2 ring-surface"></span>
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <div className="w-full max-w-5xl mx-auto px-4 md:px-8 pt-3 md:pt-6 flex flex-col gap-4">
        {/* Availability Toggle Bar */}
        <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-surface-container-high/60 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-full ${
                  isOnline ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                }`}
              ></span>
              <h2 className="font-headline-sm text-label-lg font-bold text-on-surface">
                {isOnline ? "SIAP ORDER: ONLINE" : "STATUS: OFFLINE"}
              </h2>
            </div>
            <p className="font-body-sm text-xs text-on-surface-variant mt-0.5">
              {isOnline
                ? "Terhubung ke Sistem Dispatcher Pintar"
                : "Aktifkan untuk mulai menerima order masuk"}
            </p>
          </div>

          {/* Switch toggle */}
          <button
            type="button"
            onClick={() => setIsOnline(!isOnline)}
            className={`w-14 h-8 rounded-full p-1 transition-colors flex items-center ${
              isOnline ? "bg-emerald-500 justify-end" : "bg-surface-container-highest justify-start"
            }`}
          >
            <div className="w-6 h-6 rounded-full bg-white shadow-md flex items-center justify-center text-[10px] font-bold text-slate-800">
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                power_settings_new
              </span>
            </div>
          </button>
        </div>

        {/* GPS & Radar Info */}
        {isOnline && (
          <div className="flex items-center justify-between text-xs px-1">
            <span className="flex items-center gap-1.5 text-primary-container font-semibold">
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                radar
              </span>
              Radar: Radius 7 km
            </span>
            <span className="flex items-center gap-1.5 text-tertiary font-semibold">
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                my_location
              </span>
              GPS Akurasi 3m (Aman)
            </span>
          </div>
        )}

        {/* Empty Radar State when no customer has ordered */}
        {isOnline && (!hasIncoming || !activeOrder) && (
          <div className="bg-surface-container-lowest rounded-2xl p-6 border border-dashed border-surface-container-high text-center flex flex-col items-center gap-2">
            <div className="w-12 h-12 rounded-2xl bg-secondary-fixed text-secondary flex items-center justify-center">
              <span className="material-symbols-outlined" style={{ fontSize: 26 }}>
                radar
              </span>
            </div>
            <h3 className="font-headline-sm text-sm font-bold text-on-surface">
              Belum Ada Pesanan Masuk
            </h3>
            <p className="text-xs text-on-surface-variant max-w-md leading-relaxed">
              Radar Anda aktif. Pesanan baru akan muncul secara otomatis di sini begitu pelanggan membuat permintaan servis.
            </p>
          </div>
        )}

        {/* Incoming Emergency Dispatch Card */}
        {isOnline && hasIncoming && activeOrder && (
          <div className="bg-surface-container-lowest rounded-2xl border-2 border-primary-container shadow-xl overflow-hidden flex flex-col animate-in zoom-in-95">
            {/* Top countdown bar */}
            <div className="bg-primary-container text-on-primary px-4 py-2 flex items-center justify-between font-bold text-xs">
              <span className="flex items-center gap-1.5 uppercase tracking-wider">
                <span className="material-symbols-outlined animate-pulse" style={{ fontSize: 18 }}>
                  {activeOrder.isEmergency ? "emergency" : "assignment"}
                </span>
                {activeOrder.isEmergency ? "PANGGILAN DARURAT MASUK!" : "PESANAN SERVIS BARU MASUK!"}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-black/30 backdrop-blur-md">
                ⏱ {countdown}s
              </span>
            </div>

            <div className="p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between">
                <div>
                  <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary font-bold text-[10px] flex items-center gap-1 w-fit">
                    <span className="material-symbols-outlined" style={{ fontSize: 12 }}>
                      {activeOrder.isEmergency ? "bolt" : "build"}
                    </span>
                    {activeOrder.serviceType.toUpperCase()}
                  </span>
                  <h3 className="font-headline-sm text-headline-sm font-bold text-on-surface mt-1">
                    {vehicle ? `${vehicle.brand} ${vehicle.model}` : "Kendaraan Pelanggan"}
                  </h3>
                </div>

                <div className="text-right">
                  <span className="text-[10px] text-on-surface-variant block font-medium">
                    Total Biaya Servis
                  </span>
                  <span className="font-headline-sm text-headline-sm font-bold text-tertiary">
                    Rp {activeOrder.totalCost.toLocaleString("id-ID")}
                  </span>
                  <span className="text-[10px] text-primary-container font-bold block">
                    Order #{activeOrder.id}
                  </span>
                </div>
              </div>

              {/* Customer info */}
              <div className="bg-surface-container-low rounded-xl p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-secondary-fixed text-secondary flex items-center justify-center">
                    <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
                      person
                    </span>
                  </div>
                  <div>
                    <span className="font-label-md text-label-md font-bold text-on-surface block">
                      {customer?.name || "Pelanggan ServisIn"}
                    </span>
                    <span className="text-[11px] text-on-surface-variant font-mono">
                      {vehicle?.licensePlate || "-"} • {vehicle?.color || "Standar"}
                    </span>
                  </div>
                </div>

                <a
                  href={`tel:${customer?.phone || ""}`}
                  className="w-9 h-9 rounded-xl bg-surface-container-lowest flex items-center justify-center text-secondary shadow-sm hover:scale-105"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
                    call
                  </span>
                </a>
              </div>

              {/* Location */}
              <div className="bg-surface-container-low rounded-xl p-3 flex items-start gap-2.5">
                <span className="material-symbols-outlined text-primary-container flex-shrink-0" style={{ fontSize: 20 }}>
                  near_me
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-label-md text-label-md font-bold text-on-surface">
                      Lokasi Kedatangan
                    </span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-secondary-fixed text-secondary font-bold">
                      ± 1.4 km • 7 mnt
                    </span>
                  </div>
                  <p className="text-[11px] text-on-surface-variant mt-0.5 leading-snug">
                    {activeOrder.locationCoord.address}
                  </p>
                </div>
              </div>

              {/* Keluhan */}
              <div className="bg-surface-container-low rounded-xl p-3 flex items-start gap-2.5">
                <span className="material-symbols-outlined text-error flex-shrink-0" style={{ fontSize: 20 }}>
                  assignment
                </span>
                <p className="text-[11px] text-on-surface-variant leading-snug">
                  <strong className="text-on-surface">Catatan Gejala:</strong> &ldquo;{activeOrder.notes || "Pemeriksaan dan servis berkala kendaraan sesuai SOP ServisIn."}&rdquo;
                </p>
              </div>

              {/* 2 Decision Buttons */}
              <div className="grid grid-cols-5 gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleDeclineOrder}
                  className="col-span-2 h-12 rounded-xl bg-surface-container-low text-on-surface-variant font-label-md text-label-md font-bold hover:bg-surface-container transition-colors"
                >
                  ✕ Lewatkan
                </button>
                <button
                  type="button"
                  onClick={handleAcceptOrder}
                  className="col-span-3 h-12 rounded-xl bg-primary-container text-on-primary font-headline-sm text-label-lg font-bold flex items-center justify-center gap-1.5 shadow-lg hover:brightness-105 active:scale-[0.99] transition-all"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
                    check_circle
                  </span>
                  <span>TERIMA ORDER ({countdown}s)</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Kinerja Hari Ini Bento Grid */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-headline-sm text-headline-sm font-bold text-on-surface">
              Kinerja Hari Ini
            </h3>
            <span className="text-xs text-on-surface-variant">Update: 14.32 WIB</span>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-4 border border-surface-container-high/60 shadow-sm flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] text-on-surface-variant block font-medium">
                  Pendapatan Bersih
                </span>
                <span className="font-headline-lg text-headline-lg font-bold text-on-surface">
                  Rp {walletStats.todayEarnings.toLocaleString("id-ID")}
                </span>
                <span className="text-xs text-tertiary font-semibold flex items-center gap-1 mt-0.5">
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                    check_circle
                  </span>
                  {walletStats.dailyCompleted} pesanan selesai &amp; terbayar
                </span>
              </div>

              <Link
                href="/mechanic/wallet"
                className="w-12 h-12 rounded-2xl bg-tertiary-fixed text-tertiary flex items-center justify-center shadow-sm hover:scale-105 transition-all"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 28 }}>
                  account_balance_wallet
                </span>
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-surface-container-high/60 text-center">
              <div className="bg-surface-container-low p-2 rounded-xl">
                <span className="material-symbols-outlined text-secondary" style={{ fontSize: 18 }}>
                  schedule
                </span>
                <span className="font-headline-sm text-sm font-bold text-on-surface block mt-0.5">
                  {walletStats.hoursOnline}
                </span>
                <span className="text-[10px] text-on-surface-variant">Jam Online</span>
              </div>

              <div className="bg-surface-container-low p-2 rounded-xl">
                <span className="material-symbols-outlined text-tertiary" style={{ fontSize: 18 }}>
                  verified
                </span>
                <span className="font-headline-sm text-sm font-bold text-on-surface block mt-0.5">
                  {walletStats.acceptanceRate}
                </span>
                <span className="text-[10px] text-on-surface-variant">Rasio Terima</span>
              </div>

              <div className="bg-surface-container-low p-2 rounded-xl">
                <span className="material-symbols-outlined text-amber-500" style={{ fontSize: 18 }}>
                  star
                </span>
                <span className="font-headline-sm text-sm font-bold text-on-surface block mt-0.5">
                  {walletStats.rating}<span className="text-xs font-normal text-on-surface-variant">/5.0</span>
                </span>
                <span className="text-[10px] text-on-surface-variant">Rating Mitra</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <MechanicBottomNav />
    </div>
  );
}
