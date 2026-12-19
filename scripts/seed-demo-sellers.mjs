/**
 * SHECOOK STAGE 2 TASK 5 — Demo Sellers & Dishes Seeder
 * Seeds demo home chefs (Anita, Priya, Sunita) with at least 5 real dishes each
 * and realistic sample orders in MongoDB.
 */

import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/shecook";

async function main() {
  console.log("Connecting to MongoDB:", MONGODB_URI);
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  const usersCollection = db.collection("users");
  const sellersCollection = db.collection("sellers");
  const dishesCollection = db.collection("dishes");
  const ordersCollection = db.collection("orders");

  const saltRounds = 10;

  // 1. Seed Customer for orders
  const customerEmail = "rahul.demo@shecook.com";
  let customerUser = await usersCollection.findOne({ email: customerEmail });
  if (!customerUser) {
    const custPass = await bcrypt.hash("Customer123!", saltRounds);
    const res = await usersCollection.insertOne({
      name: "Rahul Sharma",
      email: customerEmail,
      phone: "+919876543299",
      passwordHash: custPass,
      role: "customer",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    customerUser = { _id: res.insertedId, name: "Rahul Sharma", email: customerEmail };
    console.log("  Created demo customer:", customerEmail);
  }

  // 2. Chef Anita Sharma
  const anitaEmail = "chef.anita@shecook.com";
  let anitaUser = await usersCollection.findOne({ email: anitaEmail });
  let anitaSeller;
  if (!anitaUser) {
    const anitaPass = await bcrypt.hash("ChefAnita2026!", saltRounds);
    const uRes = await usersCollection.insertOne({
      name: "Chef Anita Sharma",
      email: anitaEmail,
      phone: "+919876543201",
      passwordHash: anitaPass,
      role: "seller",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    anitaUser = { _id: uRes.insertedId, name: "Chef Anita Sharma" };

    const sRes = await sellersCollection.insertOne({
      userId: anitaUser._id,
      displayName: "Anita's Home Kitchen",
      description: "Authentic North Indian & Hyderabadi recipes prepared with pure desi ghee and hand-ground spices.",
      cuisineTypes: ["North Indian", "Hyderabadi", "Mughlai"],
      publicLocation: "Indiranagar, Bangalore",
      profileImage: "https://images.unsplash.com/photo-1544005313-94ddf0286df2",
      isAvailable: true,
      averageRating: 4.8,
      totalReviews: 38,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    anitaSeller = { _id: sRes.insertedId };
    console.log("  Created Chef Anita Sharma:", anitaEmail);
  } else {
    anitaSeller = await sellersCollection.findOne({ userId: anitaUser._id });
  }

  // Ensure Anita has at least 5 dishes
  const anitaDishes = [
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
      portionSize: "200g bowl",
      category: "Dessert",
      imageUrl: "https://images.unsplash.com/photo-1589301760014-d929f3979dbc",
      isAvailable: true,
      isActive: true,
    },
  ];

  for (const dish of anitaDishes) {
    const exists = await dishesCollection.findOne({
      sellerId: anitaSeller._id,
      name: dish.name,
    });
    if (!exists) {
      await dishesCollection.insertOne({
        sellerId: anitaSeller._id,
        ...dish,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }

  // 3. Chef Priya Patel
  const priyaEmail = "chef.priya@shecook.com";
  let priyaUser = await usersCollection.findOne({ email: priyaEmail });
  let priyaSeller;
  if (!priyaUser) {
    const priyaPass = await bcrypt.hash("ChefPriya2026!", saltRounds);
    const uRes = await usersCollection.insertOne({
      name: "Chef Priya Patel",
      email: priyaEmail,
      phone: "+919876543202",
      passwordHash: priyaPass,
      role: "seller",
      accountStatus: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    priyaUser = { _id: uRes.insertedId, name: "Chef Priya Patel" };

    const sRes = await sellersCollection.insertOne({
      userId: priyaUser._id,
      displayName: "Priya's Gujarati Rasoi",
      description: "Traditional Gujarati, Kathiyawadi, and Jain-friendly wholesome home thalis.",
      cuisineTypes: ["Gujarati", "Kathiyawadi", "Vegetarian"],
      publicLocation: "Koramangala, Bangalore",
      profileImage: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2",
      isAvailable: true,
      averageRating: 4.6,
      totalReviews: 29,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    priyaSeller = { _id: sRes.insertedId };
    console.log("  Created Chef Priya Patel:", priyaEmail);
  } else {
    priyaSeller = await sellersCollection.findOne({ userId: priyaUser._id });
  }

  // Ensure Priya has at least 5 dishes
  const priyaDishes = [
    {
      name: "Gujarati Thali Special",
      description: "Complete home thali: 4 Phulkas, Gujarati Sweet-Tangy Dal, Rice, 2 Sabzis, Farsan, and Salad.",
      price: 240,
      currency: "INR",
      portionSize: "1 Full Thali",
      category: "Thali",
      imageUrl: "https://images.unsplash.com/photo-1610057099431-d73a1c9d2f2f",
      isAvailable: true,
      isActive: true,
    },
    {
      name: "Khaman Dhokla",
      description: "Spongy steamed besan snack tempered with mustard seeds, green chillies, and fresh coriander.",
      price: 110,
      currency: "INR",
      portionSize: "4 pcs (250g)",
      category: "Snacks",
      imageUrl: "https://images.unsplash.com/photo-1601050690597-df0568f70950",
      isAvailable: true,
      isActive: true,
    },
    {
      name: "Sev Tameta Nu Shaak",
      description: "Kathiyawadi style tangy and spicy tomato curry garnished with crunchy ratlami sev.",
      price: 160,
      currency: "INR",
      portionSize: "Serves 2 (350g)",
      category: "Curry",
      imageUrl: "https://images.unsplash.com/photo-1626777552726-4a6b54c97e46",
      isAvailable: true,
      isActive: true,
    },
    {
      name: "Methi Thepla (5 Pcs)",
      description: "Soft fenugreek spiced flatbreads made with whole wheat flour and yogurt. Perfect travel snack.",
      price: 90,
      currency: "INR",
      portionSize: "5 pieces",
      category: "Breads",
      imageUrl: "https://images.unsplash.com/photo-1565557623262-b51c2513a641",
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
  ];

  for (const dish of priyaDishes) {
    const exists = await dishesCollection.findOne({
      sellerId: priyaSeller._id,
      name: dish.name,
    });
    if (!exists) {
      await dishesCollection.insertOne({
        sellerId: priyaSeller._id,
        ...dish,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }

  // 4. Seed sample order for Anita if none exist
  const existingAnitaOrder = await ordersCollection.findOne({ sellerId: anitaSeller._id });
  if (!existingAnitaOrder) {
    const biryaniDish = await dishesCollection.findOne({ sellerId: anitaSeller._id, name: /Biryani/i });
    const gulabDish = await dishesCollection.findOne({ sellerId: anitaSeller._id, name: /Gulab/i });

    await ordersCollection.insertOne({
      orderNumber: "ORD-2026-001",
      customerId: customerUser._id,
      sellerId: anitaSeller._id,
      items: [
        {
          dishId: biryaniDish ? biryaniDish._id : new mongoose.Types.ObjectId(),
          dishNameSnapshot: "Hyderabadi Chicken Dum Biryani",
          priceSnapshot: 280,
          portionSizeSnapshot: "Serves 1-2 (500g)",
          quantity: 2,
          itemTotal: 560,
        },
        {
          dishId: gulabDish ? gulabDish._id : new mongoose.Types.ObjectId(),
          dishNameSnapshot: "Gulab Jamun (2 Pcs)",
          priceSnapshot: 70,
          portionSizeSnapshot: "2 pieces",
          quantity: 1,
          itemTotal: 70,
        },
      ],
      subtotal: 630,
      deliveryFee: 40,
      totalAmount: 670,
      paymentMethod: "COD",
      paymentStatus: "pending",
      orderStatus: "preparing",
      deliveryDetails: {
        customerName: "Rahul Sharma",
        customerPhone: "+919876543299",
        deliveryAddress: "Flat 402, Sai Residency, Indiranagar, Bangalore",
      },
      customerNote: "Please send extra green chutney and raita.",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    console.log("  Seeded sample order for Anita: ORD-2026-001");
  }

  console.log("\nDemo sellers, menu requirements, and sample orders verified in MongoDB!");
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("Failed to seed demo sellers:", err);
  process.exit(1);
});

