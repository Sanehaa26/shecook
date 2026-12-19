"use client";

import React, { useState, useEffect } from "react";
import {
  Star,
  X,
  Loader2,
  ShieldCheck,
  ChefHat,
  MessageSquare,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface PublicReviewItem {
  id: string;
  rating: number;
  comment: string;
  customerName: string;
  isVerifiedPurchase: boolean;
  createdAt: string;
}

interface PublicDishReviewsModalProps {
  isOpen: boolean;
  dishId: string;
  dishName: string;
  dishImage?: string;
  sellerName?: string;
  averageRating?: number;
  totalReviews?: number;
  onClose: () => void;
}

export function PublicDishReviewsModal({
  isOpen,
  dishId,
  dishName,
  dishImage,
  sellerName,
  averageRating = 0,
  totalReviews = 0,
  onClose,
}: PublicDishReviewsModalProps) {
  const [reviews, setReviews] = useState<PublicReviewItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [remoteTotal, setRemoteTotal] = useState<number | null>(null);
  const [remoteRating, setRemoteRating] = useState<number | null>(null);

  const currentRating = remoteRating ?? averageRating;
  const totalCount = remoteTotal ?? totalReviews;

  useEffect(() => {
    if (!isOpen || !dishId) return;

    let isMounted = true;
    const fetchReviews = async () => {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const res = await fetch(`/api/reviews/dish/${encodeURIComponent(dishId)}?page=${page}&limit=5`);
        const json = await res.json().catch(() => ({}));

        if (!isMounted) return;

        if (!res.ok) {
          setErrorMessage(json.error?.message || "Failed to load reviews for this dish.");
          setIsLoading(false);
          return;
        }

        setReviews(json.data || []);
        if (json.pagination && typeof json.pagination.total === "number") {
          setTotalPages(json.pagination.totalPages || 1);
          setRemoteTotal(json.pagination.total);
        }
        if (json.meta && typeof json.meta.averageRating === "number") {
          setRemoteRating(json.meta.averageRating);
        }
        setIsLoading(false);
      } catch (err) {
        if (!isMounted) return;
        console.error("Failed to fetch dish reviews:", err);
        setErrorMessage("Network error loading reviews.");
        setIsLoading(false);
      }
    };

    fetchReviews();

    return () => {
      isMounted = false;
    };
  }, [isOpen, dishId, page]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-xs animate-fade-in">
      <div
        className="relative w-full max-w-xl bg-white rounded-3xl shadow-xl border border-[#ECE5DC] overflow-hidden flex flex-col max-h-[85vh]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dish-reviews-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#ECE5DC] bg-[#FAF7F2] shrink-0">
          <div className="flex items-center gap-3">
            {dishImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={dishImage}
                alt={dishName}
                className="w-10 h-10 rounded-xl object-cover border border-stone-200 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center shrink-0">
                <ChefHat className="w-5 h-5" />
              </div>
            )}
            <div>
              <h2 id="dish-reviews-title" className="font-serif font-bold text-base text-stone-900 truncate max-w-xs sm:max-w-sm">
                {dishName}
              </h2>
              {sellerName && (
                <p className="text-xs text-stone-500">By {sellerName}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Reviews Content Area */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {/* Summary Banner */}
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#ECE5DC] text-xs">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 font-bold text-stone-900">
                <Star
                  className={`w-4 h-4 ${
                    currentRating > 0
                      ? "text-amber-500 fill-amber-500"
                      : "text-stone-300"
                  }`}
                />
                <span>
                  {currentRating > 0 ? currentRating.toFixed(1) : "—"}
                </span>
                {currentRating > 0 && (
                  <span className="text-stone-400 font-normal text-[11px]">
                    / 5.0
                  </span>
                )}
              </div>
              <span className="text-stone-300">·</span>
              <span className="font-semibold text-stone-700">
                Verified Reviews
              </span>
            </div>
            <span className="text-stone-500">
              {totalCount > 0
                ? `${totalCount} verified ${totalCount === 1 ? "review" : "reviews"}`
                : "No reviews yet"}
            </span>
          </div>

          {isLoading ? (
            <div className="py-12 text-center text-stone-500 space-y-2">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#C85A32]" />
              <p className="text-xs">Loading verified customer reviews...</p>
            </div>
          ) : errorMessage ? (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : reviews.length === 0 ? (
            <div className="py-12 text-center text-stone-500 space-y-3 bg-[#FAF7F2]/50 rounded-2xl border border-dashed border-[#ECE5DC]">
              <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center mx-auto border border-amber-200">
                <MessageSquare className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-sm text-stone-800">
                No reviews yet
              </h3>
              <p className="text-xs text-stone-500 max-w-xs mx-auto">
                Be the first to order and share your honest verified review about this home-cooked dish!
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="p-4 rounded-2xl border border-[#ECE5DC] bg-white space-y-2 shadow-2xs hover:border-[#C85A32]/30 transition-colors"
                >
                  {/* Reviewer & Star Row */}
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-stone-900">{rev.customerName}</span>
                      {rev.isVerifiedPurchase && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          <ShieldCheck className="w-3 h-3 text-emerald-600" />
                          Verified Purchase
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-stone-400">
                      {new Date(rev.createdAt).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                  </div>

                  {/* Stars */}
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-3.5 h-3.5 ${
                          star <= rev.rating
                            ? "text-amber-500 fill-amber-500"
                            : "text-stone-200 fill-stone-100"
                        }`}
                      />
                    ))}
                    <span className="text-[11px] font-bold text-stone-700 ml-1">
                      {rev.rating}.0
                    </span>
                  </div>

                  {/* Comment */}
                  {rev.comment ? (
                    <p className="text-xs text-stone-700 leading-relaxed pt-0.5">
                      &ldquo;{rev.comment}&rdquo;
                    </p>
                  ) : (
                    <p className="text-xs text-stone-400 italic">
                      Customer left a rating without detailed comments.
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-3 border-t border-[#ECE5DC] text-xs">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || isLoading}
                className="text-xs gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </Button>
              <span className="text-stone-500 text-[11px]">
                Page {page} of {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || isLoading}
                className="text-xs gap-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

