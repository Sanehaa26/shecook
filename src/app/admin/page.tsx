"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { formatRupee } from "@/lib/formatters";
import {
  LayoutDashboard,
  Users,
  Utensils,
  ShoppingBag,
  Star,
  ShieldCheck,
  IndianRupee,
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  CheckCircle2,
  Circle,
  AlertTriangle,
  Activity,
  PieChart,
  Clock,
  MapPin,
  Search,
  Filter,
  RefreshCw,
  PowerOff,
  Check,
  Lock,
  LogOut,
  LogIn,
  Loader2,
  X,
  AlertCircle,
  Eye,
  EyeOff,
  ChevronLeft,
  RotateCcw,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types for Admin MongoDB Data
// ---------------------------------------------------------------------------
type AdminView = "dashboard" | "sellers" | "dishes" | "orders" | "reviews";

interface AdminStats {
  users: {
    total: number;
    customers: number;
    sellers: number;
  };
  sellers: {
    total: number;
    available: number;
  };
  dishes: {
    total: number;
    activeAndAvailable: number;
  };
  orders: {
    total: number;
  };
  averageRating: number;
}

interface AdminSellerUser {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  accountStatus: "active" | "suspended";
  createdAt: string;
}

interface AdminSeller {
  _id: string;
  userId?: AdminSellerUser;
  displayName: string;
  description: string;
  cuisineTypes: string[];
  publicLocation: string;
  profileImage?: string;
  isAvailable: boolean;
  averageRating: number;
  totalReviews: number;
  createdAt: string;
  updatedAt: string;
}

interface AdminDish {
  _id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  portionSize: string;
  category: string;
  imageUrl?: string;
  isAvailable: boolean;
  isActive: boolean;
  averageRating?: number;
  totalReviews?: number;
  sellerId?: {
    _id: string;
    displayName: string;
    publicLocation?: string;
    isAvailable: boolean;
  };
  createdAt: string;
  updatedAt: string;
}

interface AdminOrderStatusHistory {
  previousStatus: string;
  newStatus: string;
  timestamp: string;
  actorRole: "customer" | "seller" | "admin" | "system";
  actorName?: string;
  reason?: string;
}

interface AdminOrder {
  _id: string;
  orderNumber: string;
  checkoutGroupId?: string | null;
  customerId?: {
    _id: string;
    name: string;
    email: string;
    phone?: string;
    accountStatus?: string;
  };
  sellerId?: {
    _id: string;
    displayName: string;
    publicLocation?: string;
    cuisineTypes?: string[];
  };
  items: Array<{
    dishId: string;
    dishNameSnapshot: string;
    priceSnapshot: number;
    portionSizeSnapshot: string;
    quantity: number;
    itemTotal: number;
  }>;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  orderStatus: string;
  paymentMethod: string;
  paymentStatus: string;
  deliveryDetails?: {
    customerName?: string;
    customerPhone?: string;
    deliveryAddress?: string;
    locality?: string;
    city?: string;
    pincode?: string;
    landmark?: string;
  };
  customerNote?: string;
  paymentReference?: string | null;
  paidAt?: string | null;
  paymentFailureReason?: string | null;
  isDemoPayment?: boolean;
  statusHistory?: AdminOrderStatusHistory[];
  createdAt: string;
  updatedAt?: string;
}

interface AdminOrderOverviewStats {
  totalOrders: number;
  pendingOrders: number;
  confirmedOrders: number;
  preparingOrders: number;
  readyOrders: number;
  outForDeliveryOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  codOrders: number;
  onlineOrders: number;
  paidPaymentsCount: number;
  pendingPaymentsCount: number;
  failedPaymentsCount: number;
  refundedPaymentsCount: number;
  simulatedDemoVolume: number;
  isSimulatedVolumeOnly: boolean;
}

interface OrderPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

interface AdminReviewStats {
  total: number;
  pending: number;
  published: number;
  hidden: number;
  verified: number;
}

interface AdminReviewItem {
  id: string;
  rating: number;
  comment: string;
  isVerifiedPurchase: boolean;
  reviewStatus: "pending" | "published" | "hidden";
  customer: {
    id: string;
    name: string;
    email: string;
  };
  seller: {
    id: string;
    displayName: string;
    publicLocation: string;
  };
  dish: {
    id: string;
    name: string;
    price: number;
    portionSize: string;
    imageUrl?: string;
  };
  order: {
    id: string;
    orderNumber: string;
    orderStatus: string;
    paymentStatus: string;
    createdAt?: string;
  };
  moderation: {
    moderatedBy?: string | null;
    moderatedAt?: string | null;
    moderationNote?: string | null;
  };
  createdAt: string;
  updatedAt: string;
}

interface ReviewPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

// ---------------------------------------------------------------------------
// StatCard UI Component
// ---------------------------------------------------------------------------
function StatCard({
  icon,
  label,
  value,
  sub,
  accent = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between mb-3">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center ${
            accent
              ? "bg-[#FBEBE5] text-[#C85A32]"
              : "bg-stone-100 text-stone-600"
          }`}
        >
          {icon}
        </div>
      </div>
      <div className="text-2xl sm:text-3xl font-extrabold text-stone-900 leading-none">
        {value}
      </div>
      <div className="text-xs font-semibold text-stone-500 uppercase tracking-wider mt-1.5">
        {label}
      </div>
      {sub && (
        <div
          className={`text-[11px] mt-1 font-medium ${
            accent ? "text-[#C85A32]" : "text-stone-400"
          }`}
        >
          {sub}
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Category Chart — pure CSS bar chart
// ---------------------------------------------------------------------------
function CategoryChart({ dishes }: { dishes: AdminDish[] }) {
  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    dishes.forEach((d) => {
      const cat = d.category || "Other";
      map[cat] = (map[cat] ?? 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [dishes]);

  if (counts.length === 0) {
    return (
      <div className="py-8 text-center text-xs text-stone-400">
        No dish categories recorded in database yet.
      </div>
    );
  }

  const max = counts[0]?.[1] ?? 1;
  const palette = [
    "#C85A32",
    "#547B55",
    "#A0785A",
    "#6B7FCC",
    "#C8A832",
    "#C85A7A",
  ];

  return (
    <div className="space-y-3">
      {counts.map(([cat, count], i) => (
        <div key={cat} className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-stone-700 font-medium">{cat}</span>
            <span className="text-stone-500 font-semibold tabular-nums">
              {count} dish{count !== 1 ? "es" : ""}
            </span>
          </div>
          <div className="h-2.5 bg-stone-100 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${(count / max) * 100}%`,
                backgroundColor: palette[i % palette.length],
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Availability Donut (SVG)
// ---------------------------------------------------------------------------
function AvailabilityDonut({
  available,
  total,
}: {
  available: number;
  total: number;
}) {
  const r = 38;
  const circ = 2 * Math.PI * r;
  const pct = total === 0 ? 0 : available / total;
  const dash = pct * circ;

  return (
    <div className="flex items-center gap-5">
      <svg width="100" height="100" className="shrink-0 -rotate-90">
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="#F2ECE3"
          strokeWidth="10"
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="#547B55"
          strokeWidth="10"
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
        />
      </svg>
      <div className="space-y-1.5">
        <div className="text-3xl font-extrabold text-stone-900">
          {available}
          <span className="text-base text-stone-400 font-normal">/{total}</span>
        </div>
        <div className="text-xs text-stone-500">Kitchens open now</div>
        <div className="flex flex-col gap-1 mt-1">
          <div className="flex items-center gap-1.5 text-[11px] text-stone-600">
            <div className="w-2.5 h-2.5 rounded-full bg-[#547B55]" />
            Available ({available})
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-stone-600">
            <div className="w-2.5 h-2.5 rounded-full bg-stone-200" />
            Offline ({Math.max(0, total - available)})
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sidebar navigation items
// ---------------------------------------------------------------------------
const NAV_ITEMS: { key: AdminView; label: string; icon: React.ReactNode }[] = [
  { key: "dashboard", label: "Dashboard", icon: <LayoutDashboard className="w-4 h-4" /> },
  { key: "sellers", label: "Sellers", icon: <Users className="w-4 h-4" /> },
  { key: "dishes", label: "Dishes", icon: <Utensils className="w-4 h-4" /> },
  { key: "orders", label: "Orders", icon: <ShoppingBag className="w-4 h-4" /> },
  { key: "reviews", label: "Reviews", icon: <Star className="w-4 h-4" /> },
];

export default function AdminDashboardPage() {
  const { user, isLoading: isAuthLoading, login, logout } = useAuth();
  const [activeView, setActiveView] = useState<AdminView>("dashboard");

  // Admin Data states
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [sellers, setSellers] = useState<AdminSeller[]>([]);
  const [dishes, setDishes] = useState<AdminDish[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [isFetchingData, setIsFetchingData] = useState<boolean>(true);

  // Status feedback toast
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Action loading states
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // Detail Modal States
  const [selectedSellerForModal, setSelectedSellerForModal] =
    useState<AdminSeller | null>(null);
  const [selectedDishForModal, setSelectedDishForModal] =
    useState<AdminDish | null>(null);

  // Dish search & filter state
  const [dishSearch, setDishSearch] = useState<string>("");
  const [dishCategoryFilter, setDishCategoryFilter] = useState<string>("All");

  // Order View Specific States
  const [orderOverviewStats, setOrderOverviewStats] =
    useState<AdminOrderOverviewStats | null>(null);
  const [orderPagination, setOrderPagination] =
    useState<OrderPagination | null>(null);
  const [orderSearch, setOrderSearch] = useState<string>("");
  const [orderSellerFilter, setOrderSellerFilter] = useState<string>("all");
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("all");
  const [orderPaymentMethodFilter, setOrderPaymentMethodFilter] =
    useState<string>("all");
  const [orderPaymentStatusFilter, setOrderPaymentStatusFilter] =
    useState<string>("all");
  const [orderStartDate, setOrderStartDate] = useState<string>("");
  const [orderEndDate, setOrderEndDate] = useState<string>("");
  const [orderPage, setOrderPage] = useState<number>(1);
  const [isOrdersLoading, setIsOrdersLoading] = useState<boolean>(false);

  // Order Details Inspection Modal & Admin Actions
  const [selectedOrderForModal, setSelectedOrderForModal] =
    useState<AdminOrder | null>(null);
  const [cancelReason, setCancelReason] = useState<string>("");
  const [showCancelPrompt, setShowCancelPrompt] = useState<boolean>(false);
  const [isCancellingOrder, setIsCancellingOrder] = useState<boolean>(false);

  // Review View Specific States
  const [reviewItems, setReviewItems] = useState<AdminReviewItem[]>([]);
  const [reviewStats, setReviewStats] = useState<AdminReviewStats | null>(null);
  const [reviewPagination, setReviewPagination] = useState<ReviewPagination | null>(null);
  const [reviewSearch, setReviewSearch] = useState<string>("");
  const [reviewStatusFilter, setReviewStatusFilter] = useState<string>("all");
  const [reviewRatingFilter, setReviewRatingFilter] = useState<string>("all");
  const [reviewSellerFilter, setReviewSellerFilter] = useState<string>("all");
  const [reviewDishFilter, setReviewDishFilter] = useState<string>("all");
  const [reviewPage, setReviewPage] = useState<number>(1);
  const [isReviewsLoading, setIsReviewsLoading] = useState<boolean>(false);

  // Review Details Inspection Modal & Moderation Actions
  const [selectedReviewForModal, setSelectedReviewForModal] =
    useState<AdminReviewItem | null>(null);
  const [moderationNoteInput, setModerationNoteInput] = useState<string>("");
  const [isModeratingReview, setIsModeratingReview] = useState<boolean>(false);
  const [moderationError, setModerationError] = useState<string | null>(null);

  // Auth Form State (for restricted sign-in screen)
  const [adminEmail, setAdminEmail] = useState<string>("admin@shecook.com");
  const [adminPassword, setAdminPassword] = useState<string>("Admin@SheCook2026");
  const [isSubmittingAuth, setIsSubmittingAuth] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Trigger data reload
  const [reloadKey, setReloadKey] = useState<number>(0);
  const triggerReload = () => {
    setIsFetchingData(true);
    setReloadKey((k) => k + 1);
  };

  // Clear feedback after 4 seconds
  useEffect(() => {
    if (feedback) {
      const timer = setTimeout(() => setFeedback(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [feedback]);

  // Fetch all Admin Data from MongoDB when user is authenticated as admin
  useEffect(() => {
    let isMounted = true;
    if (!user || user.role !== "admin") {
      return;
    }

    Promise.all([
      fetch("/api/admin/stats").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/admin/sellers").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/admin/dishes").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/admin/orders").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/admin/reviews").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([statsJson, sellersJson, dishesJson, ordersJson, reviewsJson]) => {
        if (!isMounted) return;

        if (statsJson?.success && statsJson.data) {
          setStats(statsJson.data);
        }
        if (sellersJson?.success && Array.isArray(sellersJson.data)) {
          setSellers(sellersJson.data);
        }
        if (dishesJson?.success && Array.isArray(dishesJson.data)) {
          setDishes(dishesJson.data);
        }
        if (ordersJson?.success && Array.isArray(ordersJson.data)) {
          setOrders(ordersJson.data);
          if (ordersJson.pagination) {
            setOrderPagination(ordersJson.pagination);
          }
          if (ordersJson.meta?.stats) {
            setOrderOverviewStats(ordersJson.meta.stats);
          }
        }
        if (reviewsJson?.success && Array.isArray(reviewsJson.data)) {
          setReviewItems(reviewsJson.data);
          if (reviewsJson.pagination) {
            setReviewPagination(reviewsJson.pagination);
          }
          if (reviewsJson.meta?.stats) {
            setReviewStats(reviewsJson.meta.stats);
          }
        }
        setIsFetchingData(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        console.error("Error loading admin data from MongoDB:", err);
        setFeedback({
          type: "error",
          message: "Failed to connect to MongoDB admin endpoints.",
        });
        setIsFetchingData(false);
      });

    return () => {
      isMounted = false;
    };
  }, [user, reloadKey]);

  // Reactive order filtering and pagination effect
  useEffect(() => {
    let isMounted = true;
    if (!user || user.role !== "admin") return;

    const timer = setTimeout(async () => {
      setIsOrdersLoading(true);
      try {
        const params = new URLSearchParams();
        if (orderSearch.trim()) params.set("search", orderSearch.trim());
        if (orderSellerFilter && orderSellerFilter !== "all") params.set("sellerId", orderSellerFilter);
        if (orderStatusFilter && orderStatusFilter !== "all") params.set("orderStatus", orderStatusFilter);
        if (orderPaymentMethodFilter && orderPaymentMethodFilter !== "all") params.set("paymentMethod", orderPaymentMethodFilter);
        if (orderPaymentStatusFilter && orderPaymentStatusFilter !== "all") params.set("paymentStatus", orderPaymentStatusFilter);
        if (orderStartDate) params.set("startDate", orderStartDate);
        if (orderEndDate) params.set("endDate", orderEndDate);
        params.set("page", String(orderPage));
        params.set("limit", "10");

        const res = await fetch(`/api/admin/orders?${params.toString()}`);
        const json = await res.json();
        if (!isMounted) return;
        if (json.success && Array.isArray(json.data)) {
          setOrders(json.data);
          if (json.pagination) {
            setOrderPagination(json.pagination);
          }
          if (json.meta?.stats) {
            setOrderOverviewStats(json.meta.stats);
          }
        }
      } catch (err) {
        if (!isMounted) return;
        console.error("Error loading filtered orders:", err);
      } finally {
        if (isMounted) setIsOrdersLoading(false);
      }
    }, 200);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [
    user,
    reloadKey,
    orderPage,
    orderSearch,
    orderSellerFilter,
    orderStatusFilter,
    orderPaymentMethodFilter,
    orderPaymentStatusFilter,
    orderStartDate,
    orderEndDate,
  ]);

  // Reactive review filtering and pagination effect
  useEffect(() => {
    let isMounted = true;
    if (!user || user.role !== "admin") return;

    const timer = setTimeout(async () => {
      setIsReviewsLoading(true);
      try {
        const params = new URLSearchParams();
        if (reviewSearch.trim()) params.set("search", reviewSearch.trim());
        if (reviewStatusFilter && reviewStatusFilter !== "all") params.set("status", reviewStatusFilter);
        if (reviewRatingFilter && reviewRatingFilter !== "all") params.set("rating", reviewRatingFilter);
        if (reviewSellerFilter && reviewSellerFilter !== "all") params.set("sellerId", reviewSellerFilter);
        if (reviewDishFilter && reviewDishFilter !== "all") params.set("dishId", reviewDishFilter);
        params.set("page", String(reviewPage));
        params.set("limit", "10");

        const res = await fetch(`/api/admin/reviews?${params.toString()}`);
        const json = await res.json();
        if (!isMounted) return;
        if (json.success && Array.isArray(json.data)) {
          setReviewItems(json.data);
          if (json.pagination) {
            setReviewPagination(json.pagination);
          }
          if (json.meta?.stats) {
            setReviewStats(json.meta.stats);
          }
        }
      } catch (err) {
        if (!isMounted) return;
        console.error("Error loading filtered reviews:", err);
      } finally {
        if (isMounted) setIsReviewsLoading(false);
      }
    }, 200);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [
    user,
    reloadKey,
    reviewPage,
    reviewSearch,
    reviewStatusFilter,
    reviewRatingFilter,
    reviewSellerFilter,
    reviewDishFilter,
  ]);

  // ---------------------------------------------------------------------------
  // Action Handlers
  // ---------------------------------------------------------------------------
  // 1. Toggle Seller Account Status (Active vs Suspended)
  const handleToggleSellerStatus = async (
    seller: AdminSeller,
    newStatus: "active" | "suspended"
  ) => {
    const userId = seller.userId?._id;
    if (!userId) {
      setFeedback({ type: "error", message: "Seller user record not linked." });
      return;
    }

    setActionLoadingId(seller._id);
    try {
      const res = await fetch(`/api/admin/users/${userId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountStatus: newStatus }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed to update account status");
      }

      // Update sellers state locally
      setSellers((prev) =>
        prev.map((s) =>
          s._id === seller._id && s.userId
            ? { ...s, userId: { ...s.userId, accountStatus: newStatus } }
            : s
        )
      );

      setFeedback({
        type: "success",
        message: `Account for ${seller.displayName} is now ${newStatus.toUpperCase()}.`,
      });
      triggerReload();
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : "Error updating account status";
      setFeedback({ type: "error", message: errorMsg });
    } finally {
      setActionLoadingId(null);
    }
  };

  // 3. Reset Order Filters
  const handleResetOrderFilters = () => {
    setOrderSearch("");
    setOrderSellerFilter("all");
    setOrderStatusFilter("all");
    setOrderPaymentMethodFilter("all");
    setOrderPaymentStatusFilter("all");
    setOrderStartDate("");
    setOrderEndDate("");
    setOrderPage(1);
  };

  // 4. Admin Cancel Order with Recorded Reason
  const handleAdminCancelOrder = async (orderId: string) => {
    if (!cancelReason || cancelReason.trim().length < 3) {
      setFeedback({
        type: "error",
        message: "A cancellation reason of at least 3 characters is required for audit history.",
      });
      return;
    }

    setIsCancellingOrder(true);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "cancel",
          reason: cancelReason.trim(),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed to cancel order");
      }

      setFeedback({
        type: "success",
        message: `Order successfully cancelled and logged in audit history.`,
      });

      if (json.data?.order) {
        setSelectedOrderForModal(json.data.order);
      } else {
        setSelectedOrderForModal((prev) =>
          prev
            ? {
                ...prev,
                orderStatus: "cancelled",
                paymentStatus:
                  prev.paymentMethod === "ONLINE" && prev.paymentStatus === "paid"
                    ? "refunded"
                    : prev.paymentStatus,
              }
            : null
        );
      }

      setShowCancelPrompt(false);
      setCancelReason("");
      triggerReload();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to cancel order";
      setFeedback({ type: "error", message: msg });
    } finally {
      setIsCancellingOrder(false);
    }
  };

  // 2. Toggle Dish Active Status (Deactivate / Reactivate)
  const handleToggleDishActive = async (dish: AdminDish) => {
    setActionLoadingId(dish._id);
    const newActive = !dish.isActive;

    try {
      const res = await fetch(`/api/admin/dishes/${dish._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: newActive }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed to update dish status");
      }

      setDishes((prev) =>
        prev.map((d) => (d._id === dish._id ? { ...d, isActive: newActive } : d))
      );

      setFeedback({
        type: "success",
        message: `Dish "${dish.name}" ${
          newActive ? "reactivated" : "deactivated"
        } in catalog.`,
      });
      triggerReload();
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : "Error updating dish status";
      setFeedback({ type: "error", message: errorMsg });
    } finally {
      setActionLoadingId(null);
    }
  };

  // 4. Moderate Review (Approve & Publish or Hide)
  const handleModerateReview = async (reviewId: string, action: "publish" | "hide") => {
    setIsModeratingReview(true);
    setModerationError(null);

    try {
      const res = await fetch(`/api/admin/reviews/${reviewId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          moderationNote: moderationNoteInput.trim() || undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        const msg = json.error?.message || "Failed to moderate review.";
        setModerationError(msg);
        setFeedback({ type: "error", message: msg });
        return;
      }

      setFeedback({
        type: "success",
        message:
          action === "publish"
            ? "Review approved & published successfully."
            : "Review hidden from public marketplace.",
      });

      if (json.data?.stats) {
        setReviewStats(json.data.stats);
      }

      setReviewItems((prev) =>
        prev.map((item) =>
          item.id === reviewId
            ? {
                ...item,
                reviewStatus: action === "publish" ? "published" : "hidden",
                moderation: {
                  moderatedBy: user?.name || "Admin",
                  moderatedAt: new Date().toISOString(),
                  moderationNote: moderationNoteInput.trim() || null,
                },
              }
            : item
        )
      );

      setSelectedReviewForModal(null);
      setModerationNoteInput("");
      triggerReload();
    } catch (err) {
      console.error("Error moderating review:", err);
      const msg = "Network error while moderating review.";
      setModerationError(msg);
      setFeedback({ type: "error", message: msg });
    } finally {
      setIsModeratingReview(false);
    }
  };

  // 3. Admin Login Handler
  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingAuth(true);
    setAuthError(null);

    const result = await login(adminEmail, adminPassword);
    if (!result.success) {
      setAuthError(result.error || "Invalid administrator credentials.");
    }
    setIsSubmittingAuth(false);
  };

  // Filtered dishes for Dish view
  const filteredDishes = useMemo(() => {
    return dishes.filter((dish) => {
      if (dishCategoryFilter !== "All" && dish.category !== dishCategoryFilter) {
        return false;
      }
      if (dishSearch.trim()) {
        const query = dishSearch.toLowerCase();
        const matchesName = dish.name.toLowerCase().includes(query);
        const matchesSeller =
          dish.sellerId?.displayName.toLowerCase().includes(query) ?? false;
        if (!matchesName && !matchesSeller) return false;
      }
      return true;
    });
  }, [dishes, dishCategoryFilter, dishSearch]);

  const dishCategories = useMemo(() => {
    const set = new Set<string>();
    dishes.forEach((d) => {
      if (d.category) set.add(d.category);
    });
    return ["All", ...Array.from(set)];
  }, [dishes]);

  // ---------------------------------------------------------------------------
  // AUTH GUARD VIEW: When not authenticated as Admin
  // ---------------------------------------------------------------------------
  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <Loader2 className="w-8 h-8 text-[#C85A32] animate-spin mx-auto" />
          <p className="text-sm font-semibold text-stone-700">
            Checking Administrator authorization...
          </p>
        </div>
      </div>
    );
  }

  if (!user || user.role !== "admin") {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#ECE5DC] p-8 shadow-xl space-y-6 animate-scale-in">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center mx-auto shadow-inner">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
              SheCook Admin Portal
            </h1>
            <p className="text-xs text-stone-500">
              Restricted platform administration. Please sign in with an authorized
              admin account to access MongoDB controls.
            </p>
          </div>

          {user && user.role !== "admin" && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong>Signed in as:</strong> {user.name} ({user.role})
                <p className="mt-1 text-[11px] text-amber-800">
                  Your current account does not have administrator privileges.
                  Please sign out to access the admin portal.
                </p>
                <button
                  type="button"
                  onClick={logout}
                  className="mt-2 text-[#C85A32] font-bold underline cursor-pointer"
                >
                  Sign Out of Current Account
                </button>
              </div>
            </div>
          )}

          {authError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-stone-700 uppercase mb-1">
                Admin Email
              </label>
              <input
                type="email"
                required
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#ECE5DC] text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32]"
                placeholder="admin@shecook.com"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 uppercase mb-1">
                Password
              </label>
              <input
                type="password"
                required
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#ECE5DC] text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32]"
                placeholder="••••••••••••"
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              fullWidth
              disabled={isSubmittingAuth}
              className="cursor-pointer"
            >
              {isSubmittingAuth ? (
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
              ) : (
                <Lock className="w-4 h-4 mr-2" />
              )}
              <span>Sign In as Admin</span>
            </Button>
          </form>

          {/* Quick Demo Admin Login */}
          <div className="pt-4 border-t border-[#ECE5DC] text-center space-y-2">
            <p className="text-[11px] text-stone-400">
              Demo Seed Credentials:
            </p>
            <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#ECE5DC] text-xs text-stone-600 font-mono text-left space-y-1">
              <div>Email: <strong>admin@shecook.com</strong></div>
              <div>Pass:  <strong>Admin@SheCook2026</strong></div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              fullWidth
              onClick={() => {
                setAdminEmail("admin@shecook.com");
                setAdminPassword("Admin@SheCook2026");
                login("admin@shecook.com", "Admin@SheCook2026");
              }}
              className="text-xs"
            >
              <LogIn className="w-3.5 h-3.5 mr-1.5" />
              One-Click Demo Admin Sign-In
            </Button>
          </div>

          <div className="text-center pt-2">
            <Link
              href="/"
              className="text-xs text-stone-500 hover:text-stone-800 transition-colors"
            >
              ← Back to SheCook Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // MAIN ADMIN DASHBOARD
  // ---------------------------------------------------------------------------
  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      {/* ================================================================
          TOP BAR
          ================================================================ */}
      <div className="bg-white border-b border-[#ECE5DC] sticky top-0 z-30 shadow-xs">
        <div className="max-w-screen-xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-[#C85A32] transition-colors group"
            >
              <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
              <span className="hidden sm:inline">Home</span>
            </Link>
            <div className="h-5 w-px bg-stone-200 hidden sm:block" />
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#C85A32]" />
              <span className="text-sm font-extrabold text-stone-900 tracking-tight">
                SheCook Admin
              </span>
              <Badge variant="terracotta" size="sm">
                MongoDB Live
              </Badge>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden lg:flex items-center gap-2 text-xs text-stone-600 bg-[#FAF7F2] px-3 py-1 rounded-xl border border-[#ECE5DC]">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>Admin: <strong>{user.name}</strong></span>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={triggerReload}
              title="Refresh MongoDB Data"
              className="gap-1.5"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isFetchingData ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </Button>

            <Link href="/seller">
              <Button variant="ghost" size="sm" className="hidden sm:inline-flex">
                <ExternalLink className="w-3.5 h-3.5 mr-1" />
                <span>Seller View</span>
              </Button>
            </Link>

            <Link href="/customer">
              <Button variant="ghost" size="sm">
                <ExternalLink className="w-3.5 h-3.5 mr-1" />
                <span className="hidden sm:inline">Marketplace</span>
              </Button>
            </Link>

            <Button
              variant="outline"
              size="sm"
              onClick={logout}
              title="Log out of Admin session"
              className="text-stone-600 hover:text-red-600"
            >
              <LogOut className="w-3.5 h-3.5 mr-1" />
              <span className="hidden sm:inline">Logout</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Feedback Toast */}
      {feedback && (
        <div className="max-w-screen-xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div
            className={`p-3 rounded-2xl text-xs flex items-center justify-between shadow-xs animate-fade-in ${
              feedback.type === "success"
                ? "bg-[#EBF3EB] border border-[#CDE1CE] text-[#2C4A2D]"
                : "bg-red-50 border border-red-200 text-red-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span className="font-medium">{feedback.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 hover:opacity-70"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ================================================================
          LAYOUT: SIDEBAR + MAIN
          ================================================================ */}
      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex gap-6">
        {/* --- Sidebar (Desktop) --- */}
        <aside className="shrink-0 w-48 hidden md:block">
          <nav className="bg-white rounded-2xl border border-[#ECE5DC] overflow-hidden shadow-xs p-2 sticky top-[70px]">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveView(item.key)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-150 cursor-pointer ${
                  activeView === item.key
                    ? "bg-[#FBEBE5] text-[#C85A32]"
                    : "text-stone-600 hover:bg-[#FAF7F2] hover:text-stone-900"
                }`}
              >
                {item.icon}
                {item.label}
                {activeView === item.key && (
                  <ChevronRight className="w-3.5 h-3.5 ml-auto" />
                )}
              </button>
            ))}

            <div className="mt-3 pt-3 border-t border-[#ECE5DC] px-3 pb-1 space-y-1">
              <p className="text-[10px] text-stone-400 font-semibold uppercase tracking-wider">
                Portals
              </p>
              <Link
                href="/seller"
                className="flex items-center gap-1.5 text-xs text-stone-500 hover:text-[#C85A32] py-0.5"
              >
                <ExternalLink className="w-3 h-3" />
                Seller Portal
              </Link>
              <Link
                href="/customer"
                className="flex items-center gap-1.5 text-xs text-stone-500 hover:text-[#C85A32] py-0.5"
              >
                <ExternalLink className="w-3 h-3" />
                Customer Marketplace
              </Link>
            </div>
          </nav>
        </aside>

        {/* Mobile tab bar */}
        <div className="md:hidden mb-4 flex gap-1.5 overflow-x-auto pb-1 w-full">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveView(item.key)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                activeView === item.key
                  ? "bg-[#FBEBE5] text-[#C85A32]"
                  : "bg-white border border-[#ECE5DC] text-stone-600"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>

        {/* --- Main content --- */}
        <main className="flex-1 min-w-0 space-y-6">
          {/* ============================================================
              1. DASHBOARD VIEW (Real MongoDB Stats)
              ============================================================ */}
          {activeView === "dashboard" && (
            <>
              {/* Heading */}
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Badge variant="terracotta" size="sm">
                    Admin Dashboard
                  </Badge>
                  <Badge variant="sage" size="sm" dot>
                    Live MongoDB Persisted
                  </Badge>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
                  Platform Overview
                </h1>
                <p className="text-sm text-stone-500 mt-1">
                  Real database statistics aggregated directly from MongoDB collections.
                </p>
              </div>

              {/* 8 Metric Cards from MongoDB */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                  icon={<Users className="w-5 h-5" />}
                  label="Registered Users"
                  value={stats?.users?.total ?? 0}
                  sub={`${stats?.users?.customers ?? 0} customers · ${stats?.users?.sellers ?? 0} sellers`}
                  accent
                />
                <StatCard
                  icon={<Activity className="w-5 h-5" />}
                  label="Available Sellers"
                  value={stats?.sellers?.available ?? 0}
                  sub={`of ${stats?.sellers?.total ?? 0} total registered sellers`}
                />
                <StatCard
                  icon={<Utensils className="w-5 h-5" />}
                  label="Total Dishes"
                  value={stats?.dishes?.total ?? 0}
                  sub={`${stats?.dishes?.activeAndAvailable ?? 0} active & available`}
                />
                <StatCard
                  icon={<ShoppingBag className="w-5 h-5" />}
                  label="Total Orders"
                  value={stats?.orders?.total ?? 0}
                  sub="In MongoDB database"
                />
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                  icon={<Star className="w-5 h-5" />}
                  label="Avg Published Rating"
                  value={stats?.averageRating ? `${stats.averageRating.toFixed(1)} ★` : "0.0 ★"}
                  sub="Aggregated from MongoDB sellers"
                  accent
                />
                <StatCard
                  icon={<Users className="w-5 h-5" />}
                  label="Customers"
                  value={stats?.users?.customers ?? 0}
                  sub="Registered accounts"
                />
                <StatCard
                  icon={<CheckCircle2 className="w-5 h-5" />}
                  label="Active Dishes"
                  value={stats?.dishes?.activeAndAvailable ?? 0}
                  sub="Orderable in catalog"
                />
                <StatCard
                  icon={<IndianRupee className="w-5 h-5" />}
                  label="Orders Placed"
                  value={orders.length}
                  sub="Live record count"
                />
              </div>

              {/* Visual summaries row */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Category bar chart from MongoDB dishes */}
                <div className="bg-white rounded-2xl border border-[#ECE5DC] p-5 shadow-xs">
                  <div className="flex items-center gap-2 mb-4">
                    <PieChart className="w-4 h-4 text-[#C85A32]" />
                    <h2 className="font-bold text-stone-900 text-sm">
                      Dishes by Category
                    </h2>
                    <Badge variant="sage" size="sm">
                      MongoDB
                    </Badge>
                  </div>
                  <CategoryChart dishes={dishes} />
                </div>

                {/* Availability donut from MongoDB sellers */}
                <div className="bg-white rounded-2xl border border-[#ECE5DC] p-5 shadow-xs">
                  <div className="flex items-center gap-2 mb-4">
                    <Circle className="w-4 h-4 text-[#547B55]" />
                    <h2 className="font-bold text-stone-900 text-sm">
                      Kitchen Availability
                    </h2>
                    <Badge variant="sage" size="sm">
                      Live State
                    </Badge>
                  </div>
                  <AvailabilityDonut
                    available={stats?.sellers?.available ?? 0}
                    total={stats?.sellers?.total ?? sellers.length}
                  />
                  <p className="text-[11px] text-stone-400 mt-4 italic">
                    ⚡ Reflects live seller availability saved in the MongoDB Sellers collection.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* ============================================================
              2. SELLERS TABLE VIEW (with Suspension & Reactivation)
              ============================================================ */}
          {activeView === "sellers" && (
            <>
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
                    Registered Sellers
                  </h1>
                  <p className="text-sm text-stone-500 mt-0.5">
                    {sellers.length} registered home chefs in MongoDB
                  </p>
                </div>
                <Badge variant="sage" size="sm" dot>
                  {sellers.filter((s) => s.isAvailable).length} Currently Available
                </Badge>
              </div>

              {/* Sellers table */}
              <div className="bg-white rounded-2xl border border-[#ECE5DC] overflow-hidden shadow-xs">
                {/* Table header */}
                <div className="hidden sm:grid grid-cols-[1.5fr_1.2fr_0.8fr_0.8fr_1fr] gap-4 px-5 py-3 bg-[#FAF7F2] border-b border-[#ECE5DC] text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  <span>Chef / Kitchen</span>
                  <span>Cuisine & Specialty</span>
                  <span className="text-center">Kitchen</span>
                  <span className="text-center">Account Status</span>
                  <span className="text-right">Admin Action</span>
                </div>

                <div className="divide-y divide-[#F2ECE3]">
                  {sellers.length === 0 ? (
                    <div className="p-8 text-center text-xs text-stone-500">
                      No sellers registered in MongoDB database yet.
                    </div>
                  ) : (
                    sellers.map((seller) => {
                      const accountStatus = seller.userId?.accountStatus || "active";
                      const isSuspended = accountStatus === "suspended";
                      const isActionBusy = actionLoadingId === seller._id;

                      return (
                        <div
                          key={seller._id}
                          className={`p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-[1.5fr_1.2fr_0.8fr_0.8fr_1fr] gap-3 sm:gap-4 sm:items-center transition-colors ${
                            isSuspended ? "bg-red-50/40" : "hover:bg-[#FAF7F2]/50"
                          }`}
                        >
                          {/* Chef info */}
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-xl overflow-hidden bg-stone-100 shrink-0">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={
                                  seller.profileImage ||
                                  "https://images.unsplash.com/photo-1544005313-94ddf0286df2"
                                }
                                alt={seller.displayName}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-stone-900 text-sm truncate">
                                  {seller.displayName}
                                </span>
                                {seller.totalReviews > 0 ? (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200 shrink-0">
                                    <Star className="w-2.5 h-2.5 fill-current text-amber-500" />
                                    {seller.averageRating.toFixed(1)} ({seller.totalReviews})
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-stone-400 font-medium shrink-0">
                                    No reviews yet
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-stone-600">
                                {seller.userId?.name || "Unlinked User"}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-stone-400 mt-0.5">
                                <MapPin className="w-3 h-3 shrink-0" />
                                <span className="truncate">{seller.publicLocation}</span>
                              </div>
                            </div>
                          </div>

                          {/* Cuisine & Specialty */}
                          <div className="text-xs text-stone-600">
                            <div className="font-medium text-stone-800">
                              {seller.cuisineTypes && seller.cuisineTypes.length > 0
                                ? seller.cuisineTypes.join(", ")
                                : "General Home Cooking"}
                            </div>
                            <p className="text-[11px] text-stone-400 line-clamp-1 mt-0.5">
                              {seller.description}
                            </p>
                          </div>

                          {/* Kitchen Availability */}
                          <div className="sm:text-center">
                            <Badge
                              variant={seller.isAvailable ? "sage" : "neutral"}
                              size="sm"
                              dot
                            >
                              {seller.isAvailable ? "Open" : "Closed"}
                            </Badge>
                          </div>

                          {/* Account Status */}
                          <div className="sm:text-center">
                            {isSuspended ? (
                              <Badge variant="terracotta" size="sm">
                                Suspended
                              </Badge>
                            ) : (
                              <Badge variant="sage" size="sm">
                                Active
                              </Badge>
                            )}
                          </div>

                          {/* Action Buttons: View Profile & Suspend / Reactivate */}
                          <div className="sm:text-right flex items-center justify-end gap-1.5 flex-wrap">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setSelectedSellerForModal(seller)}
                              className="text-xs text-stone-600 hover:text-stone-900 cursor-pointer"
                              title="View individual seller profile and dishes"
                            >
                              <Eye className="w-3.5 h-3.5 mr-1 text-[#C85A32]" />
                              <span>Profile</span>
                            </Button>
                            {isSuspended ? (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={isActionBusy}
                                onClick={() =>
                                  handleToggleSellerStatus(seller, "active")
                                }
                                className="text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              >
                                {isActionBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5 mr-1" />
                                )}
                                <span>Reactivate</span>
                              </Button>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={isActionBusy}
                                onClick={() =>
                                  handleToggleSellerStatus(seller, "suspended")
                                }
                                className="text-xs border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                {isActionBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <PowerOff className="w-3.5 h-3.5 mr-1" />
                                )}
                                <span>Suspend</span>
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Suspension Rules Explainer Callout */}
              <div className="bg-[#FAF7F2] border border-[#ECE5DC] rounded-2xl p-4 text-xs text-stone-600 space-y-1">
                <div className="font-bold text-stone-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#C85A32]" />
                  <span>Seller Account Suspension Rules</span>
                </div>
                <p className="leading-relaxed text-[11px] text-stone-500">
                  Suspending a seller immediately deactivates customer orderability for all of
                  their dishes without deleting their profile, history, or database records.
                  Reactivating the account restores kitchen availability to customers instantly.
                </p>
              </div>
            </>
          )}

          {/* ============================================================
              3. DISHES MANAGEMENT VIEW
              ============================================================ */}
          {activeView === "dishes" && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
                    Dish Catalog Management
                  </h1>
                  <p className="text-sm text-stone-500 mt-0.5">
                    {dishes.length} total dishes registered in MongoDB
                  </p>
                </div>
                <Badge variant="sage" size="sm">
                  {dishes.filter((d) => d.isActive).length} Active Dishes
                </Badge>
              </div>

              {/* Search & Category Filter Bar */}
              <div className="bg-white rounded-2xl border border-[#ECE5DC] p-4 shadow-xs flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={dishSearch}
                    onChange={(e) => setDishSearch(e.target.value)}
                    placeholder="Search dishes by name or chef..."
                    className="w-full pl-9 pr-4 py-2 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30"
                  />
                  {dishSearch && (
                    <button
                      type="button"
                      onClick={() => setDishSearch("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Filter className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                  <select
                    value={dishCategoryFilter}
                    onChange={(e) => setDishCategoryFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30"
                  >
                    {dishCategories.map((c) => (
                      <option key={c} value={c}>
                        {c === "All" ? "All Categories" : c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Dishes table */}
              <div className="bg-white rounded-2xl border border-[#ECE5DC] overflow-hidden shadow-xs">
                <div className="hidden sm:grid grid-cols-[1.5fr_1fr_0.8fr_0.8fr_0.8fr_1fr] gap-3 px-5 py-3 bg-[#FAF7F2] border-b border-[#ECE5DC] text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  <span>Dish Name</span>
                  <span>Seller</span>
                  <span>Category</span>
                  <span className="text-right">Price</span>
                  <span className="text-center">Status</span>
                  <span className="text-right">Admin Action</span>
                </div>

                <div className="divide-y divide-[#F2ECE3]">
                  {filteredDishes.length === 0 ? (
                    <div className="p-8 text-center text-xs text-stone-500">
                      No matching dishes found in database.
                    </div>
                  ) : (
                    filteredDishes.map((dish) => {
                      const isActionBusy = actionLoadingId === dish._id;

                      return (
                        <div
                          key={dish._id}
                          className={`p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-[1.5fr_1fr_0.8fr_0.8fr_0.8fr_1fr] gap-3 sm:gap-3 sm:items-center ${
                            !dish.isActive ? "bg-stone-100/50" : "hover:bg-[#FAF7F2]/50"
                          }`}
                        >
                          {/* Dish info */}
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-stone-900 text-sm">
                                {dish.name}
                              </span>
                              {dish.totalReviews && dish.totalReviews > 0 ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                                  <Star className="w-2.5 h-2.5 fill-current text-amber-500" />
                                  {(dish.averageRating || 0).toFixed(1)} ({dish.totalReviews})
                                </span>
                              ) : (
                                <span className="text-[10px] text-stone-400 font-medium">
                                  No reviews yet
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-stone-500 line-clamp-1">
                              {dish.description}
                            </div>
                          </div>

                          {/* Seller */}
                          <div className="text-xs text-stone-700 font-medium">
                            {dish.sellerId?.displayName || "Home Chef"}
                          </div>

                          {/* Category */}
                          <div>
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 text-stone-700 border border-stone-200">
                              {dish.category}
                            </span>
                          </div>

                          {/* Price */}
                          <div className="sm:text-right font-bold text-sm text-[#C85A32]">
                            {formatRupee(dish.price)}
                          </div>

                          {/* Active / Inactive Status */}
                          <div className="sm:text-center">
                            {dish.isActive ? (
                              <Badge variant="sage" size="sm" dot>
                                Active
                              </Badge>
                            ) : (
                              <Badge variant="neutral" size="sm">
                                Deactivated
                              </Badge>
                            )}
                          </div>

                          {/* Admin Details & Deactivation Toggle */}
                          <div className="sm:text-right flex items-center justify-end gap-1.5 flex-wrap">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setSelectedDishForModal(dish)}
                              className="text-xs text-stone-600 hover:text-stone-900 cursor-pointer"
                              title="View dish details"
                            >
                              <Eye className="w-3.5 h-3.5 mr-1 text-[#C85A32]" />
                              <span>Details</span>
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isActionBusy}
                              onClick={() => handleToggleDishActive(dish)}
                              className={`text-xs cursor-pointer ${
                                dish.isActive
                                  ? "border-red-200 text-red-600 hover:bg-red-50"
                                  : "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                              }`}
                            >
                              {isActionBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : dish.isActive ? (
                                <span>Deactivate</span>
                              ) : (
                                <span>Reactivate</span>
                              )}
                            </Button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </>
          )}

          {/* ============================================================
              4. ORDERS VIEW (Real MongoDB orders)
              ============================================================ */}
          {activeView === "orders" && (
            <>
              {/* Header */}
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
                    Order Management & Auditing
                  </h1>
                  <p className="text-sm text-stone-500 mt-0.5">
                    Live database tracking, payment verification, and order auditing across all home kitchens
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="neutral" size="sm">
                    {orderPagination?.total ?? orders.length} Total Matching
                  </Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={triggerReload}
                    className="text-xs cursor-pointer"
                    title="Refresh orders from MongoDB"
                  >
                    <RefreshCw className="w-3.5 h-3.5 mr-1" />
                    Refresh
                  </Button>
                </div>
              </div>

              {/* 1. Database-backed Overview Statistics Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <Card className="p-4 bg-white border-[#ECE5DC]">
                  <div className="flex items-center justify-between text-xs font-semibold text-stone-500 uppercase">
                    <span>Total Orders</span>
                    <ShoppingBag className="w-4 h-4 text-stone-400" />
                  </div>
                  <div className="text-2xl font-extrabold text-stone-900 mt-2">
                    {orderOverviewStats?.totalOrders ?? stats?.orders.total ?? orders.length}
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">Across all kitchens</div>
                </Card>

                <Card className="p-4 bg-white border-[#ECE5DC]">
                  <div className="flex items-center justify-between text-xs font-semibold text-amber-600 uppercase">
                    <span>Pending</span>
                    <Clock className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="text-2xl font-extrabold text-stone-900 mt-2">
                    {orderOverviewStats?.pendingOrders ?? 0}
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">Awaiting seller accept</div>
                </Card>

                <Card className="p-4 bg-white border-[#ECE5DC]">
                  <div className="flex items-center justify-between text-xs font-semibold text-sky-600 uppercase">
                    <span>In Kitchen</span>
                    <Utensils className="w-4 h-4 text-sky-500" />
                  </div>
                  <div className="text-2xl font-extrabold text-stone-900 mt-2">
                    {(orderOverviewStats?.confirmedOrders ?? 0) + (orderOverviewStats?.preparingOrders ?? 0)}
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">Confirmed & Cooking</div>
                </Card>

                <Card className="p-4 bg-white border-[#ECE5DC]">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#547B55] uppercase">
                    <span>Delivered</span>
                    <CheckCircle2 className="w-4 h-4 text-[#547B55]" />
                  </div>
                  <div className="text-2xl font-extrabold text-stone-900 mt-2">
                    {orderOverviewStats?.deliveredOrders ?? 0}
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">Fulfilled successfully</div>
                </Card>

                <Card className="p-4 bg-white border-[#ECE5DC]">
                  <div className="flex items-center justify-between text-xs font-semibold text-stone-500 uppercase">
                    <span>Cancelled</span>
                    <AlertTriangle className="w-4 h-4 text-stone-400" />
                  </div>
                  <div className="text-2xl font-extrabold text-stone-900 mt-2">
                    {orderOverviewStats?.cancelledOrders ?? 0}
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">Customer / Admin cancelled</div>
                </Card>

                <Card className="p-4 bg-white border-[#ECE5DC]">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#C85A32] uppercase">
                    <span>COD vs Online</span>
                    <IndianRupee className="w-4 h-4 text-[#C85A32]" />
                  </div>
                  <div className="text-base font-extrabold text-stone-900 mt-2">
                    {orderOverviewStats?.codOrders ?? 0} <span className="text-xs font-normal text-stone-400">COD</span> / {orderOverviewStats?.onlineOrders ?? 0} <span className="text-xs font-normal text-stone-400">Online</span>
                  </div>
                  <div className="text-[10px] text-stone-400 mt-0.5 truncate" title={`Paid: ${orderOverviewStats?.paidPaymentsCount ?? 0} | Pending: ${orderOverviewStats?.pendingPaymentsCount ?? 0}`}>
                    Paid: {orderOverviewStats?.paidPaymentsCount ?? 0} · Pending: {orderOverviewStats?.pendingPaymentsCount ?? 0}
                  </div>
                </Card>
              </div>

              {/* Informational banner on demo payment simulation */}
              <div className="bg-[#FAF7F2] border border-[#ECE5DC] rounded-2xl p-3 px-4 flex items-center justify-between flex-wrap gap-2 text-xs text-stone-600">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-[#C85A32]" />
                  <span>
                    <strong>Academic Project Demo:</strong> All online payment records are simulated test transactions. Real financial revenue is not collected.
                  </span>
                </div>
                {orderOverviewStats?.simulatedDemoVolume !== undefined && (
                  <div className="text-[11px] font-semibold text-stone-500">
                    Simulated Demo Volume: <span className="text-[#C85A32] font-bold">{formatRupee(orderOverviewStats.simulatedDemoVolume)}</span>
                  </div>
                )}
              </div>

              {/* 2. Search and Filtering Toolbar */}
              <div className="bg-white rounded-2xl border border-[#ECE5DC] p-4 shadow-xs space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {/* Search query */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => {
                        setOrderSearch(e.target.value);
                        setOrderPage(1);
                      }}
                      placeholder="Search order #, customer, phone..."
                      className="w-full pl-9 pr-8 py-2 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30"
                    />
                    {orderSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setOrderSearch("");
                          setOrderPage(1);
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Kitchen / Seller filter */}
                  <div>
                    <select
                      value={orderSellerFilter}
                      onChange={(e) => {
                        setOrderSellerFilter(e.target.value);
                        setOrderPage(1);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30"
                    >
                      <option value="all">All Kitchens</option>
                      {sellers.map((s) => (
                        <option key={s._id} value={s._id}>
                          {s.displayName}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Order Status filter */}
                  <div>
                    <select
                      value={orderStatusFilter}
                      onChange={(e) => {
                        setOrderStatusFilter(e.target.value);
                        setOrderPage(1);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30"
                    >
                      <option value="all">All Order Statuses</option>
                      <option value="pending">Pending</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="preparing">Preparing</option>
                      <option value="ready">Ready</option>
                      <option value="out_for_delivery">Out for Delivery</option>
                      <option value="delivered">Delivered</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>

                  {/* Payment Method filter */}
                  <div>
                    <select
                      value={orderPaymentMethodFilter}
                      onChange={(e) => {
                        setOrderPaymentMethodFilter(e.target.value);
                        setOrderPage(1);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30"
                    >
                      <option value="all">All Payment Methods</option>
                      <option value="COD">Cash on Delivery (COD)</option>
                      <option value="ONLINE">Online Payment (Simulated)</option>
                    </select>
                  </div>
                </div>

                {/* Second row: Payment status, Date range, Reset */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F2ECE3] text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    {/* Payment Status filter */}
                    <div className="flex items-center gap-1.5">
                      <span className="text-stone-500 font-medium text-[11px]">Payment:</span>
                      <select
                        value={orderPaymentStatusFilter}
                        onChange={(e) => {
                          setOrderPaymentStatusFilter(e.target.value);
                          setOrderPage(1);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30"
                      >
                        <option value="all">All Payment Statuses</option>
                        <option value="pending">Pending</option>
                        <option value="paid">Paid</option>
                        <option value="failed">Failed</option>
                        <option value="refunded">Refunded</option>
                      </select>
                    </div>

                    {/* Date range filters */}
                    <div className="flex items-center gap-1.5">
                      <span className="text-stone-500 font-medium text-[11px]">From:</span>
                      <input
                        type="date"
                        value={orderStartDate}
                        onChange={(e) => {
                          setOrderStartDate(e.target.value);
                          setOrderPage(1);
                        }}
                        className="px-2 py-1 rounded-lg border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-800 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-stone-500 font-medium text-[11px]">To:</span>
                      <input
                        type="date"
                        value={orderEndDate}
                        onChange={(e) => {
                          setOrderEndDate(e.target.value);
                          setOrderPage(1);
                        }}
                        className="px-2 py-1 rounded-lg border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-800 focus:outline-none"
                      />
                    </div>
                  </div>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleResetOrderFilters}
                    className="text-xs text-stone-600 hover:text-stone-900 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    Reset Filters
                  </Button>
                </div>
              </div>

              {/* 3. Orders Table */}
              <div className="bg-white rounded-2xl border border-[#ECE5DC] overflow-hidden shadow-xs">
                {/* Table Header */}
                <div className="hidden lg:grid grid-cols-[1.2fr_1fr_1fr_0.8fr_0.8fr_1fr_1fr_0.8fr] gap-3 px-5 py-3 bg-[#FAF7F2] border-b border-[#ECE5DC] text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  <span>Order #</span>
                  <span>Kitchen</span>
                  <span>Customer</span>
                  <span>Items</span>
                  <span className="text-right">Total</span>
                  <span>Payment</span>
                  <span className="text-center">Status</span>
                  <span className="text-right">Action</span>
                </div>

                {isOrdersLoading ? (
                  <div className="p-12 text-center space-y-2">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#C85A32]" />
                    <p className="text-xs text-stone-500">Loading orders from MongoDB...</p>
                  </div>
                ) : orders.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center mx-auto">
                      <ShoppingBag className="w-6 h-6" />
                    </div>
                    <h3 className="text-base font-bold text-stone-900">
                      No matching orders found
                    </h3>
                    <p className="text-xs text-stone-500 max-w-sm mx-auto">
                      No customer orders match the current search or filter parameters.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleResetOrderFilters}
                      className="text-xs mt-2"
                    >
                      Clear All Filters
                    </Button>
                  </div>
                ) : (
                  <div className="divide-y divide-[#F2ECE3]">
                    {orders.map((order) => {
                      const customerName =
                        order.deliveryDetails?.customerName ||
                        order.customerId?.name ||
                        "Customer";
                      const customerPhone =
                        order.deliveryDetails?.customerPhone ||
                        order.customerId?.phone ||
                        "";
                      const kitchenName =
                        order.sellerId?.displayName || "Home Kitchen";
                      const kitchenLocation =
                        order.sellerId?.publicLocation || "";

                      return (
                        <div
                          key={order._id}
                          className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-[1.2fr_1fr_1fr_0.8fr_0.8fr_1fr_1fr_0.8fr] gap-3 lg:items-center hover:bg-[#FAF7F2]/50 transition-colors"
                        >
                          {/* Order Number & Placed Date */}
                          <div>
                            <div className="font-extrabold text-stone-900 text-sm font-mono tracking-tight">
                              {order.orderNumber}
                            </div>
                            <div className="text-[11px] text-stone-400 mt-0.5">
                              {new Date(order.createdAt).toLocaleDateString()} at{" "}
                              {new Date(order.createdAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </div>
                          </div>

                          {/* Kitchen */}
                          <div>
                            <div className="text-xs font-bold text-stone-800 line-clamp-1">
                              {kitchenName}
                            </div>
                            {kitchenLocation && (
                              <div className="text-[11px] text-stone-400 line-clamp-1">
                                {kitchenLocation}
                              </div>
                            )}
                          </div>

                          {/* Customer */}
                          <div>
                            <div className="text-xs font-semibold text-stone-800 line-clamp-1">
                              {customerName}
                            </div>
                            {customerPhone && (
                              <div className="text-[11px] text-stone-400">
                                {customerPhone}
                              </div>
                            )}
                          </div>

                          {/* Items */}
                          <div className="text-xs text-stone-600">
                            <span className="font-semibold text-stone-800">
                              {order.items?.length ?? 0} item(s)
                            </span>
                            <div className="text-[11px] text-stone-400 truncate max-w-[120px]">
                              {order.items?.map((i) => i.dishNameSnapshot).join(", ")}
                            </div>
                          </div>

                          {/* Total */}
                          <div className="lg:text-right font-extrabold text-sm text-[#C85A32]">
                            {formatRupee(order.totalAmount)}
                          </div>

                          {/* Payment */}
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-700 border border-stone-200">
                                {order.paymentMethod}
                              </span>
                              <Badge
                                variant={
                                  order.paymentStatus === "paid"
                                    ? "sage"
                                    : order.paymentStatus === "failed" ||
                                      order.paymentStatus === "refunded"
                                    ? "terracotta"
                                    : "neutral"
                                }
                                size="sm"
                              >
                                {order.paymentStatus}
                              </Badge>
                            </div>
                          </div>

                          {/* Order Status */}
                          <div className="lg:text-center">
                            <Badge
                              variant={
                                order.orderStatus === "delivered"
                                  ? "sage"
                                  : order.orderStatus === "cancelled"
                                  ? "neutral"
                                  : "terracotta"
                              }
                              size="sm"
                            >
                              {order.orderStatus.replace(/_/g, " ")}
                            </Badge>
                          </div>

                          {/* Actions */}
                          <div className="lg:text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedOrderForModal(order);
                                setShowCancelPrompt(false);
                                setCancelReason("");
                              }}
                              className="text-xs text-stone-700 hover:text-stone-900 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 mr-1 text-[#C85A32]" />
                              <span>Inspect</span>
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 4. Pagination Footer */}
                {orderPagination && orderPagination.totalPages > 1 && (
                  <div className="p-4 bg-[#FAF7F2] border-t border-[#ECE5DC] flex items-center justify-between flex-wrap gap-3 text-xs text-stone-600">
                    <div>
                      Showing{" "}
                      <strong>
                        {(orderPagination.page - 1) * orderPagination.limit + 1}
                      </strong>{" "}
                      to{" "}
                      <strong>
                        {Math.min(
                          orderPagination.page * orderPagination.limit,
                          orderPagination.total
                        )}
                      </strong>{" "}
                      of <strong>{orderPagination.total}</strong> orders
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!orderPagination.hasPrevPage || isOrdersLoading}
                        onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                        className="text-xs"
                      >
                        <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                        Previous
                      </Button>
                      <span className="text-xs font-semibold px-2">
                        Page {orderPagination.page} of {orderPagination.totalPages}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!orderPagination.hasNextPage || isOrdersLoading}
                        onClick={() => setOrderPage((p) => p + 1)}
                        className="text-xs"
                      >
                        Next
                        <ChevronRight className="w-3.5 h-3.5 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ============================================================
              5. REVIEWS VIEW (Admin Review Moderation & Auditing)
              ============================================================ */}
          {activeView === "reviews" && (
            <>
              {/* Header */}
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
                    Review Moderation &amp; Auditing
                  </h1>
                  <p className="text-sm text-stone-500 mt-0.5">
                    Live database moderation, purchase verification audits, and seller rating management
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="neutral" size="sm">
                    {reviewPagination?.total ?? reviewItems.length} Total Matching
                  </Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={triggerReload}
                    className="text-xs cursor-pointer"
                    title="Refresh reviews from MongoDB"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isReviewsLoading ? "animate-spin" : ""}`} />
                    Refresh
                  </Button>
                </div>
              </div>

              {/* 1. Database-backed Review Statistics Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <Card className="p-4 bg-white border-[#ECE5DC]">
                  <div className="flex items-center justify-between text-xs font-semibold text-stone-500 uppercase">
                    <span>Total Submitted</span>
                    <Star className="w-4 h-4 text-stone-400" />
                  </div>
                  <div className="text-2xl font-extrabold text-stone-900 mt-2">
                    {reviewStats?.total ?? reviewItems.length}
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">Across all kitchens</div>
                </Card>

                <Card className="p-4 bg-white border-[#ECE5DC]">
                  <div className="flex items-center justify-between text-xs font-semibold text-amber-600 uppercase">
                    <span>Pending Moderation</span>
                    <Clock className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="text-2xl font-extrabold text-amber-700 mt-2">
                    {reviewStats?.pending ?? 0}
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">Awaiting admin review</div>
                </Card>

                <Card className="p-4 bg-white border-[#ECE5DC]">
                  <div className="flex items-center justify-between text-xs font-semibold text-emerald-700 uppercase">
                    <span>Published</span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="text-2xl font-extrabold text-emerald-800 mt-2">
                    {reviewStats?.published ?? 0}
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">Live on dish cards</div>
                </Card>

                <Card className="p-4 bg-white border-[#ECE5DC]">
                  <div className="flex items-center justify-between text-xs font-semibold text-stone-600 uppercase">
                    <span>Hidden</span>
                    <EyeOff className="w-4 h-4 text-stone-500" />
                  </div>
                  <div className="text-2xl font-extrabold text-stone-700 mt-2">
                    {reviewStats?.hidden ?? 0}
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">Excluded from ratings</div>
                </Card>

                <Card className="p-4 bg-white border-[#ECE5DC]">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#C85A32] uppercase">
                    <span>Verified Purchases</span>
                    <ShieldCheck className="w-4 h-4 text-[#C85A32]" />
                  </div>
                  <div className="text-2xl font-extrabold text-[#C85A32] mt-2">
                    {reviewStats?.verified ?? 0}
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">Delivered &amp; paid orders</div>
                </Card>
              </div>

              {/* 2. Review Management Filters & Search */}
              <div className="bg-white rounded-2xl border border-[#ECE5DC] p-4 shadow-xs space-y-3">
                {/* Status Tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#F2ECE3]">
                  {[
                    { key: "all", label: "All Reviews", count: reviewStats?.total ?? 0 },
                    { key: "pending", label: "Pending Moderation", count: reviewStats?.pending ?? 0 },
                    { key: "published", label: "Published", count: reviewStats?.published ?? 0 },
                    { key: "hidden", label: "Hidden", count: reviewStats?.hidden ?? 0 },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setReviewStatusFilter(tab.key);
                        setReviewPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                        reviewStatusFilter === tab.key
                          ? "bg-[#C85A32] text-white shadow-xs"
                          : "bg-stone-50 text-stone-600 hover:bg-stone-100 border border-[#ECE5DC]"
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                          reviewStatusFilter === tab.key
                            ? "bg-white/20 text-white"
                            : "bg-stone-200 text-stone-700"
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Filter Controls Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
                  {/* Search */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      placeholder="Search customer, dish, comment..."
                      value={reviewSearch}
                      onChange={(e) => {
                        setReviewSearch(e.target.value);
                        setReviewPage(1);
                      }}
                      className="w-full pl-8.5 pr-3 py-1.5 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-[#C85A32] focus:bg-white"
                    />
                  </div>

                  {/* Rating Selector */}
                  <div>
                    <select
                      value={reviewRatingFilter}
                      onChange={(e) => {
                        setReviewRatingFilter(e.target.value);
                        setReviewPage(1);
                      }}
                      className="w-full px-3 py-1.5 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-800 focus:outline-none focus:ring-1 focus:ring-[#C85A32] focus:bg-white"
                    >
                      <option value="all">All Star Ratings</option>
                      <option value="5">5 Stars ★★★★★</option>
                      <option value="4">4 Stars ★★★★☆</option>
                      <option value="3">3 Stars ★★★☆☆</option>
                      <option value="2">2 Stars ★★☆☆☆</option>
                      <option value="1">1 Star ★☆☆☆☆</option>
                    </select>
                  </div>

                  {/* Seller Filter */}
                  <div>
                    <select
                      value={reviewSellerFilter}
                      onChange={(e) => {
                        setReviewSellerFilter(e.target.value);
                        setReviewPage(1);
                      }}
                      className="w-full px-3 py-1.5 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-800 focus:outline-none focus:ring-1 focus:ring-[#C85A32] focus:bg-white"
                    >
                      <option value="all">All Home Kitchens</option>
                      {sellers.map((s) => (
                        <option key={s._id} value={s._id}>
                          {s.displayName}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Dish Filter */}
                  <div>
                    <select
                      value={reviewDishFilter}
                      onChange={(e) => {
                        setReviewDishFilter(e.target.value);
                        setReviewPage(1);
                      }}
                      className="w-full px-3 py-1.5 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-800 focus:outline-none focus:ring-1 focus:ring-[#C85A32] focus:bg-white"
                    >
                      <option value="all">All Dishes</option>
                      {dishes.map((d) => (
                        <option key={d._id} value={d._id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* 3. Review Management Table */}
              <div className="bg-white rounded-2xl border border-[#ECE5DC] overflow-hidden shadow-xs">
                {isReviewsLoading ? (
                  <div className="p-12 text-center text-stone-500 space-y-2">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#C85A32]" />
                    <p className="text-xs font-medium">Filtering reviews from MongoDB...</p>
                  </div>
                ) : reviewItems.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-stone-100 text-stone-400 flex items-center justify-center mx-auto">
                      <Star className="w-6 h-6" />
                    </div>
                    <div className="text-sm font-bold text-stone-800">
                      No reviews found matching the current criteria
                    </div>
                    <p className="text-xs text-stone-500 max-w-sm mx-auto">
                      Try clearing or adjusting your search filters to view recorded customer reviews.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setReviewStatusFilter("all");
                        setReviewRatingFilter("all");
                        setReviewSellerFilter("all");
                        setReviewDishFilter("all");
                        setReviewSearch("");
                        setReviewPage(1);
                      }}
                      className="text-xs"
                    >
                      Reset Filters
                    </Button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#FAF7F2] border-b border-[#ECE5DC] text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                          <th className="py-3 px-4">Dish &amp; Kitchen</th>
                          <th className="py-3 px-4">Customer</th>
                          <th className="py-3 px-4">Rating</th>
                          <th className="py-3 px-4">Review Comment</th>
                          <th className="py-3 px-4">Submission Date</th>
                          <th className="py-3 px-4">Verification</th>
                          <th className="py-3 px-4">Moderation Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F2ECE3] text-xs text-stone-700">
                        {reviewItems.map((rev) => (
                          <tr key={rev.id} className="hover:bg-[#FAF7F2]/60 transition-colors">
                            {/* Dish & Kitchen */}
                            <td className="py-3 px-4">
                              <div className="font-bold text-stone-900 leading-tight">
                                {rev.dish?.name || "Dish"}
                              </div>
                              <div className="text-[11px] text-stone-500 mt-0.5">
                                by <span className="font-semibold text-stone-700">{rev.seller?.displayName || "Home Chef"}</span>
                              </div>
                            </td>

                            {/* Customer */}
                            <td className="py-3 px-4">
                              <div className="font-bold text-stone-900 leading-tight">
                                {rev.customer?.name || "Customer"}
                              </div>
                              <div className="text-[11px] text-stone-400 truncate max-w-[140px]">
                                {rev.customer?.email}
                              </div>
                            </td>

                            {/* Rating */}
                            <td className="py-3 px-4">
                              <div className="inline-flex items-center gap-1 font-bold text-stone-900">
                                <div className="flex items-center gap-0.5 text-amber-500">
                                  {Array.from({ length: 5 }).map((_, i) => (
                                    <Star
                                      key={i}
                                      className={`w-3 h-3 ${
                                        i < rev.rating
                                          ? "text-amber-500 fill-amber-500"
                                          : "text-stone-200 fill-stone-100"
                                      }`}
                                    />
                                  ))}
                                </div>
                                <span className="ml-1 text-xs">{rev.rating}.0</span>
                              </div>
                            </td>

                            {/* Review Comment Preview */}
                            <td className="py-3 px-4 max-w-xs">
                              {rev.comment ? (
                                <p className="italic text-stone-600 line-clamp-2 leading-relaxed">
                                  &ldquo;{rev.comment}&rdquo;
                                </p>
                              ) : (
                                <span className="text-stone-400 italic">No written comment</span>
                              )}
                            </td>

                            {/* Submission Date */}
                            <td className="py-3 px-4 whitespace-nowrap text-stone-500">
                              <div className="flex items-center gap-1 text-[11px]">
                                <Clock className="w-3 h-3 text-stone-400" />
                                <span>{new Date(rev.createdAt).toLocaleDateString()}</span>
                              </div>
                            </td>

                            {/* Verification Status */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              {rev.isVerifiedPurchase ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                                  Verified Purchase
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-stone-500 bg-stone-100 px-2 py-0.5 rounded-full border border-stone-200">
                                  Unverified
                                </span>
                              )}
                            </td>

                            {/* Moderation Status */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              {rev.reviewStatus === "published" ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                  Published
                                </span>
                              ) : rev.reviewStatus === "hidden" ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-stone-700 bg-stone-100 px-2.5 py-0.5 rounded-full border border-stone-200">
                                  <EyeOff className="w-3 h-3 text-stone-500" />
                                  Hidden
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                                  <Clock className="w-3 h-3 text-amber-600" />
                                  Pending
                                </span>
                              )}
                            </td>

                            {/* Actions */}
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedReviewForModal(rev);
                                  setModerationNoteInput(rev.moderation?.moderationNote || "");
                                  setModerationError(null);
                                }}
                                className="text-xs text-stone-700 hover:text-stone-900 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 mr-1 text-[#C85A32]" />
                                <span>Inspect</span>
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* 4. Pagination Footer */}
                {reviewPagination && reviewPagination.totalPages > 1 && (
                  <div className="p-4 bg-[#FAF7F2] border-t border-[#ECE5DC] flex items-center justify-between flex-wrap gap-3 text-xs text-stone-600">
                    <div>
                      Showing{" "}
                      <strong>
                        {(reviewPagination.page - 1) * reviewPagination.limit + 1}
                      </strong>{" "}
                      to{" "}
                      <strong>
                        {Math.min(
                          reviewPagination.page * reviewPagination.limit,
                          reviewPagination.total
                        )}
                      </strong>{" "}
                      of <strong>{reviewPagination.total}</strong> reviews
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!reviewPagination.hasPrevPage || isReviewsLoading}
                        onClick={() => setReviewPage((p) => Math.max(1, p - 1))}
                        className="text-xs cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                        Previous
                      </Button>
                      <span className="text-xs font-semibold px-2">
                        Page {reviewPagination.page} of {reviewPagination.totalPages}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!reviewPagination.hasNextPage || isReviewsLoading}
                        onClick={() => setReviewPage((p) => p + 1)}
                        className="text-xs cursor-pointer"
                      >
                        Next
                        <ChevronRight className="w-3.5 h-3.5 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {/* ================================================================
          SELLER PROFILE MODAL (View Individual Seller Profile & Dishes)
          ================================================================ */}
      {selectedSellerForModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 border border-[#ECE5DC] shadow-2xl space-y-5 animate-scale-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between pb-3 border-b border-[#ECE5DC]">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-2xl overflow-hidden bg-stone-100 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      selectedSellerForModal.profileImage ||
                      "https://images.unsplash.com/photo-1544005313-94ddf0286df2"
                    }
                    alt={selectedSellerForModal.displayName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <h3 className="font-extrabold text-stone-900 text-lg leading-tight">
                    {selectedSellerForModal.displayName}
                  </h3>
                  <p className="text-xs text-stone-600">
                    Chef {selectedSellerForModal.userId?.name || "Unlinked User"}
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] text-stone-400 mt-0.5">
                    <MapPin className="w-3 h-3 text-[#C85A32]" />
                    <span>{selectedSellerForModal.publicLocation}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSellerForModal(null)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Status & Ratings Pills */}
            <div className="flex items-center justify-between gap-2 flex-wrap text-xs bg-[#FAF7F2] p-3 rounded-2xl border border-[#ECE5DC]">
              <div className="flex items-center gap-2">
                <span className="text-stone-500 font-semibold">Kitchen:</span>
                <Badge
                  variant={selectedSellerForModal.isAvailable ? "sage" : "neutral"}
                  size="sm"
                  dot
                >
                  {selectedSellerForModal.isAvailable ? "Open" : "Closed"}
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-stone-500 font-semibold">Account:</span>
                {selectedSellerForModal.userId?.accountStatus === "suspended" ? (
                  <Badge variant="terracotta" size="sm">
                    Suspended
                  </Badge>
                ) : (
                  <Badge variant="sage" size="sm">
                    Active
                  </Badge>
                )}
              </div>
              <div className="inline-flex items-center gap-1 font-bold text-stone-800">
                <Star
                  className={`w-3.5 h-3.5 ${
                    selectedSellerForModal.totalReviews > 0
                      ? "text-amber-500 fill-current"
                      : "text-stone-300"
                  }`}
                />
                {selectedSellerForModal.totalReviews > 0 ? (
                  <>
                    <span>{selectedSellerForModal.averageRating.toFixed(1)}</span>
                    <span className="text-[11px] text-stone-400 font-normal">
                      ({selectedSellerForModal.totalReviews} review
                      {selectedSellerForModal.totalReviews === 1 ? "" : "s"})
                    </span>
                  </>
                ) : (
                  <span className="text-xs text-stone-400 font-medium">No reviews yet</span>
                )}
              </div>
            </div>

            {/* Description & Cuisines */}
            <div className="space-y-2 text-xs">
              <div>
                <h4 className="font-bold text-stone-800 uppercase text-[10px] tracking-wider text-stone-400 mb-1">
                  About the Kitchen
                </h4>
                <p className="text-stone-600 leading-relaxed">
                  {selectedSellerForModal.description}
                </p>
              </div>

              <div>
                <h4 className="font-bold text-stone-800 uppercase text-[10px] tracking-wider text-stone-400 mb-1">
                  Cuisine Specialties
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {selectedSellerForModal.cuisineTypes?.map((c) => (
                    <span
                      key={c}
                      className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-stone-100 text-stone-700 border border-stone-200"
                    >
                      {c}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#ECE5DC] text-[11px]">
                <div>
                  <span className="text-stone-400">Account Email: </span>
                  <span className="font-medium text-stone-700">
                    {selectedSellerForModal.userId?.email}
                  </span>
                </div>
                <div>
                  <span className="text-stone-400">Phone: </span>
                  <span className="font-medium text-stone-700">
                    {selectedSellerForModal.userId?.phone || "Not provided"}
                  </span>
                </div>
              </div>
            </div>

            {/* Seller Dishes Section */}
            <div className="space-y-2 pt-2 border-t border-[#ECE5DC]">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-stone-900 text-xs">
                  Dishes from this Kitchen (
                  {
                    dishes.filter(
                      (d) => d.sellerId?._id === selectedSellerForModal._id
                    ).length
                  }
                  )
                </h4>
              </div>

              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {dishes
                  .filter((d) => d.sellerId?._id === selectedSellerForModal._id)
                  .map((dish) => (
                    <div
                      key={dish._id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF7F2] border border-[#ECE5DC] text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-stone-900 truncate">
                          {dish.name}
                        </div>
                        <div className="text-[11px] text-stone-400">
                          {dish.category} · {dish.portionSize}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold text-[#C85A32]">
                          {formatRupee(dish.price)}
                        </span>
                        <Badge
                          variant={dish.isActive ? "sage" : "neutral"}
                          size="sm"
                        >
                          {dish.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            {/* Modal Bottom Actions */}
            <div className="pt-3 border-t border-[#ECE5DC] flex items-center justify-between gap-3">
              {selectedSellerForModal.userId?.accountStatus === "suspended" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    handleToggleSellerStatus(selectedSellerForModal, "active");
                    setSelectedSellerForModal((prev) =>
                      prev && prev.userId
                        ? {
                            ...prev,
                            userId: { ...prev.userId, accountStatus: "active" },
                          }
                        : prev
                    );
                  }}
                  className="border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-xs"
                >
                  <Check className="w-3.5 h-3.5 mr-1" />
                  <span>Reactivate Seller Account</span>
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    handleToggleSellerStatus(selectedSellerForModal, "suspended");
                    setSelectedSellerForModal((prev) =>
                      prev && prev.userId
                        ? {
                            ...prev,
                            userId: { ...prev.userId, accountStatus: "suspended" },
                          }
                        : prev
                    );
                  }}
                  className="border-red-200 text-red-600 hover:bg-red-50 text-xs"
                >
                  <PowerOff className="w-3.5 h-3.5 mr-1" />
                  <span>Suspend Seller Account</span>
                </Button>
              )}

              <Button
                variant="primary"
                size="sm"
                onClick={() => setSelectedSellerForModal(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          DISH DETAILS MODAL (View Dish Details & Deactivate)
          ================================================================ */}
      {selectedDishForModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-[#ECE5DC] shadow-2xl space-y-4 animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-[#ECE5DC]">
              <div>
                <h3 className="font-extrabold text-stone-900 text-base">
                  Dish Details
                </h3>
                <p className="text-[11px] text-stone-500">
                  Kitchen: {selectedDishForModal.sellerId?.displayName || "Home Chef"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDishForModal(null)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Dish Image */}
            <div className="h-44 w-full rounded-2xl overflow-hidden bg-stone-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={
                  selectedDishForModal.imageUrl ||
                  "https://images.unsplash.com/photo-1546833999-b9f581a1996d"
                }
                alt={selectedDishForModal.name}
                className="w-full h-full object-cover"
              />
            </div>

            {/* Dish Info */}
            <div className="space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-bold text-base text-stone-900">
                    {selectedDishForModal.name}
                  </h4>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 text-stone-700">
                      {selectedDishForModal.category}
                    </span>
                    <span className="text-[11px] text-stone-500">
                      Portion: {selectedDishForModal.portionSize}
                    </span>
                    {selectedDishForModal.totalReviews && selectedDishForModal.totalReviews > 0 ? (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                        <Star className="w-2.5 h-2.5 fill-current text-amber-500" />
                        {(selectedDishForModal.averageRating || 0).toFixed(1)} ({selectedDishForModal.totalReviews})
                      </span>
                    ) : (
                      <span className="text-[10px] text-stone-400 font-medium">
                        No reviews yet
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-stone-400 uppercase font-semibold">
                    Price
                  </div>
                  <div className="text-xl font-extrabold text-[#C85A32]">
                    {formatRupee(selectedDishForModal.price)}
                  </div>
                </div>
              </div>

              <p className="text-stone-600 text-xs leading-relaxed pt-1 border-t border-[#ECE5DC]">
                {selectedDishForModal.description}
              </p>

              <div className="flex items-center justify-between text-xs pt-2 border-t border-[#ECE5DC]">
                <div className="flex items-center gap-2">
                  <span className="text-stone-400 text-[11px]">Catalog Status:</span>
                  <Badge
                    variant={selectedDishForModal.isActive ? "sage" : "neutral"}
                    size="sm"
                  >
                    {selectedDishForModal.isActive ? "Active" : "Deactivated"}
                  </Badge>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-stone-400 text-[11px]">Availability:</span>
                  <Badge
                    variant={selectedDishForModal.isAvailable ? "sage" : "neutral"}
                    size="sm"
                  >
                    {selectedDishForModal.isAvailable ? "Available" : "Sold Out"}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-3 border-t border-[#ECE5DC] flex items-center justify-between gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  handleToggleDishActive(selectedDishForModal);
                  setSelectedDishForModal((prev) =>
                    prev ? { ...prev, isActive: !prev.isActive } : prev
                  );
                }}
                className={`text-xs ${
                  selectedDishForModal.isActive
                    ? "border-red-200 text-red-600 hover:bg-red-50"
                    : "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                }`}
              >
                {selectedDishForModal.isActive ? "Deactivate Dish" : "Reactivate Dish"}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setSelectedDishForModal(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          ORDER DETAILS & AUDIT INSPECTION MODAL
          ================================================================ */}
      {selectedOrderForModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 border border-[#ECE5DC] shadow-2xl space-y-5 animate-scale-in max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-start justify-between pb-4 border-b border-[#ECE5DC]">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-extrabold text-stone-900 text-lg font-mono">
                    {selectedOrderForModal.orderNumber}
                  </h3>
                  <Badge
                    variant={
                      selectedOrderForModal.orderStatus === "delivered"
                        ? "sage"
                        : selectedOrderForModal.orderStatus === "cancelled"
                        ? "neutral"
                        : "terracotta"
                    }
                    size="sm"
                  >
                    {selectedOrderForModal.orderStatus.replace(/_/g, " ")}
                  </Badge>
                  <Badge
                    variant={
                      selectedOrderForModal.paymentStatus === "paid"
                        ? "sage"
                        : selectedOrderForModal.paymentStatus === "failed" ||
                          selectedOrderForModal.paymentStatus === "refunded"
                        ? "terracotta"
                        : "neutral"
                    }
                    size="sm"
                  >
                    {selectedOrderForModal.paymentMethod}: {selectedOrderForModal.paymentStatus}
                  </Badge>
                </div>
                <p className="text-xs text-stone-500 mt-1">
                  Placed on {new Date(selectedOrderForModal.createdAt).toLocaleString()}
                  {selectedOrderForModal.checkoutGroupId && (
                    <span> · Group: {selectedOrderForModal.checkoutGroupId.slice(-8)}</span>
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedOrderForModal(null);
                  setShowCancelPrompt(false);
                  setCancelReason("");
                }}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Kitchen & Customer Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {/* Kitchen */}
              <div className="p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#ECE5DC] space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Fulfilling Kitchen
                </div>
                <div className="font-extrabold text-stone-900 text-sm">
                  {selectedOrderForModal.sellerId?.displayName || "Home Kitchen"}
                </div>
                <div className="text-stone-600 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-[#C85A32] shrink-0" />
                  <span>{selectedOrderForModal.sellerId?.publicLocation || "Location on file"}</span>
                </div>
                {selectedOrderForModal.sellerId?.cuisineTypes && (
                  <div className="text-[11px] text-stone-500 pt-0.5">
                    {selectedOrderForModal.sellerId.cuisineTypes.join(", ")}
                  </div>
                )}
              </div>

              {/* Customer & Delivery Details */}
              <div className="p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#ECE5DC] space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Delivery Details
                </div>
                <div className="font-extrabold text-stone-900 text-sm">
                  {selectedOrderForModal.deliveryDetails?.customerName ||
                    selectedOrderForModal.customerId?.name ||
                    "Customer"}
                </div>
                <div className="text-stone-600">
                  Phone:{" "}
                  <strong>
                    {selectedOrderForModal.deliveryDetails?.customerPhone ||
                      selectedOrderForModal.customerId?.phone ||
                      "N/A"}
                  </strong>
                </div>
                <div className="text-stone-600 leading-tight">
                  {selectedOrderForModal.deliveryDetails?.deliveryAddress}
                  {selectedOrderForModal.deliveryDetails?.locality &&
                    `, ${selectedOrderForModal.deliveryDetails.locality}`}
                  {selectedOrderForModal.deliveryDetails?.city &&
                    `, ${selectedOrderForModal.deliveryDetails.city}`}
                  {selectedOrderForModal.deliveryDetails?.pincode &&
                    ` - ${selectedOrderForModal.deliveryDetails.pincode}`}
                </div>
                {selectedOrderForModal.deliveryDetails?.landmark && (
                  <div className="text-[11px] text-stone-500">
                    Landmark: {selectedOrderForModal.deliveryDetails.landmark}
                  </div>
                )}
                {selectedOrderForModal.customerNote && (
                  <div className="text-[11px] text-[#C85A32] font-medium pt-1 border-t border-[#ECE5DC]">
                    Note: &ldquo;{selectedOrderForModal.customerNote}&rdquo;
                  </div>
                )}
              </div>
            </div>

            {/* Ordered Items Table */}
            <div>
              <h4 className="font-bold text-xs text-stone-700 uppercase tracking-wider mb-2">
                Ordered Dishes Snapshot ({selectedOrderForModal.items?.length ?? 0})
              </h4>
              <div className="rounded-2xl border border-[#ECE5DC] overflow-hidden">
                <div className="grid grid-cols-[2fr_1fr_0.8fr_1fr] gap-2 px-3.5 py-2 bg-[#FAF7F2] border-b border-[#ECE5DC] text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  <span>Dish</span>
                  <span className="text-right">Price</span>
                  <span className="text-center">Qty</span>
                  <span className="text-right">Item Total</span>
                </div>
                <div className="divide-y divide-[#F2ECE3] text-xs">
                  {selectedOrderForModal.items?.map((item, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-[2fr_1fr_0.8fr_1fr] gap-2 px-3.5 py-2.5 items-center"
                    >
                      <div>
                        <div className="font-bold text-stone-900">
                          {item.dishNameSnapshot}
                        </div>
                        <div className="text-[10px] text-stone-400">
                          Portion: {item.portionSizeSnapshot}
                        </div>
                      </div>
                      <div className="text-right text-stone-700">
                        {formatRupee(item.priceSnapshot)}
                      </div>
                      <div className="text-center font-bold text-stone-800">
                        × {item.quantity}
                      </div>
                      <div className="text-right font-extrabold text-stone-900">
                        {formatRupee(item.itemTotal)}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="p-3 bg-[#FAF7F2] border-t border-[#ECE5DC] text-xs space-y-1">
                  <div className="flex justify-between text-stone-600">
                    <span>Subtotal:</span>
                    <span>{formatRupee(selectedOrderForModal.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-stone-600">
                    <span>Delivery Fee:</span>
                    <span>{formatRupee(selectedOrderForModal.deliveryFee)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-extrabold text-stone-900 pt-1 border-t border-[#ECE5DC]">
                    <span>Total Amount:</span>
                    <span className="text-[#C85A32]">{formatRupee(selectedOrderForModal.totalAmount)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Payment & Audit Snapshot */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {/* Payment Details */}
              <div className="p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#ECE5DC] space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Payment Verification
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-stone-500">Method:</span>
                  <span className="font-bold text-stone-800">
                    {selectedOrderForModal.paymentMethod === "COD"
                      ? "Cash on Delivery (COD)"
                      : "Online Payment (Simulated)"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-stone-500">Payment Status:</span>
                  <span className="font-extrabold uppercase text-xs">
                    {selectedOrderForModal.paymentStatus}
                  </span>
                </div>
                {selectedOrderForModal.paymentReference && (
                  <div className="flex items-center justify-between">
                    <span className="text-stone-500">Reference:</span>
                    <span className="font-mono text-[11px] text-stone-700">
                      {selectedOrderForModal.paymentReference}
                    </span>
                  </div>
                )}
                {selectedOrderForModal.paidAt && (
                  <div className="flex items-center justify-between">
                    <span className="text-stone-500">Paid At:</span>
                    <span className="text-[11px] text-stone-700">
                      {new Date(selectedOrderForModal.paidAt).toLocaleString()}
                    </span>
                  </div>
                )}
                {selectedOrderForModal.paymentFailureReason && (
                  <div className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200 mt-1">
                    <strong>Note:</strong> {selectedOrderForModal.paymentFailureReason}
                  </div>
                )}
                <div className="text-[10px] text-stone-400 pt-1 border-t border-[#ECE5DC]">
                  Simulated demonstration environment. No real funds charged.
                </div>
              </div>

              {/* Audit History Timeline */}
              <div className="p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#ECE5DC] space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Status Audit History
                </div>
                {selectedOrderForModal.statusHistory &&
                selectedOrderForModal.statusHistory.length > 0 ? (
                  <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                    {selectedOrderForModal.statusHistory.map((entry, idx) => (
                      <div
                        key={idx}
                        className="text-[11px] bg-white p-2 rounded-xl border border-[#ECE5DC] space-y-0.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-stone-800">
                            {entry.previousStatus} → {entry.newStatus}
                          </span>
                          <span className="text-[10px] text-stone-400">
                            {new Date(entry.timestamp).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <div className="text-stone-500">
                          By: <strong className="capitalize">{entry.actorRole}</strong>
                          {entry.actorName ? ` (${entry.actorName})` : ""}
                        </div>
                        {entry.reason && (
                          <div className="text-stone-600 italic">
                            &ldquo;{entry.reason}&rdquo;
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-stone-500 py-4 text-center">
                    Initial order created in pending status. No subsequent status transitions logged.
                  </div>
                )}
              </div>
            </div>

            {/* Administrator Action: Cancel Order */}
            <div className="pt-3 border-t border-[#ECE5DC]">
              {selectedOrderForModal.orderStatus === "delivered" ||
              selectedOrderForModal.orderStatus === "cancelled" ? (
                <div className="p-3 rounded-2xl bg-stone-100 text-stone-600 text-xs flex items-center justify-between">
                  <span>
                    This order is in terminal state (
                    <strong className="uppercase">{selectedOrderForModal.orderStatus}</strong>
                    ) and cannot be modified.
                  </span>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setSelectedOrderForModal(null)}
                  >
                    Close
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  {!showCancelPrompt ? (
                    <div className="flex items-center justify-between">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setShowCancelPrompt(true)}
                        className="text-xs border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 mr-1" />
                        Cancel Order (Admin Override)
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setSelectedOrderForModal(null)}
                      >
                        Close
                      </Button>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-2xl bg-red-50/70 border border-red-200 space-y-2.5">
                      <div className="text-xs font-bold text-red-800">
                        Confirm Admin Order Cancellation
                      </div>
                      <p className="text-[11px] text-red-700">
                        Please state the reason for this administrative cancellation. This reason will be logged in the permanent audit trail.
                      </p>
                      <input
                        type="text"
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="e.g. Customer support escalation, seller kitchen emergency..."
                        className="w-full px-3 py-2 rounded-xl border border-red-200 bg-white text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-red-400"
                      />
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isCancellingOrder}
                          onClick={() => {
                            setShowCancelPrompt(false);
                            setCancelReason("");
                          }}
                          className="text-xs text-stone-600"
                        >
                          Dismiss
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={isCancellingOrder || cancelReason.trim().length < 3}
                          onClick={() => handleAdminCancelOrder(selectedOrderForModal._id)}
                          className="text-xs bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                        >
                          {isCancellingOrder ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            "Confirm Cancellation"
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          REVIEW INSPECTOR & MODERATION MODAL
          ================================================================ */}
      {selectedReviewForModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 border border-[#ECE5DC] shadow-2xl space-y-5 animate-scale-in max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-3 border-b border-[#ECE5DC]">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-extrabold text-stone-900 text-lg leading-tight">
                    Review Moderation Audit
                  </h3>
                  {selectedReviewForModal.isVerifiedPurchase && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                      <ShieldCheck className="w-3 h-3 text-emerald-600" />
                      Verified Purchase
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  Inspect dish, seller, order verification, and manage publication status
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReviewForModal(null)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error / Alert Banner */}
            {moderationError && (
              <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{moderationError}</span>
              </div>
            )}

            {/* Review Content Card */}
            <div className="bg-[#FAF7F2] rounded-2xl p-4 border border-[#ECE5DC] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-0.5 text-amber-500">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`w-4 h-4 ${
                          i < selectedReviewForModal.rating
                            ? "text-amber-500 fill-amber-500"
                            : "text-stone-200 fill-stone-100"
                        }`}
                      />
                    ))}
                  </div>
                  <span className="font-bold text-stone-900">
                    {selectedReviewForModal.rating}.0 out of 5 stars
                  </span>
                </div>
                <div className="flex items-center gap-1 text-stone-400 text-[11px]">
                  <Clock className="w-3 h-3" />
                  <span>Submitted {new Date(selectedReviewForModal.createdAt).toLocaleString()}</span>
                </div>
              </div>

              <div className="text-xs text-stone-800 leading-relaxed italic bg-white p-3 rounded-xl border border-[#ECE5DC]">
                {selectedReviewForModal.comment ? (
                  <p>&ldquo;{selectedReviewForModal.comment}&rdquo;</p>
                ) : (
                  <p className="text-stone-400">No written comment provided.</p>
                )}
              </div>
            </div>

            {/* Verification Check & Order Audit */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {/* Dish & Seller Details */}
              <div className="p-3.5 rounded-2xl bg-stone-50 border border-[#ECE5DC] space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Dish &amp; Kitchen
                </div>
                <div className="font-bold text-stone-900 text-sm">
                  {selectedReviewForModal.dish?.name}
                </div>
                <div className="text-stone-600 flex items-center justify-between">
                  <span>Price: {formatRupee(selectedReviewForModal.dish?.price || 0)}</span>
                  <span>Portion: {selectedReviewForModal.dish?.portionSize || "1 portion"}</span>
                </div>
                <div className="text-[11px] text-stone-500 pt-1 border-t border-stone-200">
                  Chef: <strong className="text-stone-700">{selectedReviewForModal.seller?.displayName}</strong>
                  {selectedReviewForModal.seller?.publicLocation && (
                    <span className="text-stone-400"> ({selectedReviewForModal.seller.publicLocation})</span>
                  )}
                </div>
              </div>

              {/* Order & Customer Identity */}
              <div className="p-3.5 rounded-2xl bg-stone-50 border border-[#ECE5DC] space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Order &amp; Customer
                </div>
                <div className="font-mono font-bold text-stone-900">
                  {selectedReviewForModal.order?.orderNumber}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-stone-500 text-[11px]">Order:</span>
                  <Badge
                    variant={selectedReviewForModal.order?.orderStatus === "delivered" ? "sage" : "terracotta"}
                    size="sm"
                  >
                    {selectedReviewForModal.order?.orderStatus}
                  </Badge>
                  <span className="text-stone-500 text-[11px]">Payment:</span>
                  <Badge
                    variant={selectedReviewForModal.order?.paymentStatus === "paid" ? "sage" : "warning"}
                    size="sm"
                  >
                    {selectedReviewForModal.order?.paymentStatus}
                  </Badge>
                </div>
                <div className="text-[11px] text-stone-500 pt-1 border-t border-stone-200">
                  Customer: <strong className="text-stone-700">{selectedReviewForModal.customer?.name}</strong>
                  <span className="text-stone-400 block truncate">{selectedReviewForModal.customer?.email}</span>
                </div>
              </div>
            </div>

            {/* Validation Notice Banner */}
            {selectedReviewForModal.order?.orderStatus !== "delivered" ||
            selectedReviewForModal.order?.paymentStatus !== "paid" ||
            !selectedReviewForModal.isVerifiedPurchase ? (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Publication Eligibility Issue</span>
                </div>
                <p className="text-[11px] text-amber-700 leading-relaxed">
                  {selectedReviewForModal.order?.orderStatus !== "delivered"
                    ? `Order status is '${selectedReviewForModal.order?.orderStatus}'. Only reviews for delivered orders can be published.`
                    : selectedReviewForModal.order?.paymentStatus !== "paid"
                    ? `Payment status is '${selectedReviewForModal.order?.paymentStatus}'. Only paid orders can have reviews published.`
                    : "This review was not marked as a verified purchase and cannot be published."}
                </p>
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  <strong>Purchase Verified:</strong> Order was delivered and payment settled. This review is eligible for publication.
                </span>
              </div>
            )}

            {/* Audit History Timeline */}
            {selectedReviewForModal.moderation?.moderatedBy && (
              <div className="p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#ECE5DC] text-xs space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Previous Moderation Record
                </div>
                <div className="text-stone-700">
                  Moderated by <strong>{selectedReviewForModal.moderation.moderatedBy}</strong>
                  {selectedReviewForModal.moderation.moderatedAt && (
                    <span className="text-stone-400"> on {new Date(selectedReviewForModal.moderation.moderatedAt).toLocaleString()}</span>
                  )}
                </div>
                {selectedReviewForModal.moderation.moderationNote && (
                  <p className="text-[11px] text-stone-600 italic bg-white p-2 rounded-lg border border-[#ECE5DC] mt-1">
                    Note: &ldquo;{selectedReviewForModal.moderation.moderationNote}&rdquo;
                  </p>
                )}
              </div>
            )}

            {/* Moderation Controls & Audit Note */}
            <div className="pt-3 border-t border-[#ECE5DC] space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-stone-600 uppercase mb-1">
                  Optional Moderation Audit Note
                </label>
                <input
                  type="text"
                  value={moderationNoteInput}
                  onChange={(e) => setModerationNoteInput(e.target.value)}
                  placeholder="e.g. Verified customer photo matches, approved for public display..."
                  className="w-full px-3 py-2 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-[#C85A32] focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedReviewForModal(null)}
                  disabled={isModeratingReview}
                  className="text-xs text-stone-600 cursor-pointer"
                >
                  Close
                </Button>

                <div className="flex items-center gap-2">
                  {/* Hide Button */}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isModeratingReview || selectedReviewForModal.reviewStatus === "hidden"}
                    onClick={() => handleModerateReview(selectedReviewForModal.id, "hide")}
                    className="text-xs border-stone-300 text-stone-700 hover:bg-stone-100 cursor-pointer"
                  >
                    {isModeratingReview ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 mr-1 text-stone-500" />
                    )}
                    <span>{selectedReviewForModal.reviewStatus === "hidden" ? "Already Hidden" : "Hide Review"}</span>
                  </Button>

                  {/* Approve and Publish Button */}
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={
                      isModeratingReview ||
                      selectedReviewForModal.reviewStatus === "published" ||
                      selectedReviewForModal.order?.orderStatus !== "delivered" ||
                      selectedReviewForModal.order?.paymentStatus !== "paid" ||
                      !selectedReviewForModal.isVerifiedPurchase
                    }
                    onClick={() => handleModerateReview(selectedReviewForModal.id, "publish")}
                    className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                  >
                    {isModeratingReview ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                    )}
                    <span>
                      {selectedReviewForModal.reviewStatus === "published"
                        ? "Already Published"
                        : "Approve & Publish"}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
