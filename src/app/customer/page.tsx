"use client";

import React, { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatRupee, formatServing } from "@/lib/formatters";
import { useCart } from "@/context/CartContext";
import { PublicDishReviewsModal } from "@/components/reviews/PublicDishReviewsModal";
import {
  Search,
  ArrowLeft,
  ChefHat,
  Star,
  Users,
  ShoppingBag,
  SlidersHorizontal,
  X,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Filter,
  Sparkles,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types matching MongoDB API Response
// ---------------------------------------------------------------------------
interface RecommendedDishItem {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  price: number;
  currency: string;
  portionSize: string;
  category: string;
  seller: {
    id: string;
    displayName: string;
    publicLocation: string;
    isAvailable: boolean;
  };
  averageRating: number;
  totalReviews: number;
  recommendationScore: number;
  label?: string;
}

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
  isOrderable: boolean;
  averageRating: number;
  totalReviews: number;
  seller: {
    id: string;
    displayName: string;
    publicLocation: string;
    isAvailable: boolean;
    averageRating: number;
    totalReviews: number;
  };
  createdAt?: string;
  updatedAt?: string;
}

interface MongoSeller {
  id: string;
  displayName: string;
  description: string;
  cuisineTypes: string[];
  publicLocation: string;
  profileImage: string;
  isAvailable: boolean;
  averageRating: number;
  totalReviews: number;
  user?: {
    name: string;
  };
}

interface ReviewModalDishTarget {
  id: string;
  name: string;
  imageUrl?: string;
  seller?: {
    displayName?: string;
  };
  averageRating?: number;
  totalReviews?: number;
}

interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

type SortOption = "top-rated" | "price-asc" | "price-desc" | "name-asc";

const CATEGORIES = [
  "All",
  "Biryani",
  "Curry",
  "Thali",
  "Breads",
  "Snacks",
  "Breakfast",
  "Dessert",
  "Beverages",
];

const ITEMS_PER_PAGE = 9;

export default function CustomerMarketplacePage() {
  // Dishes & Sellers from MongoDB
  const [dishes, setDishes] = useState<MongoDish[]>([]);
  const [sellers, setSellers] = useState<MongoSeller[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: ITEMS_PER_PAGE,
    total: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
  });

  // UI state
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isError, setIsError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [selectedSellerId, setSelectedSellerId] = useState<string>("all");
  const [availableOnly, setAvailableOnly] = useState<boolean>(false);
  const [sortOption, setSortOption] = useState<SortOption>("top-rated");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [selectedDishForReviews, setSelectedDishForReviews] = useState<ReviewModalDishTarget | null>(null);
  const [recommendations, setRecommendations] = useState<RecommendedDishItem[]>([]);
  const [isRecLoading, setIsRecLoading] = useState<boolean>(true);

  // Shared Persistent Cart Hook
  const {
    totalItemCount,
    subtotal,
    addToCart,
    lastAddedDishName,
  } = useCart();

  // Refresh trigger
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const triggerRefresh = () => {
    setIsLoading(true);
    setRefreshKey((k) => k + 1);
  };

  // 1. Fetch Sellers for header & chef dropdown
  useEffect(() => {
    let isMounted = true;
    fetch("/api/sellers")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch sellers");
        return res.json();
      })
      .then((data) => {
        if (!isMounted) return;
        if (data.success && Array.isArray(data.data)) {
          setSellers(data.data);
        }
      })
      .catch((err) => {
        console.error("Error loading sellers:", err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // 1b. Fetch Rule-Based Recommendations (Bayesian Weighted Rating)
  useEffect(() => {
    let isMounted = true;

    const params = new URLSearchParams();
    params.set("limit", "6");

    if (selectedCategory !== "All") {
      params.set("section", "category");
      params.set("category", selectedCategory);
    } else {
      params.set("section", "top-rated");
    }

    if (selectedSellerId !== "all") {
      params.set("sellerId", selectedSellerId);
    }

    fetch(`/api/recommendations?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!isMounted) return;
        if (json && Array.isArray(json.data)) {
          setRecommendations(json.data);
        } else {
          setRecommendations([]);
        }
        setIsRecLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        console.error("Error loading recommendations:", err);
        setRecommendations([]);
        setIsRecLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedCategory, selectedSellerId, refreshKey]);

  // 2. Fetch Dishes from MongoDB with server-side queries
  useEffect(() => {
    let isMounted = true;

    const params = new URLSearchParams();
    params.set("page", currentPage.toString());
    params.set("limit", ITEMS_PER_PAGE.toString());

    if (searchQuery.trim()) {
      params.set("search", searchQuery.trim());
    }

    if (selectedCategory !== "All") {
      params.set("category", selectedCategory);
    }

    if (selectedSellerId !== "all") {
      params.set("sellerId", selectedSellerId);
    }

    if (availableOnly) {
      params.set("available", "true");
      params.set("sellerAvailable", "true");
    }

    // Sort mapping
    switch (sortOption) {
      case "top-rated":
        params.set("sortBy", "rating");
        params.set("order", "desc");
        break;
      case "price-asc":
        params.set("sortBy", "price");
        params.set("order", "asc");
        break;
      case "price-desc":
        params.set("sortBy", "price");
        params.set("order", "desc");
        break;
      case "name-asc":
        params.set("sortBy", "name");
        params.set("order", "asc");
        break;
      default:
        params.set("sortBy", "createdAt");
        params.set("order", "desc");
    }

    fetch(`/api/dishes?${params.toString()}`)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Server returned HTTP ${res.status}`);
        }
        return res.json();
      })
      .then((data) => {
        if (!isMounted) return;
        if (data.success && Array.isArray(data.data)) {
          setDishes(data.data);
          if (data.pagination) {
            setPagination({
              page: data.pagination.page ?? currentPage,
              limit: data.pagination.limit ?? ITEMS_PER_PAGE,
              total: data.pagination.total ?? data.data.length,
              totalPages: data.pagination.totalPages ?? 1,
              hasNext: Boolean(
                data.pagination.hasNext ?? data.pagination.hasNextPage
              ),
              hasPrev: Boolean(
                data.pagination.hasPrev ?? data.pagination.hasPrevPage
              ),
            });
          }
        } else {
          setDishes([]);
        }
        setIsLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        console.error("Error fetching dishes from MongoDB:", err);
        setIsError("Unable to load dishes from MongoDB. Please check connection.");
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [
    currentPage,
    searchQuery,
    selectedCategory,
    selectedSellerId,
    availableOnly,
    sortOption,
    refreshKey,
  ]);

  // Handlers for filters that reset pagination to page 1
  const handleCategoryChange = (cat: string) => {
    startTransition(() => {
      setSelectedCategory(cat);
      setCurrentPage(1);
      setIsRecLoading(true);
    });
  };

  const handleSellerChange = (id: string) => {
    startTransition(() => {
      setSelectedSellerId(id);
      setCurrentPage(1);
      setIsRecLoading(true);
    });
  };

  const handleSortChange = (opt: SortOption) => {
    startTransition(() => {
      setSortOption(opt);
      setCurrentPage(1);
    });
  };

  const handleAvailableToggle = () => {
    startTransition(() => {
      setAvailableOnly((prev) => !prev);
      setCurrentPage(1);
    });
  };

  const handleResetFilters = () => {
    startTransition(() => {
      setSearchQuery("");
      setSelectedCategory("All");
      setSelectedSellerId("all");
      setAvailableOnly(false);
      setSortOption("top-rated");
      setCurrentPage(1);
      setIsRecLoading(true);
    });
  };

  // ---------------------------------------------------------------------------
  // Cart Actions (Enforcing critical availability rules via useCart)
  // ---------------------------------------------------------------------------
  const handleAddToCart = (dish: MongoDish) => {
    // CRITICAL AVAILABILITY RULE:
    // A dish is unavailable when seller is unavailable, seller account is suspended,
    // dish is unavailable, or dish is inactive.
    if (!dish.isOrderable) {
      return;
    }

    addToCart({
      id: dish.id,
      name: dish.name,
      price: dish.price,
      portionSize: dish.portionSize,
      imageUrl: dish.imageUrl,
      isOrderable: dish.isOrderable,
      seller: {
        id: dish.seller.id,
        displayName: dish.seller.displayName,
        isAvailable: dish.seller.isAvailable,
      },
    });
  };

  const handleAddToCartFromRec = (rec: RecommendedDishItem) => {
    // Recommendations must respect the same availability rules as the main marketplace.
    // If seller is unavailable, disable ordering.
    if (!rec.seller?.isAvailable) {
      return;
    }

    addToCart({
      id: rec.id,
      name: rec.name,
      price: rec.price,
      portionSize: rec.portionSize,
      imageUrl: rec.imageUrl,
      isOrderable: rec.seller.isAvailable,
      seller: {
        id: rec.seller.id,
        displayName: rec.seller.displayName,
        isAvailable: rec.seller.isAvailable,
      },
    });
  };

  const openKitchensCount = sellers.filter((s) => s.isAvailable).length;

  return (
    <div className="py-6 sm:py-10">
      <Container>
        {/* =========================================================================
            1. PAGE HEADER: SheCook branding & link back home
            ========================================================================= */}
        <div className="mb-8 space-y-4">
          {/* Breadcrumb / Back Navigation */}
          <div className="flex items-center justify-between">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-[#C85A32] transition-colors group"
            >
              <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
              <span>Back to Home</span>
            </Link>

            <div className="flex items-center gap-3">
              <Link
                href="/seller"
                className="inline-flex items-center gap-1.5 text-xs text-[#C85A32] hover:underline font-medium"
              >
                <ChefHat className="w-3.5 h-3.5" />
                <span>Seller Kitchen Studio →</span>
              </Link>
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-stone-800 font-medium"
              >
                <span>Admin View →</span>
              </Link>
            </div>
          </div>

          {/* Main Title & Branding Section */}
          <div className="bg-white rounded-3xl border border-[#ECE5DC] p-6 sm:p-8 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="terracotta" size="sm">
                    SheCook Customer Marketplace
                  </Badge>
                  <Badge variant="sage" size="sm" dot>
                    {openKitchensCount} of {sellers.length} Kitchens Open
                  </Badge>
                  <span className="text-[11px] font-medium text-stone-500 bg-[#FAF7F2] px-2.5 py-0.5 rounded-full border border-[#ECE5DC]">
                    Connected to Local MongoDB
                  </span>
                </div>

                <h1 className="text-2xl sm:text-4xl font-extrabold text-stone-900 tracking-tight">
                  Explore Fresh Home-Cooked Dishes
                </h1>
                <p className="text-sm text-stone-600 max-w-2xl leading-relaxed">
                  Discover regional recipes handcrafted by neighborhood women chefs.
                  Every meal is freshly cooked in small family batches using pure ingredients.
                </p>
              </div>

              {/* Customer Privacy Notice Callout */}
              <div className="bg-[#FAF7F2] border border-[#ECE5DC] rounded-2xl p-3.5 text-xs text-stone-600 max-w-xs shrink-0 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-stone-800">
                  <Info className="w-3.5 h-3.5 text-[#C85A32]" />
                  <span>Customer Privacy Guaranteed</span>
                </div>
                <p className="text-[11px] text-stone-500 leading-normal">
                  Browse dishes freely without registration. Personal details are never
                  collected or persisted during browsing.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* =========================================================================
            2. SEARCH BAR, CATEGORIES & REAL-TIME FILTERS
            ========================================================================= */}
        <div className="bg-white rounded-2xl border border-[#ECE5DC] p-5 mb-8 shadow-xs space-y-4">
          {/* Top Row: Search Input, Chef Select & Sort Selector */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3.5">
            {/* Search field */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search dishes by name (e.g. Biryani, Paneer, Dal, Shrikhand...)"
                className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32] transition-all"
                aria-label="Search dishes by name"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setCurrentPage(1);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 p-1"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Filter by Chef */}
            <div className="flex items-center gap-2">
              <label
                htmlFor="chef-select"
                className="text-xs font-semibold text-stone-500 shrink-0"
              >
                Chef:
              </label>
              <select
                id="chef-select"
                value={selectedSellerId}
                onChange={(e) => handleSellerChange(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs font-medium text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32]"
              >
                <option value="all">All Kitchens ({sellers.length})</option>
                {sellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName} {s.isAvailable ? "• Open" : "• Closed"}
                  </option>
                ))}
              </select>
            </div>

            {/* Deterministic Sorting Selector */}
            <div className="flex items-center gap-2">
              <label
                htmlFor="sort-select"
                className="text-xs font-semibold text-stone-500 shrink-0 flex items-center gap-1"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Sort:</span>
              </label>
              <select
                id="sort-select"
                value={sortOption}
                onChange={(e) => handleSortChange(e.target.value as SortOption)}
                className="px-3 py-2.5 rounded-xl border border-[#ECE5DC] bg-[#FAF7F2] text-xs font-medium text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#C85A32]/30 focus:border-[#C85A32]"
              >
                <option value="top-rated">Top Rated (Rating & Reviews)</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="name-asc">Dish Name (A-Z)</option>
              </select>
            </div>
          </div>

          {/* Bottom Row: Category Chips & Availability Toggle */}
          <div className="pt-3 border-t border-[#F2ECE3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Category Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
              <span className="text-xs font-semibold text-stone-500 mr-1 shrink-0">
                Category:
              </span>
              {CATEGORIES.map((cat) => {
                const isActive = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleCategoryChange(cat)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all shrink-0 cursor-pointer ${
                      isActive
                        ? "bg-[#C85A32] text-white shadow-xs font-semibold"
                        : "bg-[#FAF7F2] text-stone-700 hover:bg-[#F2ECE3] border border-[#ECE5DC]"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            {/* Available Only Filter Toggle */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleAvailableToggle}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border cursor-pointer ${
                  availableOnly
                    ? "bg-[#EBF3EB] text-[#2C4A2D] border-[#CDE1CE]"
                    : "bg-[#FAF7F2] text-stone-600 border-[#ECE5DC] hover:bg-[#F2ECE3]"
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Available Now Only</span>
              </button>

              <button
                type="button"
                onClick={triggerRefresh}
                title="Refresh dish list"
                className="p-1.5 rounded-xl bg-[#FAF7F2] border border-[#ECE5DC] text-stone-500 hover:text-stone-800 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Results Counter & Active Filter Indicators */}
        <div className="flex items-center justify-between text-xs text-stone-500 mb-4 px-1">
          <div>
            Showing{" "}
            <strong className="text-stone-900">
              {pagination.total > 0
                ? `${(pagination.page - 1) * pagination.limit + 1} - ${Math.min(
                    pagination.page * pagination.limit,
                    pagination.total
                  )}`
                : 0}
            </strong>{" "}
            of <strong className="text-stone-900">{pagination.total}</strong> dishes
            {selectedCategory !== "All" && (
              <span>
                {" "}
                in <strong>{selectedCategory}</strong>
              </span>
            )}
            {selectedSellerId !== "all" && (
              <span>
                {" "}
                from{" "}
                <strong>
                  {sellers.find((s) => s.id === selectedSellerId)?.displayName ||
                    "Selected Kitchen"}
                </strong>
              </span>
            )}
            {searchQuery && (
              <span>
                {" "}
                matching &ldquo;{searchQuery}&rdquo;
              </span>
            )}
            {availableOnly && <span> (Available Only)</span>}
          </div>

          {(searchQuery ||
            selectedCategory !== "All" ||
            selectedSellerId !== "all" ||
            availableOnly) && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-[#C85A32] hover:underline font-medium cursor-pointer"
            >
              Reset all filters
            </button>
          )}
        </div>

        {/* Notification Toast for Add to Cart */}
        {lastAddedDishName && (
          <div className="mb-6 p-3 rounded-2xl bg-[#EBF3EB] border border-[#CDE1CE] text-[#2C4A2D] text-xs flex items-center justify-between animate-fade-in shadow-xs">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Added <strong>&ldquo;{lastAddedDishName}&rdquo;</strong> to cart!
              </span>
            </div>
            <Link
              href="/cart"
              className="font-bold underline cursor-pointer hover:text-[#1F331F]"
            >
              View Cart ({totalItemCount}) →
            </Link>
          </div>
        )}

        {/* =========================================================================
            RECOMMENDED FOR YOU / CATEGORY RECOMMENDATIONS
            (Review-Based Bayesian Weighted Scoring)
            ========================================================================= */}
        {!searchQuery.trim() && currentPage === 1 && (
          <div className="mb-10 p-6 sm:p-7 rounded-3xl bg-linear-to-br from-[#FDF0ED] via-[#FAF7F2] to-white border border-[#F6D4C7] shadow-xs">
            {/* Section Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#C85A32] text-white flex items-center justify-center shadow-xs shrink-0 mt-0.5">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-stone-900 leading-snug">
                    {selectedCategory === "All"
                      ? "Recommended for You"
                      : `Recommended ${selectedCategory}`}
                  </h2>
                  <p className="text-xs text-stone-600 mt-0.5">
                    {selectedCategory === "All"
                      ? "Discover homemade dishes loved by customers based on verified reviews."
                      : `Discover homemade ${selectedCategory.toLowerCase()} dishes loved by customers based on verified reviews.`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#C85A32] bg-white px-3 py-1 rounded-full border border-[#F6D4C7] shadow-2xs">
                  Verified Reviews Only
                </span>
              </div>
            </div>

            {/* Recommendation Cards or Empty State */}
            {isRecLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="bg-white rounded-2xl border border-[#ECE5DC] p-5 animate-pulse space-y-4"
                  >
                    <div className="h-44 bg-stone-100 rounded-xl" />
                    <div className="h-4 bg-stone-100 rounded w-2/3" />
                    <div className="h-3 bg-stone-100 rounded w-full" />
                    <div className="h-8 bg-stone-100 rounded" />
                  </div>
                ))}
              </div>
            ) : recommendations.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-[#ECE5DC] p-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#FDF0ED] text-[#C85A32] flex items-center justify-center mx-auto border border-[#F6D4C7]">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-stone-900">
                  No verified recommendations yet{selectedCategory !== "All" ? ` for ${selectedCategory}` : ""}
                </h3>
                <p className="text-xs text-stone-500 max-w-md mx-auto leading-relaxed">
                  Recommendations are calculated strictly from genuine, published customer reviews of verified purchases using Bayesian weighted scoring. As customers order and rate dishes, top-rated meals will appear here.
                </p>
                <div className="pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const el = document.getElementById("all-dishes");
                      if (el) el.scrollIntoView({ behavior: "smooth" });
                    }}
                    className="text-xs cursor-pointer"
                  >
                    <span>Explore All Dishes ↓</span>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {recommendations.map((rec) => {
                  const isSellerOpen = rec.seller?.isAvailable ?? false;

                  return (
                    <Card
                      key={rec.id}
                      className={`flex flex-col justify-between overflow-hidden transition-all duration-200 border bg-white ${
                        !isSellerOpen
                          ? "border-amber-200/80 bg-stone-50/60"
                          : "hover:border-[#C85A32]/40 hover:shadow-md"
                      }`}
                    >
                      <div>
                        {/* Food Image */}
                        <div className="relative h-48 w-full bg-stone-100 overflow-hidden">
                          {rec.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={rec.imageUrl}
                              alt={rec.name}
                              className={`w-full h-full object-cover transition-transform duration-300 ${
                                isSellerOpen ? "hover:scale-105" : "grayscale-30 opacity-80"
                              }`}
                              loading="lazy"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-stone-300">
                              <ChefHat className="w-8 h-8" />
                            </div>
                          )}

                          {/* Top Badges: Category & Portion */}
                          <div className="absolute top-3 left-3 flex gap-1.5 flex-wrap">
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/95 backdrop-blur-xs text-stone-700 border border-stone-200 shadow-xs">
                              {rec.category}
                            </span>
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/90 backdrop-blur-xs text-stone-600 border border-stone-200 shadow-xs">
                              {formatServing(rec.portionSize)}
                            </span>
                          </div>

                          {/* Top Right: Label & Seller Availability Status */}
                          <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5">
                            {rec.label && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#C85A32] text-white shadow-xs">
                                <Sparkles className="w-2.5 h-2.5" />
                                <span>{rec.label}</span>
                              </span>
                            )}
                            {isSellerOpen ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-white/95 backdrop-blur-xs text-[#2C4A2D] border border-emerald-200 shadow-xs">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                Kitchen Open
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-stone-900/90 text-amber-300 backdrop-blur-xs shadow-xs border border-amber-400/40">
                                <AlertTriangle className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                                Kitchen Closed
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Dish Content Body */}
                        <div className="p-5 space-y-3">
                          {/* Seller Information */}
                          <div className="flex items-center justify-between text-xs text-stone-500">
                            <div className="flex items-center gap-1.5 truncate max-w-[200px]">
                              <ChefHat className="w-3.5 h-3.5 text-[#C85A32] shrink-0" />
                              <span
                                className="font-semibold text-stone-800 truncate"
                                title={rec.seller?.displayName}
                              >
                                {rec.seller?.displayName || "Home Chef"}
                              </span>
                            </div>
                            {rec.seller?.publicLocation && (
                              <div className="text-[11px] text-stone-400 truncate max-w-[120px]">
                                {rec.seller.publicLocation}
                              </div>
                            )}
                          </div>

                          {/* Dish Name & Description */}
                          <div>
                            <h3 className="font-bold text-base text-stone-900 leading-snug line-clamp-1">
                              {rec.name}
                            </h3>
                            <p className="text-xs text-stone-600 mt-1 line-clamp-2 leading-relaxed">
                              {rec.description || "Authentic homemade dish prepared fresh in small batches."}
                            </p>
                          </div>

                          {/* Portion Size & Average Rating with Review Modal Trigger */}
                          <div className="pt-2 border-t border-[#F2ECE3] flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1 text-stone-600 bg-[#FAF7F2] px-2 py-0.5 rounded-md border border-[#ECE5DC]">
                              <Users className="w-3 h-3 text-stone-500" />
                              <span>{rec.portionSize}</span>
                            </span>

                            <button
                              type="button"
                              onClick={() => setSelectedDishForReviews(rec)}
                              className="inline-flex items-center gap-1 text-stone-800 font-semibold hover:text-[#C85A32] transition-colors cursor-pointer px-1.5 py-0.5 rounded hover:bg-[#F2ECE3]"
                              title="View verified reviews for this dish"
                            >
                              <Star className="w-3.5 h-3.5 text-amber-500 fill-current" />
                              <span>{rec.averageRating.toFixed(1)}</span>
                              <span className="text-[11px] text-stone-500 font-normal underline decoration-dotted">
                                ({rec.totalReviews} verified {rec.totalReviews === 1 ? "review" : "reviews"})
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Card Bottom: Price & Add to Cart button */}
                      <div className="p-5 pt-0">
                        <div className="pt-3 border-t border-[#F2ECE3] space-y-3">
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="text-[10px] text-stone-400 uppercase font-semibold">
                                Price
                              </div>
                              <div className="text-xl font-extrabold text-[#C85A32]">
                                {formatRupee(rec.price)}
                              </div>
                            </div>

                            <div className="text-right">
                              {isSellerOpen ? (
                                <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 inline-block">
                                  Top Recommendation
                                </span>
                              ) : (
                                <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 inline-block">
                                  Chef Offline
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Availability enforcement */}
                          {!isSellerOpen ? (
                            <div className="space-y-1.5">
                              <div className="py-2 px-3 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-900 text-xs text-center font-semibold flex items-center justify-center gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                <span>Kitchen Currently Closed</span>
                              </div>
                              <Button
                                variant="outline"
                                fullWidth
                                size="sm"
                                disabled
                                className="opacity-50 cursor-not-allowed bg-stone-100 text-stone-400 border-stone-200"
                                title="Cannot order: This home chef is currently unavailable"
                              >
                                <span>Add to Cart (Disabled)</span>
                              </Button>
                            </div>
                          ) : (
                            <Button
                              variant="primary"
                              fullWidth
                              size="sm"
                              onClick={() => handleAddToCartFromRec(rec)}
                              className="shadow-xs cursor-pointer"
                            >
                              <ShoppingBag className="w-4 h-4 mr-1.5" />
                              <span>Add to Cart</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* =========================================================================
            EXPLORE ALL DISHES SECTION HEADER
            ========================================================================= */}
        <div id="all-dishes" className="scroll-mt-6 mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-stone-900 tracking-tight">
              {selectedCategory === "All" ? "Explore All Dishes" : `All ${selectedCategory} Dishes`}
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Browse authentic home-cooked meals from verified neighbourhood kitchens
            </p>
          </div>
        </div>

        {/* =========================================================================
            3. DISH CARDS (with Critical Availability Rules enforced)
            ========================================================================= */}
        {isLoading ? (
          <div className="bg-white rounded-3xl border border-[#ECE5DC] p-16 text-center space-y-3">
            <Loader2 className="w-8 h-8 text-[#C85A32] animate-spin mx-auto" />
            <p className="text-sm font-semibold text-stone-700">
              Loading dishes from MongoDB...
            </p>
          </div>
        ) : isError ? (
          <div className="bg-white rounded-3xl border border-red-200 p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-stone-900">{isError}</h3>
            <p className="text-xs text-stone-500 max-w-sm mx-auto">
              Please check if MongoDB is running locally on port 27017.
            </p>
            <div className="pt-2">
              <Button variant="primary" size="sm" onClick={triggerRefresh}>
                Retry Fetch
              </Button>
            </div>
          </div>
        ) : dishes.length === 0 ? (
          <div className="bg-white rounded-3xl border border-[#ECE5DC] p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center mx-auto">
              <Search className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-stone-900">
              No matching dishes found
            </h3>
            <p className="text-xs text-stone-500 max-w-sm mx-auto">
              Try adjusting your search keywords, selecting &ldquo;All&rdquo; categories,
              or unchecking &ldquo;Available Now Only&rdquo;.
            </p>
            <div className="pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleResetFilters}
              >
                Clear all filters
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {dishes.map((dish) => {
              const isSellerOpen = dish.seller?.isAvailable ?? false;
              const isOrderable = dish.isOrderable;

              return (
                <Card
                  key={dish.id}
                  className={`flex flex-col justify-between overflow-hidden transition-all duration-200 border ${
                    !isOrderable
                      ? "border-amber-200/80 bg-stone-50/60"
                      : "hover:border-[#C85A32]/40 hover:shadow-md"
                  }`}
                >
                  <div>
                    {/* Dish Image Visual Header */}
                    <div className="relative h-48 w-full bg-stone-100 overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={dish.imageUrl || "https://images.unsplash.com/photo-1546833999-b9f581a1996d"}
                        alt={dish.name}
                        className={`w-full h-full object-cover transition-transform duration-300 ${
                          isOrderable ? "hover:scale-105" : "grayscale-30 opacity-80"
                        }`}
                        loading="lazy"
                      />

                      {/* Top Badges: Category & Portion */}
                      <div className="absolute top-3 left-3 flex gap-1.5 flex-wrap">
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/95 backdrop-blur-xs text-stone-700 border border-stone-200 shadow-xs">
                          {dish.category}
                        </span>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/90 backdrop-blur-xs text-stone-600 border border-stone-200 shadow-xs">
                          {formatServing(dish.portionSize)}
                        </span>
                      </div>

                      {/* Top Right: Seller Availability Status Ribbon */}
                      <div className="absolute top-3 right-3">
                        {isSellerOpen ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/95 backdrop-blur-xs text-[#2C4A2D] border border-emerald-200 shadow-xs">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Kitchen Open
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-stone-900/90 text-amber-300 backdrop-blur-xs shadow-xs border border-amber-400/40">
                            <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                            Kitchen Closed
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Dish Content Body */}
                    <div className="p-5 space-y-3">
                      {/* Seller Information */}
                      <div className="flex items-center justify-between text-xs text-stone-500">
                        <div className="flex items-center gap-1.5 truncate max-w-[200px]">
                          <ChefHat className="w-3.5 h-3.5 text-[#C85A32] shrink-0" />
                          <span
                            className="font-semibold text-stone-800 truncate"
                            title={dish.seller?.displayName}
                          >
                            {dish.seller?.displayName || "Home Chef"}
                          </span>
                        </div>
                        {dish.seller?.publicLocation && (
                          <div className="text-[11px] text-stone-400 truncate max-w-[120px]">
                            {dish.seller.publicLocation}
                          </div>
                        )}
                      </div>

                      {/* Dish Name & Description */}
                      <div>
                        <h3 className="font-bold text-base text-stone-900 leading-snug line-clamp-1">
                          {dish.name}
                        </h3>
                        <p className="text-xs text-stone-600 mt-1 line-clamp-2 leading-relaxed">
                          {dish.description}
                        </p>
                      </div>

                      {/* Portion Size & Real Rating */}
                      <div className="pt-2 border-t border-[#F2ECE3] flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1 text-stone-600 bg-[#FAF7F2] px-2 py-0.5 rounded-md border border-[#ECE5DC]">
                          <Users className="w-3 h-3 text-stone-500" />
                          <span>{dish.portionSize}</span>
                        </span>

                        {dish.totalReviews && dish.totalReviews > 0 ? (
                          <button
                            type="button"
                            onClick={() => setSelectedDishForReviews(dish)}
                            className="inline-flex items-center gap-1 text-stone-800 font-semibold hover:text-[#C85A32] transition-colors cursor-pointer px-1.5 py-0.5 rounded hover:bg-[#F2ECE3]"
                            title="View verified reviews for this dish"
                          >
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-current" />
                            <span>{(dish.averageRating || 0).toFixed(1)}</span>
                            <span className="text-[11px] text-stone-500 font-normal underline decoration-dotted">
                              ({dish.totalReviews} {dish.totalReviews === 1 ? "review" : "reviews"})
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setSelectedDishForReviews(dish)}
                            className="inline-flex items-center gap-1 text-stone-500 text-xs hover:text-[#C85A32] transition-colors cursor-pointer px-1.5 py-0.5 rounded hover:bg-[#F2ECE3]"
                            title="View verified reviews for this dish"
                          >
                            <Star className="w-3.5 h-3.5 text-stone-300" />
                            <span className="text-[11px] text-stone-400 font-medium">No reviews yet</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Card Bottom: Price, Availability Banner & Add to Cart button */}
                  <div className="p-5 pt-0">
                    <div className="pt-3 border-t border-[#F2ECE3] space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-[10px] text-stone-400 uppercase font-semibold">
                            Price
                          </div>
                          <div className="text-xl font-extrabold text-[#C85A32]">
                            {formatRupee(dish.price)}
                          </div>
                        </div>

                        {/* Status Note */}
                        <div className="text-right">
                          {!isSellerOpen ? (
                            <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 inline-block">
                              Chef Offline
                            </span>
                          ) : !dish.isAvailable ? (
                            <span className="text-[11px] font-semibold text-stone-600 bg-stone-100 px-2 py-0.5 rounded border border-stone-200 inline-block">
                              Sold Out
                            </span>
                          ) : (
                            <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 inline-block">
                              Fresh Batch
                            </span>
                          )}
                        </div>
                      </div>

                      {/* CRITICAL AVAILABILITY RULE ENFORCEMENT */}
                      {!isSellerOpen ? (
                        <div className="space-y-1.5">
                          <div className="py-2 px-3 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-900 text-xs text-center font-semibold flex items-center justify-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>Kitchen Currently Closed</span>
                          </div>
                          <Button
                            variant="outline"
                            fullWidth
                            size="sm"
                            disabled
                            className="opacity-50 cursor-not-allowed bg-stone-100 text-stone-400 border-stone-200"
                            title="Cannot order: This home chef is currently unavailable"
                          >
                            <span>Add to Cart (Disabled)</span>
                          </Button>
                        </div>
                      ) : !dish.isAvailable ? (
                        <div className="space-y-1.5">
                          <div className="py-2 px-3 rounded-xl bg-stone-100 border border-stone-200 text-stone-600 text-xs text-center font-medium">
                            Sold Out for Today
                          </div>
                          <Button
                            variant="outline"
                            fullWidth
                            size="sm"
                            disabled
                            className="opacity-50 cursor-not-allowed bg-stone-100 text-stone-400 border-stone-200"
                          >
                            <span>Sold Out</span>
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="primary"
                          fullWidth
                          size="sm"
                          onClick={() => handleAddToCart(dish)}
                          className="shadow-xs cursor-pointer"
                        >
                          <ShoppingBag className="w-4 h-4 mr-1.5" />
                          <span>Add to Cart</span>
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* =========================================================================
            4. SERVER-SIDE PAGINATION CONTROLS
            ========================================================================= */}
        {pagination.totalPages > 1 && (
          <div className="mt-8 flex items-center justify-between bg-white rounded-2xl border border-[#ECE5DC] p-4 shadow-xs">
            <div className="text-xs text-stone-600">
              Page <strong className="text-stone-900">{pagination.page}</strong> of{" "}
              <strong className="text-stone-900">{pagination.totalPages}</strong>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!pagination.hasPrev || currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="gap-1 text-xs"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </Button>

              <Button
                variant="outline"
                size="sm"
                disabled={!pagination.hasNext || currentPage >= pagination.totalPages}
                onClick={() =>
                  setCurrentPage((p) => Math.min(pagination.totalPages, p + 1))
                }
                className="gap-1 text-xs"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}

        {/* =========================================================================
            5. FLOATING CART LINK (Navigates directly to /cart)
            ========================================================================= */}
        {totalItemCount > 0 && (
          <div className="fixed bottom-5 right-5 z-40">
            <Link
              href="/cart"
              className="bg-[#C85A32] text-white px-5 py-3.5 rounded-2xl shadow-xl flex items-center gap-3 hover:bg-[#B04B25] transition-all cursor-pointer border border-[#F6D4C7]/40"
              aria-label="View Shopping Cart"
            >
              <div className="relative">
                <ShoppingBag className="w-5 h-5" />
                <span className="absolute -top-2 -right-2 bg-white text-[#C85A32] text-[10px] font-extrabold w-4 h-4 rounded-full flex items-center justify-center shadow-xs">
                  {totalItemCount}
                </span>
              </div>
              <div className="text-left text-xs">
                <div className="font-bold">
                  View Cart ({totalItemCount} {totalItemCount === 1 ? "item" : "items"})
                </div>
                <div className="text-[11px] text-white/80">
                  {formatRupee(subtotal)} · View Cart →
                </div>
              </div>
            </Link>
          </div>
        )}
        {/* =========================================================================
            6. PUBLIC DISH REVIEWS MODAL
            ========================================================================= */}
        {selectedDishForReviews && (
          <PublicDishReviewsModal
            isOpen={Boolean(selectedDishForReviews)}
            onClose={() => setSelectedDishForReviews(null)}
            dishId={selectedDishForReviews.id}
            dishName={selectedDishForReviews.name}
            sellerName={selectedDishForReviews.seller?.displayName}
            dishImage={selectedDishForReviews.imageUrl}
            averageRating={selectedDishForReviews.averageRating}
            totalReviews={selectedDishForReviews.totalReviews}
          />
        )}
      </Container>
    </div>
  );
}
