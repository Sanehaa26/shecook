"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Star,
  Clock,
  CheckCircle2,
  EyeOff,
  ChefHat,
  MessageSquare,
  Loader2,
  RefreshCw,
  AlertCircle,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface CustomerReviewItem {
  id: string;
  orderId: string;
  dishId: string;
  dishName: string;
  dishImage?: string;
  sellerId: string;
  sellerName: string;
  rating: number;
  comment: string;
  isVerifiedPurchase: boolean;
  reviewStatus: "pending" | "published" | "hidden";
  moderationStatus: "pending" | "published" | "hidden";
  createdAt: string;
  submissionDate: string;
}

function ReviewStatusPill({ status }: { status: "pending" | "published" | "hidden" }) {
  if (status === "published") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
        <span>Published</span>
      </span>
    );
  }

  if (status === "hidden") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-stone-100 text-stone-700 border border-stone-200">
        <EyeOff className="w-3.5 h-3.5 text-stone-500" />
        <span>Hidden</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
      <Clock className="w-3.5 h-3.5 text-amber-600 animate-pulse" />
      <span>Pending Moderation</span>
    </span>
  );
}

export function CustomerReviewsList() {
  const [reviews, setReviews] = useState<CustomerReviewItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [refreshTrigger, setRefreshTrigger] = useState<number>(0);

  useEffect(() => {
    let ignore = false;

    fetch(`/api/reviews/mine?page=${page}&limit=10`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error?.message || "Failed to retrieve your reviews.");
        }
        return json;
      })
      .then((json) => {
        if (!ignore) {
          setReviews(json.data || []);
          if (json.pagination) {
            setTotalPages(json.pagination.totalPages || 1);
            setTotalCount(json.pagination.total || 0);
          }
          setErrorMessage(null);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (!ignore) {
          console.error("Failed to fetch customer reviews:", err);
          setErrorMessage(err instanceof Error ? err.message : "Network error. Please try again.");
          setIsLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [page, refreshTrigger]);

  const handleRefresh = () => {
    setIsLoading(true);
    setRefreshTrigger((k) => k + 1);
  };

  const handlePageChange = (newPage: number) => {
    setIsLoading(true);
    setPage(newPage);
  };

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#ECE5DC]">
        <div>
          <h2 className="font-serif font-bold text-xl text-stone-900 flex items-center gap-2">
            <Star className="w-5 h-5 text-amber-500 fill-current" />
            <span>My Reviews &amp; Ratings</span>
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            View your verified feedback on home-cooked dishes and track moderation approval.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isLoading}
            className="text-xs gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="bg-white rounded-3xl border border-[#ECE5DC] p-12 text-center text-stone-500 space-y-3">
          <Loader2 className="w-7 h-7 animate-spin mx-auto text-[#C85A32]" />
          <p className="text-sm font-medium">Loading your reviews...</p>
        </div>
      ) : errorMessage ? (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : reviews.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#ECE5DC] p-10 sm:p-14 text-center max-w-lg mx-auto space-y-4 shadow-2xs">
          <div className="w-16 h-16 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center mx-auto border border-amber-200">
            <MessageSquare className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="font-serif font-bold text-lg text-stone-900">
              No Reviews Written Yet
            </h3>
            <p className="text-xs text-stone-500 leading-relaxed">
              When your food orders are delivered and paid, you can click &ldquo;Rate Your Food&rdquo; to share honest ratings with our home chefs.
            </p>
          </div>
          <div className="pt-2">
            <Link href="/customer">
              <Button variant="primary" size="md">
                Browse Home Kitchens
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((rev) => (
            <div
              key={rev.id}
              className="bg-white rounded-3xl border border-[#ECE5DC] p-5 sm:p-6 shadow-xs space-y-4 transition-all hover:border-[#C85A32]/40"
            >
              {/* Top Row: Dish Info & Status */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#ECE5DC]">
                <div className="flex items-center gap-3">
                  {rev.dishImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={rev.dishImage}
                      alt={rev.dishName}
                      className="w-12 h-12 rounded-xl object-cover border border-stone-200 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-[#FAF7F2] text-[#C85A32] flex items-center justify-center border border-[#ECE5DC] shrink-0">
                      <ChefHat className="w-6 h-6" />
                    </div>
                  )}
                  <div>
                    <h3 className="font-bold text-sm text-stone-900">{rev.dishName}</h3>
                    <p className="text-xs text-stone-500">
                      From <span className="font-semibold text-stone-700">{rev.sellerName}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <ReviewStatusPill status={rev.reviewStatus} />
                  {rev.isVerifiedPurchase && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      Verified Purchase
                    </span>
                  )}
                </div>
              </div>

              {/* Rating & Submission Date */}
              <div className="flex items-center justify-between text-xs text-stone-600">
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-4 h-4 ${
                          star <= rev.rating
                            ? "text-amber-500 fill-amber-500"
                            : "text-stone-200 fill-stone-100"
                        }`}
                      />
                    ))}
                  </div>
                  <span className="font-bold text-stone-900 text-xs">
                    {rev.rating}.0 out of 5 stars
                  </span>
                </div>

                <div className="flex items-center gap-1 text-[11px] text-stone-400">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Submitted {new Date(rev.submissionDate).toLocaleDateString()}</span>
                </div>
              </div>

              {/* Comment Body */}
              <div className="bg-[#FAF7F2] rounded-2xl p-4 text-xs text-stone-700 leading-relaxed border border-[#ECE5DC]">
                {rev.comment ? (
                  <p className="italic">&ldquo;{rev.comment}&rdquo;</p>
                ) : (
                  <p className="text-stone-400 italic">No written comment provided.</p>
                )}
              </div>

              {/* Moderation Status Explanation */}
              {rev.reviewStatus === "pending" && (
                <div className="flex items-center gap-2 text-[11px] text-amber-800 bg-amber-50/60 p-2.5 rounded-xl border border-amber-200/50">
                  <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>
                    Your review is currently awaiting administrative approval. It will become visible on the public dish page once approved.
                  </span>
                </div>
              )}
            </div>
          ))}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t border-[#ECE5DC] text-xs">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handlePageChange(Math.max(1, page - 1))}
                disabled={page <= 1 || isLoading}
                className="text-xs gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </Button>
              <span className="text-stone-500 text-xs">
                Page {page} of {totalPages} ({totalCount} total)
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handlePageChange(Math.min(totalPages, page + 1))}
                disabled={page >= totalPages || isLoading}
                className="text-xs gap-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
