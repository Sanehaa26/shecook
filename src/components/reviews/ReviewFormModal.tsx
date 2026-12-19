"use client";

import React, { useState } from "react";
import {
  Star,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  ChefHat,
  MessageSquare,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface ReviewFormModalProps {
  isOpen: boolean;
  orderId: string;
  orderNumber?: string;
  dishId: string;
  dishName: string;
  dishImage?: string;
  sellerName?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

const RATING_LABELS: Record<number, string> = {
  1: "Poor — Needs significant improvement",
  2: "Fair — Acceptable but had issues",
  3: "Good — Homestyle taste, as expected",
  4: "Very Good — Delicious & fresh",
  5: "Excellent — Outstanding homemade meal!",
};

export function ReviewFormModal({
  isOpen,
  orderId,
  orderNumber,
  dishId,
  dishName,
  dishImage,
  sellerName,
  onClose,
  onSuccess,
}: ReviewFormModalProps) {
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);

  if (!isOpen) return null;

  const trimmedComment = comment.trim();
  const isCommentTooShort = trimmedComment.length > 0 && trimmedComment.length < 5;
  const isCommentTooLong = trimmedComment.length > 1000;
  const isFormValid = rating >= 1 && rating <= 5 && !isCommentTooShort && !isCommentTooLong;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          orderId,
          dishId,
          rating,
          comment: trimmedComment || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 409 || data.error?.code === "ALREADY_REVIEWED") {
          setErrorMessage("You have already reviewed this dish for this order.");
        } else if (data.error?.message) {
          setErrorMessage(data.error.message);
        } else {
          setErrorMessage("Unable to submit review. Please try again.");
        }
        setIsSubmitting(false);
        return;
      }

      setIsSuccess(true);
      setIsSubmitting(false);

      if (onSuccess) {
        onSuccess();
      }

      // Close modal after showing success state
      setTimeout(() => {
        onClose();
        setIsSuccess(false);
        setComment("");
        setRating(5);
      }, 1800);
    } catch (err: unknown) {
      console.error("Review submission error:", err);
      setErrorMessage("Network error. Please check your internet connection.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-xs animate-fade-in">
      <div
        className="relative w-full max-w-lg bg-white rounded-3xl shadow-xl border border-[#ECE5DC] overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-modal-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#ECE5DC] bg-[#FAF7F2]">
          <div className="flex items-center gap-2 text-stone-900">
            <div className="w-8 h-8 rounded-lg bg-[#C85A32] text-white flex items-center justify-center shrink-0">
              <Star className="w-4 h-4 fill-current" />
            </div>
            <div>
              <h2 id="review-modal-title" className="font-serif font-bold text-base text-stone-900">
                Rate Your Home-Cooked Food
              </h2>
              {orderNumber && (
                <p className="text-[11px] text-stone-500">Order #{orderNumber}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1.5 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5">
          {/* Dish Snapshot Header */}
          <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#ECE5DC]">
            {dishImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={dishImage}
                alt={dishName}
                className="w-14 h-14 rounded-xl object-cover shrink-0 border border-stone-200"
              />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <ChefHat className="w-7 h-7" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h3 className="font-bold text-stone-900 text-sm truncate">{dishName}</h3>
              {sellerName && (
                <p className="text-xs text-stone-500 flex items-center gap-1 mt-0.5">
                  <span>Prepared by</span>
                  <span className="font-semibold text-stone-700">{sellerName}</span>
                </p>
              )}
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 mt-1">
                <ShieldCheck className="w-3 h-3 text-emerald-600" />
                Verified Purchase
              </span>
            </div>
          </div>

          {/* Success Banner */}
          {isSuccess ? (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-center space-y-2 animate-fade-in">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <h4 className="font-bold text-sm">Review Submitted Successfully!</h4>
              <p className="text-xs text-emerald-800">
                Thank you for your feedback! Your review will appear publicly on the dish page once verified and approved by SheCook moderators.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Error Banner */}
              {errorMessage && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2 animate-shake">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="font-semibold">Review Submission Error</p>
                    <p className="mt-0.5 text-red-700">{errorMessage}</p>
                  </div>
                </div>
              )}

              {/* 5-Star Interactive Rating */}
              <div className="space-y-1.5 text-center py-1">
                <label className="block text-xs font-bold text-stone-700">
                  Overall Rating <span className="text-red-500">*</span>
                </label>
                <div className="flex items-center justify-center gap-2 py-1">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const isFilled = star <= (hoverRating || rating);
                    return (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(0)}
                        className="p-1 text-stone-300 hover:scale-115 transition-transform cursor-pointer focus:outline-hidden"
                        aria-label={`Rate ${star} star${star > 1 ? "s" : ""}`}
                      >
                        <Star
                          className={`w-7 h-7 sm:w-8 sm:h-8 transition-colors ${
                            isFilled
                              ? "text-amber-500 fill-amber-500 drop-shadow-xs"
                              : "text-stone-300 fill-stone-100 hover:text-amber-300"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs font-medium text-[#C85A32] h-4">
                  {RATING_LABELS[hoverRating || rating] || "Select your star rating"}
                </p>
              </div>

              {/* Optional Comment Textarea */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="review-comment" className="font-bold text-stone-700 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-stone-400" />
                    <span>Your Review (Optional)</span>
                  </label>
                  <span
                    className={`text-[11px] ${
                      isCommentTooLong || isCommentTooShort ? "text-red-600 font-bold" : "text-stone-400"
                    }`}
                  >
                    {comment.length} / 1000
                  </span>
                </div>
                <textarea
                  id="review-comment"
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share details about the taste, authentic homestyle flavor, portion size, and packaging..."
                  maxLength={1000}
                  disabled={isSubmitting}
                  className={`w-full rounded-2xl border p-3 text-xs text-stone-800 placeholder-stone-400 focus:outline-hidden focus:ring-2 transition-all ${
                    isCommentTooShort || isCommentTooLong
                      ? "border-red-300 focus:ring-red-400 bg-red-50/20"
                      : "border-[#ECE5DC] focus:ring-[#C85A32] bg-white"
                  }`}
                />
                {isCommentTooShort && (
                  <p className="text-[11px] text-red-600 font-medium">
                    Review comment must be at least 5 characters in length if provided.
                  </p>
                )}
              </div>

              {/* Moderation Notice */}
              <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200/70 text-[11px] text-amber-900 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Moderation Policy:</strong> To prevent fake or abusive reviews, your review will be reviewed by platform administrators before appearing publicly on the dish page.
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#ECE5DC]">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={!isFormValid || isSubmitting}
                  className="text-xs gap-1.5 shadow-xs"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Submitting Review...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Submit Review</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

