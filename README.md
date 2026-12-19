# SheCook — Home-Cooked Food Marketplace

> **Stage 5: Verified Reviews & Smart Food Recommendations Complete**

SheCook is a neighborhood home-cooked food marketplace connecting women home chefs with local customers across specialized portals:
1. **Customer Marketplace** (`/customer`): Discover regional recipes, search, filter, view Bayesian-weighted food recommendations, read verified customer reviews, and order fresh batches.
2. **Customer Order History & Reviews** (`/my-orders`, `/my-reviews`): Track order history, submit verified 5-star reviews on delivered meals, and track review moderation statuses.
3. **Shopping Cart & Checkout** (`/cart`, `/checkout`): Multi-seller cart grouping, live price/availability validation, and flexible checkout (COD or simulated online payment).
4. **Order Tracking** (`/orders/[id]`): Multi-seller group tracking with live timeline progress and guest token anti-enumeration security.
5. **Food Seller Studio** (`/seller`): Authenticated kitchen management for dish catalog, real-time kitchen open/closed availability, dish ratings, and complete order lifecycle management.
6. **Platform Administrator** (`/admin`): Real-time MongoDB metrics, order management, audit history logging, and complete review moderation with pre-flight verification checks.

---

## 1. Prerequisites

Before running SheCook locally, ensure you have the following installed:
- **Node.js**: v20.x or later (tested on Node.js v25.x / v20.x)
- **npm**: v10.x or later
- **MongoDB**: Local MongoDB Community Server v6.x or v7.x running on port `27017`

---

## 2. MongoDB Startup Instructions

SheCook requires a running MongoDB instance.

### Windows (Local Service)
If MongoDB is installed as a Windows Service:
```powershell
net start MongoDB
```

To run manually via `mongod`:
```powershell
mongod --dbpath "C:\data\db"
```

### macOS / Linux
```bash
# Using Homebrew
brew services start mongodb-community

# Or direct daemon
mongod --dbpath /data/db
```

Verify connection:
```bash
mongosh "mongodb://127.0.0.1:27017/shecook"
```

---

## 3. Environment Variables Configuration

Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```

### Required Configuration (`.env.local`):
```env
# MongoDB Connection URL
MONGODB_URI=mongodb://127.0.0.1:27017/shecook

# JWT Authentication Secret (32+ character random string)
JWT_SECRET=your_super_secret_jwt_key_at_least_32_characters_long_shecook_2026

# Session Cookie Lifetime in Seconds (default: 7 days)
SESSION_MAX_AGE=604800

# Base URL for local development
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Initial Admin Account Seed Configuration
ADMIN_NAME=SheCook System Admin
ADMIN_EMAIL=admin@shecook.com
ADMIN_PASSWORD=Admin@SheCook2026
```

---

## 4. Installation & Database Seeding

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Seed Initial Demo Data (100% Idempotent):**
   ```bash
   npm run seed
   ```
   This seeds:
   - **Administrator**: `admin@shecook.com` (Password: `Admin@SheCook2026`)
   - **Customer**: `rahul.demo@shecook.com` (Password: `Customer123!`)
   - **3 Home Chefs** with authentic dishes:
     - *Chef Anita Sharma* (`chef.anita@shecook.com` / `ChefAnita2026!`) — North Indian & Hyderabadi
     - *Chef Priya Patel* (`chef.priya@shecook.com` / `ChefPriya2026!`) — Gujarati & Kathiyawadi
     - *Chef Sunita Verma* (`chef.sunita@shecook.com` / `ChefSunita2026!`) — Punjabi & Tandoori

---

## 5. How to Run the Development Server

Start the Next.js development server:
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 6. How Cart, Checkout & Orders Work

### A. Shopping Cart (`/cart`)
- **Unrestricted Browsing**: Customers can browse, adjust quantities (1–50 portions), and add dishes from multiple kitchens without logging in.
- **Multi-Seller Grouping**: Cart items are dynamically grouped by home kitchen with kitchen-level subtotals and location badges.
- **Authoritative Pre-Validation**: [`POST /api/cart/validate`](file:///c:/Users/sanga/Desktop/ghar/src/app/api/cart/validate/route.ts) cross-checks all cart items with live MongoDB records to detect sold-out dishes, deactivated items, closed kitchens, suspended seller accounts, and cached price changes.

### B. Checkout Page (`/checkout`)
- **Customer Information**: Collects customer full name, contact phone (validated Indian 10-digit), street address, locality, city, and 6-digit Indian PIN code.
- **Guest Checkout**: Guest customers can complete orders without creating an account. Authenticated customer accounts automatically prefill saved details.
- **Multi-Seller Order Splitting**: Checkout creates separate, isolated orders for each fulfilling home kitchen, assigned unique order numbers (`ORD-YYMMDD-XXXXXX`), and linked by a shared `checkoutGroupId`.
- **Anti-Tampering Guard**: Prices are authoritatively calculated from MongoDB `Dish.price`. Client-side price modifications are completely ignored.

### C. Cash on Delivery (COD) Flow
- Orders are placed with `paymentMethod: "COD"`, starting in `paymentStatus: "pending"` and `orderStatus: "pending"`.
- The fulfilling chef advances the order through authorized lifecycle states: `pending` → `confirmed` → `preparing` → `ready` → `out_for_delivery` → `delivered`.
- Payment remains strictly `pending` until the chef explicitly confirms cash collection via `collectCash: true`, updating `paymentStatus: "paid"` and recording the `paidAt` timestamp.
- Neither customers nor unauthenticated callers can mark COD orders as paid.

### D. Simulated Online Payment Flow (College Demo Mode)
- **Demo Notice**: Clearly labeled as an academic demo transaction with visible badges ("No real money is charged").
- **Server-Side Simulator**: [`POST /api/payments/simulate`](file:///c:/Users/sanga/Desktop/ghar/src/app/api/payments/simulate/route.ts) processes simulation outcomes:
  - **Success**: Sets `paymentStatus: "paid"`, records `paidAt`, and generates a reference (`DEMO-PAY-YYMMDD-XXXXXX`).
  - **Failure**: Sets `paymentStatus: "failed"`, records `paymentFailureReason`, and allows safe customer retry.
  - **Cancel**: Preserves `paymentStatus: "pending"`.
- **Duplicate Prevention**: Rejects duplicate payment attempts on paid orders with HTTP 409 `ORDER_ALREADY_PAID`.
- **Seller Protection**: Sellers cannot mark online payments as paid manually; unpaid online orders cannot be confirmed or prepared.

### E. Guest Order Tracking & Anti-Enumeration (`/orders/[id]`)
- Guest checkout issues an unguessable high-entropy tracking token stored as a SHA-256 hash in MongoDB and set as an HttpOnly cookie (`shecook_guest_token`).
- Order tracking accepts credentials via URL query (`?token=...`), custom header (`x-guest-token`), or the secure cookie.
- Direct access to sequential or guessed order IDs without valid credentials returns HTTP 403 Forbidden to protect customer delivery addresses and contact information.
- Multi-seller checkout orders display interactive kitchen tabs allowing customers to track each seller's meal preparation independently.

---

---

## 7. Stage 5: Verified Reviews & Smart Food Recommendations

SheCook implements a genuine, purchase-verified review system and an academic rule-based food recommendation engine that strictly reflects customer satisfaction without machine learning or external AI APIs.

### A. How the Verified Review System Works
1. **Purchase Verification Guarantee**: Reviews can only be submitted by authenticated customers for dishes included in orders that are both **delivered** (`orderStatus: "delivered"`) and **fully paid** (`paymentStatus: "paid"`).
2. **Authoritative Server Enforcement**: The client cannot supply or modify `isVerifiedPurchase` or `reviewStatus`. The server authoritatively validates ownership, status, item inclusion, and duplicate prevention.
3. **Compound Unique Index**: MongoDB enforces `{ orderId: 1, customerId: 1, dishId: 1 }` uniquely. A customer can review a dish at most once per delivered order.
4. **Moderation Pipeline**:
   - Customer submits review via `POST /api/reviews` (1–5 integer rating, optional 5–1000 char comment).
   - Saved with `isVerifiedPurchase: true` and `reviewStatus: "pending"`.
   - Customer tracks their review status under `/my-reviews`.
   - Pending reviews remain strictly hidden from public cards and do not affect dish or seller ratings.
   - Admin inspects the review in `/admin` (with automated pre-flight verification checks confirming order delivery and payment) and publishes (`reviewStatus: "published"`) or hides (`reviewStatus: "hidden"`).
   - Once published, the review updates the dish's and seller's public ratings in real time.

### B. Rating Calculation Rules & Formula
Only reviews meeting **both** conditions count toward public ratings:
- `isVerifiedPurchase === true`
- `reviewStatus === "published"`

#### Formulas:
- **Dish Average Rating**:
  $$\text{Dish Average} = \frac{\sum_{i=1}^{N_{\text{dish}}} \text{Rating}_i}{N_{\text{dish}}}$$
  Rounded to 1 decimal place. $N_{\text{dish}} = \text{Dish Total Reviews}$.
- **Seller Average Rating**:
  $$\text{Seller Average} = \frac{\sum_{j=1}^{N_{\text{seller}}} \text{Rating}_j}{N_{\text{seller}}}$$
  Calculated across all published verified reviews for that seller's dishes. $N_{\text{seller}} = \text{Seller Total Reviews}$.
- **Return to Zero**: When all reviews for a dish or seller are hidden or deleted, both `averageRating` and `totalReviews` return cleanly to `0`.
- **Idempotency**: Repeated moderation requests (e.g. repeated publish or repeat hide) do not duplicate review counts.

### C. Recommendation Scoring Algorithm (Bayesian Weighted Rating)
To prevent dishes with a single 5-star review from unfairly outranking dishes with dozens of 4.8-star reviews, SheCook uses the **Bayesian Weighted Rating (IMDb formula)**:

$$\text{Weighted Score} = \left(\frac{v}{v + m}\right) \times R + \left(\frac{m}{v + m}\right) \times C$$

Where:
- $R$: Average rating of the dish (from published verified reviews).
- $v$: Total published verified review count of the dish (`totalReviews`).
- $m$: Minimum review confidence threshold (default: $m = 3$).
- $C$: Overall baseline mean rating calculated dynamically across all eligible published verified reviews in MongoDB.

#### Recommendation Eligibility Rules:
Dishes only appear in recommendations if:
1. Dish `isActive: true` (not deactivated).
2. Dish `isAvailable: true` (not sold out).
3. Seller `isAvailable: true` (kitchen is open).
4. Seller User `accountStatus: "active"` (not suspended).
5. Dish has at least one published verified review ($v \ge 1$ and $R > 0$).
6. If no eligible reviews exist across the platform, the API cleanly returns `[]` without fabricating fake ratings.

### D. Customer Marketplace Integration (`/customer`)
- **Recommended for You**: Prominent hero section showcasing top-scoring dishes with badges, chef details, and verified review counts.
- **Category Recommendations**: Dynamic tabs for all food categories (*Biryani*, *Curry*, *Thali*, *Breads*, *Snacks*, *Breakfast*, *Dessert*, *Beverages*).
- **Public Dish Reviews Modal**: Clicking any rating pill opens verified customer feedback with reviewer names privacy-masked (`Aarav S.`), verified purchase badges, and review dates.
- **Availability Enforcement**: If a kitchen closes, recommendation cards display `"Kitchen Closed"` and disable `"Add to Cart"`.

---

## 8. How to Test Each Portal

### 1. Customer Marketplace & Food Recommendations (`/customer`)
1. Open `http://localhost:3000/customer`.
2. Inspect the **"Recommended for You"** section at the top of the page.
3. Click different category chips (*Biryani*, *Curry*, *Snacks*, etc.) to test real-time category recommendations.
4. Click on the star rating pill of any dish to open the **Public Dish Reviews Modal**. Notice reviewer privacy masking (e.g., *Rahul D.*) and verified purchase badges.
5. Add items to cart directly from recommendation cards when the kitchen is open.

### 2. Customer Order History & Review Submission (`/my-orders`, `/my-reviews`)
1. Log in as a customer (e.g., `rahul.demo@shecook.com` / `Customer123!`).
2. Go to `http://localhost:3000/my-orders`.
3. Locate a delivered, paid order and click **"Rate Your Food"**.
4. Select a 1–5 star rating, write feedback, and click **Submit Review**.
5. Visit `http://localhost:3000/my-reviews` to verify the review appears with status **"Pending Admin Approval"**.

### 3. Admin Review Moderation (`/admin`)
1. Sign in as admin (`admin@shecook.com` / `Admin@SheCook2026`).
2. Go to `http://localhost:3000/admin` and navigate to the **Reviews** tab.
3. Review real-time statistics: Total, Pending, Published, Hidden, Verified Purchase reviews.
4. Inspect the pending review: verify order details, delivery status, and payment confirmation.
5. Click **Publish Review**: confirm dish and seller ratings recalculate immediately.
6. Click **Hide Review**: confirm ratings update and remove the review's score contribution.

### 4. Food Seller Studio (`/seller`)
1. Sign in as a chef (e.g., `chef.anita@shecook.com` / `ChefAnita2026!`).
2. Go to `http://localhost:3000/seller`.
3. Under the **Dishes** section, verify each dish displays its approved average star rating and verified review count matching MongoDB.
4. Toggle kitchen availability between Open and Closed: verify that closed kitchens immediately disable ordering and update recommendation cards in the customer portal.

---

## 9. Automated Test Suites

Run the complete test suites using Node.js:

```bash
# Run Master Stage 5 Audit Suite (79 assertions across all 8 domains)
npm run test:stage5:task8

# Run All Stage 5 Automated Test Suites (347 cumulative assertions)
npm run test:stage5:task1  # Review Model & Verification Validation (41 passed)
npm run test:stage5:task2  # Review Backend APIs & Eligibility Rules (44 passed)
npm run test:stage5:task3  # Customer Review UI & Mine Integration (45 passed)
npm run test:stage5:task4  # Admin Moderation & Access Control (48 passed)
npm run test:stage5:task5  # Automatic Rating Recalculation (57 passed)
npm run test:stage5:task6  # Bayesian Recommendation Engine (62 passed)
npm run test:stage5:task7  # Marketplace Recommendation Integration (50 passed)
npm run test:stage5:task8  # Master End-to-End Audit & Verification (79 passed)

# Run Lint and Build Validation
npm run lint
npm run build
```

---

## 10. Security & Access Control Matrix

| Portal / Route | Permitted Roles | Unauthorized Handling |
|---|---|---|
| `/customer` | Anyone (Guest, Customer, Seller, Admin) | N/A |
| `/cart`, `/checkout` | Anyone (Guest or Customer) | N/A |
| `/my-orders` | Authenticated `customer` only | Redirects to `/login` |
| `/my-reviews` | Authenticated `customer` only | Redirects to `/login` |
| `/orders/[id]` | Order Customer, Seller, Admin, or Guest with valid Token | Returns HTTP 403 Anti-Enumeration |
| `/seller` | Authenticated `seller` only | Shows restricted sign-in screen |
| `/admin` | Authenticated `admin` only | Shows restricted sign-in screen |
| `POST /api/reviews` | Authenticated `customer` only | Returns HTTP 401 / HTTP 403 |
| `GET /api/reviews/mine` | Authenticated `customer` only | Returns HTTP 401 |
| `GET /api/reviews/eligible` | Authenticated `customer` only | Returns HTTP 401 |
| `GET /api/reviews/dish/:dishId` | Public | Returns only published verified reviews |
| `GET /api/recommendations` | Public | Returns only eligible dishes with verified reviews |
| `/api/admin/*` | `admin` role only | HTTP 401 (Unauth) / HTTP 403 (Forbidden) |
| `/api/seller/*` | `seller` role only (scoped to kitchen) | HTTP 401 / HTTP 404 (Kitchen Isolation) |

---

## 11. Known Limitations & College Project Scope

1. **Academic Recommendation Model**: The recommendation system relies on a mathematical Bayesian shrinkage formulation rather than collaborative filtering machine learning models (e.g. matrix factorization, deep learning, or external AI APIs), adhering to college demo requirements.
2. **Review Verification Window**: Reviews are tied strictly to delivered and paid orders. Order item additions or modifications after delivery are not supported.
3. **Simulated Payments**: Online payments operate via local simulation modes without external payment gateway webhooks (e.g. Razorpay/Stripe production keys). All financial statistics differentiate between real cash collections and simulated demo transactions.
4. **Single-Region Public Location**: Kitchens operate with neighborhood locality strings (e.g., Bandra West, Mumbai) rather than real-time GPS geolocation distance calculations.
