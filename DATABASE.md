# SheCook — MongoDB Database Documentation

This document describes the schema architecture, relationships, validation rules, and indexing strategy for the **SheCook** database (`shecook`).

---

## 1. Database Overview

- **Engine:** MongoDB (Local Instance)
- **Object Data Modeling (ODM):** Mongoose
- **Default Database Name:** `shecook`
- **Default URI:** `mongodb://127.0.0.1:27017/shecook`
- **Configuration Environment Variable:** `MONGODB_URI`

---

## 2. Collections & Schemas

### A. `users` Collection (`User` Model)

The central identity model supporting all three platform roles: Customer, Food Seller (Chef), and Administrator.

| Field | Type | Constraints | Description |
|---|---|---|---|
| `_id` | `ObjectId` | Auto-generated | Unique document identifier |
| `name` | `String` | Required, Trim (2-100 chars) | Full name of the user |
| `email` | `String` | Required, Unique, Lowercase, Trim, Regex | Validated unique email address |
| `phone` | `String` | Optional, Trim | Contact telephone number |
| `passwordHash` | `String` | Required, Hidden in `toJSON` | Securely hashed password (never plain-text) |
| `role` | `String` | Enum: `["customer", "seller", "admin"]`, Default: `"customer"` | Platform access role |
| `accountStatus` | `String` | Enum: `["active", "suspended"]`, Default: `"active"` | Account standing |
| `createdAt` | `Date` | Auto timestamp | Account registration timestamp |
| `updatedAt` | `Date` | Auto timestamp | Last profile update timestamp |

**Indexes:**
- `{ email: 1 }` — Unique index ensuring distinct user identities.
- `{ role: 1 }` — Filter index for role-based queries.

---

### B. `sellers` Collection (`Seller` Model)

Represents a home chef's public kitchen studio. Linked 1-to-1 with a User document.

| Field | Type | Constraints | Description |
|---|---|---|---|
| `_id` | `ObjectId` | Auto-generated | Unique seller identifier |
| `userId` | `ObjectId` (ref: `User`) | Required, Unique | References the underlying user account |
| `displayName` | `String` | Required, Trim (2-100 chars) | Kitchen name (e.g. *"Sunita's Punjabi Rasoi"*) |
| `description` | `String` | Optional, Trim (max 1000 chars) | Culinary story and background |
| `cuisineTypes` | `[String]` | Array of strings | Regional specialties (e.g. `["Amritsari", "North Indian"]`) |
| `publicLocation` | `String` | Required, Trim (max 200 chars) | Neighborhood/locality only (not residential address) |
| `profileImage` | `String` | Optional URL | Kitchen avatar or profile picture |
| `isAvailable` | `Boolean` | Default: `true` | Kitchen Open/Closed state (separate from account status) |
| `averageRating` | `Number` | Default: `0`, Range: `0.0` - `5.0` | Aggregated chef rating |
| `totalReviews` | `Number` | Default: `0`, Min: `0` | Count of customer reviews |
| `createdAt` | `Date` | Auto timestamp | Onboarding timestamp |
| `updatedAt` | `Date` | Auto timestamp | Last kitchen profile update |

**Indexes:**
- `{ userId: 1 }` — Unique index preventing multiple seller profiles per user.
- `{ isAvailable: 1, averageRating: -1 }` — Compound index for sorting available top-rated kitchens.

---

### C. `dishes` Collection (`Dish` Model)

Individual food items offered by home chefs. Each dish belongs to one seller.

| Field | Type | Constraints | Description |
|---|---|---|---|
| `_id` | `ObjectId` | Auto-generated | Unique dish identifier |
| `sellerId` | `ObjectId` (ref: `Seller`) | Required | The chef offering this item |
| `name` | `String` | Required, Trim (2-120 chars) | Name of the dish |
| `description` | `String` | Optional, Trim (max 1000 chars) | Ingredients and preparation details |
| `price` | `Number` | Required, Min: `0` | Base item price in INR |
| `currency` | `String` | Default: `"INR"` | Currency denomination |
| `portionSize` | `String` | Required, Trim (max 50 chars) | Serving size (e.g. *"Serves 1-2"*, *"250g"*, *"1 plate"*) |
| `category` | `String` | Required, Trim | Category (*Breakfast*, *Main Course*, *Breads & Rice*, *Desserts*, etc.) |
| `imageUrl` | `String` | Optional URL | Illustrative dish image URL |
| `isAvailable` | `Boolean` | Default: `true` | Item-level stock availability (separate from chef availability) |
| `isActive` | `Boolean` | Default: `true` | Soft-deletion flag |
| `createdAt` | `Date` | Auto timestamp | Item creation timestamp |
| `updatedAt` | `Date` | Auto timestamp | Last price/description update |

**Indexes:**
- `{ sellerId: 1, isAvailable: 1, isActive: 1 }` — Chef menu querying index.
- `{ category: 1, isAvailable: 1, isActive: 1 }` — Customer marketplace category filter index.

---

### D. `orders` Collection (`Order` Model)

Encapsulates meal orders. Preserves immutable dish and price snapshots to safeguard historical records against future menu or price modifications.

| Field | Type | Constraints | Description |
|---|---|---|---|
| `_id` | `ObjectId` | Auto-generated | Unique order document identifier |
| `orderNumber` | `String` | Required, Unique, Trim | Unique business identifier (e.g. `ORD-2026-0001`) |
| `customerId` | `ObjectId` (ref: `User`) | Required | Customer who placed the order |
| `sellerId` | `ObjectId` (ref: `Seller`) | Required | Home chef receiving the order |
| `items` | `[OrderItem]` | Required, Array min 1 item | Immutable item snapshot array |
| `items[].dishId` | `ObjectId` (ref: `Dish`) | Required | Reference to the dish document |
| `items[].dishNameSnapshot` | `String` | Required | Name at the time of purchase |
| `items[].priceSnapshot` | `Number` | Required, Min: `0` | Unit price at the time of purchase |
| `items[].portionSizeSnapshot` | `String` | Required | Portion size at the time of purchase |
| `items[].quantity` | `Number` | Required, Min: `1` | Quantity ordered |
| `items[].itemTotal` | `Number` | Required, Min: `0` | Calculated line-item total |
| `subtotal` | `Number` | Required, Min: `0` | Sum of item totals |
| `deliveryFee` | `Number` | Default: `0`, Min: `0` | Delivery fee |
| `totalAmount` | `Number` | Required, Min: `0` | Final payable amount |
| `paymentMethod` | `String` | Enum: `["COD", "ONLINE"]`, Default: `"COD"` | Chosen payment method |
| `paymentStatus` | `String` | Enum: `["pending", "paid", "failed", "refunded"]` | Payment status |
| `orderStatus` | `String` | Enum: `["pending", "confirmed", "preparing", "ready", "out_for_delivery", "delivered", "cancelled"]` | Current fulfillment status |
| `deliveryDetails` | `Object` | Required | Recipient contact and destination |
| `deliveryDetails.customerName` | `String` | Required, Trim | Name of recipient |
| `deliveryDetails.customerPhone` | `String` | Required, Trim | Delivery contact phone |
| `deliveryDetails.deliveryAddress` | `String` | Required, Trim | Delivery street address |
| `customerNote` | `String` | Optional, Trim (max 500 chars) | Dietary requests or cooking notes |
| `createdAt` | `Date` | Auto timestamp | Order placement time |
| `updatedAt` | `Date` | Auto timestamp | Last status change time |

**Indexes:**
- `{ orderNumber: 1 }` — Unique index for fast order lookup.
- `{ customerId: 1, createdAt: -1 }` — Customer order history sorting index.
- `{ sellerId: 1, orderStatus: 1, createdAt: -1 }` — Seller live order queue index.

---

### E. `reviews` Collection (`Review` Model)

Customer reviews for dishes ordered through the platform.

| Field | Type | Constraints | Description |
|---|---|---|---|
| `_id` | `ObjectId` | Auto-generated | Unique review document identifier |
| `customerId` | `ObjectId` (ref: `User`) | Required, Indexed | Reviewer customer user reference |
| `sellerId` | `ObjectId` (ref: `Seller`) | Required, Indexed | Home kitchen being reviewed |
| `dishId` | `ObjectId` (ref: `Dish`) | Required, Indexed | Specific dish being reviewed |
| `orderId` | `ObjectId` (ref: `Order`) | Required, Indexed | Associated order verifying the meal |
| `rating` | `Number` | Required, Integer, Range: `1` to `5` | Star rating (1 to 5 stars) |
| `comment` | `String` | Required, Trim (5-1000 chars) | Customer review text |
| `isVerifiedPurchase` | `Boolean` | Required, Default: `false`, Indexed | Authoritatively verified by backend order check |
| `reviewStatus` | `String` | Enum: `["pending", "published", "hidden"]`, Default: `"pending"`, Indexed | Moderation status |
| `moderatedBy` | `ObjectId` (ref: `User`) | Optional (nullable), Default: `null` | Admin user who moderated the review |
| `moderatedAt` | `Date` | Optional (nullable), Default: `null` | Timestamp when review was moderated |
| `moderationNote` | `String` | Optional (nullable), Trim (max 500 chars) | Optional admin note on moderation action |
| `createdAt` | `Date` | Auto timestamp | Review submission date |
| `updatedAt` | `Date` | Auto timestamp | Last review edit date |

**Indexes:**
- `{ orderId: 1, customerId: 1, dishId: 1 }` — **Compound unique index**: Strictly prevents a customer from submitting multiple reviews for the same dish on the same order.
- `{ dishId: 1, reviewStatus: 1, createdAt: -1 }` — Public dish page review feed index.
- `{ sellerId: 1, reviewStatus: 1, createdAt: -1 }` — Public chef profile review feed index.
- `{ customerId: 1, createdAt: -1 }` — Customer profile review history index.
- `{ reviewStatus: 1, createdAt: -1 }` — Admin moderation queue filter index.

---

## 3. Entity Relationships

```
┌─────────────────────────────────┐
│              User               │
│  (customer, seller, or admin)   │
└───────────────┬─────────────────┘
                │ 1:1 (optional, if role === 'seller')
                ▼
┌─────────────────────────────────┐
│             Seller              │
│       (Home Kitchen Studio)     │
└───────────────┬─────────────────┘
                │
        ┌───────┴───────┐
    1:N │           1:N │
        ▼               ▼
┌──────────────┐ ┌──────────────┐
│     Dish     │ │    Order     │◀──── 1:N ──── User (Customer)
└───────┬──────┘ └──────┬───────┘
        │               │
        │ 1:N       1:N │
        ▼               ▼
┌───────────────────────────────┐
│            Review             │
│   (Unique per order + dish)   │
└───────────────────────────────┘
```

1. **User &harr; Seller:** One-to-one relationship (`Seller.userId` unique references `User._id`).
2. **Seller &harr; Dish:** One-to-many relationship (`Dish.sellerId` references `Seller._id`).
3. **User (Customer) &harr; Order:** One-to-many relationship (`Order.customerId` references `User._id`).
4. **Seller &harr; Order:** One-to-many relationship (`Order.sellerId` references `Seller._id`).
5. **Order &harr; Dish:** One-to-many via item snapshots (`Order.items[].dishId` references `Dish._id` with embedded name, portion, and price snapshots).
6. **Order, Customer, Dish &harr; Review:** Each review references `Order._id`, `User._id`, `Seller._id`, and `Dish._id`. The compound unique index `{ orderId: 1, customerId: 1, dishId: 1 }` guarantees idempotent review submissions.

---

## 4. How to View Collections in MongoDB Compass

1. **Launch MongoDB Compass** on your local machine.
2. In the connection window, enter the local connection string:
   ```
   mongodb://127.0.0.1:27017
   ```
3. Click **Connect**.
4. In the left navigation panel, select the **`shecook`** database.
5. You will see the five collections:
   - `users`
   - `sellers`
   - `dishes`
   - `orders`
   - `reviews`
6. Click on any collection to view documents, inspect schema indexes under the **Indexes** tab, or run filter queries (e.g. `{ isAvailable: true }` or `{ role: "seller" }`).

---

## 5. Running the Validation Test Suite

To verify all schema rules, validations, and index registrations without inserting mock production data:

```bash
node --experimental-strip-types scripts/test-models.mjs
```

