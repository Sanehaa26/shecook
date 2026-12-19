"use client";

import React from "react";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { CustomerReviewsList } from "@/components/reviews/CustomerReviewsList";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/Button";
import { ArrowLeft, Clock, LogIn, Lock } from "lucide-react";

export default function MyReviewsPage() {
  const { user, isLoading } = useAuth();

  return (
    <div className="min-h-screen bg-[#FAF7F2] py-8 sm:py-12">
      <Container>
        {/* Navigation Breadcrumb */}
        <div className="flex items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-2 text-xs">
            <Link
              href="/customer"
              className="text-stone-500 hover:text-[#C85A32] flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Marketplace</span>
            </Link>
            <span className="text-stone-300">/</span>
            <Link
              href="/my-orders"
              className="text-stone-500 hover:text-[#C85A32] transition-colors"
            >
              <span>My Orders</span>
            </Link>
            <span className="text-stone-300">/</span>
            <span className="text-stone-900 font-semibold">My Reviews</span>
          </div>

          <div className="flex items-center gap-2">
            <Link href="/my-orders">
              <Button variant="outline" size="sm" className="text-xs gap-1.5 cursor-pointer">
                <Clock className="w-3.5 h-3.5" />
                <span>View Orders</span>
              </Button>
            </Link>
          </div>
        </div>

        {/* Auth Check */}
        {!isLoading && !user ? (
          <div className="bg-white rounded-3xl border border-[#ECE5DC] p-10 sm:p-14 text-center max-w-md mx-auto space-y-4 shadow-sm">
            <div className="w-14 h-14 rounded-2xl bg-[#FBEBE5] text-[#C85A32] flex items-center justify-center mx-auto border border-[#F6D4C7]/60">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h2 className="font-serif font-bold text-lg text-stone-900">
                Customer Sign In Required
              </h2>
              <p className="text-xs text-stone-500 leading-relaxed">
                Please sign in to view your verified reviews and ratings history.
              </p>
            </div>
            <div className="pt-2">
              <Link href="/login?redirect=/my-reviews">
                <Button variant="primary" size="md" className="gap-2">
                  <LogIn className="w-4 h-4" />
                  <span>Sign In to SheCook</span>
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <CustomerReviewsList />
        )}
      </Container>
    </div>
  );
}
