/**
 * SHECOOK — MASTER IDEMPOTENT DEMO SEED SCRIPT
 *
 * Seeds:
 * 1. Development Administrator (admin@shecook.com)
 * 2. Demo Customer (rahul.demo@shecook.com)
 * 3. Three Demo Home Chefs:
 *    - Chef Anita Sharma (Anita's Home Kitchen, 6 dishes)
 *    - Chef Priya Patel (Priya's Gujarati Rasoi, 5 dishes)
 *    - Chef Sunita Verma (Sunita's Punjabi Rasoi, 5 dishes)
 * 4. Sample Order & Review (clearly labeled)
 *
 * Guarantees idempotency:
 * - Running multiple times never creates duplicate records.
 * - Preserves existing user and seller documents without overwriting.
 */

import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/shecook";
const SALT_ROUNDS = 10;

async function runSeed() {
  console.log("==========================================================");
  console.log("SHECOOK — IDEMPOTENT DATABASE SEEDER");
  console.log(`Connecting to: ${MONGODB_URI}`);
  console.log("==========================================================\n");

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  const usersCollection = db.collection("users");
  const sellersCollection = db.collection("sellers");
  const dishesCollection = db.collection("dishes");
  const ordersCollection = db.collection("orders");
  const reviewsCollection = db.collection("reviews");

  // Ensure unique indexes exist
  await usersCollection.createIndex({ email: 1 }, { unique: true });
  await sellersCollection.createIndex({ userId: 1 }, { unique: true });
  await dishesCollection.createIndex({ sellerId: 1, name: 1 }, { unique: true });

  // ---------------------------------------------------------------------------
  // 1. Seed Development Admin
  // ---------------------------------------------------------------------------
  const adminEmail = (process.env.ADMIN_EMAIL || "admin@shecook.com").toLowerCase().trim();
  let adminUser = await usersCollection.findOne({ email: adminEmail });
  if (!adminUser) {
    const adminPassHash = await bcrypt.hash(process.env.ADMIN_PASSWORD || "Admin@SheCook2026", SALT_ROUNDS);
    const res = await usersCollection.insertOne({
      name: "SheCook System Admin",
      email: adminEmail,
      phone: "+919876500000",
      passwordHash: adminPassHash,
      role: "admin",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    adminUser = { _id: res.insertedId, email: adminEmail, name: "SheCook System Admin" };
    console.log(`[+] Created Admin Account: ${adminEmail}`);
  } else {
    console.log(`[*] Admin Account already exists: ${adminEmail}`);
  }

  // ---------------------------------------------------------------------------
  // 2. Seed Demo Customer
  // ---------------------------------------------------------------------------
  const customerEmail = "rahul.demo@shecook.com";
  let customerUser = await usersCollection.findOne({ email: customerEmail });
  if (!customerUser) {
    const custPassHash = await bcrypt.hash("Customer123!", SALT_ROUNDS);
    const res = await usersCollection.insertOne({
      name: "Rahul Sharma",
      email: customerEmail,
      phone: "+919876543299",
      passwordHash: custPassHash,
      role: "customer",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    customerUser = { _id: res.insertedId, email: customerEmail, name: "Rahul Sharma" };
    console.log(`[+] Created Demo Customer: ${customerEmail}`);
  } else {
    console.log(`[*] Demo Customer already exists: ${customerEmail}`);
  }

  // ---------------------------------------------------------------------------
  // 3. Demo Sellers & Their Dishes
  // ---------------------------------------------------------------------------
  const demoSellersData = [
    {
      user: {
        name: "Chef Anita Sharma",
        email: "chef.anita@shecook.com",
        phone: "+919876543201",
        password: "ChefAnita2026!",
      },
      seller: {
        displayName: "Anita's Home Kitchen",
        description: "Authentic North Indian & Hyderabadi recipes prepared with pure desi ghee and hand-ground spices.",
        cuisineTypes: ["North Indian", "Hyderabadi", "Mughlai"],
        publicLocation: "Indiranagar, Bangalore",
        profileImage: "https://images.unsplash.com/photo-1544005313-94ddf0286df2",
        isAvailable: true,
        averageRating: 4.8,
        totalReviews: 38,
      },
      dishes: [
        {
          name: "Hyderabadi Chicken Dum Biryani",
          description: "Slow dum-cooked long-grain basmati with marinated chicken, saffron, and aromatic spices. Served with raita and mirchi ka salan.",
          price: 280,
          currency: "INR",
          portionSize: "Serves 1-2 (500g)",
          category: "Biryani",
          imageUrl: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Paneer Butter Masala",
          description: "Soft malai paneer simmered in a creamy, velvety cashew and vine-ripened tomato gravy.",
          price: 220,
          currency: "INR",
          portionSize: "Serves 2 (400g)",
          category: "Curry",
          imageUrl: "https://images.unsplash.com/photo-1631452180519-c014fe946bc7",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Dal Makhani Slow-Cooked",
          description: "Traditional 12-hour slow simmered black lentils finished with fresh cream and butter.",
          price: 180,
          currency: "INR",
          portionSize: "Serves 2 (400g)",
          category: "Curry",
          imageUrl: "https://images.unsplash.com/photo-1546833999-b9f581a1996d",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Tandoori Butter Roti (4 Pcs)",
          description: "Whole wheat rotis brushed with fresh butter.",
          price: 80,
          currency: "INR",
          portionSize: "4 pieces",
          category: "Breads",
          imageUrl: "https://images.unsplash.com/photo-1565557623262-b51c2513a641",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Gulab Jamun (2 Pcs)",
          description: "Warm golden khoya dumplings soaked in fragrant rose-cardamom syrup.",
          price: 70,
          currency: "INR",
          portionSize: "2 pieces",
          category: "Dessert",
          imageUrl: "https://images.unsplash.com/photo-1601050690597-df0568f70950",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Gajar Ka Halwa",
          description: "Winter red carrots grated and slow-roasted in desi ghee with milk, mawa, and dry fruits.",
          price: 120,
          currency: "INR",
          portionSize: "1 cup (150g)",
          category: "Dessert",
          imageUrl: "https://images.unsplash.com/photo-1599488615731-7e5c2823ff28",
          isAvailable: true,
          isActive: true,
        },
      ],
    },
    {
      user: {
        name: "Chef Priya Patel",
        email: "chef.priya@shecook.com",
        phone: "+919876543202",
        password: "ChefPriya2026!",
      },
      seller: {
        displayName: "Priya's Gujarati Rasoi",
        description: "Traditional Gujarati, Kathiyawadi, and Jain-friendly wholesome home thalis.",
        cuisineTypes: ["Gujarati", "Kathiyawadi", "Vegetarian"],
        publicLocation: "Koramangala, Bangalore",
        profileImage: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2",
        isAvailable: true,
        averageRating: 4.6,
        totalReviews: 29,
      },
      dishes: [
        {
          name: "Authentic Gujarati Thali",
          description: "Complete feast: Gujarati sweet-sour dal, seasonal subji, 4 soft phulkas, steamed rice, kadhi, and roasted papad.",
          price: 250,
          currency: "INR",
          portionSize: "1 Complete Thali",
          category: "Thali",
          imageUrl: "https://images.unsplash.com/photo-1610057099431-d73a1c9d2f2f",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Steamed Khaman Dhokla (4 Pcs)",
          description: "Spongy gram flour dhoklas tempered with mustard seeds, curry leaves, and green chillies.",
          price: 90,
          currency: "INR",
          portionSize: "4 pieces",
          category: "Snacks",
          imageUrl: "https://images.unsplash.com/photo-1606491956689-2ea866880c84",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Methi Thepla (5 Pcs) with Chunda",
          description: "Spiced fenugreek flatbreads served with traditional sweet mango chunda and yogurt.",
          price: 110,
          currency: "INR",
          portionSize: "5 pieces",
          category: "Breads",
          imageUrl: "https://images.unsplash.com/photo-1626777552726-4a6b54c97e46",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Gujarati Kadhi & Khichdi Combo",
          description: "Comforting moong dal khichdi served with sweet-tangy buttermilk kadhi and desi ghee.",
          price: 160,
          currency: "INR",
          portionSize: "Serves 1-2",
          category: "Curry",
          imageUrl: "https://images.unsplash.com/photo-1589301760014-d929f3979dbc",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Kesar Pista Shrikhand with Puri",
          description: "Strained yogurt infused with saffron strands and crushed pistachios, paired with 4 hot fluffy puris.",
          price: 140,
          currency: "INR",
          portionSize: "1 bowl + 4 puris",
          category: "Dessert",
          imageUrl: "https://images.unsplash.com/photo-1546833999-b9f581a1996d",
          isAvailable: true,
          isActive: true,
        },
      ],
    },
    {
      user: {
        name: "Chef Sunita Verma",
        email: "chef.sunita@shecook.com",
        phone: "+919876543203",
        password: "ChefSunita2026!",
      },
      seller: {
        displayName: "Sunita's Punjabi Rasoi",
        description: "Homestyle Amritsari kulchas, sarson saag, and wholesome Punjab specialties with freshly churned white butter.",
        cuisineTypes: ["Punjabi", "North Indian", "Tandoori"],
        publicLocation: "HSR Layout, Bangalore",
        profileImage: "https://images.unsplash.com/photo-1567532939604-b6b5b0db2604",
        isAvailable: true,
        averageRating: 4.9,
        totalReviews: 45,
      },
      dishes: [
        {
          name: "Amritsari Kulcha with Chole",
          description: "Crispy layered potato-paneer stuffed kulcha baked to perfection, served with spicy pindi chole and tangy imli chutney.",
          price: 190,
          currency: "INR",
          portionSize: "2 Kulchas + Chole",
          category: "Breads",
          imageUrl: "https://images.unsplash.com/photo-1626777552726-4a6b54c97e46",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Sarson Da Saag & Makki Di Roti",
          description: "Traditional mustard greens slow cooked and tempered in desi ghee, served with 2 maize flatbreads and jaggery.",
          price: 240,
          currency: "INR",
          portionSize: "Serves 1-2",
          category: "Curry",
          imageUrl: "https://images.unsplash.com/photo-1546833999-b9f581a1996d",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Kadai Paneer Homestyle",
          description: "Fresh cottage cheese cubes cooked with crunchy bell peppers, onions, and freshly roasted coriander spices.",
          price: 210,
          currency: "INR",
          portionSize: "Serves 2 (400g)",
          category: "Curry",
          imageUrl: "https://images.unsplash.com/photo-1631452180519-c014fe946bc7",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Jeera Rice & Rajma Bowl",
          description: "Steaming aromatic cumin basmati rice topped with rich Kashmiri red kidney bean gravy and sliced pickled onions.",
          price: 170,
          currency: "INR",
          portionSize: "Serves 1 (450g)",
          category: "Thali",
          imageUrl: "https://images.unsplash.com/photo-1589301760014-d929f3979dbc",
          isAvailable: true,
          isActive: true,
        },
        {
          name: "Punjabi Samosa (2 Pcs) with Chutneys",
          description: "Crisp flaky pastry pockets packed with spiced potato-pea filling, served with mint and tamarind chutneys.",
          price: 60,
          currency: "INR",
          portionSize: "2 large pieces",
          category: "Snacks",
          imageUrl: "https://images.unsplash.com/photo-1606491956689-2ea866880c84",
          isAvailable: true,
          isActive: true,
        },
      ],
    },
  ];

  let firstSellerDoc = null;
  let firstDishDoc = null;

  for (const item of demoSellersData) {
    let userDoc = await usersCollection.findOne({ email: item.user.email });
    if (!userDoc) {
      const passHash = await bcrypt.hash(item.user.password, SALT_ROUNDS);
      const res = await usersCollection.insertOne({
        name: item.user.name,
        email: item.user.email,
        phone: item.user.phone,
        passwordHash: passHash,
        role: "seller",
        accountStatus: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      userDoc = { _id: res.insertedId, name: item.user.name, email: item.user.email };
      console.log(`[+] Created Seller User: ${item.user.name} (${item.user.email})`);
    } else {
      console.log(`[*] Seller User already exists: ${item.user.name}`);
    }

    let sellerDoc = await sellersCollection.findOne({ userId: userDoc._id });
    if (!sellerDoc) {
      const res = await sellersCollection.insertOne({
        userId: userDoc._id,
        ...item.seller,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      sellerDoc = { _id: res.insertedId, ...item.seller };
      console.log(`[+] Created Seller Profile: ${item.seller.displayName}`);
    } else {
      console.log(`[*] Seller Profile already exists: ${item.seller.displayName}`);
    }

    if (!firstSellerDoc) firstSellerDoc = sellerDoc;

    // Dishes for this seller
    for (const dish of item.dishes) {
      const existingDish = await dishesCollection.findOne({
        sellerId: sellerDoc._id,
        name: dish.name,
      });

      if (!existingDish) {
        const dishRes = await dishesCollection.insertOne({
          sellerId: sellerDoc._id,
          ...dish,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        if (!firstDishDoc) firstDishDoc = { _id: dishRes.insertedId, ...dish };
        console.log(`    [+] Added dish: "${dish.name}"`);
      } else {
        if (!firstDishDoc) firstDishDoc = existingDish;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Sample Order (Single realistic order for admin reporting)
  // ---------------------------------------------------------------------------
  const existingOrder = await ordersCollection.findOne();
  let sampleOrderDoc = existingOrder;
  if (!existingOrder && firstSellerDoc && firstDishDoc && customerUser) {
    const orderRes = await ordersCollection.insertOne({
      orderNumber: "ORD-2026-001",
      customerId: customerUser._id,
      sellerId: firstSellerDoc._id,
      items: [
        {
          dishId: firstDishDoc._id,
          dishNameSnapshot: firstDishDoc.name,
          priceSnapshot: firstDishDoc.price,
          portionSizeSnapshot: firstDishDoc.portionSize,
          quantity: 2,
          itemTotal: firstDishDoc.price * 2,
        },
      ],
      subtotal: firstDishDoc.price * 2,
      deliveryFee: 40,
      totalAmount: firstDishDoc.price * 2 + 40,
      paymentMethod: "COD",
      paymentStatus: "pending",
      orderStatus: "preparing",
      deliveryDetails: {
        customerName: customerUser.name,
        customerPhone: "+919876543299",
        deliveryAddress: "Flat 402, Sai Residency, Indiranagar, Bangalore",
      },
      customerNote: "Please send extra green chutney.",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    sampleOrderDoc = { _id: orderRes.insertedId };
    console.log("[+] Created Sample Order: ORD-2026-001");
  } else {
    console.log("[*] Order records already exist in database.");
  }

  // ---------------------------------------------------------------------------
  // 5. Sample Review (Single real review linked to order)
  // ---------------------------------------------------------------------------
  const existingReview = await reviewsCollection.findOne();
  if (!existingReview && sampleOrderDoc && customerUser && firstSellerDoc && firstDishDoc) {
    await reviewsCollection.insertOne({
      customerId: customerUser._id,
      sellerId: firstSellerDoc._id,
      dishId: firstDishDoc._id,
      orderId: sampleOrderDoc._id,
      rating: 5,
      comment: "Absolutely authentic homestyle taste! Arrived steaming hot and carefully packed.",
      isVerifiedPurchase: true,
      reviewStatus: "published",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    console.log("[+] Created Sample Verified Review for: " + firstDishDoc.name);
  } else {
    console.log("[*] Review records already exist in database.");
  }

  console.log("\n==========================================================");
  console.log("SEEDING COMPLETE — Database is ready and populated.");
  console.log("==========================================================");

  await mongoose.disconnect();
}

runSeed().catch((err) => {
  console.error("Seeding failed:", err);
  process.exit(1);
});

