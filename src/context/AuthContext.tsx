"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import { useRouter } from "next/navigation";
import { UserRole } from "@/models/User";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  accountStatus: string;
  createdAt: string | Date;
}

export interface AuthSeller {
  id: string;
  displayName: string;
  description: string;
  cuisineTypes: string[];
  publicLocation: string;
  profileImage: string;
  isAvailable: boolean;
  averageRating: number;
  totalReviews: number;
}

export interface CustomerRegisterData {
  name: string;
  email: string;
  password: string;
  phone?: string;
}

export interface SellerRegisterData {
  name: string;
  email: string;
  password: string;
  phone?: string;
  displayName?: string;
  cuisineTypes: string[];
  publicLocation: string;
  description?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  seller: AuthSeller | null;
  isLoading: boolean;
  login: (
    email: string,
    password: string
  ) => Promise<{ success: boolean; error?: string; role?: UserRole }>;
  registerCustomer: (
    data: CustomerRegisterData
  ) => Promise<{ success: boolean; error?: string }>;
  registerSeller: (
    data: SellerRegisterData
  ) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [seller, setSeller] = useState<AuthSeller | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Restore session from HTTP-only cookie on mount
  useEffect(() => {
    let isMounted = true;

    fetch("/api/auth/me", {
      headers: { Accept: "application/json" },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!isMounted) return;
        if (json?.success && json.data) {
          setUser(json.data.user);
          setSeller(json.data.seller || null);
        } else {
          setUser(null);
          setSeller(null);
        }
      })
      .catch(() => {
        if (isMounted) {
          setUser(null);
          setSeller(null);
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", {
        headers: { Accept: "application/json" },
      });

      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setUser(json.data.user);
          setSeller(json.data.seller || null);
          return;
        }
      }
      setUser(null);
      setSeller(null);
    } catch {
      setUser(null);
      setSeller(null);
    }
  }, []);

  const login = async (email: string, password: string) => {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        return {
          success: false,
          error: json?.error?.message || "Invalid email or password.",
        };
      }

      setUser(json.data.user);
      setSeller(json.data.seller || null);

      return {
        success: true,
        role: json.data.user.role as UserRole,
      };
    } catch {
      return {
        success: false,
        error: "Unable to connect to server. Please try again.",
      };
    }
  };

  const registerCustomer = async (data: CustomerRegisterData) => {
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...data,
          role: "customer",
        }),
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        return {
          success: false,
          error: json?.error?.message || "Registration failed. Please try again.",
        };
      }

      setUser(json.data.user);
      setSeller(null);

      return { success: true };
    } catch {
      return {
        success: false,
        error: "Unable to connect to server. Please try again.",
      };
    }
  };

  const registerSeller = async (data: SellerRegisterData) => {
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...data,
          role: "seller",
        }),
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        return {
          success: false,
          error: json?.error?.message || "Registration failed. Please try again.",
        };
      }

      setUser(json.data.user);
      setSeller(json.data.seller || null);

      return { success: true };
    } catch {
      return {
        success: false,
        error: "Unable to connect to server. Please try again.",
      };
    }
  };

  const logout = async () => {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
      });
    } finally {
      setUser(null);
      setSeller(null);
      router.push("/");
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        seller,
        isLoading,
        login,
        registerCustomer,
        registerSeller,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
