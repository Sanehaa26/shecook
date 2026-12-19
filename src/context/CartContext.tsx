"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface StoredCartItem {
  dishId: string;
  quantity: number;
  cachedDish?: {
    name: string;
    price: number;
    portionSize: string;
    imageUrl?: string;
    sellerId: string;
    sellerName: string;
  };
}

export interface ValidatedDishDetail {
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
}

export interface ValidatedSellerDetail {
  id: string;
  displayName: string;
  publicLocation: string;
  isAvailable: boolean;
  accountStatus: string;
}

export interface ValidatedCartItem {
  dishId: string;
  quantity: number;
  dish: ValidatedDishDetail | null;
  seller: ValidatedSellerDetail | null;
  itemSubtotal: number;
  isOrderable: boolean;
  status:
    | "available"
    | "seller_closed"
    | "seller_suspended"
    | "dish_sold_out"
    | "dish_deactivated"
    | "not_found";
  statusMessage?: string;
  priceChanged: boolean;
  cachedPrice?: number;
  currentPrice?: number;
}

export interface SellerCartGroup {
  sellerId: string;
  sellerName: string;
  sellerLocation: string;
  sellerIsAvailable: boolean;
  sellerAccountStatus: string;
  items: ValidatedCartItem[];
  sellerSubtotal: number;
  allAvailable: boolean;
}

export interface ValidatedCartResponse {
  items: ValidatedCartItem[];
  sellerGroups: SellerCartGroup[];
  totalItemCount: number;
  subtotal: number;
  allAvailable: boolean;
  hasPriceChanges: boolean;
}

export interface DishInputForCart {
  id: string;
  name: string;
  price: number;
  portionSize: string;
  imageUrl?: string;
  isOrderable: boolean;
  seller: {
    id: string;
    displayName: string;
    isAvailable: boolean;
  };
}

interface CartContextType {
  items: StoredCartItem[];
  validatedCart: ValidatedCartResponse | null;
  isLoading: boolean;
  totalItemCount: number;
  subtotal: number;
  allAvailable: boolean;
  hasPriceChanges: boolean;
  lastAddedDishName: string | null;
  addToCart: (dish: DishInputForCart, quantity?: number) => boolean;
  updateQuantity: (dishId: string, quantity: number) => void;
  removeFromCart: (dishId: string) => void;
  removeItems: (dishIds: string[]) => void;
  clearCart: () => void;
  revalidateCart: () => Promise<void>;
}

const CART_STORAGE_KEY = "shecook_cart_v1";

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<StoredCartItem[]>([]);
  const [validatedCart, setValidatedCart] =
    useState<ValidatedCartResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isInitialized, setIsInitialized] = useState<boolean>(false);
  const [lastAddedDishName, setLastAddedDishName] = useState<string | null>(
    null
  );

  // 1. Load initial cart from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(CART_STORAGE_KEY);
      if (stored) {
        const parsed: StoredCartItem[] = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          // Authoritative sanitization: only keep items with valid dishId and positive quantity
          const clean = parsed
            .filter((i) => Boolean(i && i.dishId))
            .map((i) => ({
              dishId: String(i.dishId),
              quantity: Math.max(1, Math.floor(Number(i.quantity) || 1)),
              cachedDish: i.cachedDish,
            }));
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setItems(clean);
        }
      }
    } catch (e) {
      console.error("Failed to load cart from localStorage:", e);
    } finally {
      setIsInitialized(true);
    }
  }, []);

  // 2. Persist to localStorage whenever items change
  useEffect(() => {
    if (!isInitialized) return;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch (e) {
      console.error("Failed to save cart to localStorage:", e);
    }
  }, [items, isInitialized]);

  // 3. Revalidate cart items against MongoDB database
  const revalidateCart = useCallback(async () => {
    if (items.length === 0) {
      setValidatedCart({
        items: [],
        sellerGroups: [],
        totalItemCount: 0,
        subtotal: 0,
        allAvailable: true,
        hasPriceChanges: false,
      });
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const payload = {
        items: items.map((i) => ({
          dishId: i.dishId,
          quantity: i.quantity,
          cachedPrice: i.cachedDish?.price,
        })),
      };

      const res = await fetch("/api/cart/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error(`Cart validation failed with HTTP ${res.status}`);
      }

      const json = await res.json();
      if (json.success && json.data) {
        setValidatedCart(json.data);
      }
    } catch (err) {
      console.error("Error revalidating cart with MongoDB:", err);
    } finally {
      setIsLoading(false);
    }
  }, [items]);

  // Trigger revalidation whenever items change (after initial mount)
  useEffect(() => {
    if (!isInitialized) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    revalidateCart();
  }, [revalidateCart, isInitialized]);

  // ---------------------------------------------------------------------------
  // Cart Actions
  // ---------------------------------------------------------------------------
  const addToCart = useCallback(
    (dish: DishInputForCart, qty = 1): boolean => {
      // Critical check: Never allow unavailable dishes to be added
      if (!dish.isOrderable) {
        return false;
      }

      const quantityToAdd = Math.max(1, Math.floor(qty));

      setItems((prev) => {
        const existingIndex = prev.findIndex((i) => i.dishId === dish.id);
        if (existingIndex > -1) {
          const updated = [...prev];
          updated[existingIndex] = {
            ...updated[existingIndex],
            quantity: updated[existingIndex].quantity + quantityToAdd,
            cachedDish: {
              name: dish.name,
              price: dish.price,
              portionSize: dish.portionSize,
              imageUrl: dish.imageUrl,
              sellerId: dish.seller.id,
              sellerName: dish.seller.displayName,
            },
          };
          return updated;
        }

        return [
          ...prev,
          {
            dishId: dish.id,
            quantity: quantityToAdd,
            cachedDish: {
              name: dish.name,
              price: dish.price,
              portionSize: dish.portionSize,
              imageUrl: dish.imageUrl,
              sellerId: dish.seller.id,
              sellerName: dish.seller.displayName,
            },
          },
        ];
      });

      setLastAddedDishName(dish.name);
      setTimeout(() => {
        setLastAddedDishName(null);
      }, 3500);

      return true;
    },
    []
  );

  const updateQuantity = useCallback((dishId: string, quantity: number) => {
    setItems((prev) => {
      if (quantity <= 0) {
        return prev.filter((i) => i.dishId !== dishId);
      }
      return prev.map((i) =>
        i.dishId === dishId ? { ...i, quantity: Math.floor(quantity) } : i
      );
    });
  }, []);

  const removeFromCart = useCallback((dishId: string) => {
    setItems((prev) => prev.filter((i) => i.dishId !== dishId));
  }, []);

  const removeItems = useCallback((dishIds: string[]) => {
    const idSet = new Set(dishIds);
    setItems((prev) => prev.filter((i) => !idSet.has(i.dishId)));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setValidatedCart(null);
    try {
      localStorage.removeItem(CART_STORAGE_KEY);
    } catch (e) {
      console.error("Failed to clear cart storage:", e);
    }
  }, []);

  // Total item count across all dishes
  const totalItemCount = useMemo(() => {
    return items.reduce((sum, item) => sum + item.quantity, 0);
  }, [items]);

  // Subtotal (prefer live validated subtotal; fall back to cached)
  const subtotal = useMemo(() => {
    if (validatedCart && typeof validatedCart.subtotal === "number") {
      return validatedCart.subtotal;
    }
    return items.reduce((sum, item) => {
      const price = item.cachedDish?.price || 0;
      return sum + price * item.quantity;
    }, 0);
  }, [validatedCart, items]);

  const allAvailable = validatedCart ? validatedCart.allAvailable : true;
  const hasPriceChanges = validatedCart ? validatedCart.hasPriceChanges : false;

  const value = useMemo(
    () => ({
      items,
      validatedCart,
      isLoading,
      totalItemCount,
      subtotal,
      allAvailable,
      hasPriceChanges,
      lastAddedDishName,
      addToCart,
      updateQuantity,
      removeFromCart,
      removeItems,
      clearCart,
      revalidateCart,
    }),
    [
      items,
      validatedCart,
      isLoading,
      totalItemCount,
      subtotal,
      allAvailable,
      hasPriceChanges,
      lastAddedDishName,
      addToCart,
      updateQuantity,
      removeFromCart,
      removeItems,
      clearCart,
      revalidateCart,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
