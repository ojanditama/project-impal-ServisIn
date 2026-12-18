import { User } from "@/models/User";
import { Vehicle } from "@/models/Vehicle";
import { ServiceOrder } from "@/models/ServiceOrder";
import { PremiumSubscription } from "@/models/PremiumSubscription";
import { DisputeTicket } from "@/models/DisputeTicket";
import { SupabaseService } from "@/lib/supabase";

// Initial Demo Seed Data
const initialUsers: User[] = [
  new User({
    id: "usr-cst-001",
    name: "Rizky Pratama",
    phone: "081298453210",
    email: "rizky.pratama@gmail.com",
    passwordHash: "password123",
    role: "Customer",
    status: "Active",
    avatarUrl:
      "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&h=200&q=80",
    tier: "Regular",
  }),
  new User({
    id: "usr-mec-001",
    name: "Bambang Sudiro",
    phone: "081377889900",
    email: "bambang.sudiro@servisin.id",
    passwordHash: "password123",
    role: "Mechanic",
    status: "Active",
    rating: 4.92,
    bnspCertified: true,
    avatarUrl:
      "https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=200&h=200&q=80",
  }),
];

const initialVehicles: Vehicle[] = [];

const initialOrders: ServiceOrder[] = [];

const initialDisputes: DisputeTicket[] = [
  new DisputeTicket({
    id: "DSP-1002",
    orderId: "SRV-8821",
    customerId: "usr-cst-001",
    complaintText:
      "Setelah servis ganti van belt kemarin, ada bunyi dengung kecil saat rpm 2500. Garansi masih 28 hari aktif.",
    status: "Open",
  }),
];

export interface WalletTransaction {
  id: string;
  type: "TOPUP" | "PAYMENT";
  amount: number;
  description: string;
  timestamp: string;
  method?: string;
  orderId?: string;
}

export interface CustomerWalletData {
  balance: number;
  pin: string;
  history: WalletTransaction[];
}

export interface MechanicWalletTransaction {
  id: string;
  type: "EARNING" | "PAYOUT";
  amount: number;
  description: string;
  timestamp: string;
  orderId?: string;
}

export interface MechanicWalletData {
  balance: number;
  escrow: number;
  dailyCompleted: number;
  dailyTarget: number;
  hoursOnline: string;
  acceptanceRate: string;
  rating: number;
  todayEarnings: number;
  history: MechanicWalletTransaction[];
}

// Global In-Memory and Persisted Storage
class ServisInDataStore {
  public users: User[] = [...initialUsers];
  public vehicles: Vehicle[] = [...initialVehicles];
  public orders: ServiceOrder[] = [...initialOrders];
  public subscriptions: PremiumSubscription[] = [
    new PremiumSubscription({
      id: "sub-001",
      userId: "usr-cst-001",
      planType: "Annual",
      warrantyDays: 30,
    }),
  ];
  public disputes: DisputeTicket[] = [...initialDisputes];
  public mechanicOnline: boolean = true;
  public mechanicLocation = { lat: -6.215, lng: 106.832, address: "Jl. Gatot Subroto" };

  // =========================================================================
  // USER PERSISTENCE & HELPERS
  // =========================================================================
  public getUsers(): User[] {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("servisin_users");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.map((u: any) => new User(u));
          }
        }
      } catch (e) {
        console.error("Error reading servisin_users:", e);
      }
    }
    return this.users;
  }

  public addUser(user: User): void {
    const list = this.getUsers();
    const existingIndex = list.findIndex((u) => u.id === user.id || u.phone === user.phone);
    if (existingIndex >= 0) {
      list[existingIndex] = user;
    } else {
      list.push(user);
    }
    this.users = list;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("servisin_users", JSON.stringify(list));
      } catch (e) {
        console.error("Error saving servisin_users:", e);
      }
    }
  }

  public getCurrentUser(): User {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("servisin_current_user");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && parsed.id) {
            return new User(parsed);
          }
        }
      } catch (e) {
        console.error("Error reading servisin_current_user:", e);
      }
    }
    const allUsers = this.getUsers();
    return allUsers[0] || this.users[0];
  }

  public setCurrentUser(user: User): void {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("servisin_current_user", JSON.stringify(user));
        localStorage.removeItem("servisin_active_vehicle_id");
      } catch (e) {
        console.error("Error saving servisin_current_user:", e);
      }
    }
  }

  public updateUserAvatar(userId: string, avatarUrl: string): User | undefined {
    const allUsers = this.getUsers();
    let updatedUser: User | undefined;

    const nextUsers = allUsers.map((u) => {
      if (u.id === userId) {
        const cloned = new User({ ...u, avatarUrl });
        updatedUser = cloned;
        return cloned;
      }
      return u;
    });

    this.users = nextUsers;

    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("servisin_users", JSON.stringify(nextUsers));
        const cur = this.getCurrentUser();
        if (cur.id === userId) {
          const updatedCur = new User({ ...cur, avatarUrl });
          updatedUser = updatedCur;
          localStorage.setItem("servisin_current_user", JSON.stringify(updatedCur));
        }
        window.dispatchEvent(new Event("servisin_profile_updated"));
      } catch (e) {
        console.error("Error updating user avatar:", e);
      }
    }

    return updatedUser;
  }

  public findUserByPhoneOrEmail(identifier: string): User | undefined {
    const allUsers = this.getUsers();
    const cleanPhone = identifier.replace(/[^0-9]/g, "");
    return allUsers.find(
      (u) =>
        u.email.toLowerCase() === identifier.toLowerCase() ||
        (cleanPhone.length >= 8 && u.phone.replace(/[^0-9]/g, "").includes(cleanPhone))
    );
  }

  // =========================================================================
  // VEHICLE PERSISTENCE & HELPERS
  // =========================================================================
  public getVehicles(userId?: string): Vehicle[] {
    let currentList = this.vehicles;
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("servisin_vehicles");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            currentList = parsed.map((v: any) => new Vehicle(v));
          }
        }
      } catch (e) {
        console.error("Error reading servisin_vehicles:", e);
      }
    }
    if (userId) {
      return currentList.filter((v) => v.userId === userId);
    }
    return currentList;
  }

  public setVehicles(list: Vehicle[]): void {
    this.vehicles = list;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("servisin_vehicles", JSON.stringify(list));
      } catch (e) {
        console.error("Error saving servisin_vehicles:", e);
      }
    }
  }

  public addVehicle(vehicle: Vehicle): void {
    const list = this.getVehicles();
    const existingIndex = list.findIndex(
      (v) => v.id === vehicle.id || v.licensePlate === vehicle.licensePlate
    );
    if (existingIndex >= 0) {
      list[existingIndex] = vehicle;
    } else {
      list.push(vehicle);
    }
    this.setVehicles(list);
  }

  public updateVehicle(
    vehicleId: string,
    updates: Partial<{
      brand: string;
      model: string;
      year: number;
      licensePlate: string;
      color: string;
      odometerKm: number;
      imageUrl: string;
    }>
  ): Vehicle | undefined {
    const list = this.getVehicles();
    let updatedVehicle: Vehicle | undefined;

    const nextList = list.map((v) => {
      if (v.id === vehicleId) {
        const cloned = new Vehicle({ ...v, ...updates });
        updatedVehicle = cloned;
        return cloned;
      }
      return v;
    });

    this.setVehicles(nextList);

    if (typeof window !== "undefined") {
      try {
        if (updates.imageUrl) {
          const rawOverrides = localStorage.getItem("servisin_vehicle_image_overrides");
          const overrides: Record<string, string> = rawOverrides ? JSON.parse(rawOverrides) : {};
          overrides[vehicleId] = updates.imageUrl;
          localStorage.setItem("servisin_vehicle_image_overrides", JSON.stringify(overrides));
        }
        window.dispatchEvent(new Event("servisin_vehicles_updated"));
      } catch (e) {
        console.error(e);
      }
    }

    return updatedVehicle;
  }

  public syncRemoteVehicles(remoteList: Vehicle[]): Vehicle[] {
    let overrides: Record<string, string> = {};
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("servisin_vehicle_image_overrides");
        if (raw) overrides = JSON.parse(raw);
      } catch {
        overrides = {};
      }
    }

    const merged = remoteList.map((v) => {
      if (overrides[v.id]) {
        return new Vehicle({ ...v, imageUrl: overrides[v.id] });
      }
      return v;
    });

    this.setVehicles(merged);
    return merged;
  }

  public setActiveVehicle(userId: string, vehicleId: string): void {
    const list = this.getVehicles();
    const updated = list.map((v) => {
      v.isActive = v.id === vehicleId;
      return v;
    });
    this.setVehicles(updated);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("servisin_active_vehicle_id", vehicleId);
      } catch (e) {
        console.error(e);
      }
    }
  }

  public getActiveVehicle(userId?: string): Vehicle | undefined {
    const list = this.getVehicles(userId);
    if (typeof window !== "undefined") {
      try {
        const storedActiveId = localStorage.getItem("servisin_active_vehicle_id");
        if (storedActiveId) {
          const found = list.find((v) => v.id === storedActiveId);
          if (found) return found;
        }
      } catch (e) {
        console.error(e);
      }
    }
    return list.find((v) => v.isActive) || list[0];
  }

  // =========================================================================
  // ORDER PERSISTENCE & HELPERS
  // =========================================================================
  public getOrders(): ServiceOrder[] {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("servisin_orders");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            return parsed.map((item: any) => new ServiceOrder(item));
          }
        }
      } catch (e) {
        console.error("Error reading servisin_orders:", e);
      }
    }
    return this.orders;
  }

  public addOrder(order: ServiceOrder): void {
    const currentOrders = this.getOrders();
    const existingIndex = currentOrders.findIndex((o) => o.id === order.id);
    if (existingIndex >= 0) {
      currentOrders[existingIndex] = order;
    } else {
      currentOrders.unshift(order);
    }
    this.orders = currentOrders;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("servisin_orders", JSON.stringify(currentOrders));
      } catch (e) {
        console.error("Error saving servisin_orders:", e);
      }
    }
  }

  public updateOrderStatus(orderId: string, status: any): void {
    const list = this.getOrders();
    const found = list.find((o) => o.id === orderId);
    if (found) {
      found.status = status;
    }
    this.orders = list;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("servisin_orders", JSON.stringify(list));
      } catch (e) {
        console.error("Error updating servisin_orders:", e);
      }
    }
  }

  // =========================================================================
  // WALLET & VIP
  // =========================================================================
  public customerWallet: CustomerWalletData = {
    balance: 0,
    pin: "123456",
    history: [],
  };
  public mechanicWallet: MechanicWalletData = {
    balance: 0,
    escrow: 0,
    dailyCompleted: 0,
    dailyTarget: 5,
    hoursOnline: "0j 0m",
    acceptanceRate: "100%",
    rating: 4.92,
    todayEarnings: 0,
    history: [],
  };

  private resolveCustomerId(userId?: string): string {
    if (userId) return userId;
    return this.getCurrentUser().id || "usr-cst-001";
  }

  public getCustomerBalance(userId?: string): number {
    const uid = this.resolveCustomerId(userId);
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem(`servisin_customer_balance_${uid}`);
      if (stored !== null) {
        return parseFloat(stored) || 0;
      }
      return 0;
    }
    return this.customerWallet.balance;
  }

  public topUpCustomerWallet(
    amount: number,
    method: string = "QRIS",
    userId?: string
  ): number {
    const uid = this.resolveCustomerId(userId);
    const current = this.getCustomerBalance(uid);
    const newBalance = current + amount;
    this.customerWallet.balance = newBalance;
    if (typeof window !== "undefined") {
      localStorage.setItem(`servisin_customer_balance_${uid}`, newBalance.toString());
      try {
        const historyKey = `servisin_wallet_history_${uid}`;
        const historyJson = localStorage.getItem(historyKey);
        const list: WalletTransaction[] = historyJson ? JSON.parse(historyJson) : [];
        list.unshift({
          id: "TOPUP-" + Date.now().toString(36).toUpperCase(),
          type: "TOPUP",
          amount: amount,
          description: `Top Up Saldo via ${method}`,
          timestamp: new Date().toLocaleString("id-ID", {
            dateStyle: "medium",
            timeStyle: "short",
          }),
          method,
        });
        localStorage.setItem(historyKey, JSON.stringify(list));
        window.dispatchEvent(new Event("servisin_wallet_updated"));
      } catch (e) {
        console.error(e);
      }
    }

    // Sync to Supabase Wallet table in background
    try {
      SupabaseService.topUpWallet(uid, amount, method).catch(() => {});
    } catch (e) {
      console.warn("Notice syncing topup to Supabase:", e);
    }

    return newBalance;
  }

  public deductCustomerWallet(
    amount: number,
    orderId?: string,
    userId?: string
  ): boolean {
    const uid = this.resolveCustomerId(userId);
    const current = this.getCustomerBalance(uid);
    if (current < amount) return false;
    const newBalance = current - amount;
    this.customerWallet.balance = newBalance;
    if (typeof window !== "undefined") {
      localStorage.setItem(`servisin_customer_balance_${uid}`, newBalance.toString());
      try {
        const historyKey = `servisin_wallet_history_${uid}`;
        const historyJson = localStorage.getItem(historyKey);
        const list: WalletTransaction[] = historyJson ? JSON.parse(historyJson) : [];
        list.unshift({
          id: "PAY-" + Date.now().toString(36).toUpperCase(),
          type: "PAYMENT",
          amount: -amount,
          description: `Pembayaran Servis #${orderId || "ORDER"}`,
          timestamp: new Date().toLocaleString("id-ID", {
            dateStyle: "medium",
            timeStyle: "short",
          }),
          orderId,
        });
        localStorage.setItem(historyKey, JSON.stringify(list));
        window.dispatchEvent(new Event("servisin_wallet_updated"));
      } catch (e) {
        console.error(e);
      }
    }

    // Sync to Supabase Wallet table in background
    try {
      SupabaseService.deductWallet(uid, amount, orderId).catch(() => {});
    } catch (e) {
      console.warn("Notice syncing deduct to Supabase:", e);
    }

    return true;
  }

  public getMechanicWalletData(mechanicId: string = "usr-mec-001"): MechanicWalletData {
    const mid = mechanicId || "usr-mec-001";
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem(`servisin_mechanic_wallet_${mid}`);
        if (stored) {
          const parsed = JSON.parse(stored) as Partial<MechanicWalletData>;
          return {
            balance: Number(parsed.balance) || 0,
            escrow: Number(parsed.escrow) || 0,
            dailyCompleted: Number(parsed.dailyCompleted) || 0,
            dailyTarget: Number(parsed.dailyTarget) || 5,
            hoursOnline: parsed.hoursOnline || "0j 0m",
            acceptanceRate: parsed.acceptanceRate || "100%",
            rating: Number(parsed.rating) || 4.92,
            todayEarnings: Number(parsed.todayEarnings) || 0,
            history: Array.isArray(parsed.history) ? parsed.history : [],
          };
        }
      } catch (e) {
        console.error("Error reading mechanic wallet:", e);
      }
      return {
        balance: 0,
        escrow: 0,
        dailyCompleted: 0,
        dailyTarget: 5,
        hoursOnline: "0j 0m",
        acceptanceRate: "100%",
        rating: 4.92,
        todayEarnings: 0,
        history: [],
      };
    }
    return this.mechanicWallet;
  }

  public creditMechanicWallet(
    mechanicId: string = "usr-mec-001",
    amount: number,
    orderId?: string,
    description: string = "Pembayaran Jasa Servis"
  ): MechanicWalletData {
    const mid = mechanicId || "usr-mec-001";
    const wallet = this.getMechanicWalletData(mid);
    const cleanAmount = Math.max(0, Number(amount) || 0);

    if (cleanAmount <= 0) return wallet;

    // Prevent duplicate credit for the same paid order
    if (
      orderId &&
      wallet.history.some((tx) => tx.type === "EARNING" && tx.orderId === orderId)
    ) {
      return wallet;
    }

    const updated: MechanicWalletData = {
      ...wallet,
      balance: wallet.balance + cleanAmount,
      todayEarnings: wallet.todayEarnings + cleanAmount,
      dailyCompleted: wallet.dailyCompleted + 1,
      history: [
        {
          id: "EARN-" + Date.now().toString(36).toUpperCase(),
          type: "EARNING",
          amount: cleanAmount,
          description: orderId ? `${description} (#${orderId})` : description,
          orderId,
          timestamp: new Date().toLocaleString("id-ID", {
            dateStyle: "medium",
            timeStyle: "short",
          }),
        },
        ...wallet.history,
      ],
    };

    this.mechanicWallet = updated;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(`servisin_mechanic_wallet_${mid}`, JSON.stringify(updated));
        window.dispatchEvent(new Event("servisin_mechanic_wallet_updated"));
      } catch (e) {
        console.error("Error saving mechanic wallet:", e);
      }
    }

    SupabaseService.creditWallet(
      mid,
      cleanAmount,
      orderId ? `${description} (#${orderId})` : description,
      orderId
    ).catch(() => {});

    return updated;
  }

  public withdrawMechanicWallet(
    mechanicId: string = "usr-mec-001",
    amount: number
  ): { success: boolean; wallet: MechanicWalletData; message?: string } {
    const mid = mechanicId || "usr-mec-001";
    const wallet = this.getMechanicWalletData(mid);
    const cleanAmount = Math.max(0, Number(amount) || 0);

    if (cleanAmount <= 0 || cleanAmount > wallet.balance) {
      return {
        success: false,
        wallet,
        message: "Saldo dompet mekanik tidak mencukupi.",
      };
    }

    const updated: MechanicWalletData = {
      ...wallet,
      balance: wallet.balance - cleanAmount,
      history: [
        {
          id: "WD-" + Date.now().toString(36).toUpperCase(),
          type: "PAYOUT",
          amount: -cleanAmount,
          description: "Penarikan Dana ke Rekening Bank",
          timestamp: new Date().toLocaleString("id-ID", {
            dateStyle: "medium",
            timeStyle: "short",
          }),
        },
        ...wallet.history,
      ],
    };

    this.mechanicWallet = updated;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(`servisin_mechanic_wallet_${mid}`, JSON.stringify(updated));
        window.dispatchEvent(new Event("servisin_mechanic_wallet_updated"));
      } catch (e) {
        console.error("Error saving mechanic payout:", e);
      }
    }

    return { success: true, wallet: updated };
  }

  public verifyCustomerPin(enteredPin: string): boolean {
    return enteredPin === (this.customerWallet.pin || "123456");
  }

  public getUserTier(userId?: string): "Regular" | "VIP" {
    const uid = this.resolveCustomerId(userId);
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem(`servisin_user_tier_${uid}`);
      if (stored === "VIP" || stored === "Regular") {
        return stored;
      }
    }
    const u = this.getUsers().find((u) => u.id === uid);
    return u?.tier || "Regular";
  }

  public setUserTier(tier: "Regular" | "VIP", userId?: string): void {
    const uid = this.resolveCustomerId(userId);
    const list = this.getUsers();
    const u = list.find((u) => u.id === uid);
    if (u) {
      u.tier = tier;
    }
    this.users = list;
    if (typeof window !== "undefined") {
      localStorage.setItem(`servisin_user_tier_${uid}`, tier);
      try {
        localStorage.setItem("servisin_users", JSON.stringify(list));
        const cur = this.getCurrentUser();
        if (cur.id === uid) {
          localStorage.setItem("servisin_current_user", JSON.stringify(new User({ ...cur, tier })));
        }
      } catch (e) {
        console.error(e);
      }
    }
  }
}

// Global singleton
declare global {
  // eslint-disable-next-line no-var
  var __servisinStore: ServisInDataStore | undefined;
}

export const dbStore = globalThis.__servisinStore || new ServisInDataStore();
if (process.env.NODE_ENV !== "production") {
  globalThis.__servisinStore = dbStore;
}
