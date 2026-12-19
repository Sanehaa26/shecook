"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatRupee, formatServing } from "@/lib/formatters";
import { useAuth } from "@/context/AuthContext";
import VoiceAssistantModal from "@/components/seller/VoiceAssistantModal";
import ImageDropzone from "@/components/seller/ImageDropzone";
import {
  ChefHat,
  Sparkles,
  ArrowLeft,
  ExternalLink,
  Mic,
  Plus,
  Star,
  ShoppingBag,
  IndianRupee,
  Utensils,
  Clock,
  CheckCircle2,
  Circle,
  Loader2,
  Truck,
  XCircle,
  X,
  Info,
  MapPin,
  Edit2,
  Trash2,
  AlertCircle,
  LogIn,
  Check,
  Banknote,
  CreditCard,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types for Seller Dashboard Data from MongoDB
// ---------------------------------------------------------------------------
interface MongoDish {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  portionSize: string;
  category: string;
  imageUrl: string;
  isAvailable: boolean;
  isActive: boolean;
  averageRating?: number;
  totalReviews?: number;
  createdAt: string;
  updatedAt: string;
}

interface MongoOrder {
  id: string;
  orderNumber: string;
  checkoutGroupId?: string | null;
  orderStatus: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentReference?: string | null;
  paidAt?: string | null;
  paymentFailureReason?: string | null;
  isDemoPayment?: boolean;
  items: Array<{
    dishId: string;
    dishName: string;
    price: number;
    portionSize: string;
    quantity: number;
    itemTotal: number;
  }>;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  deliveryDetails?: {
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
    locality?: string;
    city?: string;
    pincode?: string;
    landmark?: string;
  };
  customerNote?: string;
  createdAt: string;
  updatedAt?: string;
}

interface StatusCounts {
  all: number;
  pending: number;
  confirmed: number;
  preparing: number;
  ready: number;
  out_for_delivery: number;
  delivered: number;
  cancelled: number;
}

const ORDER_STATUS_FILTERS: Array<{ id: string; label: string }> = [
  { id: "all", label: "All Orders" },
  { id: "pending", label: "Pending" },
  { id: "confirmed", label: "Confirmed" },
  { id: "preparing", label: "Preparing" },
  { id: "ready", label: "Ready" },
  { id: "out_for_delivery", label: "Out for Delivery" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
];

// ---------------------------------------------------------------------------
// Helper Badges for Orders
// ---------------------------------------------------------------------------
function OrderStatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const map: Record<string, { icon: React.ReactNode; cls: string; label: string }> = {
    pending: {
      icon: <Circle className="w-3.5 h-3.5" />,
      cls: "bg-blue-50 text-blue-700 border-blue-200",
      label: "Pending",
    },
    confirmed: {
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      cls: "bg-indigo-50 text-indigo-700 border-indigo-200",
      label: "Confirmed",
    },
    preparing: {
      icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
      cls: "bg-amber-50 text-amber-800 border-amber-200",
      label: "Preparing",
    },
    ready: {
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
      label: "Ready for Pickup",
    },
    out_for_delivery: {
      icon: <Truck className="w-3.5 h-3.5" />,
      cls: "bg-purple-50 text-purple-800 border-purple-200",
      label: "Out for Delivery",
    },
    delivered: {
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      cls: "bg-[#EBF3EB] text-[#2C4A2D] border-[#CDE1CE]",
      label: "Delivered",
    },
    cancelled: {
      icon: <XCircle className="w-3.5 h-3.5" />,
      cls: "bg-stone-100 text-stone-600 border-stone-200",
      label: "Cancelled",
    },
  };
  const cfg = map[normalized] ?? {
    icon: <Circle className="w-3.5 h-3.5" />,
    cls: "bg-stone-100 text-stone-700 border-stone-200",
    label: status,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${cfg.cls}`}
    >
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

function PaymentMethodBadge({ method, isDemo }: { method: string; isDemo?: boolean }) {
  if (method === "ONLINE") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
        <CreditCard className="w-3 h-3 text-sky-600" />
        <span>Online Payment {isDemo ? "(Demo)" : ""}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-800 border border-orange-200">
      <Banknote className="w-3 h-3 text-orange-600" />
      <span>Cash on Delivery</span>
    </span>
  );
}

function PaymentStatusBadge({ status }: { status: string }) {
  const norm = status.toLowerCase();
  if (norm === "paid") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
        <Check className="w-3 h-3 text-emerald-600" />
        <span>Paid</span>
      </span>
    );
  }
  if (norm === "failed") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-red-50 text-red-800 border border-red-200">
        <AlertCircle className="w-3 h-3 text-red-600" />
        <span>Payment Failed</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
      <Clock className="w-3 h-3 text-amber-600" />
      <span>Payment Pending</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Main Seller Portal Component
// ---------------------------------------------------------------------------
export default function SellerPortalPage() {
  const { user, seller, isLoading: authLoading, login } = useAuth();

  // MongoDB Seller Data state
  const [dishes, setDishes] = useState<MongoDish[]>([]);
  const [orders, setOrders] = useState<MongoOrder[]>([]);
  const [selectedOrderStatus, setSelectedOrderStatus] = useState<string>("all");
  const [statusCounts, setStatusCounts] = useState<StatusCounts>({
    all: 0,
    pending: 0,
    confirmed: 0,
    preparing: 0,
    ready: 0,
    out_for_delivery: 0,
    delivered: 0,
    cancelled: 0,
  });
  const [totalRevenue, setTotalRevenue] = useState<number>(0);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [isOrdersLoading, setIsOrdersLoading] = useState<boolean>(false);
  const [isAvailable, setIsAvailable] = useState<boolean>(true);
  const [isFetchingData, setIsFetchingData] = useState<boolean>(true);

  // Status feedback toast
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Modals state
  const [showVoiceModal, setShowVoiceModal] = useState<boolean>(false);
  const [showAddDishModal, setShowAddDishModal] = useState<boolean>(false);
  const [editingDish, setEditingDish] = useState<MongoDish | null>(null);

  // Dish Form states (for Add / Edit)
  const [dishName, setDishName] = useState<string>("");
  const [dishDescription, setDishDescription] = useState<string>("");
  const [dishPrice, setDishPrice] = useState<string>("");
  const [dishPortionSize, setDishPortionSize] = useState<string>("Serves 1-2 (400g)");
  const [dishCategory, setDishCategory] = useState<string>("Curry");
  const [dishImageUrl, setDishImageUrl] = useState<string>("");
  const [isImageUploading, setIsImageUploading] = useState<boolean>(false);
  const [dishIsAvailable, setDishIsAvailable] = useState<boolean>(true);
  const [isDishSubmitting, setIsDishSubmitting] = useState<boolean>(false);
  const [dishModalError, setDishModalError] = useState<string | null>(null);

  // Quick demo login state
  const [demoLoginLoading, setDemoLoginLoading] = useState<string | null>(null);

  // Clear feedback after 4 seconds
  useEffect(() => {
    if (feedback) {
      const timer = setTimeout(() => setFeedback(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [feedback]);

  // Reusable order fetching function
  const fetchSellerOrders = async (statusFilter = selectedOrderStatus) => {
    setIsOrdersLoading(true);
    try {
      const url =
        statusFilter && statusFilter !== "all"
          ? `/api/seller/orders?status=${statusFilter}`
          : `/api/seller/orders`;
      const res = await fetch(url);
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setOrders(json.data || []);
        if (json.meta?.statusCounts) {
          setStatusCounts(json.meta.statusCounts);
        }
        if (typeof json.meta?.totalRevenue === "number") {
          setTotalRevenue(json.meta.totalRevenue);
        }
      }
    } catch (err) {
      console.error("Failed to fetch seller orders:", err);
    } finally {
      setIsOrdersLoading(false);
    }
  };

  const handleStatusFilterChange = (statusId: string) => {
    setSelectedOrderStatus(statusId);
    fetchSellerOrders(statusId);
  };

  const handleUpdateOrderStatus = async (
    orderId: string,
    newStatus?: string,
    collectCash?: boolean
  ) => {
    setUpdatingOrderId(orderId);
    try {
      const payload: Record<string, unknown> = {};
      if (newStatus) payload.orderStatus = newStatus;
      if (collectCash !== undefined) payload.collectCash = collectCash;

      const res = await fetch(`/api/seller/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        const errMsg = json?.error?.message || "Failed to update order.";
        setFeedback({
          type: "error",
          message: errMsg,
        });
        return;
      }

      setFeedback({
        type: "success",
        message: `Order #${json.data.orderNumber} successfully updated!`,
      });

      // Refresh orders list and counts
      await fetchSellerOrders(selectedOrderStatus);
    } catch {
      setFeedback({
        type: "error",
        message: "Network error while updating order.",
      });
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // Fetch real dishes and orders for authenticated seller from MongoDB on mount
  useEffect(() => {
    let isMounted = true;
    if (!user || user.role !== "seller") {
      return;
    }

    Promise.all([
      fetch("/api/seller/dishes").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/seller/orders").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/seller/me").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([dishesJson, ordersJson, meJson]) => {
        if (!isMounted) return;
        if (dishesJson?.success && Array.isArray(dishesJson.data)) {
          setDishes(dishesJson.data.filter((d: MongoDish) => d.isActive !== false));
        }
        if (ordersJson?.success && Array.isArray(ordersJson.data)) {
          setOrders(ordersJson.data);
          if (ordersJson.meta?.statusCounts) {
            setStatusCounts(ordersJson.meta.statusCounts);
          }
          if (typeof ordersJson.meta?.totalRevenue === "number") {
            setTotalRevenue(ordersJson.meta.totalRevenue);
          }
        }
        if (meJson?.success && meJson.data?.seller) {
          setIsAvailable(Boolean(meJson.data.seller.isAvailable));
        }
      })
      .catch((err) => {
        console.error("Failed to load seller data:", err);
      })
      .finally(() => {
        if (isMounted) {
          setIsFetchingData(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [user]);

  // =========================================================================
  // 1. Availability Management (Connected to MongoDB)
  // =========================================================================
  const handleToggleAvailability = async () => {
    const nextState = !isAvailable;
    // Optimistic UI update
    setIsAvailable(nextState);

    try {
      const res = await fetch("/api/seller/availability", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isAvailable: nextState }),
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        // Revert on failure
        setIsAvailable(!nextState);
        setFeedback({
          type: "error",
          message: json?.error?.message || "Failed to update availability in database.",
        });
        return;
      }

      setFeedback({
        type: "success",
        message: nextState
          ? "🟢 Kitchen is now OPEN for orders in the Customer Marketplace."
          : "🔴 Kitchen is now CLOSED. Customers cannot place new orders.",
      });
    } catch {
      setIsAvailable(!nextState);
      setFeedback({
        type: "error",
        message: "Network error while saving availability state.",
      });
    }
  };

  // =========================================================================
  // 2. Individual Dish Availability Toggle (Connected to MongoDB)
  // =========================================================================
  const handleToggleDishAvailability = async (dishId: string, currentVal: boolean) => {
    const nextVal = !currentVal;

    // Optimistic update
    setDishes((prev) =>
      prev.map((d) => (d.id === dishId ? { ...d, isAvailable: nextVal } : d))
    );

    try {
      const res = await fetch(`/api/seller/dishes/${dishId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isAvailable: nextVal }),
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        // Revert
        setDishes((prev) =>
          prev.map((d) => (d.id === dishId ? { ...d, isAvailable: currentVal } : d))
        );
        setFeedback({
          type: "error",
          message: json?.error?.message || "Failed to update dish availability.",
        });
        return;
      }

      setFeedback({
        type: "success",
        message: nextVal
          ? "Dish is now marked Available for customers."
          : "Dish marked as Sold Out.",
      });
    } catch {
      // Revert
      setDishes((prev) =>
        prev.map((d) => (d.id === dishId ? { ...d, isAvailable: currentVal } : d))
      );
      setFeedback({
        type: "error",
        message: "Network error while updating dish.",
      });
    }
  };

  // =========================================================================
  // 3. Dish Deactivation / Deletion (Connected to MongoDB)
  // =========================================================================
  const handleDeleteDish = async (dishId: string, name: string) => {
    if (!window.confirm(`Are you sure you want to deactivate "${name}" from your menu?`)) {
      return;
    }

    try {
      const res = await fetch(`/api/seller/dishes/${dishId}`, {
        method: "DELETE",
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        setFeedback({
          type: "error",
          message: json?.error?.message || "Failed to deactivate dish.",
        });
        return;
      }

      setDishes((prev) => prev.filter((d) => d.id !== dishId));
      setFeedback({
        type: "success",
        message: `"${name}" removed from active menu.`,
      });
    } catch {
      setFeedback({
        type: "error",
        message: "Network error while deactivating dish.",
      });
    }
  };

  // =========================================================================
  // 4. Modal Handlers: Open Add / Edit Dish
  // =========================================================================
  const openAddDishModal = () => {
    setEditingDish(null);
    setDishName("");
    setDishDescription("");
    setDishPrice("");
    setDishPortionSize("Serves 1-2 (400g)");
    setDishCategory("Curry");
    setDishImageUrl("");
    setIsImageUploading(false);
    setDishIsAvailable(true);
    setDishModalError(null);
    setShowAddDishModal(true);
  };

  const openEditDishModal = (dish: MongoDish) => {
    setEditingDish(dish);
    setDishName(dish.name);
    setDishDescription(dish.description || "");
    setDishPrice(dish.price.toString());
    setDishPortionSize(dish.portionSize);
    setDishCategory(dish.category);
    setDishImageUrl(dish.imageUrl || "");
    setIsImageUploading(false);
    setDishIsAvailable(dish.isAvailable);
    setDishModalError(null);
    setShowAddDishModal(true);
  };

  // =========================================================================
  // 5. Submit Add or Edit Dish Form
  // =========================================================================
  const handleSaveDish = async (e: React.FormEvent) => {
    e.preventDefault();
    setDishModalError(null);

    const priceNum = Number(dishPrice);
    if (!dishName.trim() || dishName.trim().length < 2) {
      setDishModalError("Dish name is required and must be at least 2 characters.");
      return;
    }
    if (isNaN(priceNum) || priceNum < 0) {
      setDishModalError("Price must be a valid non-negative number.");
      return;
    }
    if (!dishPortionSize.trim()) {
      setDishModalError("Portion size description is required.");
      return;
    }
    if (!dishCategory.trim()) {
      setDishModalError("Category is required.");
      return;
    }

    setIsDishSubmitting(true);

    try {
      if (editingDish) {
        // Edit existing dish
        const res = await fetch(`/api/seller/dishes/${editingDish.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: dishName.trim(),
            description: dishDescription.trim(),
            price: priceNum,
            portionSize: dishPortionSize.trim(),
            category: dishCategory.trim(),
            imageUrl: dishImageUrl.trim(),
            isAvailable: dishIsAvailable,
          }),
        });

        const json = await res.json().catch(() => null);
        setIsDishSubmitting(false);

        if (!res.ok || !json?.success) {
          setDishModalError(json?.error?.message || "Failed to update dish.");
          return;
        }

        // Update in state
        setDishes((prev) =>
          prev.map((d) => (d.id === editingDish.id ? { ...d, ...json.data } : d))
        );
        setShowAddDishModal(false);
        setFeedback({
          type: "success",
          message: `Dish "${dishName}" updated successfully in MongoDB.`,
        });
      } else {
        // Add new dish
        const res = await fetch("/api/seller/dishes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: dishName.trim(),
            description: dishDescription.trim(),
            price: priceNum,
            portionSize: dishPortionSize.trim(),
            category: dishCategory.trim(),
            imageUrl: dishImageUrl.trim(),
            isAvailable: dishIsAvailable,
          }),
        });

        const json = await res.json().catch(() => null);
        setIsDishSubmitting(false);

        if (!res.ok || !json?.success) {
          setDishModalError(json?.error?.message || "Failed to add dish.");
          return;
        }

        // Prepend new dish
        setDishes((prev) => [json.data, ...prev]);
        setShowAddDishModal(false);
        setFeedback({
          type: "success",
          message: `"${dishName}" added to your kitchen menu.`,
        });
      }
    } catch {
      setIsDishSubmitting(false);
      setDishModalError("Network error while saving dish.");
    }
  };

  // Helper for 1-click Demo Seller Switch / Login
  const handleQuickDemoLogin = async (email: string, pass: string) => {
    setDemoLoginLoading(email);
    const res = await login(email, pass);
    setDemoLoginLoading(null);
    if (!res.success) {
      setFeedback({
        type: "error",
        message: res.error || "Demo login failed. Make sure demo sellers are seeded.",
      });
    } else {
      setFeedback({
        type: "success",
        message: `Signed in as ${email}. Loaded kitchen profile from MongoDB.`,
      });
    }
  };

  // =========================================================================
  // Unauthenticated / Non-Seller State Guard
  // =========================================================================
  if (authLoading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8">
        <Loader2 className="w-10 h-10 animate-spin text-[#C85A32] mb-3" />
        <p className="text-sm font-semibold text-stone-600">
          Loading SheCook Kitchen Studio...
        </p>
      </div>
    );
  }

  if (!user || user.role !== "seller") {
    return (
      <div className="py-12 sm:py-16">
        <Container>
          <div className="max-w-2xl mx-auto bg-white rounded-3xl p-8 sm:p-10 border border-[#ECE5DC] shadow-sm text-center">
            <div className="w-16 h-16 rounded-2xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center mx-auto mb-4">
              <ChefHat className="w-8 h-8" />
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight mb-2">
              Food Seller Dashboard
            </h1>

            <p className="text-sm text-stone-600 mb-6 leading-relaxed">
              {user
                ? `You are currently signed in as "${user.name}" with a ${user.role.toUpperCase()} account. To manage a kitchen and dishes, please sign in with a Food Seller profile.`
                : "Welcome to the SheCook Chef Studio. Sign in with your Food Seller account to manage your kitchen menu, availability, and customer orders."}
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mb-8">
              <Link
                href="/login?redirect=/seller"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-3 px-6 rounded-xl bg-[#C85A32] hover:bg-[#B34E29] text-white font-semibold text-sm shadow-sm transition-colors"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In to Your Kitchen</span>
              </Link>
              <Link
                href="/register"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-3 px-6 rounded-xl bg-[#FAF7F2] hover:bg-[#F2ECE3] border border-[#ECE5DC] text-stone-800 font-semibold text-sm transition-colors"
              >
                <span>Register as a Food Seller</span>
              </Link>
            </div>

            {/* Quick Demo Login Box */}
            <div className="pt-6 border-t border-[#ECE5DC] text-left">
              <span className="text-xs font-bold uppercase tracking-wider text-stone-500 block mb-2">
                Quick Demo Seller Sign-In (Evaluation)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    handleQuickDemoLogin("chef.anita@shecook.com", "ChefAnita2026!")
                  }
                  disabled={demoLoginLoading !== null}
                  className="p-3 rounded-xl border border-stone-200 hover:border-[#C85A32] hover:bg-[#FAF7F2] text-left transition-all text-xs flex items-center justify-between cursor-pointer disabled:opacity-50"
                >
                  <div>
                    <div className="font-bold text-stone-900">
                      Chef Anita Sharma
                    </div>
                    <div className="text-[11px] text-stone-500">
                      Anita&apos;s Home Kitchen · Indiranagar
                    </div>
                  </div>
                  {demoLoginLoading === "chef.anita@shecook.com" ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#C85A32]" />
                  ) : (
                    <ArrowLeft className="w-4 h-4 text-[#C85A32] rotate-180" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleQuickDemoLogin("chef.priya@shecook.com", "ChefPriya2026!")
                  }
                  disabled={demoLoginLoading !== null}
                  className="p-3 rounded-xl border border-stone-200 hover:border-[#C85A32] hover:bg-[#FAF7F2] text-left transition-all text-xs flex items-center justify-between cursor-pointer disabled:opacity-50"
                >
                  <div>
                    <div className="font-bold text-stone-900">
                      Chef Priya Patel
                    </div>
                    <div className="text-[11px] text-stone-500">
                      Priya&apos;s Gujarati Rasoi · Koramangala
                    </div>
                  </div>
                  {demoLoginLoading === "chef.priya@shecook.com" ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#C85A32]" />
                  ) : (
                    <ArrowLeft className="w-4 h-4 text-[#C85A32] rotate-180" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </Container>
      </div>
    );
  }

  // Calculate live statistics
  const totalDishesCount = dishes.length;
  const availableDishesCount = dishes.filter((d) => d.isAvailable).length;
  const totalOrdersCount = statusCounts.all || orders.length;
  const activeOrdersCount =
    (statusCounts.pending || 0) +
    (statusCounts.confirmed || 0) +
    (statusCounts.preparing || 0) +
    (statusCounts.ready || 0) +
    (statusCounts.out_for_delivery || 0);
  const displayRevenue = totalRevenue > 0
    ? totalRevenue
    : orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const sellerRating = typeof seller?.averageRating === "number" ? seller.averageRating : 0;
  const sellerReviews = typeof seller?.totalReviews === "number" ? seller.totalReviews : 0;

  return (
    <div className="py-6 sm:py-10">
      <Container>
        {/* ================================================================
            STATUS FEEDBACK BANNER (Persistent Toast)
            ================================================================ */}
        {feedback && (
          <div
            className={`mb-6 p-4 rounded-2xl border flex items-center justify-between gap-3 text-sm font-semibold transition-all shadow-xs ${
              feedback.type === "success"
                ? "bg-[#EBF3EB] border-[#CDE1CE] text-[#2C4A2D]"
                : "bg-[#FDF0ED] border-[#F6D4C7] text-[#923A1A]"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {feedback.type === "success" ? (
                <Check className="w-5 h-5 text-[#547B55] shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 text-[#C85A32] shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 hover:opacity-75 focus:outline-none"
              aria-label="Dismiss message"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ================================================================
            NAVIGATION HEADER
            ================================================================ */}
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-[#C85A32] transition-colors group"
          >
            <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
            Back to Home
          </Link>

          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-stone-600 hidden sm:inline">
              Signed in: <span className="text-stone-900">{user.name}</span>
            </span>

            <Link
              href="/customer"
              className="inline-flex items-center gap-1.5 text-xs text-[#C85A32] hover:underline font-semibold bg-white px-3 py-1.5 rounded-xl border border-[#ECE5DC] shadow-2xs"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Customer View</span>
            </Link>
          </div>
        </div>

        {/* ================================================================
            1. REAL SELLER PROFILE GREETING (MongoDB Driven)
            ================================================================ */}
        <div className="bg-gradient-to-r from-[#FBEBE5] to-[#FAF7F2] rounded-3xl border border-[#ECE5DC] p-6 sm:p-8 mb-8 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-xs">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-white shadow-md shrink-0 bg-amber-100 flex items-center justify-center text-[#C85A32]">
              {seller?.profileImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={seller.profileImage}
                  alt={seller.displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <ChefHat className="w-10 h-10" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <Badge variant="terracotta" size="sm">
                  <ChefHat className="w-3 h-3 mr-1" />
                  Food Seller Studio
                </Badge>
                <Badge variant="outline" size="sm">
                  MongoDB Connected
                </Badge>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
                🙏 Namaste, {user.name}!
              </h1>
              <p className="text-sm text-stone-600 mt-0.5 flex items-center gap-1.5 flex-wrap">
                <MapPin className="w-3.5 h-3.5 text-[#C85A32] shrink-0" />
                <span className="font-semibold text-stone-800">
                  {seller?.displayName || `${user.name}'s Kitchen`}
                </span>
                <span className="text-stone-400">•</span>
                <span>{seller?.publicLocation || "Local Kitchen"}</span>
              </p>
            </div>
          </div>

          {/* Kitchen details */}
          <div className="bg-white/80 backdrop-blur-sm rounded-2xl border border-[#ECE5DC] p-4 max-w-xs text-xs text-stone-600 space-y-1 shadow-2xs">
            <div className="font-bold text-stone-800 text-sm flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#C85A32]" />
              Specialties
            </div>
            <p className="leading-relaxed">
              {seller?.cuisineTypes && seller.cuisineTypes.length > 0
                ? seller.cuisineTypes.join(", ")
                : "Home-style traditional food"}
            </p>
            <p className="text-[11px] text-stone-500 pt-1">
              {seller?.description || "Fresh home cooked meals prepared daily."}
            </p>
          </div>
        </div>

        {/* ================================================================
            2. AVAILABILITY MANAGEMENT (Persisted to Seller Collection)
            ================================================================ */}
        <div className="mb-8">
          <div
            className={`rounded-3xl border-2 p-6 sm:p-8 transition-all duration-300 shadow-xs ${
              isAvailable
                ? "bg-[#EBF3EB] border-[#547B55]"
                : "bg-stone-50 border-stone-300"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-4 h-4 rounded-full ${
                      isAvailable ? "bg-emerald-500 animate-pulse" : "bg-stone-400"
                    }`}
                  />
                  <span
                    className={`text-2xl sm:text-3xl font-extrabold ${
                      isAvailable ? "text-[#2C4A2D]" : "text-stone-700"
                    }`}
                  >
                    {isAvailable ? "Kitchen is OPEN 🟢" : "Kitchen is CLOSED 🔴"}
                  </span>
                </div>
                <p
                  className={`text-sm pl-7 ${
                    isAvailable ? "text-[#426343]" : "text-stone-500"
                  }`}
                >
                  {isAvailable
                    ? "Customers can see your menu and place orders in the Customer Marketplace."
                    : "Your kitchen is currently closed. Customer 'Add to Cart' is disabled for your dishes."}
                </p>
                <p className="text-xs text-stone-500 pl-7 mt-1 italic">
                  ⚡ Persisted in MongoDB: Changes apply immediately across all portals.
                </p>
              </div>

              {/* Big toggle button */}
              <div className="flex flex-col items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleAvailability}
                  className={`relative inline-flex h-12 w-24 items-center rounded-full shadow-md transition-all duration-300 focus:outline-none focus:ring-4 cursor-pointer ${
                    isAvailable
                      ? "bg-[#547B55] focus:ring-[#547B55]/30"
                      : "bg-stone-300 focus:ring-stone-400/30"
                  }`}
                  aria-label={
                    isAvailable
                      ? "Click to close kitchen"
                      : "Click to open kitchen"
                  }
                  aria-pressed={isAvailable}
                >
                  <span
                    className={`inline-block h-9 w-9 transform rounded-full bg-white shadow-lg transition-transform duration-300 ${
                      isAvailable ? "translate-x-14" : "translate-x-1.5"
                    }`}
                  />
                </button>

                <span
                  className={`text-xs font-bold uppercase tracking-wider px-4 py-1.5 rounded-full ${
                    isAvailable
                      ? "bg-[#547B55] text-white"
                      : "bg-stone-400 text-white"
                  }`}
                >
                  {isAvailable ? "Available" : "Unavailable"}
                </span>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-black/5 flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs text-stone-500">
                Seller ID: <code className="text-stone-700">{seller?.id}</code>
              </span>
              <Link
                href="/customer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C85A32] hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Verify on Customer Page</span>
              </Link>
            </div>
          </div>
        </div>

        {/* ================================================================
            COLLEGE PROJECT MENU REQUIREMENT BANNER (Requirement 4)
            ================================================================ */}
        {totalDishesCount < 5 ? (
          <div className="mb-8 p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-amber-900 shadow-2xs">
            <Info className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <span className="font-bold text-sm block text-amber-950">
                College Project Demo Notice: Minimum 5 Dishes Recommended
              </span>
              <p className="leading-relaxed">
                For the college evaluation, every active seller profile is recommended to have at least five dishes on their menu. You currently have{" "}
                <strong>{totalDishesCount} dish{totalDishesCount === 1 ? "" : "es"}</strong>.
                Click <strong>&quot;Add New Dish&quot;</strong> below to add your remaining dishes.
              </p>
            </div>
          </div>
        ) : (
          <div className="mb-8 p-3 px-4 rounded-xl bg-[#EBF3EB] border border-[#CDE1CE] flex items-center justify-between text-xs text-[#2C4A2D] font-medium">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#547B55]" />
              <span>
                <strong>College Demo Standard Met:</strong> Your kitchen has {totalDishesCount} dishes listed in MongoDB (5+ required for full onboarding).
              </span>
            </div>
          </div>
        )}

        {/* ================================================================
            3. REAL DATABASE SUMMARY STATISTICS
            ================================================================ */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
          <Card className="text-center p-5">
            <div className="w-12 h-12 rounded-xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center mx-auto mb-3">
              <Utensils className="w-6 h-6" />
            </div>
            <div className="text-3xl font-extrabold text-stone-900">
              {totalDishesCount}
            </div>
            <div className="text-xs text-stone-500 font-medium mt-1">
              Total Menu Dishes
            </div>
            <div className="text-[11px] text-stone-400 mt-0.5">
              {availableDishesCount} marked available
            </div>
          </Card>

          <Card className="text-center p-5">
            <div className="w-12 h-12 rounded-xl bg-[#EBF3EB] text-[#2C4A2D] flex items-center justify-center mx-auto mb-3">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <div className="text-3xl font-extrabold text-stone-900">
              {totalOrdersCount}
            </div>
            <div className="text-xs text-stone-500 font-medium mt-1">
              Total Orders
            </div>
            <div className="text-[11px] text-stone-400 mt-0.5">
              {activeOrdersCount} active / in prep
            </div>
          </Card>

          <Card className="text-center p-5">
            <div className="w-12 h-12 rounded-xl bg-stone-100 text-stone-700 flex items-center justify-center mx-auto mb-3">
              <IndianRupee className="w-6 h-6" />
            </div>
            <div className="text-2xl font-extrabold text-stone-900">
              {formatRupee(displayRevenue)}
            </div>
            <div className="text-xs text-stone-500 font-medium mt-1">
              Kitchen Revenue
            </div>
            <div className="text-[11px] text-stone-400 mt-0.5">
              From {totalOrdersCount} order(s)
            </div>
          </Card>

          <Card className="text-center p-5">
            <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto mb-3">
              <Star className="w-6 h-6 fill-current" />
            </div>
            {sellerReviews > 0 ? (
              <>
                <div className="text-3xl font-extrabold text-stone-900">
                  {sellerRating.toFixed(1)}
                </div>
                <div className="text-xs text-stone-500 font-medium mt-1">
                  Customer Rating
                </div>
                <div className="text-[11px] text-stone-400 mt-0.5">
                  {sellerReviews} verified review{sellerReviews === 1 ? "" : "s"}
                </div>
              </>
            ) : (
              <>
                <div className="text-sm font-bold text-stone-600 mt-2">
                  No reviews yet
                </div>
                <div className="text-xs text-stone-500 font-medium mt-1">
                  Customer Rating
                </div>
                <div className="text-[11px] text-stone-400 mt-0.5">
                  Awaiting first verified review
                </div>
              </>
            )}
          </Card>
        </div>

        {/* ================================================================
            4. MENU MANAGEMENT (Connected to MongoDB Dish Collection)
            ================================================================ */}
        <div className="mb-10">
          <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
            <div>
              <h2 className="text-xl font-bold text-stone-900">
                Your Dishes &amp; Menu
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                {dishes.length} active dishes in MongoDB · Click Edit, Delete, or toggle availability
              </p>
            </div>

            <Button
              variant="primary"
              size="md"
              onClick={openAddDishModal}
              className="shadow-sm"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              <span>Add New Dish</span>
            </Button>
          </div>

          {isFetchingData ? (
            <div className="bg-white rounded-2xl border border-[#ECE5DC] p-12 text-center text-stone-500">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#C85A32] mb-2" />
              <p className="text-sm">Loading dishes from MongoDB...</p>
            </div>
          ) : dishes.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#ECE5DC] p-12 text-center text-stone-500 space-y-3">
              <Utensils className="w-10 h-10 mx-auto text-stone-300" />
              <h3 className="font-bold text-stone-800 text-base">
                Your menu is currently empty
              </h3>
              <p className="text-xs text-stone-500 max-w-sm mx-auto">
                Start adding your delicious home-cooked specialties so customers can browse and order from your kitchen.
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={openAddDishModal}
                className="mt-2"
              >
                <Plus className="w-4 h-4 mr-1" />
                Add Your First Dish
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {dishes.map((dish) => {
                const dishAvailable = dish.isAvailable && isAvailable;

                return (
                  <div
                    key={dish.id}
                    className={`bg-white rounded-2xl border overflow-hidden shadow-xs transition-all duration-200 flex flex-col justify-between ${
                      !dishAvailable
                        ? "border-stone-200 opacity-80"
                        : "border-[#ECE5DC] hover:border-[#C85A32]/40 hover:shadow-md"
                    }`}
                  >
                    {/* Dish image & badges */}
                    <div>
                      <div className="relative h-44 bg-stone-100 overflow-hidden">
                        {dish.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={dish.imageUrl}
                            alt={dish.name}
                            className={`w-full h-full object-cover transition-transform duration-300 hover:scale-105 ${
                              !dishAvailable ? "grayscale-[30%]" : ""
                            }`}
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-stone-400 bg-stone-50">
                            <Utensils className="w-8 h-8 mb-1" />
                            <span className="text-[10px]">No photo uploaded</span>
                          </div>
                        )}

                        <div className="absolute top-2.5 left-2.5">
                          <Badge variant="outline" size="sm" className="bg-white/90 shadow-2xs font-semibold">
                            {dish.category}
                          </Badge>
                        </div>

                        <div className="absolute top-2.5 right-2.5">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              dish.isAvailable
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : "bg-stone-100 text-stone-500 border-stone-200"
                            }`}
                          >
                            {dish.isAvailable ? "Available" : "Sold Out"}
                          </span>
                        </div>
                      </div>

                      {/* Dish info */}
                      <div className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bold text-stone-900 text-sm leading-snug line-clamp-1">
                            {dish.name}
                          </h3>
                          <span className="font-extrabold text-[#C85A32] text-base shrink-0">
                            {formatRupee(dish.price)}
                          </span>
                        </div>

                        {dish.description && (
                          <p className="text-xs text-stone-600 line-clamp-2">
                            {dish.description}
                          </p>
                        )}

                        <div className="flex items-center justify-between text-xs text-stone-500 pt-1">
                          <span>{formatServing(dish.portionSize)}</span>
                          {dish.totalReviews && dish.totalReviews > 0 ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-stone-700 bg-amber-50 px-1.5 py-0.5 rounded text-[11px] border border-amber-200/60">
                              <Star className="w-3 h-3 text-amber-500 fill-current" />
                              <span>{(dish.averageRating || 0).toFixed(1)}</span>
                              <span className="text-[10px] text-stone-400 font-normal">({dish.totalReviews})</span>
                            </span>
                          ) : (
                            <span className="text-[11px] text-stone-400">No reviews yet</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action buttons (Edit, Delete, Toggle Availability) */}
                    <div className="p-4 pt-0 space-y-2">
                      <div className="pt-2 border-t border-[#F2ECE3] flex items-center justify-between gap-2">
                        <Button
                          variant={dish.isAvailable ? "outline" : "primary"}
                          size="sm"
                          onClick={() =>
                            handleToggleDishAvailability(dish.id, dish.isAvailable)
                          }
                          className="text-xs flex-1"
                        >
                          {dish.isAvailable ? "Mark Sold Out" : "Mark Available"}
                        </Button>

                        <button
                          type="button"
                          onClick={() => openEditDishModal(dish)}
                          className="p-1.5 rounded-xl border border-stone-200 text-stone-600 hover:text-[#C85A32] hover:border-[#C85A32] transition-colors"
                          title="Edit Dish"
                          aria-label="Edit dish"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteDish(dish.id, dish.name)}
                          className="p-1.5 rounded-xl border border-stone-200 text-stone-600 hover:text-red-600 hover:border-red-300 transition-colors"
                          title="Deactivate Dish"
                          aria-label="Deactivate dish"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ================================================================
            5. ORDERS SECTION (Connected to Order Collection)
            ================================================================ */}
        <div className="mb-10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-stone-900">
                  Kitchen Orders ({statusCounts.all})
                </h2>
                <Badge variant="outline" size="sm">
                  MongoDB Orders
                </Badge>
              </div>
              <p className="text-xs text-stone-500 mt-0.5">
                Manage live orders, monitor prep stages, and record Cash on Delivery collections.
              </p>
            </div>

            <button
              type="button"
              onClick={() => fetchSellerOrders(selectedOrderStatus)}
              disabled={isOrdersLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 bg-white text-stone-600 hover:text-stone-900 hover:border-stone-300 text-xs font-semibold shadow-2xs self-start sm:self-auto cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isOrdersLoading ? "animate-spin text-[#C85A32]" : ""}`} />
              <span>Refresh Orders</span>
            </button>
          </div>

          {/* Status Filter Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-5 no-scrollbar">
            {ORDER_STATUS_FILTERS.map((f) => {
              const count = statusCounts[f.id as keyof StatusCounts] ?? 0;
              const isSelected = selectedOrderStatus === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleStatusFilterChange(f.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[#2C4A2D] text-white shadow-xs"
                      : "bg-white text-stone-600 border border-stone-200 hover:border-stone-300 hover:bg-stone-50"
                  }`}
                >
                  <span>{f.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : "bg-stone-100 text-stone-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Orders Content */}
          {isOrdersLoading ? (
            <div className="bg-white rounded-2xl border border-[#ECE5DC] p-10 text-center text-stone-500">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#C85A32] mb-2" />
              <p className="text-xs">Loading orders from MongoDB...</p>
            </div>
          ) : orders.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#ECE5DC] p-8 text-center text-stone-500 text-sm space-y-2">
              <ShoppingBag className="w-8 h-8 mx-auto text-stone-300" />
              <p className="font-semibold text-stone-700">
                {selectedOrderStatus === "all"
                  ? "No customer orders yet."
                  : `No orders in "${selectedOrderStatus}" status.`}
              </p>
              <p className="text-xs text-stone-400 max-w-sm mx-auto">
                {selectedOrderStatus === "all"
                  ? "Orders placed for your kitchen dishes will appear here with customer delivery details and item breakdowns."
                  : "When orders transition to this stage they will be displayed here."}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => {
                const customerName =
                  order.deliveryDetails?.customerName || order.customerName || "Customer";
                const customerPhone =
                  order.deliveryDetails?.customerPhone || order.customerPhone || "";
                const deliveryAddress =
                  order.deliveryDetails?.deliveryAddress || order.deliveryAddress || "";
                const locality = order.deliveryDetails?.locality || "";
                const city = order.deliveryDetails?.city || "";
                const pincode = order.deliveryDetails?.pincode || "";
                const landmark = order.deliveryDetails?.landmark || "";
                const isOnlineUnpaid =
                  order.paymentMethod === "ONLINE" && order.paymentStatus !== "paid";
                const isCodPending =
                  order.paymentMethod === "COD" && order.paymentStatus === "pending";
                const isUpdating = updatingOrderId === order.id;

                return (
                  <div
                    key={order.id}
                    className="bg-white rounded-2xl border border-[#ECE5DC] p-5 shadow-xs space-y-4"
                  >
                    {/* Header Row: Order Number, Date, and Badges */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#ECE5DC]">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center shrink-0">
                          <ShoppingBag className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-bold text-stone-900 text-sm flex items-center gap-2">
                            <span>Order #{order.orderNumber}</span>
                            {order.checkoutGroupId && (
                              <span className="text-[10px] text-stone-400 font-mono">
                                (Group: {order.checkoutGroupId.slice(-6)})
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-stone-500 flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3 text-stone-400" />
                            <span>{new Date(order.createdAt).toLocaleString()}</span>
                          </div>
                        </div>
                      </div>

                      {/* Status Badges Cluster */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <OrderStatusBadge status={order.orderStatus} />
                        <PaymentMethodBadge
                          method={order.paymentMethod}
                          isDemo={order.isDemoPayment}
                        />
                        <PaymentStatusBadge status={order.paymentStatus} />
                      </div>
                    </div>

                    {/* Customer & Delivery Address Card */}
                    <div className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-xl p-3 space-y-1.5">
                      <div className="flex items-start gap-2">
                        <MapPin className="w-4 h-4 text-[#C85A32] shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <div className="font-semibold text-stone-800">
                            {customerName}
                            {customerPhone && (
                              <>
                                <span className="text-stone-400 font-normal"> • </span>
                                <span className="font-mono text-stone-700">{customerPhone}</span>
                              </>
                            )}
                          </div>
                          <div className="text-stone-600 mt-0.5">
                            {deliveryAddress}
                            {locality ? `, ${locality}` : ""}
                            {city ? `, ${city}` : ""}
                            {pincode ? ` - ${pincode}` : ""}
                          </div>
                          {landmark && (
                            <div className="text-stone-500 text-[11px] mt-0.5">
                              Landmark: {landmark}
                            </div>
                          )}
                        </div>
                      </div>

                      {order.customerNote && (
                        <div className="mt-2 pt-2 border-t border-stone-200/70 text-amber-900 bg-amber-50/70 rounded-lg p-2 text-xs italic">
                          💬 &ldquo;{order.customerNote}&rdquo;
                        </div>
                      )}
                    </div>

                    {/* Ordered Items List */}
                    <div className="bg-[#FAF7F2] rounded-xl p-3.5 space-y-2 text-xs">
                      <div className="font-semibold text-stone-700 pb-1 border-b border-[#ECE5DC] flex justify-between">
                        <span>
                          Ordered Items ({order.items.reduce((acc, i) => acc + i.quantity, 0)})
                        </span>
                        <span>Item Subtotal</span>
                      </div>
                      {order.items.map((item, idx) => (
                        <div key={idx} className="flex items-center justify-between text-stone-700">
                          <div>
                            <span className="font-semibold text-stone-900">{item.quantity}×</span>{" "}
                            <span className="font-medium text-stone-800">{item.dishName}</span>{" "}
                            <span className="text-stone-500">({item.portionSize})</span>
                          </div>
                          <div className="font-medium text-stone-800">
                            {formatRupee(item.itemTotal)}
                          </div>
                        </div>
                      ))}

                      <div className="pt-2 border-t border-[#ECE5DC] space-y-1">
                        <div className="flex justify-between text-stone-500">
                          <span>Subtotal</span>
                          <span>{formatRupee(order.subtotal)}</span>
                        </div>
                        <div className="flex justify-between text-stone-500">
                          <span>Delivery Fee</span>
                          <span>
                            {order.deliveryFee > 0 ? formatRupee(order.deliveryFee) : "Free"}
                          </span>
                        </div>
                        <div className="pt-1 border-t border-[#ECE5DC] flex justify-between font-bold text-stone-900 text-sm">
                          <span>Final Total ({order.paymentMethod})</span>
                          <span className="text-[#C85A32]">{formatRupee(order.totalAmount)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Contextual Lifecycle & Cash Collection Actions */}
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                      {/* PENDING STATE */}
                      {order.orderStatus === "pending" && (
                        <>
                          {isOnlineUnpaid ? (
                            <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200">
                              <div className="flex items-center gap-2 text-xs text-amber-800">
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                <span>
                                  <strong>Awaiting Online Payment:</strong> Customer has not yet completed payment. Food preparation cannot start until payment is confirmed.
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={true}
                                  className="text-xs opacity-50 cursor-not-allowed"
                                  title="Online payment required before order can be accepted"
                                >
                                  Accept Order (Unpaid)
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={isUpdating}
                                  onClick={() => handleUpdateOrderStatus(order.id, "cancelled")}
                                  className="text-xs text-red-600 hover:text-red-700 hover:border-red-300"
                                >
                                  {isUpdating ? <Loader2 className="w-3 h-3 animate-spin" /> : "Reject Order"}
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 w-full sm:w-auto">
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={isUpdating}
                                onClick={() => handleUpdateOrderStatus(order.id, "confirmed")}
                                className="text-xs bg-[#2C4A2D] hover:bg-[#233B24]"
                              >
                                {isUpdating ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                                )}
                                <span>Accept Order</span>
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={isUpdating}
                                onClick={() => handleUpdateOrderStatus(order.id, "cancelled")}
                                className="text-xs text-red-600 hover:text-red-700 hover:border-red-300"
                              >
                                <span>Reject Order</span>
                              </Button>
                            </div>
                          )}
                        </>
                      )}

                      {/* CONFIRMED STATE */}
                      {order.orderStatus === "confirmed" && (
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={isUpdating}
                            onClick={() => handleUpdateOrderStatus(order.id, "preparing")}
                            className="text-xs bg-[#C85A32] hover:bg-[#B34E29]"
                          >
                            {isUpdating ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                            ) : (
                              <ChefHat className="w-3.5 h-3.5 mr-1" />
                            )}
                            <span>Start Cooking (Preparing)</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isUpdating}
                            onClick={() => handleUpdateOrderStatus(order.id, "cancelled")}
                            className="text-xs text-stone-500 hover:text-red-600"
                          >
                            <span>Cancel Order</span>
                          </Button>
                        </div>
                      )}

                      {/* PREPARING STATE */}
                      {order.orderStatus === "preparing" && (
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={isUpdating}
                            onClick={() => handleUpdateOrderStatus(order.id, "ready")}
                            className="text-xs bg-[#2C4A2D] hover:bg-[#233B24]"
                          >
                            {isUpdating ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                            ) : (
                              <Check className="w-3.5 h-3.5 mr-1" />
                            )}
                            <span>Mark Ready for Pickup</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isUpdating}
                            onClick={() => handleUpdateOrderStatus(order.id, "cancelled")}
                            className="text-xs text-stone-500 hover:text-red-600"
                          >
                            <span>Cancel Order</span>
                          </Button>
                        </div>
                      )}

                      {/* READY STATE */}
                      {order.orderStatus === "ready" && (
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={isUpdating}
                            onClick={() => handleUpdateOrderStatus(order.id, "out_for_delivery")}
                            className="text-xs bg-purple-700 hover:bg-purple-800"
                          >
                            {isUpdating ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                            ) : (
                              <Truck className="w-3.5 h-3.5 mr-1" />
                            )}
                            <span>Hand Over for Delivery</span>
                          </Button>
                        </div>
                      )}

                      {/* OUT FOR DELIVERY STATE */}
                      {order.orderStatus === "out_for_delivery" && (
                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                          {isCodPending ? (
                            <>
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={isUpdating}
                                onClick={() => handleUpdateOrderStatus(order.id, "delivered", true)}
                                className="text-xs bg-[#2C4A2D] hover:bg-[#233B24]"
                              >
                                {isUpdating ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                                ) : (
                                  <Banknote className="w-3.5 h-3.5 mr-1" />
                                )}
                                <span>Mark Delivered &amp; Cash Collected ({formatRupee(order.totalAmount)})</span>
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={isUpdating}
                                onClick={() => handleUpdateOrderStatus(order.id, "delivered", false)}
                                className="text-xs text-stone-600"
                              >
                                <span>Mark Delivered (Cash Uncollected)</span>
                              </Button>
                            </>
                          ) : (
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={isUpdating}
                              onClick={() => handleUpdateOrderStatus(order.id, "delivered")}
                              className="text-xs bg-[#2C4A2D] hover:bg-[#233B24]"
                            >
                              {isUpdating ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                              )}
                              <span>Mark Delivered</span>
                            </Button>
                          )}
                        </div>
                      )}

                      {/* DELIVERED STATE */}
                      {order.orderStatus === "delivered" && (
                        <div className="flex items-center justify-between w-full">
                          {isCodPending ? (
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 w-full p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                              <div className="flex items-center gap-2 text-xs text-amber-800">
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                <span>
                                  <strong>Cash Uncollected:</strong> Delivered, but cash collection is still pending.
                                </span>
                              </div>
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={isUpdating}
                                onClick={() => handleUpdateOrderStatus(order.id, undefined, true)}
                                className="text-xs bg-[#2C4A2D] hover:bg-[#233B24] shrink-0"
                              >
                                {isUpdating ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                                ) : (
                                  <Banknote className="w-3.5 h-3.5 mr-1" />
                                )}
                                <span>Confirm Cash Collection ({formatRupee(order.totalAmount)})</span>
                              </Button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2C4A2D]">
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Delivered &amp; Payment Settled</span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* CANCELLED STATE */}
                      {order.orderStatus === "cancelled" && (
                        <div className="inline-flex items-center gap-1.5 text-xs text-stone-500 font-medium">
                          <XCircle className="w-4 h-4 text-stone-400" />
                          <span>This order was cancelled</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ================================================================
            6. VOICE ASSISTANT BUTTON (Connected to Multilingual Assistant)
            ================================================================ */}
        <div className="bg-gradient-to-br from-stone-900 via-[#2E2825] to-[#1F1A18] rounded-3xl p-7 sm:p-10 text-white border border-stone-800 shadow-xl mb-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#C85A32]/30 text-[#F6D4C7] border border-[#C85A32]/40 text-xs font-semibold">
                <Mic className="w-3.5 h-3.5 text-[#F6D4C7] animate-pulse" />
                <span>Multilingual AI Assistant · Live</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-white">
                Your Hands-Free Voice Assistant 🎙️
              </h2>
              <p className="text-sm text-stone-300 leading-relaxed max-w-lg">
                Manage your dishes, toggle availability, and check orders —
                all by speaking naturally in English, हिंदी, मराठी, or ગુજરાતી,
                or typing your commands hands-free!
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowVoiceModal(true)}
              className="flex items-center gap-3 bg-[#C85A32] hover:bg-[#B04B25] text-white px-6 py-4 rounded-2xl shadow-lg transition-all duration-200 cursor-pointer shrink-0 group font-semibold"
              aria-label="Open voice assistant"
            >
              <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center group-hover:scale-110 transition-transform">
                <Mic className="w-5 h-5 animate-pulse" />
              </div>
              <div className="text-left">
                <div className="font-bold text-base">Open Voice Assistant</div>
                <div className="text-xs text-white/70">English · हिंदी · मराठी · ગુજરાતી</div>
              </div>
            </button>
          </div>
        </div>
      </Container>

      {/* ==================================================================
          AUTHENTICATED SELLER MULTILINGUAL VOICE ASSISTANT MODAL
          ================================================================== */}
      {showVoiceModal && (
        <VoiceAssistantModal
          isOpen={showVoiceModal}
          onClose={() => setShowVoiceModal(false)}
          sellerName={seller?.displayName || user?.name || "Home Chef"}
        />
      )}

      {/* ==================================================================
          ADD / EDIT DISH MODAL (Connected to MongoDB Backend API)
          ================================================================== */}
      {showAddDishModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto border border-[#ECE5DC] shadow-2xl animate-scale-in my-8">
            <div className="p-6 border-b border-[#ECE5DC] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center">
                  <Utensils className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-stone-900 text-base">
                    {editingDish ? "Edit Dish" : "Add New Dish to Menu"}
                  </h3>
                  <p className="text-xs text-stone-500">
                    Saves directly to your MongoDB seller profile
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddDishModal(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDish} className="p-6 space-y-4">
              {dishModalError && (
                <div className="p-3.5 rounded-xl bg-[#FDF0ED] border border-[#F6D4C7] text-xs text-[#923A1A] font-medium flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-[#C85A32] shrink-0" />
                  <span>{dishModalError}</span>
                </div>
              )}

              {/* Name */}
              <div>
                <label
                  htmlFor="dishName"
                  className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1"
                >
                  Dish Name *
                </label>
                <input
                  id="dishName"
                  type="text"
                  required
                  value={dishName}
                  onChange={(e) => setDishName(e.target.value)}
                  placeholder="e.g. Shahi Paneer with Butter Kulcha"
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 bg-white"
                />
              </div>

              {/* Description */}
              <div>
                <label
                  htmlFor="dishDesc"
                  className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1"
                >
                  Description
                </label>
                <textarea
                  id="dishDesc"
                  rows={2}
                  value={dishDescription}
                  onChange={(e) => setDishDescription(e.target.value)}
                  placeholder="Fresh ingredients, preparation style, spice level..."
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 bg-white"
                />
              </div>

              {/* Price & Portion Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="dishPrice"
                    className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1"
                  >
                    Price (₹ INR) *
                  </label>
                  <input
                    id="dishPrice"
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={dishPrice}
                    onChange={(e) => setDishPrice(e.target.value)}
                    placeholder="250"
                    className="w-full px-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="dishPortion"
                    className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1"
                  >
                    Portion Size *
                  </label>
                  <input
                    id="dishPortion"
                    type="text"
                    required
                    value={dishPortionSize}
                    onChange={(e) => setDishPortionSize(e.target.value)}
                    placeholder="e.g. Serves 1-2 (450g)"
                    className="w-full px-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 bg-white"
                  />
                </div>
              </div>

              {/* Category */}
              <div>
                <label
                  htmlFor="dishCategory"
                  className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1"
                >
                  Category *
                </label>
                <select
                  id="dishCategory"
                  value={dishCategory}
                  onChange={(e) => setDishCategory(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] text-sm text-stone-900 bg-white"
                >
                  <option value="Curry">Curry &amp; Gravy</option>
                  <option value="Biryani">Biryani &amp; Rice</option>
                  <option value="Thali">Thali &amp; Meals</option>
                  <option value="Breads">Roti &amp; Breads</option>
                  <option value="Snacks">Snacks &amp; Chaat</option>
                  <option value="Breakfast">Breakfast</option>
                  <option value="Dessert">Mithai &amp; Dessert</option>
                  <option value="Beverages">Beverages</option>
                </select>
              </div>

              {/* Dish Photo Drag & Drop */}
              <div>
                <label
                  htmlFor="dishImageFile"
                  className="block text-xs font-semibold uppercase tracking-wider text-stone-700 mb-1.5"
                >
                  Dish Photo (optional)
                </label>
                <ImageDropzone
                  value={dishImageUrl}
                  onChange={setDishImageUrl}
                  onUploadingChange={setIsImageUploading}
                  disabled={isDishSubmitting}
                />
              </div>

              {/* Availability checkbox */}
              <div className="pt-2 flex items-center gap-2">
                <input
                  id="dishAvailableCheckbox"
                  type="checkbox"
                  checked={dishIsAvailable}
                  onChange={(e) => setDishIsAvailable(e.target.checked)}
                  className="w-4 h-4 text-[#C85A32] rounded focus:ring-[#C85A32] border-stone-300"
                />
                <label
                  htmlFor="dishAvailableCheckbox"
                  className="text-xs text-stone-700 font-medium cursor-pointer"
                >
                  Mark as Available Today (customers can order immediately)
                </label>
              </div>

              {/* Buttons */}
              <div className="pt-4 border-t border-[#ECE5DC] flex gap-3">
                <Button
                  type="button"
                  variant="outline"
                  fullWidth
                  onClick={() => setShowAddDishModal(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  fullWidth
                  disabled={isDishSubmitting || isImageUploading}
                >
                  {isDishSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                      <span>Saving to MongoDB...</span>
                    </>
                  ) : isImageUploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                      <span>Uploading Photo...</span>
                    </>
                  ) : (
                    <span>{editingDish ? "Save Changes" : "Publish Dish"}</span>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
