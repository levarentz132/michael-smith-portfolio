import express from 'express';
import mysql from 'mysql2/promise';
import cors from 'cors';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import multer from 'multer';
import midtransClient from 'midtrans-client';
import crypto from 'crypto';
import { initializeApp, cert } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Firebase Admin SDK for FCM Push Notifications
let firebaseApp = null;
try {
  const serviceAccountFiles = [
    'highlanderstay-5a173-firebase-adminsdk-fbsvc-5e3904dbaf.json',
    'firebase-service-account.json'
  ];
  let serviceAccountPath = null;
  for (const f of serviceAccountFiles) {
    const fullPath = path.join(__dirname, f);
    if (fs.existsSync(fullPath)) {
      serviceAccountPath = fullPath;
      break;
    }
  }

  if (serviceAccountPath) {
    const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
    firebaseApp = initializeApp({
      credential: cert(serviceAccount)
    });
    console.log('[Firebase Admin] Initialized successfully for project:', serviceAccount.project_id);
  } else {
    console.warn('[Firebase Admin] Service account key file not found');
  }
} catch (fbErr) {
  console.warn('[Firebase Admin] Initialization failed:', fbErr.message);
}

// Initialize Midtrans Snap client
const snap = new midtransClient.Snap({
  isProduction: process.env.MIDTRANS_IS_PRODUCTION === 'true',
  serverKey: process.env.MIDTRANS_SERVER_KEY || '',
  clientKey: process.env.MIDTRANS_CLIENT_KEY || ''
});

const app = express();
const port = process.env.PORT || 5000;

// Programmatically ensure the upload directory exists
const uploadDir = path.join(__dirname, 'uploads', 'properties');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Configure multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    cb(null, `prop_${uniqueSuffix}${ext}`);
  }
});
const upload = multer({ storage });

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// --- MULTI-TIER RATE LIMITING DEFENSE SYSTEM ---
function createRateLimiter({ windowMs = 60 * 1000, max = 120, message = 'Terlalu banyak permintaan ke server Highlanderstay. Silakan coba kembali dalam beberapa detik.' }) {
  const store = new Map();

  // Periodically clean up expired IP records every 2 minutes
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store.entries()) {
      if (now > entry.resetTime) {
        store.delete(key);
      }
    }
  }, 2 * 60 * 1000);
  if (timer.unref) timer.unref();

  return (req, res, next) => {
    const reqPath = req.path || '';
    // Bypass webhooks so payment callbacks are never rejected
    if (reqPath.includes('/webhook') || reqPath.includes('/payments/')) {
      return next();
    }

    // Bypass automated workflows / n8n / internal servers using valid API Key
    const apiKey = req.headers['x-api-key'] || req.headers['x-openkos-secret'] || req.query.api_key;
    const validSecret = process.env.OPENKOS_API_SECRET || 'hs_sec_live_9a7d3f82e1';
    if (apiKey && apiKey === validSecret) {
      return next();
    }

    const forwarded = req.headers['x-forwarded-for'];
    const clientIp = (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : null) ||
      req.headers['x-real-ip'] ||
      req.socket.remoteAddress ||
      req.ip ||
      'unknown_client';

    const now = Date.now();
    let entry = store.get(clientIp);

    if (!entry || now > entry.resetTime) {
      entry = { count: 1, resetTime: now + windowMs };
      store.set(clientIp, entry);
    } else {
      entry.count++;
    }

    const remaining = Math.max(0, max - entry.count);
    const retryAfter = Math.ceil((entry.resetTime - now) / 1000);

    res.setHeader('X-RateLimit-Limit', max);
    res.setHeader('X-RateLimit-Remaining', remaining);
    res.setHeader('X-RateLimit-Reset', Math.ceil(entry.resetTime / 1000));

    if (entry.count > max) {
      res.setHeader('Retry-After', retryAfter);
      return res.status(429).json({
        error: message,
        retry_after: retryAfter
      });
    }

    next();
  };
}

// Tier 1: Global Limiter (120 req/min per IP across all endpoints)
const globalLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'Terlalu banyak permintaan ke server Highlanderstay. Silakan coba beberapa detik lagi.'
});

// Tier 2: Auth Limiter (15 req/min per IP - protects login, register, OTP, and Google Auth from brute-force/spam)
const authLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: 'Terlalu banyak percobaan autentikasi. Demi keamanan, silakan tunggu 1 menit.'
});

// Tier 3: Orders & Bookings Limiter (20 req/min per IP - prevents spam booking/cart creation)
const orderLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: 'Terlalu banyak pembuatan pesanan dalam waktu singkat. Silakan tunggu 1 menit.'
});

app.use(globalLimiter);
app.use('/api/v1/auth', authLimiter);
app.use('/api/auth', authLimiter);
app.use('/api/admin/login', authLimiter);
app.use('/api/v1/orders', orderLimiter);
app.use('/api/v1/cart', orderLimiter);
app.use('/api/bookings', orderLimiter);

// Initialize Database Connection Check and Table Creation
async function initializeDatabase() {
  try {
    const dbConnection = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'highlanderstay',
      port: parseInt(process.env.DB_PORT || '3306'),
    });
    console.log('Connected to MySQL Database: highlanderstay');

    // Create settings table if not exists
    await dbConnection.query(`
      CREATE TABLE IF NOT EXISTS settings (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`setting_key\` VARCHAR(100) UNIQUE NOT NULL,
        \`setting_value\` LONGTEXT NOT NULL,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Create admins table if not exists
    await dbConnection.query(`
      CREATE TABLE IF NOT EXISTS admins (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`username\` VARCHAR(100) UNIQUE NOT NULL,
        \`password\` VARCHAR(255) NOT NULL,
        \`name\` VARCHAR(255) NOT NULL,
        \`email\` VARCHAR(255) DEFAULT NULL,
        \`role\` ENUM('owner', 'admin', 'cashier') DEFAULT 'admin',
        \`branch_id\` INT DEFAULT NULL,
        \`is_active\` TINYINT DEFAULT 1,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Create articles table if not exists
    await dbConnection.query(`
      CREATE TABLE IF NOT EXISTS articles (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`title\` VARCHAR(255) NOT NULL,
        \`content\` LONGTEXT NOT NULL,
        \`image\` VARCHAR(255) DEFAULT '',
        \`read_time\` VARCHAR(50) DEFAULT '5 menit baca',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Create device_push_tokens table for FCM notifications
    await dbConnection.query(`
      CREATE TABLE IF NOT EXISTS device_push_tokens (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`token\` VARCHAR(255) UNIQUE NOT NULL,
        \`phone\` VARCHAR(50) DEFAULT NULL,
        \`email\` VARCHAR(100) DEFAULT NULL,
        \`platform\` VARCHAR(50) DEFAULT 'android',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Create transit_rooms table for 3h / 6h / 12h / 24h transit room sales
    await dbConnection.query(`
      CREATE TABLE IF NOT EXISTS transit_rooms (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`name\` VARCHAR(255) NOT NULL,
        \`slug\` VARCHAR(255) DEFAULT NULL,
        \`location\` VARCHAR(255) DEFAULT 'Jakarta Barat',
        \`address\` TEXT DEFAULT NULL,
        \`room_type\` VARCHAR(100) DEFAULT 'Deluxe Transit',
        \`capacity\` INT DEFAULT 2,
        \`size_sqm\` INT DEFAULT 18,
        \`price_3h\` INT DEFAULT 0,
        \`price_6h\` INT DEFAULT 0,
        \`price_12h\` INT DEFAULT 0,
        \`price_24h\` INT DEFAULT 0,
        \`image\` VARCHAR(500) DEFAULT NULL,
        \`images\` TEXT DEFAULT NULL,
        \`facilities\` TEXT DEFAULT NULL,
        \`description\` TEXT DEFAULT NULL,
        \`whatsapp_number\` VARCHAR(50) DEFAULT NULL,
        \`is_available\` TINYINT(1) DEFAULT 1,
        \`is_featured\` TINYINT(1) DEFAULT 0,
        \`sort_order\` INT DEFAULT 0,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Create transit_bookings table for transit reservations & dashboard management
    await dbConnection.query(`
      CREATE TABLE IF NOT EXISTS transit_bookings (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`reference\` VARCHAR(64) UNIQUE NOT NULL,
        \`room_id\` INT DEFAULT NULL,
        \`room_name\` VARCHAR(255) NOT NULL,
        \`location\` VARCHAR(255) DEFAULT NULL,
        \`guest_name\` VARCHAR(150) NOT NULL,
        \`guest_phone\` VARCHAR(50) NOT NULL,
        \`guest_email\` VARCHAR(150) DEFAULT NULL,
        \`duration_hours\` INT NOT NULL,
        \`check_in_date\` VARCHAR(20) NOT NULL,
        \`check_in_time\` VARCHAR(16) NOT NULL,
        \`check_out_at\` VARCHAR(40) DEFAULT NULL,
        \`amount\` INT NOT NULL,
        \`payment_method\` VARCHAR(50) DEFAULT 'whatsapp',
        \`payment_status\` VARCHAR(32) DEFAULT 'unpaid',
        \`status\` VARCHAR(32) DEFAULT 'pending',
        \`notes\` TEXT DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Create transit_branches table for branch-level admin & room scoping
    await dbConnection.query(`
      CREATE TABLE IF NOT EXISTS transit_branches (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`name\` VARCHAR(150) NOT NULL,
        \`city\` VARCHAR(100) DEFAULT 'Jakarta',
        \`address\` TEXT DEFAULT NULL,
        \`phone\` VARCHAR(50) DEFAULT NULL,
        \`is_active\` TINYINT(1) DEFAULT 1,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    const [branchCountRows] = await dbConnection.query('SELECT COUNT(*) AS count FROM transit_branches');
    if (branchCountRows[0].count === 0) {
      await dbConnection.query(
        `INSERT INTO transit_branches (name, city, address) VALUES
          ('Cabang Greenville / Mangga', 'Jakarta Barat', 'Kawasan Greenville, Duri Kepa, Jakarta Barat'),
          ('Cabang Pesing Baru', 'Jakarta Barat', 'Pesing Baru, Grogol Petamburan, Jakarta Barat'),
          ('Cabang Apartemen Sedayu', 'Jakarta Barat', 'Cengkareng, Jakarta Barat'),
          ('Cabang Palembang', 'Palembang', 'Pakjo / Rajawali, Palembang')`
      );
    }

    // Create transit_pricing_rules table for time-range / weekday / weekend pricing
    await dbConnection.query(`
      CREATE TABLE IF NOT EXISTS transit_pricing_rules (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`name\` VARCHAR(150) NOT NULL,
        \`branch_id\` INT DEFAULT NULL,
        \`room_id\` INT DEFAULT NULL,
        \`day_type\` VARCHAR(20) DEFAULT 'all',
        \`start_time\` VARCHAR(8) DEFAULT '00:00',
        \`end_time\` VARCHAR(8) DEFAULT '23:59',
        \`price_3h\` INT DEFAULT NULL,
        \`price_6h\` INT DEFAULT NULL,
        \`price_12h\` INT DEFAULT NULL,
        \`price_24h\` INT DEFAULT NULL,
        \`priority\` INT DEFAULT 10,
        \`is_active\` TINYINT(1) DEFAULT 1,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Ensure Front Office columns exist on transit_rooms and transit_bookings
    const ensureColumn = async (table, col, defSql) => {
      const [cols] = await dbConnection.query(`SHOW COLUMNS FROM ${table} LIKE ?`, [col]);
      if (cols.length === 0) {
        await dbConnection.query(`ALTER TABLE ${table} ADD COLUMN \`${col}\` ${defSql}`);
      }
    };
    await ensureColumn('transit_rooms', 'branch_id', 'INT DEFAULT NULL');
    await ensureColumn('transit_rooms', 'room_code', "VARCHAR(50) DEFAULT NULL");
    await ensureColumn('transit_rooms', 'room_status', "VARCHAR(32) DEFAULT 'available'");
    await ensureColumn('transit_bookings', 'branch_id', 'INT DEFAULT NULL');
    await ensureColumn('transit_bookings', 'guest_id_number', "VARCHAR(64) DEFAULT NULL");
    await ensureColumn('transit_bookings', 'source', "VARCHAR(32) DEFAULT 'website'");
    await ensureColumn('transit_bookings', 'actual_check_in', "DATETIME DEFAULT NULL");
    await ensureColumn('transit_bookings', 'actual_check_out', "DATETIME DEFAULT NULL");
    await ensureColumn('transit_bookings', 'handled_by', "VARCHAR(100) DEFAULT NULL");
    await ensureColumn('transit_bookings', 'original_amount', "INT DEFAULT NULL");
    await ensureColumn('transit_bookings', 'promo_reason', "VARCHAR(255) DEFAULT NULL");
    await ensureColumn('transit_bookings', 'is_custom_price', "TINYINT(1) DEFAULT 0");

    // Seed initial transit rooms if empty
    const [transitRoomCountRows] = await dbConnection.query('SELECT COUNT(*) AS count FROM transit_rooms');
    if (transitRoomCountRows[0].count === 0) {
      console.log('Seeding initial transit_rooms...');
      const sampleTransitRooms = [
        [
          'Highlander Transit Suite — Greenville',
          'highlander-transit-suite-greenville',
          'Jakarta Barat',
          'Kawasan Greenville, Duri Kepa, Jakarta Barat',
          'Deluxe Queen',
          2,
          20,
          120000,
          175000,
          240000,
          320000,
          'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1200&q=80',
          JSON.stringify([
            'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1200&q=80',
            'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1200&q=80'
          ]),
          JSON.stringify(['AC Dingin', 'WiFi Cepat', 'Kamar Mandi Dalam', 'Water Heater', 'Smart TV', 'Handuk & Amenitas', 'Check-in 24 Jam']),
          'Kamar transit bersih, tenang, dan privat di area Greenville Jakarta Barat. Cocok untuk istirahat singkat 3, 6, 12, hingga 24 jam dengan akses 24/7.',
          '6281234567890',
          1,
          1,
          1
        ],
        [
          'Highlander Transit Executive — Pesing Baru',
          'highlander-transit-executive-pesing-baru',
          'Jakarta Barat',
          'Pesing Baru, Grogol Petamburan, Jakarta Barat',
          'Executive AC',
          2,
          22,
          135000,
          195000,
          265000,
          350000,
          'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1200&q=80',
          JSON.stringify([
            'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1200&q=80',
            'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=1200&q=80'
          ]),
          JSON.stringify(['AC Dingin', 'WiFi Cepat', 'Kamar Mandi Dalam', 'Water Heater', 'Meja Kerja', 'Parkir Motor & Mobil', 'CCTV 24 Jam']),
          'Ruang istirahat transit modern dekat kampus dan akses tol Jakarta Barat. Fleksibel check-in kapan saja dengan privasi terjaga.',
          '6281234567890',
          1,
          1,
          2
        ],
        [
          'Highlander Transit Studio — Apartemen Sedayu',
          'highlander-transit-studio-apartemen-sedayu',
          'Jakarta Barat',
          'Sedayu City / Cengkareng, Jakarta Barat',
          'Studio Apartment',
          2,
          28,
          175000,
          250000,
          340000,
          450000,
          'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=1200&q=80',
          JSON.stringify([
            'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=1200&q=80',
            'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80'
          ]),
          JSON.stringify(['AC Dingin', 'WiFi Fiber', 'Smart TV Netflix', 'Dapur Mini', 'Water Heater', 'Akses Kolam Renang', 'Keamanan 24 Jam']),
          'Unit apartemen studio premium untuk transit nyaman 3 hingga 24 jam dengan fasilitas lengkap dan pemandangan kota.',
          '6281234567890',
          1,
          0,
          3
        ]
      ];
      for (const row of sampleTransitRooms) {
        await dbConnection.query(
          `INSERT INTO transit_rooms
            (name, slug, location, address, room_type, capacity, size_sqm, price_3h, price_6h, price_12h, price_24h, image, images, facilities, description, whatsapp_number, is_available, is_featured, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          row
        );
      }
    }

    // Check if defaults exist, seed if missing
    const [logoRows] = await dbConnection.query("SELECT COUNT(*) AS count FROM settings WHERE `setting_key` = 'logo_text'");
    if (logoRows[0].count === 0) {
      console.log('Seeding default settings values...');
      const defaultSettings = [
        ['logo_text', JSON.stringify('HS')],
        ['logo_gradient_start', JSON.stringify('#89AACC')],
        ['logo_gradient_end', JSON.stringify('#4E85BF')],
        ['banner_eyebrow', JSON.stringify('Promo Spesial')],
        ['banner_title', JSON.stringify('Diskon <span class="italic font-normal">Early Bird</span> 20%')],
        ['banner_description', JSON.stringify('Pesan ruang impian Anda bulan ini dan nikmati potongan harga eksklusif untuk 3 bulan pertama.')],
        ['banner_image', JSON.stringify('https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1920&q=80')],
        ['banner_cta', JSON.stringify('Klaim Promo')],
        ['promo_enabled', JSON.stringify('false')],
        ['promo_text', JSON.stringify('Promo Spesial: Gunakan kode FIRSTMO untuk diskon 10% di bulan pertama!')],
        ['logo_image', JSON.stringify('')],
        ['whatsapp_number', JSON.stringify('628123456789')],
        ['banners', JSON.stringify([])],
        ['facilities_premium', JSON.stringify([
          { id: 1, title: "Kolam Rooftop Infinity", image: "https://images.unsplash.com/photo-1576013551627-0cc20b96c2a7?auto=format&fit=crop&w=800&q=80", rotation: -4 },
          { id: 2, title: "Lounge Bersama yang Nyaman", image: "https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=800&q=80", rotation: 5 },
          { id: 3, title: "Akses Kunci Kartu Pintar", image: "https://images.unsplash.com/photo-1558002038-1055907df827?auto=format&fit=crop&w=800&q=80", rotation: -2 },
          { id: 4, title: "WiFi Fiber Kecepatan Tinggi", image: "https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=800&q=80", rotation: 3 },
          { id: 5, title: "Dapur Bersama Lengkap", image: "https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&w=800&q=80", rotation: -5 },
          { id: 6, title: "Keamanan & CCTV 24/7", image: "https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&w=800&q=80", rotation: 4 }
        ])]
      ];
      for (const [key, val] of defaultSettings) {
        await dbConnection.query('INSERT INTO settings (`setting_key`, `setting_value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `setting_value` = ?', [key, val, val]);
      }
    } else {
      // Ensure logo_image row is created if table was previously seeded
      const [logoImgRows] = await dbConnection.query("SELECT COUNT(*) AS count FROM settings WHERE `setting_key` = 'logo_image'");
      if (logoImgRows[0].count === 0) {
        const val = JSON.stringify('');
        await dbConnection.query('INSERT INTO settings (`setting_key`, `setting_value`) VALUES (?, ?)', ['logo_image', val]);
      }
      // Ensure whatsapp_number row is created if table was previously seeded
      const [whatsappRows] = await dbConnection.query("SELECT COUNT(*) AS count FROM settings WHERE `setting_key` = 'whatsapp_number'");
      if (whatsappRows[0].count === 0) {
        const val = JSON.stringify('628123456789');
        await dbConnection.query('INSERT INTO settings (`setting_key`, `setting_value`) VALUES (?, ?)', ['whatsapp_number', val]);
      }
      // Ensure social media rows are created if table was previously seeded
      const socialDefaults = [
        ['instagram_url', 'https://instagram.com/highlanderstay'],
        ['tiktok_url', 'https://tiktok.com/@highlanderstay'],
        ['facebook_url', 'https://facebook.com/highlanderstay'],
        ['youtube_url', 'https://youtube.com/@highlanderstay'],
      ];
      for (const [sKey, sVal] of socialDefaults) {
        const [sRows] = await dbConnection.query("SELECT COUNT(*) AS count FROM settings WHERE `setting_key` = ?", [sKey]);
        if (sRows[0].count === 0) {
          await dbConnection.query('INSERT INTO settings (`setting_key`, `setting_value`) VALUES (?, ?)', [sKey, JSON.stringify(sVal)]);
        }
      }
      // Ensure banners row is created if table was previously seeded
      const [bannersRows] = await dbConnection.query("SELECT COUNT(*) AS count FROM settings WHERE `setting_key` = 'banners'");
      if (bannersRows[0].count === 0) {
        const val = JSON.stringify([]);
        await dbConnection.query('INSERT INTO settings (`setting_key`, `setting_value`) VALUES (?, ?)', ['banners', val]);
      }
      // Ensure facilities_premium row is created if table was previously seeded
      const [facPremiumRows] = await dbConnection.query("SELECT COUNT(*) AS count FROM settings WHERE `setting_key` = 'facilities_premium'");
      if (facPremiumRows[0].count === 0) {
        const val = JSON.stringify([
          { id: 1, title: "Kolam Rooftop Infinity", image: "https://images.unsplash.com/photo-1576013551627-0cc20b96c2a7?auto=format&fit=crop&w=800&q=80", rotation: -4 },
          { id: 2, title: "Lounge Bersama yang Nyaman", image: "https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=800&q=80", rotation: 5 },
          { id: 3, title: "Akses Kunci Kartu Pintar", image: "https://images.unsplash.com/photo-1558002038-1055907df827?auto=format&fit=crop&w=800&q=80", rotation: -2 },
          { id: 4, title: "WiFi Fiber Kecepatan Tinggi", image: "https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=800&q=80", rotation: 3 },
          { id: 5, title: "Dapur Bersama Lengkap", image: "https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&w=800&q=80", rotation: -5 },
          { id: 6, title: "Keamanan & CCTV 24/7", image: "https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&w=800&q=80", rotation: 4 }
        ]);
        await dbConnection.query('INSERT INTO settings (`setting_key`, `setting_value`) VALUES (?, ?)', ['facilities_premium', val]);
      }
    }

    // Seed default articles if empty
    const [articleRows] = await dbConnection.query("SELECT COUNT(*) AS count FROM articles");
    if (articleRows[0].count === 0) {
      console.log('Seeding default articles...');
      const defaultArticles = [
        [
          "Memilih Kos yang Tepat: Boarding Pribadi vs Co-living",
          "<p>Memilih hunian sementara adalah keputusan besar yang memengaruhi kehidupan sehari-hari Anda. Bagi mahasiswa dan profesional muda, pilihan utama seringkali berkisar antara kos-kosan tradisional atau konsep modern co-living.</p><p>Co-living menawarkan ruang komunal, fasilitas bersama yang lengkap, dan rasa komunitas yang kuat, sementara boarding pribadi berfokus pada privasi penuh.</p>",
          "https://images.unsplash.com/photo-1507238691740-187a5b1d37b8?auto=format&fit=crop&w=1200&q=80",
          "5 menit baca"
        ],
        [
          "Tips Tata Letak Kamar Minimalis untuk Apartemen Studio",
          "<p>Tinggal di apartemen studio menantang kita untuk kreatif dengan ruang yang terbatas. Tata letak yang cerdas dapat membuat ruangan terasa luas dan fungsional.</p><p>Gunakan furnitur multifungsi seperti tempat tidur dengan laci penyimpanan, dan batasi sekat masif untuk menjaga pencahayaan alami mengalir ke seluruh ruangan.</p>",
          "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80",
          "4 menit baca"
        ],
        [
          "Etiket Co-living & Aturan Bersama yang Penting",
          "<p>Kunci kenyamanan tinggal di ruang co-living adalah rasa saling menghargai. Etiket sederhana seperti membersihkan dapur setelah digunakan, membatasi kebisingan di malam hari, dan menjaga kebersihan ruang bersama dapat menciptakan harmoni antar penghuni.</p>",
          "https://images.unsplash.com/photo-1516116211223-5c359a36298a?auto=format&fit=crop&w=1200&q=80",
          "7 menit baca"
        ],
        [
          "Mendekorasi Ruang Sewa Tanpa Merusak Dinding",
          "<p>Ingin membuat kamar sewa Anda terasa lebih personal tanpa kehilangan uang deposit? Gunakan stiker dinding lepas-pasang, tanaman hias dalam pot, karpet bertekstur indah, dan gantungan perekat khusus yang tidak meninggalkan bekas pada dinding.</p>",
          "https://images.unsplash.com/photo-1561070791-26c113006238?auto=format&fit=crop&w=1200&q=80",
          "6 menit baca"
        ]
      ];
      for (const [title, content, image, read_time] of defaultArticles) {
        await dbConnection.query('INSERT INTO articles (title, content, image, read_time) VALUES (?, ?, ?, ?)', [title, content, image, read_time]);
      }
    }

    // Check if deposit column exists in properties table, add if missing
    const [propCols] = await dbConnection.query("SHOW COLUMNS FROM properties LIKE 'deposit'");
    if (propCols.length === 0) {
      console.log("Adding 'deposit' column to properties table...");
      await dbConnection.query("ALTER TABLE properties ADD COLUMN deposit INT DEFAULT 0");
    }

    // Check if transit_3h, transit_6h, transit_12h columns exist in properties table, add if missing
    const [propCols3h] = await dbConnection.query("SHOW COLUMNS FROM properties LIKE 'transit_3h'");
    if (propCols3h.length === 0) {
      console.log("Adding transit package columns to properties table...");
      await dbConnection.query("ALTER TABLE properties ADD COLUMN transit_3h INT DEFAULT NULL");
      await dbConnection.query("ALTER TABLE properties ADD COLUMN transit_6h INT DEFAULT NULL");
      await dbConnection.query("ALTER TABLE properties ADD COLUMN transit_12h INT DEFAULT NULL");
      
      const [hourlyRateCheck] = await dbConnection.query("SHOW COLUMNS FROM properties LIKE 'hourly_rate'");
      if (hourlyRateCheck.length > 0) {
        // Seed them based on existing hourly_rate if it exists
        await dbConnection.query("UPDATE properties SET transit_3h = hourly_rate * 3, transit_6h = hourly_rate * 6, transit_12h = hourly_rate * 12 WHERE hourly_rate IS NOT NULL");
      }
    }

    // Check if transit_24h column exists in properties table, add if missing
    const [propCols24h] = await dbConnection.query("SHOW COLUMNS FROM properties LIKE 'transit_24h'");
    if (propCols24h.length === 0) {
      console.log("Adding transit_24h package column to properties table...");
      await dbConnection.query("ALTER TABLE properties ADD COLUMN transit_24h INT DEFAULT NULL");
      
      const [hourlyRateCheck] = await dbConnection.query("SHOW COLUMNS FROM properties LIKE 'hourly_rate'");
      if (hourlyRateCheck.length > 0) {
        await dbConnection.query("UPDATE properties SET transit_24h = hourly_rate * 24 WHERE hourly_rate IS NOT NULL");
      } else {
        await dbConnection.query("UPDATE properties SET transit_24h = transit_12h * 2 WHERE transit_12h IS NOT NULL");
      }
    }

    // Drop legacy hourly_rate and min_transit_hours columns if they still exist
    const [hourlyRateCheck] = await dbConnection.query("SHOW COLUMNS FROM properties LIKE 'hourly_rate'");
    if (hourlyRateCheck.length > 0) {
      console.log("Dropping legacy 'hourly_rate' column from properties table...");
      await dbConnection.query("ALTER TABLE properties DROP COLUMN hourly_rate");
    }
    const [minTransitHoursCheck] = await dbConnection.query("SHOW COLUMNS FROM properties LIKE 'min_transit_hours'");
    if (minTransitHoursCheck.length > 0) {
      console.log("Dropping legacy 'min_transit_hours' column from properties table...");
      await dbConnection.query("ALTER TABLE properties DROP COLUMN min_transit_hours");
    }

    // Check if approved_by column exists in bookings table, add if missing
    const [bookingCols] = await dbConnection.query("SHOW COLUMNS FROM bookings LIKE 'approved_by'");
    if (bookingCols.length === 0) {
      console.log("Adding 'approved_by' column to bookings table...");
      await dbConnection.query("ALTER TABLE bookings ADD COLUMN approved_by INT DEFAULT NULL");
    }

    // Modify bookings status column type to VARCHAR(50) to support custom statuses
    console.log("Modifying bookings status column type to VARCHAR(50)...");
    await dbConnection.query("ALTER TABLE bookings MODIFY COLUMN status VARCHAR(50) DEFAULT 'pending'");

    // Check if snap_token column exists in bookings table, add if missing
    const [snapTokenCol] = await dbConnection.query("SHOW COLUMNS FROM bookings LIKE 'snap_token'");
    if (snapTokenCol.length === 0) {
      console.log("Adding 'snap_token' column to bookings table...");
      await dbConnection.query("ALTER TABLE bookings ADD COLUMN snap_token VARCHAR(255) DEFAULT NULL");
    }

    // Check if payment_method column exists in bookings table, add if missing
    const [payMethodCol] = await dbConnection.query("SHOW COLUMNS FROM bookings LIKE 'payment_method'");
    if (payMethodCol.length === 0) {
      console.log("Adding 'payment_method' column to bookings table...");
      await dbConnection.query("ALTER TABLE bookings ADD COLUMN payment_method VARCHAR(50) DEFAULT NULL");
    }

    await dbConnection.end();
  } catch (error) {
    console.error('Database connection / initialization failed:', error);
  }
}

// Create MySQL connection pool
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'highlanderstay',
  port: parseInt(process.env.DB_PORT || '3306'),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// Run Initialization
(async () => {
  await initializeDatabase();
  try {
    await fetchPropertiesFromApi(true);
  } catch (err) {
    console.warn('[Startup Properties] Could not fetch properties from API:', err.message);
  }
})();

// Helper to parse price string to integer
function parsePrice(priceStr) {
  if (typeof priceStr === 'number') return priceStr;
  if (!priceStr) return 1500000;
  
  const cleanStr = priceStr.toLowerCase();
  
  // E.g. "Rp 3.5M / mo" -> 3500000
  const matchMillions = cleanStr.match(/(\d+(\.\d+)?)\s*m\b/);
  if (matchMillions) {
    return Math.round(parseFloat(matchMillions[1]) * 1000000);
  }
  
  // Extract all digits
  const cleanNumStr = cleanStr.replace(/[^\d]/g, '');
  const parsed = parseInt(cleanNumStr, 10);
  return isNaN(parsed) ? 1500000 : parsed;
}

function getPropertyType(row) {
  const storedType = String(row.type || '').toLowerCase();
  if (['kos', 'apartment', 'resort', 'villa'].includes(storedType)) {
    return storedType;
  }

  const propertyName = String(row.name || '').toLowerCase();
  return propertyName.includes('apartment') || propertyName.includes('apartemen')
    ? 'apartment'
    : 'kos';
}

function formatPropertyPrice(row) {
  const propertyType = getPropertyType(row);
  const priceValue = Number(row.price);
  const fallbackPrice = propertyType === 'resort' || propertyType === 'villa' ? 371901 : 1500000;
  const amount = Number.isFinite(priceValue) && priceValue > 0 ? priceValue : fallbackPrice;
  const unit = propertyType === 'resort' || propertyType === 'villa' ? 'night' : 'month';
  return `Rp. ${amount.toLocaleString('id-ID')} / ${unit}`;
}

function slugifyForUrl(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toSitemapDate(value) {
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime())
    ? new Date().toISOString().slice(0, 10)
    : date.toISOString().slice(0, 10);
}

// Helper to preserve local database time without timezone shifts
function formatLocalDatetime(dateVal) {
  if (!dateVal) return null;
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return dateVal;
  
  const pad = (num, size = 2) => String(num).padStart(size, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// --- API ROUTES ---

// Upload Route for Property Images
app.post('/api/upload', upload.single('image'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded.' });
    }
    const relativePath = `uploads/properties/${req.file.filename}`;
    res.json({ url: relativePath });
  } catch (error) {
    console.error('Error in POST /api/upload:', error);
    res.status(500).json({ error: 'Failed to upload image' });
  }
});

// Proxy route for Tenant API (OpenKos)
const TENANT_UPSTREAM_URL = process.env.OPENKOS_TENANT_URL || 'http://127.0.0.1:8000/api/v1/tenant';

app.use('/api/v1/tenant', async (req, res) => {
  const targetUrl = `${TENANT_UPSTREAM_URL}${req.url}`;

  try {
    const headers = {
      'Accept': 'application/json'
    };
    if (req.headers.authorization) {
      headers['Authorization'] = req.headers.authorization;
    }
    if (req.headers['content-type'] && !req.headers['content-type'].includes('multipart/form-data')) {
      headers['Content-Type'] = req.headers['content-type'];
    }

    const options = {
      method: req.method,
      headers
    };

    if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.body && Object.keys(req.body).length > 0) {
      options.body = JSON.stringify(req.body);
      headers['Content-Type'] = 'application/json';
    }

    const upstreamRes = await fetch(targetUrl, options);
    const contentType = upstreamRes.headers.get('content-type') || '';
    res.status(upstreamRes.status);

    const text = await upstreamRes.text();
    if (contentType.includes('application/json') && text.trim().length > 0) {
      try {
        const data = JSON.parse(text);
        return res.json(data);
      } catch (e) {
        return res.send(text);
      }
    } else {
      return res.send(text);
    }
  } catch (err) {
    console.error(`[Proxy Tenant API] Error forwarding to ${targetUrl}:`, err);
    return res.status(502).json({
      message: 'Gagal terhubung ke server OpenKos Tenant API.',
      error: err.message
    });
  }
});

// Proxy route for Auth API (OpenKos)
const AUTH_UPSTREAM_URL = process.env.OPENKOS_AUTH_URL || 'http://127.0.0.1:8000/api/v1/auth';

app.use('/api/v1/auth', async (req, res) => {
  const targetUrl = `${AUTH_UPSTREAM_URL}${req.url}`;

  try {
    const headers = {
      'Accept': 'application/json'
    };
    if (req.headers.authorization) {
      headers['Authorization'] = req.headers.authorization;
    }
    if (req.headers['content-type'] && !req.headers['content-type'].includes('multipart/form-data')) {
      headers['Content-Type'] = req.headers['content-type'];
    }

    const options = {
      method: req.method,
      headers
    };

    if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.body && Object.keys(req.body).length > 0) {
      options.body = JSON.stringify(req.body);
      headers['Content-Type'] = 'application/json';
    }

    const upstreamRes = await fetch(targetUrl, options);
    const contentType = upstreamRes.headers.get('content-type') || '';
    res.status(upstreamRes.status);

    const text = await upstreamRes.text();
    if (contentType.includes('application/json') && text.trim().length > 0) {
      try {
        const data = JSON.parse(text);
        return res.json(data);
      } catch (e) {
        return res.send(text);
      }
    } else {
      return res.send(text);
    }
  } catch (err) {
    console.error(`[Proxy Auth API] Error forwarding to ${targetUrl}:`, err);
    return res.status(502).json({
      message: 'Gagal terhubung ke server OpenKos Auth API.',
      error: err.message
    });
  }
});

// 1. Properties Routes (100% External Available Rooms API - Direct & Live, Zero Local DB)

const EXTERNAL_AVAILABLE_ROOMS_API = process.env.OPENKOS_ROOMS_URL || 'https://dashboard.highlanderstay.com/api/v1/available-rooms';
let propertiesCache = null;
let propertiesCacheTimestamp = 0;
const CACHE_TTL_MS = 30 * 1000; // 30s in-memory cache

const FALLBACK_PROPERTY_IMAGES = {
  apartemen: 'uploads/properties/prop_1779423502137-894949747.png',
  kiosk: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1200&q=80',
  lahan: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
  rumah: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80',
  defaultKos: 'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=1200&q=80',
  defaultApartment: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80'
};

const KNOWN_PROPERTY_DB_IDS = {
  'alpukat': 5,
  'apartemen-sedayu': 2,
  'apartemen': 2,
  'green-garden': 3,
  'mangga': 6,
  'greenville': 6,
  'jelambar': 14,
  'kios-mal-taman-palem': 16,
  'kiosk': 16,
  'lahan': 7,
  'pakjo': 11,
  'pedongkelan': 10,
  'pesing-baru': 4,
  'pesing-lama': 12,
  'rajawali': 15,
  'rumah-taman-ratu': 13,
  'rumah': 13,
  'sumur-bor': 8,
  'taman mahkota': 9,
  'taman-mahkota': 9,
  'td guest': 17,
  'td-guest': 17,
  'td647': 7,
  'td795': 13,
};

function findPropertyFromList(lookup, properties) {
  if (!lookup || !Array.isArray(properties)) return null;
  const lookupKey = String(lookup).toLowerCase().trim();
  if (!lookupKey) return null;

  const cleanLookup = lookupKey.replace(/^loc_/, '').replace(/[_\s]+/g, '-');
  const prefixMatch = lookupKey.match(/^(\d+)[-_](.+)$/);
  const prefixId = prefixMatch ? prefixMatch[1] : null;
  const suffixSlug = prefixMatch ? prefixMatch[2].trim() : null;

  const norm = (s) => {
    if (!s) return '';
    return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  };

  // 1. Exact match by full lookupKey against slug, canonicalSlug, title, or canonicalId
  for (const p of properties) {
    const pSlug = norm(p.slug);
    const pCanon = norm(p.canonicalSlug);
    const pTitle = norm(p.title);
    const pCanonId = (p.canonicalId || '').toLowerCase().trim();

    if (pSlug && pSlug === cleanLookup) return p;
    if (pCanon && pCanon === cleanLookup) return p;
    if (pTitle && pTitle === cleanLookup) return p;
    if (pCanonId && (pCanonId === lookupKey || norm(pCanonId) === cleanLookup)) return p;
  }

  // 2. If lookupKey has both ID and slug suffix (e.g. "4-pesing-baru" or "10-greenville")
  if (suffixSlug) {
    const normSuffix = norm(suffixSlug);

    // 2a. Check if any property matches BOTH prefixId AND suffixSlug
    if (prefixId) {
      for (const p of properties) {
        const idMatches = String(p.id) === prefixId || String(p.dbId) === prefixId || String(p.clientIndex) === prefixId;
        if (idMatches) {
          const slugMatches = norm(p.slug) === normSuffix || norm(p.canonicalSlug) === normSuffix || norm(p.title) === normSuffix;
          if (slugMatches) return p;
        }
      }
    }

    // 2b. If no dual match, SLUG IS DEFINITIVE (prevent a numeric prefix from hijacking a property with matching slug)
    for (const p of properties) {
      if (norm(p.slug) === normSuffix || norm(p.canonicalSlug) === normSuffix || norm(p.title) === normSuffix) {
        return p;
      }
    }
  }

  // 3. Exact match by numeric/database ID (dbId first, then id)
  for (const p of properties) {
    if (p.dbId !== undefined && p.dbId !== null && String(p.dbId) === lookupKey) return p;
    if (p.id !== undefined && p.id !== null && String(p.id) === lookupKey) return p;
  }
  for (const p of properties) {
    if (p.clientIndex !== undefined && String(p.clientIndex) === lookupKey) return p;
    if (prefixId && !suffixSlug && (String(p.id) === prefixId || String(p.dbId) === prefixId)) return p;
  }

  // 4. Fallback: Prefix ID match only if suffixSlug didn't match anything
  if (prefixId) {
    for (const p of properties) {
      if (String(p.id) === prefixId || String(p.dbId) === prefixId) {
        return p;
      }
    }
  }

  // 5. Fuzzy / Substring match (e.g. "pesing" -> "pesing-baru", "sedayu" -> "apartemen-sedayu")
  const searchSlug = suffixSlug ? norm(suffixSlug) : cleanLookup;
  if (searchSlug && searchSlug.length >= 3) {
    const candidates = properties.filter(p => {
      const pSlug = norm(p.slug);
      const pCanon = norm(p.canonicalSlug);
      const pTitle = norm(p.title);
      return (pSlug && (pSlug.includes(searchSlug) || searchSlug.includes(pSlug))) ||
             (pCanon && (pCanon.includes(searchSlug) || searchSlug.includes(pCanon))) ||
             (pTitle && (pTitle.includes(searchSlug) || searchSlug.includes(pTitle)));
    });
    if (candidates.length === 1) {
      return candidates[0];
    }
  }

  return null;
}

function parseMinPriceFromApi(item) {
  if (item.available_room_details && item.available_room_details.length > 0) {
    const validRates = item.available_room_details
      .map(r => r.monthly_rate)
      .filter(r => typeof r === 'number' && r > 0);
    if (validRates.length > 0) return Math.min(...validRates);
  }
  if (item.price_range) {
    const m = item.price_range.match(/rp\s*([\d\.]+)/i);
    if (m) {
      const parsed = parseInt(m[1].replace(/\./g, ''), 10);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
  }
  return 1500000;
}

function resolveApiPropertyImage(item) {
  if (item.image_url) {
    return item.image_url.replace(/^http:\/\//, 'https://');
  }
  if (item.image_urls && item.image_urls.length > 0 && item.image_urls[0]) {
    return item.image_urls[0].replace(/^http:\/\//, 'https://');
  }
  const key = String(item.canonical_slug || item.slug || '').toLowerCase();
  if (FALLBACK_PROPERTY_IMAGES[key]) {
    return FALLBACK_PROPERTY_IMAGES[key];
  }
  return key.includes('apartemen') || key.includes('apartment')
    ? FALLBACK_PROPERTY_IMAGES.defaultApartment
    : FALLBACK_PROPERTY_IMAGES.defaultKos;
}

// Fetch properties exclusively from external API without any local database
async function fetchPropertiesFromApi(forceRefresh = false) {
  if (!forceRefresh && propertiesCache && (Date.now() - propertiesCacheTimestamp < CACHE_TTL_MS)) {
    return propertiesCache;
  }

  try {
    const apiKey = process.env.OPENKOS_API_SECRET || 'hs_sec_live_9a7d3f82e1';
    const apiRes = await fetch(EXTERNAL_AVAILABLE_ROOMS_API, {
      headers: { 
        'Accept': 'application/json',
        'X-API-Key': apiKey,
        'X-OpenKos-Secret': apiKey
      },
      signal: AbortSignal.timeout(8000)
    });

    if (!apiRes.ok) {
      throw new Error(`External API responded with status ${apiRes.status}`);
    }

    const apiJson = await apiRes.json();
    const apiItems = Array.isArray(apiJson.data) ? apiJson.data : [];

    const mappedProperties = apiItems.map((item, index) => {
      const minPrice = parseMinPriceFromApi(item);
      const isApartment = (item.canonical_slug === 'apartemen' || item.slug?.includes('apartemen') || item.name?.toLowerCase().includes('apartemen'));
      const frontendType = isApartment ? 'apartment' : 'kos';

      let category = 'Premium Boarding Room';
      if (isApartment) {
        category = 'Luxury Apartment';
      } else if (item.canonical_slug === 'kiosk') {
        category = 'Kios Komersial';
      } else if (item.canonical_slug === 'lahan') {
        category = 'Lahan Properti';
      } else if (item.canonical_slug === 'rumah') {
        category = 'Rumah Sewa';
      }

      const imageUrl = resolveApiPropertyImage(item);
      const imageUrls = Array.isArray(item.image_urls) && item.image_urls.length > 0
        ? item.image_urls.map(u => String(u).replace(/^http:\/\//, 'https://'))
        : (imageUrl ? [imageUrl] : []);

      const videoUrl = item.video_url ? String(item.video_url).replace(/^http:\/\//, 'https://') : null;
      const availableRoomsList = Array.isArray(item.available_rooms) ? item.available_rooms : [];
      const availableRoomsCount = availableRoomsList.length;
      const availableRoomDetails = Array.isArray(item.available_room_details) ? item.available_room_details : [];

      const availabilityStatus = item.availability_status || (availableRoomsCount > 0 ? `Ready ${availableRoomsCount} kamar` : 'Kamar full');
      const isAvailable = availableRoomsCount > 0 && availabilityStatus.toLowerCase() !== 'kamar full';
      const formattedPrice = item.price_range || `Rp. ${minPrice.toLocaleString('id-ID')} / month`;

      const colSpan = index % 3 === 0 ? 'md:col-span-7' : 'md:col-span-5';
      const aspectRatio = index % 3 === 0 ? 'aspect-[4/3] md:aspect-[1.5/1]' : 'aspect-[4/3] md:aspect-[1.1/1]';

      const lat = (item.latitude !== undefined && item.latitude !== null && !isNaN(Number(item.latitude))) ? Number(item.latitude) : null;
      const lng = (item.longitude !== undefined && item.longitude !== null && !isNaN(Number(item.longitude))) ? Number(item.longitude) : null;

      const cleanSlug = item.slug ? String(item.slug).toLowerCase().trim() : '';
      const cleanCanonSlug = item.canonical_slug ? String(item.canonical_slug).toLowerCase().trim() : '';
      const realDbId = (item.id !== undefined && item.id !== null && !isNaN(Number(item.id)))
        ? Number(item.id)
        : (KNOWN_PROPERTY_DB_IDS[cleanSlug] || KNOWN_PROPERTY_DB_IDS[cleanCanonSlug] || null);

      return {
        id: realDbId || (index + 1),
        dbId: realDbId,
        clientIndex: index + 1,
        title: item.name,
        slug: item.slug || slugifyForUrl(item.name),
        canonicalSlug: item.canonical_slug || null,
        canonicalId: item.canonical_id || null,
        category: category,
        type: frontendType,
        price: formattedPrice,
        priceRange: item.price_range || null,
        rawPrice: minPrice,
        location: item.kecamatan || 'Jakarta',
        kecamatan: item.kecamatan || null,
        address: item.address || item.kecamatan || 'Jakarta',
        phone: item.phone || null,
        addressUrl: item.address_url || null,
        latitude: lat,
        longitude: lng,
        rating: (index % 2 === 0 ? '4.9 ★' : '4.8 ★'),
        image: imageUrl,
        imageUrls: imageUrls,
        videoUrl: videoUrl,
        colSpan: colSpan,
        aspectRatio: aspectRatio,
        hourlyRate: null,
        minTransitHours: 3,
        transit3h: 0,
        transit6h: 0,
        transit12h: 0,
        transit24h: 0,
        mapUrl: item.address_url || null,
        promoPrice: null,
        promoLabel: null,
        available: isAvailable,
        description: item.description || '',
        rooms: availableRoomsCount > 0 ? availableRoomsCount + 10 : 20,
        availableRooms: availableRoomsCount,
        availableRoomsList: availableRoomsList,
        availableRoomDetails: availableRoomDetails,
        availabilityStatus: availabilityStatus,
        branchId: null,
        status: isAvailable ? 'available' : 'booked',
        deposit: item.deposit_amount !== undefined && item.deposit_amount !== null ? Number(item.deposit_amount) : 500000,
        deposit_amount: item.deposit_amount !== undefined && item.deposit_amount !== null ? Number(item.deposit_amount) : 500000
      };
    });

    propertiesCache = mappedProperties;
    propertiesCacheTimestamp = Date.now();
    console.log(`[API Properties] Loaded ${mappedProperties.length} properties directly from external API (zero DB queries).`);
    return propertiesCache;
  } catch (err) {
    console.error('[API Properties] Failed to fetch external available-rooms API:', err.message);
    if (propertiesCache) return propertiesCache;
    return [];
  }
}

// GET all properties
app.get('/api/properties', async (req, res) => {
  try {
    const refresh = req.query.refresh === 'true';
    const properties = await fetchPropertiesFromApi(refresh);
    res.json(properties);
  } catch (error) {
    console.error('Error in GET /api/properties:', error);
    res.status(500).json({ error: 'Failed to fetch properties.' });
  }
});

// GET a specific property by ID or slug
app.get('/api/properties/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const properties = await fetchPropertiesFromApi(false);
    const found = findPropertyFromList(id, properties);

    if (found) {
      return res.json(found);
    }

    return res.status(404).json({ error: 'Property not found.' });
  } catch (error) {
    console.error('Error in GET /api/properties/:id:', error);
    res.status(500).json({ error: 'Failed to fetch property details.' });
  }
});


// POST a new property
app.post('/api/properties', async (req, res) => {
  try {
    const {
      title,
      category,
      type,
      price,
      location,
      image,
      mapUrl,
      hourlyRate,
      minTransitHours,
      transit3h,
      transit6h,
      transit12h,
      transit24h,
      promoPrice,
      promoLabel,
      available,
      description,
      rooms,
      availableRooms,
      branchId,
      status,
      deposit
    } = req.body;

    let locationId = null;
    if (location) {
      const [locRows] = await pool.query('SELECT id FROM locations WHERE name = ? OR slug = ? LIMIT 1', [location, location.toLowerCase().replace(/\s+/g, '-')]);
      if (locRows.length > 0) {
        locationId = locRows[0].id;
      } else {
        const slug = location.toLowerCase().replace(/\s+/g, '-');
        const [insertLoc] = await pool.query('INSERT INTO locations (name, slug, description) VALUES (?, ?, ?)', [location, slug, `Kawasan ${location}`]);
        locationId = insertLoc.insertId;
      }
    }

    const cleanPrice = parsePrice(price);

    const [result] = await pool.query(
      `INSERT INTO properties (
        name, location, location_id, map_url, type, price,
        promo_price, promo_label, image, available, description, rooms, available_rooms, branch_id, status, deposit,
        transit_3h, transit_6h, transit_12h, transit_24h
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        title,
        location || '',
        locationId,
        mapUrl || null,
        type || 'kos',
        cleanPrice,
        promoPrice !== undefined ? promoPrice : null,
        promoLabel || null,
        image || '',
        available !== undefined ? (available ? 1 : 0) : 1,
        description || category || '',
        rooms !== undefined ? rooms : 0,
        availableRooms !== undefined ? availableRooms : 0,
        branchId !== undefined ? branchId : null,
        status || 'available',
        deposit !== undefined ? deposit : 0,
        transit3h !== undefined ? transit3h : null,
        transit6h !== undefined ? transit6h : null,
        transit12h !== undefined ? transit12h : null,
        transit24h !== undefined ? transit24h : null
      ]
    );

    // Fetch the newly created property
    const [insertedRows] = await pool.query(`
      SELECT p.*, l.name AS location_name, l.slug AS location_slug
      FROM properties p
      LEFT JOIN locations l ON p.location_id = l.id
      WHERE p.id = ?
      LIMIT 1
    `, [result.insertId]);

    if (insertedRows.length === 0) {
      return res.status(404).json({ error: 'Property not found after creation.' });
    }

    const row = insertedRows[0];
    const frontendType = getPropertyType(row);
    const isApartment = frontendType === 'apartment';

    let categoryStr = 'Premium Boarding Room';
    if (isApartment) {
      categoryStr = 'Luxury Apartment';
    } else if (row.type) {
      const typeCapitalized = row.type.charAt(0).toUpperCase() + row.type.slice(1);
      categoryStr = `Premium Boarding Room (${typeCapitalized})`;
    }

    const formattedPrice = formatPropertyPrice(row);

    let imageUrl = row.image;
    if (!imageUrl) {
      imageUrl = isApartment 
        ? 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80'
        : 'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=1200&q=80';
    } else if (imageUrl.startsWith('uploads/')) {
      imageUrl = `/${imageUrl}`;
    }

    res.status(201).json({
      id: row.id,
      title: row.name,
      category: categoryStr,
      type: frontendType,
      price: formattedPrice,
      rawPrice: row.price,
      location: row.location_name || 'Jakarta',
      address: row.location,
      rating: row.id % 2 === 0 ? '4.9 ★' : '4.8 ★',
      image: imageUrl,
      hourlyRate: null,
      minTransitHours: 3,
      transit3h: row.transit_3h,
      transit6h: row.transit_6h,
      transit12h: row.transit_12h,
      transit24h: row.transit_24h,
      mapUrl: row.map_url,
      promoPrice: row.promo_price,
      promoLabel: row.promo_label,
      available: row.available,
      description: row.description || '',
      rooms: row.rooms || 0,
      availableRooms: row.available_rooms || 0,
      branchId: row.branch_id,
      status: row.status || 'available',
      deposit: row.deposit || 0
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create property.' });
  }
});

// PUT (update) an existing property
app.put('/api/properties/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { 
      title, 
      category, 
      type, 
      price, 
      location, 
      image,
      mapUrl,
      hourlyRate,
      minTransitHours,
      transit3h,
      transit6h,
      transit12h,
      transit24h,
      promoPrice,
      promoLabel,
      available,
      description,
      rooms,
      availableRooms,
      branchId,
      status,
      deposit
    } = req.body;

    let locationId = null;
    if (location) {
      const [locRows] = await pool.query('SELECT id FROM locations WHERE name = ? OR slug = ? LIMIT 1', [location, location.toLowerCase().replace(/\s+/g, '-')]);
      if (locRows.length > 0) {
        locationId = locRows[0].id;
      } else {
        const slug = location.toLowerCase().replace(/\s+/g, '-');
        const [insertLoc] = await pool.query('INSERT INTO locations (name, slug, description) VALUES (?, ?, ?)', [location, slug, `Kawasan ${location}`]);
        locationId = insertLoc.insertId;
      }
    }

    const cleanPrice = parsePrice(price);

    await pool.query(
      `UPDATE properties 
       SET name = ?, location = ?, location_id = ?, map_url = ?, type = ?, price = ?, 
           promo_price = ?, promo_label = ?, 
           image = ?, available = ?, description = ?, rooms = ?, available_rooms = ?, 
           branch_id = ?, status = ?, deposit = ?,
           transit_3h = ?, transit_6h = ?, transit_12h = ?, transit_24h = ?
       WHERE id = ?`,
      [
        title, 
        location || '', 
        locationId, 
        mapUrl || null,
        type || 'kos',
        cleanPrice, 
        promoPrice !== undefined ? promoPrice : null,
        promoLabel || null,
        image || '', 
        available !== undefined ? (available ? 1 : 0) : 1,
        description || category || '', 
        rooms !== undefined ? rooms : 0,
        availableRooms !== undefined ? availableRooms : 0,
        branchId !== undefined ? branchId : null,
        status || 'available',
        deposit !== undefined ? deposit : 0,
        transit3h !== undefined ? transit3h : null,
        transit6h !== undefined ? transit6h : null,
        transit12h !== undefined ? transit12h : null,
        transit24h !== undefined ? transit24h : null,
        id
      ]
    );

    // Fetch the updated property with location joined
    const [updatedRows] = await pool.query(`
      SELECT p.*, l.name AS location_name, l.slug AS location_slug
      FROM properties p
      LEFT JOIN locations l ON p.location_id = l.id
      WHERE p.id = ?
      LIMIT 1
    `, [id]);

    if (updatedRows.length === 0) {
      return res.status(404).json({ error: 'Property not found after update.' });
    }

    const row = updatedRows[0];
    const frontendType = getPropertyType(row);
    const isApartment = frontendType === 'apartment';

    let categoryStr = 'Premium Boarding Room';
    if (isApartment) {
      categoryStr = 'Luxury Apartment';
    } else if (row.type) {
      const typeCapitalized = row.type.charAt(0).toUpperCase() + row.type.slice(1);
      categoryStr = `Premium Boarding Room (${typeCapitalized})`;
    }

    const formattedPrice = formatPropertyPrice(row);

    let imageUrl = row.image;
    if (!imageUrl) {
      imageUrl = isApartment 
        ? 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80'
        : 'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=1200&q=80';
    } else if (imageUrl.startsWith('uploads/')) {
      imageUrl = `/${imageUrl}`;
    }

    res.json({
      id: row.id,
      title: row.name,
      category: categoryStr,
      type: frontendType,
      price: formattedPrice,
      rawPrice: row.price,
      location: row.location_name || 'Jakarta',
      address: row.location,
      rating: row.id % 2 === 0 ? '4.9 ★' : '4.8 ★',
      image: imageUrl,
      hourlyRate: null,
      minTransitHours: 3,
      transit3h: row.transit_3h,
      transit6h: row.transit_6h,
      transit12h: row.transit_12h,
      transit24h: row.transit_24h,
      mapUrl: row.map_url,
      promoPrice: row.promo_price,
      promoLabel: row.promo_label,
      available: row.available,
      description: row.description || '',
      rooms: row.rooms || 0,
      availableRooms: row.available_rooms || 0,
      branchId: row.branch_id,
      status: row.status || 'available',
      deposit: row.deposit || 0
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update property.' });
  }
});

// DELETE a property
app.delete('/api/properties/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query('DELETE FROM properties WHERE id = ?', [id]);
    res.json({ message: 'Property deleted successfully.', id });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete property.' });
  }
});

// 2. Bookings Routes

// GET all bookings joined with properties and tenants
app.get('/api/bookings', async (req, res) => {
  try {
    const tenantId = req.query.tenantId;
    let query = `
      SELECT b.*, 
             DATE_FORMAT(b.transit_start_time, '%Y-%m-%dT%H:%i:%s') AS transit_start_time,
             DATE_FORMAT(b.transit_end_time, '%Y-%m-%dT%H:%i:%s') AS transit_end_time,
             p.name AS propertyName, t.name AS tenantName, t.email AS tenantEmail, t.phone AS tenantPhone,
             t.id_card_number AS tenantIdCardNumber, t.id_card_photo AS tenantIdCardPhoto,
             t.address AS tenantAddress, t.emergency_contact AS tenantEmergencyContact,
             t.emergency_phone AS tenantEmergencyPhone,
             a.name AS approvedByName
      FROM bookings b
      LEFT JOIN properties p ON b.property_id = p.id
      LEFT JOIN tenants t ON b.tenant_id = t.id
      LEFT JOIN admins a ON b.approved_by = a.id
    `;
    const params = [];
    if (tenantId) {
      query += ` WHERE b.tenant_id = ? `;
      params.push(tenantId);
    }
    query += ` ORDER BY b.id DESC `;

    const [rows] = await pool.query(query, params);

    const mapped = rows.map(row => {
      let frontendStatus = 'pending';
      if (['confirmed', 'active', 'deposit_terbayar', 'terbayar_full'].includes(row.status)) {
        frontendStatus = 'approved';
      } else if (['expired', 'cancelled', 'cancel'].includes(row.status)) {
        frontendStatus = 'rejected';
      } else if (row.status) {
        frontendStatus = row.status;
      }

      return {
        id: row.id,
        propertyName: row.propertyName || `Property #${row.property_id}`,
        userName: row.tenantName || 'Anonymous Tenant',
        userEmail: row.tenantEmail || 'no-email@example.com',
        phone: row.tenantPhone || '',
        moveInDate: row.checkin_date ? new Date(row.checkin_date).toISOString().split('T')[0] : 'N/A',
        status: frontendStatus,
        createdAt: row.created_at,
        bookingType: row.booking_type,
        transitStartTime: row.transit_start_time || null,
        transitEndTime: row.transit_end_time || null,
        monthlyRent: row.monthly_rent,
        hourlyRate: row.hourly_rate,
        notes: row.notes,
        idCardNumber: row.tenantIdCardNumber || '',
        idCardPhoto: row.tenantIdCardPhoto || '',
        address: row.tenantAddress || '',
        emergencyContact: row.tenantEmergencyContact || '',
        emergencyPhone: row.tenantEmergencyPhone || '',
        approvedByName: row.approvedByName || null
      };
    });

    res.json(mapped);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch bookings.' });
  }
});

// POST a new booking linking/creating tenants
app.post('/api/bookings', async (req, res) => {
  try {
    const { 
      propertyName, 
      userName, 
      userEmail, 
      phone, 
      moveInDate,
      bookingType = 'monthly',
      transitDate,
      transitStartTime,
      transitEndTime,
      duration,
      tenantId: bodyTenantId,
      idCardNumber,
      idCardPhoto,
      address,
      emergencyContact,
      emergencyPhone,
      surveyDate,
      surveyTime,
      notes: bodyNotes
    } = req.body;

    if (!userName || !userEmail || !phone) {
      return res.status(400).json({ error: 'Name, email, and phone number are required.' });
    }

    let propertyId = null;
    let rentPrice = 1500000;
    const durationHours = duration ? parseInt(duration, 10) : 3;
    let hourlyRate = null;
    let depositAmount = 50000;
    const [propRows] = await pool.query('SELECT id, price, promo_price, transit_3h, transit_6h, transit_12h, transit_24h, deposit FROM properties WHERE name = ? LIMIT 1', [propertyName]);
    if (propRows.length > 0) {
      propertyId = propRows[0].id;
      rentPrice = propRows[0].promo_price || propRows[0].price;
      const rateVal = durationHours === 3 ? propRows[0].transit_3h : durationHours === 6 ? propRows[0].transit_6h : durationHours === 12 ? propRows[0].transit_12h : durationHours === 24 ? propRows[0].transit_24h : null;
      hourlyRate = rateVal ? rateVal / durationHours : null;
      depositAmount = propRows[0].deposit !== null && propRows[0].deposit !== undefined ? propRows[0].deposit : 50000;
    } else {
      const [propRows2] = await pool.query('SELECT id, price, promo_price, transit_3h, transit_6h, transit_12h, transit_24h, deposit FROM properties WHERE name LIKE ? LIMIT 1', [`%${propertyName}%`]);
      if (propRows2.length > 0) {
        propertyId = propRows2[0].id;
        rentPrice = propRows2[0].promo_price || propRows2[0].price;
        const rateVal = durationHours === 3 ? propRows2[0].transit_3h : durationHours === 6 ? propRows2[0].transit_6h : durationHours === 12 ? propRows2[0].transit_12h : durationHours === 24 ? propRows2[0].transit_24h : null;
        hourlyRate = rateVal ? rateVal / durationHours : null;
        depositAmount = propRows2[0].deposit !== null && propRows2[0].deposit !== undefined ? propRows2[0].deposit : 50000;
      } else {
        const [propRows3] = await pool.query('SELECT id, price, promo_price, transit_3h, transit_6h, transit_12h, transit_24h, deposit FROM properties LIMIT 1');
        if (propRows3.length > 0) {
          propertyId = propRows3[0].id;
          rentPrice = propRows3[0].promo_price || propRows3[0].price;
          const rateVal = durationHours === 3 ? propRows3[0].transit_3h : durationHours === 6 ? propRows3[0].transit_6h : durationHours === 12 ? propRows3[0].transit_12h : durationHours === 24 ? propRows3[0].transit_24h : null;
          hourlyRate = rateVal ? rateVal / durationHours : null;
          depositAmount = propRows3[0].deposit !== null && propRows3[0].deposit !== undefined ? propRows3[0].deposit : 50000;
        } else {
          return res.status(404).json({ error: 'No properties available to book.' });
        }
      }
    }

    let tenantId = bodyTenantId || null;
    if (!tenantId) {
      // Check if a tenant with this email OR phone already exists
      const [existingTenant] = await pool.query(
        'SELECT id FROM tenants WHERE email = ? OR phone = ? LIMIT 1',
        [userEmail, phone]
      );
      if (existingTenant.length > 0) {
        tenantId = existingTenant[0].id;
      } else {
        // Try to create a new tenant
        try {
          const hashedPassword = bcrypt.hashSync(phone, 10);
          const [insertTenant] = await pool.query(
            `INSERT INTO tenants (name, email, phone, status, password, id_card_number, id_card_photo, address, emergency_contact, emergency_phone) 
             VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`,
            [userName, userEmail, phone, hashedPassword, idCardNumber || null, idCardPhoto || null, address || null, emergencyContact || null, emergencyPhone || null]
          );
          tenantId = insertTenant.insertId;
        } catch (err) {
          if (err.code === 'ER_DUP_ENTRY') {
            const [existingTenantFallback] = await pool.query(
              'SELECT id FROM tenants WHERE email = ? OR phone = ? LIMIT 1',
              [userEmail, phone]
            );
            if (existingTenantFallback.length > 0) {
              tenantId = existingTenantFallback[0].id;
            } else {
              throw err;
            }
          } else {
            throw err;
          }
        }
      }
    } else {
      // Verify tenantId exists
      const [tenantCheck] = await pool.query('SELECT id FROM tenants WHERE id = ? LIMIT 1', [tenantId]);
      if (tenantCheck.length === 0) {
        return res.status(400).json({ error: 'Sesi penyewa tidak valid.' });
      }
    }

    const referenceNumber = `REF${Date.now()}${Math.floor(Math.random() * 1000)}`;
    let insertQuery = '';
    let insertParams = [];

    if (bookingType === 'transit') {
      const startDateTime = `${transitDate} ${transitStartTime}:00`;
      let endDateTime = null;
      let checkoutDate = transitDate;

      if (duration) {
        const durationHours = parseFloat(duration);
        const [yr, mo, dy] = transitDate.split('-').map(Number);
        const [hr, mn] = transitStartTime.split(':').map(Number);
        const startDateObj = new Date(yr, mo - 1, dy, hr, mn, 0);
        if (!isNaN(startDateObj.getTime())) {
          const endDateObj = new Date(startDateObj.getTime() + durationHours * 60 * 60 * 1000);
          const year = endDateObj.getFullYear();
          const month = String(endDateObj.getMonth() + 1).padStart(2, '0');
          const day = String(endDateObj.getDate()).padStart(2, '0');
          const hours = String(endDateObj.getHours()).padStart(2, '0');
          const minutes = String(endDateObj.getMinutes()).padStart(2, '0');
          
          endDateTime = `${year}-${month}-${day} ${hours}:${minutes}:00`;
          checkoutDate = `${year}-${month}-${day}`;
        } else {
          endDateTime = `${transitDate} ${transitEndTime || transitStartTime}:00`;
        }
      } else if (transitEndTime) {
        endDateTime = `${transitDate} ${transitEndTime}:00`;
      } else {
        endDateTime = `${transitDate} ${transitStartTime}:00`;
      }

      insertQuery = `
        INSERT INTO bookings (
          property_id, tenant_id, booking_date, checkin_date, checkout_date,
          duration_months, transit_start_time, transit_end_time,
          monthly_rent, hourly_rate, deposit_amount, status,
          reference_number, booking_type
        ) VALUES (?, ?, CURDATE(), ?, ?, 0, ?, ?, ?, ?, 0, 'pending', ?, 'transit')
      `;
      insertParams = [
        propertyId,
        tenantId,
        transitDate,
        checkoutDate,
        startDateTime,
        endDateTime,
        rentPrice,
        hourlyRate,
        referenceNumber
      ];
    } else {
      let notes = bodyNotes || null;
      if (surveyDate) {
        notes = `Survei: ${surveyDate} pukul ${surveyTime || '10:00'}`;
      }
      insertQuery = `
        INSERT INTO bookings (
          property_id, tenant_id, booking_date, checkin_date,
          monthly_rent, deposit_amount, status, reference_number, booking_type, notes
        ) VALUES (?, ?, CURDATE(), ?, ?, ?, 'pending', ?, 'monthly', ?)
      `;
      insertParams = [
        propertyId,
        tenantId,
        moveInDate || new Date().toISOString().split('T')[0],
        rentPrice,
        depositAmount,
        referenceNumber,
        notes
      ];
    }

    const [result] = await pool.query(insertQuery, insertParams);

    // Calculate Midtrans Payment Amount
    let paymentAmount = 0;
    if (bookingType === 'transit') {
      const durationHours = duration ? parseFloat(duration) : 3;
      if (propRows.length > 0) {
        const rateVal = durationHours === 3 ? propRows[0].transit_3h 
                      : durationHours === 6 ? propRows[0].transit_6h 
                      : durationHours === 12 ? propRows[0].transit_12h 
                      : durationHours === 24 ? propRows[0].transit_24h 
                      : null;
        paymentAmount = rateVal || Math.ceil(durationHours * (hourlyRate || 0));
      }
      if (!paymentAmount || paymentAmount <= 0) {
        paymentAmount = rentPrice;
      }
    } else {
      paymentAmount = depositAmount || 50000;
    }

    let snapToken = null;
    let snapRedirectUrl = null;

    if (process.env.MIDTRANS_SERVER_KEY && process.env.MIDTRANS_SERVER_KEY !== 'SB-Mid-server-placeholder') {
      try {
        const parameter = {
          transaction_details: {
            order_id: referenceNumber,
            gross_amount: paymentAmount
          },
          customer_details: {
            first_name: userName,
            email: userEmail,
            phone: phone
          },
          item_details: [
            {
              id: `${bookingType}_booking_${propertyId}`,
              price: paymentAmount,
              quantity: 1,
              name: `${bookingType === 'transit' ? 'Transit' : 'Deposit'} Booking - ${propertyName.substring(0, 30)}`
            }
          ]
        };

        const transaction = await snap.createTransaction(parameter);
        snapToken = transaction.token;
        snapRedirectUrl = transaction.redirect_url;

        // Save snap token to bookings table
        await pool.query('UPDATE bookings SET snap_token = ? WHERE id = ?', [snapToken, result.insertId]);
      } catch (snapError) {
        console.error('Error generating Midtrans Snap token:', snapError);
      }
    }

    res.status(201).json({
      id: result.insertId,
      propertyName,
      userName,
      userEmail,
      phone,
      moveInDate: bookingType === 'transit' ? transitDate : moveInDate,
      status: 'pending',
      bookingType,
      referenceNumber,
      snapToken,
      snapRedirectUrl
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to submit booking.' });
  }
});

// POST Midtrans Notification Webhook
app.post('/api/midtrans-webhook', async (req, res) => {
  try {
    const notification = req.body;
    const { order_id, transaction_status, status_code, gross_amount, signature_key } = notification;

    // Verify signature key
    const serverKey = process.env.MIDTRANS_SERVER_KEY || '';
    const payload = order_id + status_code + gross_amount + serverKey;
    const calculatedSignature = crypto.createHash('sha512').update(payload).digest('hex');

    if (calculatedSignature !== signature_key) {
      console.warn(`[Midtrans Webhook] Invalid signature key for Order ${order_id}`);
      return res.status(403).json({ error: 'Invalid signature key' });
    }

    console.log(`[Midtrans Webhook] Received status ${transaction_status} for order ${order_id}`);

    let dbStatus = 'pending';
    let isSuccess = false;

    if (transaction_status === 'capture' || transaction_status === 'settlement') {
      dbStatus = 'confirmed'; // paid and approved
      isSuccess = true;
    } else if (transaction_status === 'pending') {
      dbStatus = 'pending';
    } else if (['deny', 'expire', 'cancel'].includes(transaction_status)) {
      dbStatus = 'cancelled';
    }

    // Find the booking corresponding to this reference number
    const [bookings] = await pool.query(
      `SELECT b.*, p.name AS property_name, p.branch_id AS prop_branch_id, t.name AS tenant_name
       FROM bookings b
       LEFT JOIN properties p ON b.property_id = p.id
       LEFT JOIN tenants t ON b.tenant_id = t.id
       WHERE b.reference_number = ? LIMIT 1`,
      [order_id]
    );

    if (bookings.length > 0) {
      const booking = bookings[0];

      // Update booking status and payment method
      await pool.query('UPDATE bookings SET status = ?, payment_method = ? WHERE id = ?', [dbStatus, notification.payment_type || null, booking.id]);

      // If payment is settled and booking wasn't already confirmed, record a transaction
      if (isSuccess && booking.status !== 'confirmed' && booking.status !== 'deposit_terbayar') {
        const branchId = booking.prop_branch_id || null;
        const amount = parseFloat(gross_amount);
        const description = `Midtrans Payment - Booking #${booking.id} - ${booking.property_name || 'Space'} (Tenant: ${booking.tenant_name || 'Guest'}, Ref: ${order_id})`;
        
        await pool.query(
          `INSERT INTO transactions (branch_id, transaction_type, category, amount, transaction_date, description, recorded_by) 
           VALUES (?, 'income', 'booking', ?, CURDATE(), ?, 1)`,
          [branchId, amount, description]
        );
      }
    } else {
      console.warn(`[Midtrans Webhook] Booking not found for Order ID: ${order_id}`);
    }

    res.json({ success: true });
  } catch (error) {
    console.error('[Midtrans Webhook Error]:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// PUT (update status) booking
app.put('/api/bookings/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, adminId, idCardNumber, idCardPhoto, address, emergencyContact, emergencyPhone } = req.body;

    let dbStatus = status;
    if (status === 'approved') {
      dbStatus = 'confirmed';
    } else if (status === 'rejected') {
      dbStatus = 'cancelled';
    }

    if (status === 'approved') {
      const [bookingRows] = await pool.query(
        `SELECT b.*, p.name AS property_name, p.branch_id AS prop_branch_id,
                p.transit_3h, p.transit_6h, p.transit_12h, p.transit_24h,
                t.name AS tenant_name
         FROM bookings b
         LEFT JOIN properties p ON b.property_id = p.id
         LEFT JOIN tenants t ON b.tenant_id = t.id
         WHERE b.id = ? LIMIT 1`,
        [id]
      );

      if (bookingRows.length === 0) {
        return res.status(404).json({ error: 'Booking not found.' });
      }

      const booking = bookingRows[0];
      const tenantId = booking.tenant_id;

      if (!idCardNumber || !idCardPhoto || !address || !emergencyContact || !emergencyPhone) {
        return res.status(400).json({ error: 'Informasi identitas (KTP/Passport) dan kontak darurat wajib diisi untuk persetujuan.' });
      }

      if (tenantId) {
        await pool.query(
          `UPDATE tenants 
           SET id_card_number = ?, id_card_photo = ?, address = ?, emergency_contact = ?, emergency_phone = ? 
           WHERE id = ?`,
          [idCardNumber, idCardPhoto, address, emergencyContact, emergencyPhone, tenantId]
        );
      }

      if (booking.status !== 'confirmed') {
        if (booking.booking_type === 'transit') {
          let amount = 0;
          const start = new Date(booking.transit_start_time);
          const end = new Date(booking.transit_end_time);
          const hours = (end.getTime() - start.getTime()) / (1000 * 60 * 60);
          const roundedHours = Math.round(hours);

          if (roundedHours === 3 && booking.transit_3h) {
            amount = booking.transit_3h;
          } else if (roundedHours === 6 && booking.transit_6h) {
            amount = booking.transit_6h;
          } else if (roundedHours === 12 && booking.transit_12h) {
            amount = booking.transit_12h;
          } else if (roundedHours === 24 && booking.transit_24h) {
            amount = booking.transit_24h;
          } else {
            const rate = booking.hourly_rate || 0;
            amount = Math.ceil(Math.max(1, hours) * rate);
          }

          if (isNaN(amount) || amount <= 0) {
            amount = booking.transit_3h || (booking.hourly_rate || 100000) * 3;
          }

          const branchId = booking.prop_branch_id || null;
          const recordedBy = adminId || booking.created_by || 1;
          const description = `Approved Booking #${booking.id} - ${booking.property_name || 'Space'} (Tenant: ${booking.tenant_name || 'Guest'}, Ref: ${booking.reference_number || 'N/A'})`;

          await pool.query(
            `INSERT INTO transactions (branch_id, transaction_type, category, amount, transaction_date, description, recorded_by) 
             VALUES (?, 'income', 'booking', ?, CURDATE(), ?, ?)`,
            [branchId, amount, description, recordedBy]
          );
        }
      }
    }

    await pool.query('UPDATE bookings SET status = ?, approved_by = ? WHERE id = ?', [dbStatus, adminId || null, id]);
    res.json({ id, status });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update booking status.' });
  }
});

// DELETE a booking
app.delete('/api/bookings/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query('DELETE FROM bookings WHERE id = ?', [id]);
    res.json({ message: 'Booking deleted successfully.', id });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete booking.' });
  }
});

// Forwarding proxy to Highlanderstay / OpenKos Auth API
const getAuthTargetUrl = (subPath) => {
  const customUrl = process.env.OPENKOS_AUTH_URL || 'http://localhost:8000/api/v1/auth';
  return `${customUrl.replace(/\/$/, '')}/${subPath}`;
};

app.use('/api/v1/auth', async (req, res) => {
  const targetSubPath = req.url.replace(/^\//, '');
  const targetUrl = getAuthTargetUrl(targetSubPath);
  
  try {
    const headers = {
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    };
    if (req.headers.authorization) {
      headers['Authorization'] = req.headers.authorization;
    }
    const fetchOptions = {
      method: req.method,
      headers
    };
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.body && Object.keys(req.body).length > 0) {
      fetchOptions.body = JSON.stringify(req.body);
    }
    
    let apiRes;
    try {
      apiRes = await fetch(targetUrl, fetchOptions);
    } catch (primaryErr) {
      // Fallback to local OpenKos if remote has network issue
      const fallbackUrl = `http://localhost:8000/api/v1/auth/${targetSubPath}`;
      apiRes = await fetch(fallbackUrl, fetchOptions);
    }

    const data = await apiRes.text();
    res.status(apiRes.status);
    try {
      res.json(JSON.parse(data));
    } catch {
      res.send(data);
    }
  } catch (err) {
    console.error('[Auth Proxy Error]', err);
    res.status(502).json({ error: 'Auth API service unreachable: ' + err.message });
  }
});

// Forwarding proxy to Highlanderstay / OpenKos Tenant Portal Data API
const getTenantTargetUrl = (subPath) => {
  const customUrl = process.env.OPENKOS_TENANT_URL || 'http://localhost:8000/api/v1/tenant';
  return `${customUrl.replace(/\/$/, '')}/${subPath}`;
};

app.use('/api/v1/tenant', async (req, res) => {
  const targetSubPath = req.url.replace(/^\//, '');
  const targetUrl = getTenantTargetUrl(targetSubPath);

  try {
    const headers = {
      'Accept': 'application/json',
    };
    if (req.headers.authorization) {
      headers['Authorization'] = req.headers.authorization;
    }
    if (req.headers['content-type'] && !req.headers['content-type'].includes('multipart/form-data')) {
      headers['Content-Type'] = req.headers['content-type'];
    }

    const fetchOptions = {
      method: req.method,
      headers
    };

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      if (req.headers['content-type']?.includes('application/json') && req.body && Object.keys(req.body).length > 0) {
        fetchOptions.body = JSON.stringify(req.body);
      }
    }

    let apiRes;
    try {
      apiRes = await fetch(targetUrl, fetchOptions);
    } catch (primaryErr) {
      const fallbackUrl = `http://localhost:8000/api/v1/tenant/${targetSubPath}`;
      apiRes = await fetch(fallbackUrl, fetchOptions);
    }

    const data = await apiRes.text();
    res.status(apiRes.status);
    try {
      res.json(JSON.parse(data));
    } catch {
      res.send(data);
    }
  } catch (err) {
    console.error('[Tenant Proxy Error]', err);
    res.status(502).json({ error: 'Tenant API service unreachable: ' + err.message });
  }
});

// Proxy route for Orders / Bookings API (OpenKos)
const ORDERS_UPSTREAM_URL = process.env.OPENKOS_ORDERS_URL || 'http://localhost:8000/api/v1/orders';

app.use(['/api/v1/orders', '/api/v1/bookings'], async (req, res) => {
  const targetSubPath = req.url.replace(/^\//, '');
  const targetUrl = targetSubPath ? `${ORDERS_UPSTREAM_URL.replace(/\/$/, '')}/${targetSubPath}` : ORDERS_UPSTREAM_URL;

  try {
    const headers = {
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    };
    if (req.headers.authorization) {
      headers['Authorization'] = req.headers.authorization;
    }

    const fetchOptions = {
      method: req.method,
      headers
    };

    if (req.method !== 'GET' && req.method !== 'HEAD' && req.body && Object.keys(req.body).length > 0) {
      fetchOptions.body = JSON.stringify(req.body);
    }

    let apiRes;
    console.log(`\n--------------------------------------------------`);
    console.log(`[Orders Proxy Request] ${req.method} ${targetUrl}`);
    if (fetchOptions.body) {
      console.log(`[Orders Proxy Body] ${fetchOptions.body}`);
    }

    try {
      apiRes = await fetch(targetUrl, fetchOptions);
      if (apiRes.status === 404) {
        throw new Error('Remote endpoint returned 404');
      }
    } catch (primaryErr) {
      // Fallback to local OpenKos instance on port 8000
      const fallbackUrl = targetSubPath 
        ? `http://localhost:8000/api/v1/orders/${targetSubPath}`
        : `http://localhost:8000/api/v1/orders`;
      apiRes = await fetch(fallbackUrl, fetchOptions);
    }

    const data = await apiRes.text();
    console.log(`[Orders Proxy Response Status] ${apiRes.status}`);
    console.log(`[Orders Proxy Response Body]`, data);
    console.log(`--------------------------------------------------\n`);
    res.status(apiRes.status);
    try {
      res.json(JSON.parse(data));
    } catch {
      res.send(data);
    }
  } catch (err) {
    console.error('[Orders Proxy Error]', err);
    res.status(502).json({ message: 'Layanan pemesanan OpenKos tidak dapat dihubungi: ' + err.message });
  }
});

// Proxy route for Cart API (OpenKos Cart-First Booking)
const CART_UPSTREAM_URL = process.env.OPENKOS_CART_URL || 'http://localhost:8000/api/v1/cart';

app.use('/api/v1/cart', async (req, res) => {
  const targetSubPath = req.url.replace(/^\//, '');
  const baseUrl = CART_UPSTREAM_URL.replace(/\/$/, '');
  const targetUrl = targetSubPath 
    ? (targetSubPath.startsWith('?') ? `${baseUrl}${targetSubPath}` : `${baseUrl}/${targetSubPath}`)
    : baseUrl;

  const isCheckoutRoute = targetSubPath.includes('checkout');
  // Upstream only supports POST for checkout; automatically upgrade GET to POST if requested
  const effectiveMethod = (isCheckoutRoute && req.method === 'GET') ? 'POST' : req.method;

  try {
    const headers = {
      'Accept': 'application/json'
    };
    if (req.headers['x-cart-token']) {
      headers['X-Cart-Token'] = req.headers['x-cart-token'];
    }
    if (req.headers.authorization) {
      headers['Authorization'] = req.headers.authorization;
    }
    if (req.headers['content-type'] && !req.headers['content-type'].includes('multipart/form-data')) {
      headers['Content-Type'] = req.headers['content-type'];
    } else if (effectiveMethod === 'POST') {
      headers['Content-Type'] = 'application/json';
    }

    const fetchOptions = {
      method: effectiveMethod,
      headers
    };

    if (effectiveMethod !== 'GET' && effectiveMethod !== 'HEAD' && effectiveMethod !== 'DELETE') {
      if (req.body && Object.keys(req.body).length > 0) {
        fetchOptions.body = JSON.stringify(req.body);
      } else {
        fetchOptions.body = JSON.stringify({});
      }
      headers['Content-Type'] = 'application/json';
    } else if (effectiveMethod === 'DELETE' && req.body && Object.keys(req.body).length > 0) {
      fetchOptions.body = JSON.stringify(req.body);
      headers['Content-Type'] = 'application/json';
    }

    let apiRes;
    console.log(`\n--------------------------------------------------`);
    console.log(`[Cart Proxy Request] ${effectiveMethod} ${targetUrl}`);
    console.log(`[Cart Proxy Token] ${req.headers['x-cart-token'] || 'none'}`);
    if (fetchOptions.body) {
      console.log(`[Cart Proxy Body] ${fetchOptions.body}`);
    }

    try {
      apiRes = await fetch(targetUrl, fetchOptions);
      if (apiRes.status === 404) {
        throw new Error('Remote endpoint returned 404');
      }
    } catch (primaryErr) {
      const fallbackUrl = targetSubPath 
        ? `http://localhost:8000/api/v1/cart/${targetSubPath}`
        : `http://localhost:8000/api/v1/cart`;
      console.warn(`[Cart Proxy] Primary (${targetUrl}) failed: ${primaryErr.message}. Attempting fallback: ${fallbackUrl}`);
      apiRes = await fetch(fallbackUrl, fetchOptions);
    }

    const data = await apiRes.text();
    console.log(`[Cart Proxy Response Status] ${apiRes.status}`);
    console.log(`[Cart Proxy Response Body]`, data);
    console.log(`--------------------------------------------------\n`);

    let parsedData = null;
    try {
      parsedData = JSON.parse(data);
    } catch {}

    // If browser directly navigated via GET and we received a checkout_url, redirect user to payment page
    if (req.method === 'GET' && req.headers.accept?.includes('text/html') && parsedData?.checkout_url) {
      return res.redirect(parsedData.checkout_url);
    }

    // Intercept upstream 502 crashes or Nginx GET fallback errors
    if (apiRes.status === 502 || parsedData?.message?.includes('The GET method is not supported')) {
      return res.status(502).json({
        code: 'PAYMENT_GATEWAY_ERROR',
        message: 'Layanan pembayaran online (DOKU Checkout) di server sedang mengalami kendala teknis (HTTP 502). Pesanan kamar Anda telah berhasil dicatat. Silakan hubungi admin untuk konfirmasi pembayaran.',
        error: 'Upstream payment gateway 502'
      });
    }

    res.status(apiRes.status);
    if (parsedData !== null) {
      res.json(parsedData);
    } else {
      res.send(data);
    }
  } catch (err) {
    console.error('[Cart Proxy Error]', err);
    res.status(502).json({
      message: 'Layanan keranjang OpenKos tidak dapat dihubungi: ' + err.message,
      error: err.message
    });
  }
});

// Proxy route for Sandbox / Simulation API (OpenKos)
const SANDBOX_UPSTREAM_URL = process.env.OPENKOS_SANDBOX_URL || 'http://localhost:8000/api/v1/sandbox';

app.use('/api/v1/sandbox', async (req, res) => {
  const targetSubPath = req.url.replace(/^\//, '');
  const baseUrl = SANDBOX_UPSTREAM_URL.replace(/\/$/, '');
  const targetUrl = targetSubPath 
    ? (targetSubPath.startsWith('?') ? `${baseUrl}${targetSubPath}` : `${baseUrl}/${targetSubPath}`)
    : baseUrl;

  try {
    const headers = {
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    };
    const fetchOptions = {
      method: req.method,
      headers
    };
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.body && Object.keys(req.body).length > 0) {
      fetchOptions.body = JSON.stringify(req.body);
    }

    console.log(`\n--------------------------------------------------`);
    console.log(`[Sandbox Proxy Request] ${req.method} ${targetUrl}`);
    if (fetchOptions.body) console.log(`[Sandbox Proxy Body] ${fetchOptions.body}`);

    let apiRes;
    try {
      apiRes = await fetch(targetUrl, fetchOptions);
      if (apiRes.status === 404) {
        throw new Error('Remote endpoint returned 404');
      }
    } catch (primaryErr) {
      const fallbackUrl = targetSubPath 
        ? `http://localhost:8000/api/v1/sandbox/${targetSubPath}`
        : `http://localhost:8000/api/v1/sandbox`;
      console.warn(`[Sandbox Proxy] Primary (${targetUrl}) failed: ${primaryErr.message}. Attempting fallback: ${fallbackUrl}`);
      apiRes = await fetch(fallbackUrl, fetchOptions);
    }

    const data = await apiRes.text();
    console.log(`[Sandbox Proxy Response Status] ${apiRes.status}`);
    console.log(`[Sandbox Proxy Response Body]`, data);
    console.log(`--------------------------------------------------\n`);

    res.status(apiRes.status);
    try {
      res.json(JSON.parse(data));
    } catch {
      res.send(data);
    }
  } catch (err) {
    console.error('[Sandbox Proxy Error]', err);
    res.status(502).json({ message: 'Layanan sandbox OpenKos tidak dapat dihubungi: ' + err.message });
  }
});

// 3. Authentication Routes

// POST Admin Login
app.post('/api/login/admin', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const [rows] = await pool.query('SELECT * FROM admins WHERE username = ? LIMIT 1', [username]);
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const admin = rows[0];
    if (admin.is_active === 0) {
      return res.status(403).json({ error: 'This admin account is suspended.' });
    }

    // Convert $2y$ to $2a$ if needed for compatibility
    const safeHash = admin.password.startsWith('$2y$') 
      ? admin.password.replace(/^\$2y\$/, '$2a$') 
      : admin.password;

    const isMatch = bcrypt.compareSync(password, safeHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    res.json({
      role: admin.role || 'admin',
      id: admin.id,
      username: admin.username,
      name: admin.name || 'Administrator',
      email: admin.email,
      branchId: admin.branch_id
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Authentication failed.' });
  }
});

// POST Tenant Login
app.post('/api/login/tenant', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const [rows] = await pool.query('SELECT * FROM tenants WHERE email = ? LIMIT 1', [email]);
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const tenant = rows[0];
    if (tenant.status === 'inactive') {
      return res.status(403).json({ error: 'This tenant account is inactive.' });
    }

    if (!tenant.password) {
      return res.status(401).json({ error: 'No password set for this account. Please submit a booking first.' });
    }

    // Convert $2y$ to $2a$ if needed
    const safeHash = tenant.password.startsWith('$2y$') 
      ? tenant.password.replace(/^\$2y\$/, '$2a$') 
      : tenant.password;

    const isMatch = bcrypt.compareSync(password, safeHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    res.json({
      role: 'tenant',
      id: tenant.id,
      name: tenant.name,
      email: tenant.email,
      phone: tenant.phone
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Authentication failed.' });
  }
});

// GET Tenant Details
app.get('/api/tenants/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const [rows] = await pool.query('SELECT id, name, email, phone, id_card_number, id_card_photo, address, emergency_contact, emergency_phone, status, created_at FROM tenants WHERE id = ? LIMIT 1', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Tenant not found.' });
    }
    res.json(rows[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch tenant details.' });
  }
});

// GET all tenants (with optional role-based filtering for cashiers)
app.get('/api/tenants', async (req, res) => {
  try {
    const { adminId, role } = req.query;
    let query = `
      SELECT t.*, a.name AS pic_admin_name 
      FROM tenants t 
      LEFT JOIN admins a ON t.pic_admin_id = a.id
    `;
    const params = [];

    if (role === 'cashier' && adminId) {
      query += ` WHERE t.pic_admin_id = ? `;
      params.push(adminId);
    }
    query += ` ORDER BY t.id DESC`;

    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch tenants.' });
  }
});

// POST a new tenant manually (assign to creator admin, set phone as default password)
app.post('/api/tenants', async (req, res) => {
  try {
    const { 
      name, 
      email, 
      phone, 
      id_card_number, 
      id_card_photo, 
      address, 
      emergency_contact, 
      emergency_phone, 
      status, 
      pic_admin_id 
    } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ error: 'Name and phone number are required.' });
    }

    const defaultPassword = phone;
    const hashedPassword = bcrypt.hashSync(defaultPassword, 10);

    const [result] = await pool.query(
      `INSERT INTO tenants (
        name, email, phone, id_card_number, id_card_photo, address, 
        emergency_contact, emergency_phone, status, pic_admin_id, password
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        name,
        email || null,
        phone,
        id_card_number || null,
        id_card_photo || null,
        address || null,
        emergency_contact || null,
        emergency_phone || null,
        status || 'active',
        pic_admin_id || null,
        hashedPassword
      ]
    );

    res.status(201).json({
      id: result.insertId,
      name,
      email,
      phone,
      id_card_number,
      id_card_photo,
      address,
      emergency_contact,
      emergency_phone,
      status: status || 'active',
      pic_admin_id
    });
  } catch (error) {
    console.error(error);
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'A tenant with this email or phone number already exists.' });
    }
    res.status(500).json({ error: 'Failed to create tenant.' });
  }
});

// PUT (update) an existing tenant
app.put('/api/tenants/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { 
      name, 
      email, 
      phone, 
      id_card_number, 
      id_card_photo, 
      address, 
      emergency_contact, 
      emergency_phone, 
      status, 
      pic_admin_id 
    } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ error: 'Name and phone number are required.' });
    }

    await pool.query(
      `UPDATE tenants 
       SET name = ?, email = ?, phone = ?, id_card_number = ?, id_card_photo = ?, address = ?, 
           emergency_contact = ?, emergency_phone = ?, status = ?, pic_admin_id = ?
       WHERE id = ?`,
      [
        name,
        email || null,
        phone,
        id_card_number || null,
        id_card_photo || null,
        address || null,
        emergency_contact || null,
        emergency_phone || null,
        status || 'active',
        pic_admin_id || null,
        id
      ]
    );

    res.json({
      id: parseInt(id, 10),
      name,
      email,
      phone,
      id_card_number,
      id_card_photo,
      address,
      emergency_contact,
      emergency_phone,
      status,
      pic_admin_id
    });
  } catch (error) {
    console.error(error);
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'A tenant with this email or phone number already exists.' });
    }
    res.status(500).json({ error: 'Failed to update tenant.' });
  }
});

// GET all transactions (filtered by branch/recorded_by for cashier if applicable)
app.get('/api/transactions', async (req, res) => {
  try {
    const { adminId, role, branchId } = req.query;
    let query = `
      SELECT tr.*, a.name AS recorded_by_name 
      FROM transactions tr 
      LEFT JOIN admins a ON tr.recorded_by = a.id
    `;
    const params = [];

    if (role === 'cashier') {
      if (branchId && branchId !== 'null' && branchId !== 'undefined') {
        query += ` WHERE tr.branch_id = ? OR tr.recorded_by = ? `;
        params.push(branchId, adminId);
      } else if (adminId) {
        query += ` WHERE tr.recorded_by = ? `;
        params.push(adminId);
      }
    }
    query += ` ORDER BY tr.transaction_date DESC, tr.id DESC`;

    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch transactions.' });
  }
});

// POST a new manual transaction (billing log)
app.post('/api/transactions', async (req, res) => {
  try {
    const { 
      branch_id, 
      transaction_type, 
      category, 
      amount, 
      transaction_date, 
      description, 
      recorded_by 
    } = req.body;

    if (!transaction_type || !amount || !transaction_date || !recorded_by) {
      return res.status(400).json({ error: 'Transaction type, amount, date, and recorded_by are required.' });
    }

    const [result] = await pool.query(
      `INSERT INTO transactions (
        branch_id, transaction_type, category, amount, transaction_date, description, recorded_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        branch_id !== undefined ? branch_id : null,
        transaction_type,
        category || null,
        amount,
        transaction_date,
        description || null,
        recorded_by
      ]
    );

    res.status(201).json({
      id: result.insertId,
      branch_id,
      transaction_type,
      category,
      amount,
      transaction_date,
      description,
      recorded_by
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create transaction.' });
  }
});

// GET all articles
app.get('/api/articles', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM articles ORDER BY id DESC');
    res.json(rows);
  } catch (error) {
    console.error('Error fetching articles:', error);
    res.status(500).json({ error: 'Failed to fetch articles.' });
  }
});

// GET single article by ID
app.get('/api/articles/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const [rows] = await pool.query('SELECT * FROM articles WHERE id = ? LIMIT 1', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Article not found.' });
    }
    res.json(rows[0]);
  } catch (error) {
    console.error('Error fetching article details:', error);
    res.status(500).json({ error: 'Failed to fetch article.' });
  }
});

// POST a new article
app.post('/api/articles', async (req, res) => {
  try {
    const { title, content, image, read_time } = req.body;
    if (!title || !content) {
      return res.status(400).json({ error: 'Title and content are required.' });
    }
    const [result] = await pool.query(
      'INSERT INTO articles (title, content, image, read_time) VALUES (?, ?, ?, ?)',
      [title, content, image || '', read_time || '5 menit baca']
    );
    res.status(201).json({
      id: result.insertId,
      title,
      content,
      image: image || '',
      read_time: read_time || '5 menit baca',
      created_at: new Date()
    });
  } catch (error) {
    console.error('Error creating article:', error);
    res.status(500).json({ error: 'Failed to create article.' });
  }
});

// PUT (update) an article
app.put('/api/articles/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { title, content, image, read_time } = req.body;
    if (!title || !content) {
      return res.status(400).json({ error: 'Title and content are required.' });
    }
    await pool.query(
      'UPDATE articles SET title = ?, content = ?, image = ?, read_time = ? WHERE id = ?',
      [title, content, image || '', read_time || '5 menit baca', id]
    );
    res.json({
      id: parseInt(id, 10),
      title,
      content,
      image,
      read_time
    });
  } catch (error) {
    console.error('Error updating article:', error);
    res.status(500).json({ error: 'Failed to update article.' });
  }
});

// DELETE an article
app.delete('/api/articles/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query('DELETE FROM articles WHERE id = ?', [id]);
    res.json({ success: true, message: 'Article deleted successfully.', id: parseInt(id, 10) });
  } catch (error) {
    console.error('Error deleting article:', error);
    res.status(500).json({ error: 'Failed to delete article.' });
  }
});

// --- ADMINS (USER MANAGEMENT) API ROUTES ---

// GET all admins (excluding password hashes)
app.get('/api/admins', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, username, name, email, role, branch_id, is_active, created_at FROM admins ORDER BY id DESC');
    res.json(rows);
  } catch (error) {
    console.error('Error fetching admin users:', error);
    res.status(500).json({ error: 'Failed to fetch admin users.' });
  }
});

// POST create a new admin
app.post('/api/admins', async (req, res) => {
  try {
    const { username, password, name, email, role, branch_id, is_active } = req.body;
    if (!username || !password || !name) {
      return res.status(400).json({ error: 'Username, password, and name are required.' });
    }

    const hashedPassword = bcrypt.hashSync(password, 10);
    const [result] = await pool.query(
      `INSERT INTO admins (username, password, name, email, role, branch_id, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        username,
        hashedPassword,
        name,
        email || null,
        role || 'admin',
        branch_id !== undefined && branch_id !== '' && branch_id !== null ? parseInt(branch_id, 10) : null,
        is_active !== undefined ? (is_active ? 1 : 0) : 1
      ]
    );

    res.status(201).json({
      id: result.insertId,
      username,
      name,
      email,
      role: role || 'admin',
      branch_id: branch_id || null,
      is_active: is_active !== undefined ? (is_active ? 1 : 0) : 1,
      created_at: new Date()
    });
  } catch (error) {
    console.error('Error creating admin user:', error);
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'Username already exists.' });
    }
    res.status(500).json({ error: 'Failed to create admin user.' });
  }
});

// PUT update an admin user
app.put('/api/admins/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { username, password, name, email, role, branch_id, is_active } = req.body;
    if (!username || !name) {
      return res.status(400).json({ error: 'Username and name are required.' });
    }

    let updateQuery = `
      UPDATE admins 
      SET username = ?, name = ?, email = ?, role = ?, branch_id = ?, is_active = ?
    `;
    const params = [
      username,
      name,
      email || null,
      role || 'admin',
      branch_id !== undefined && branch_id !== '' && branch_id !== null ? parseInt(branch_id, 10) : null,
      is_active !== undefined ? (is_active ? 1 : 0) : 1
    ];

    if (password) {
      const hashedPassword = bcrypt.hashSync(password, 10);
      updateQuery += `, password = ? `;
      params.push(hashedPassword);
    }

    updateQuery += ` WHERE id = ?`;
    params.push(id);

    await pool.query(updateQuery, params);

    res.json({
      id: parseInt(id, 10),
      username,
      name,
      email,
      role,
      branch_id,
      is_active
    });
  } catch (error) {
    console.error('Error updating admin user:', error);
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'Username already exists.' });
    }
    res.status(500).json({ error: 'Failed to update admin user.' });
  }
});

// DELETE an admin user
app.delete('/api/admins/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query('DELETE FROM admins WHERE id = ?', [id]);
    res.json({ success: true, message: 'Admin user deleted successfully.', id: parseInt(id, 10) });
  } catch (error) {
    console.error('Error deleting admin user:', error);
    res.status(500).json({ error: 'Failed to delete admin user.' });
  }
});

// In-memory cache for ultra-fast response with high concurrent users
let memorySettingsCache = null;
let memorySettingsCacheTime = 0;
const SETTINGS_CACHE_TTL = 60 * 1000; // 60 seconds TTL

async function getCachedSettings() {
  const now = Date.now();
  if (memorySettingsCache && (now - memorySettingsCacheTime < SETTINGS_CACHE_TTL)) {
    return memorySettingsCache;
  }
  const [rows] = await pool.query('SELECT `setting_key`, `setting_value` FROM settings');
  const settings = {};
  rows.forEach(row => {
    let val = row.setting_value;
    try {
      val = JSON.parse(row.setting_value);
    } catch (e) {
      // Fallback to raw string if it is not valid JSON
    }
    settings[row.setting_key] = val;
  });
  memorySettingsCache = settings;
  memorySettingsCacheTime = now;
  return settings;
}

function invalidateSettingsCache() {
  memorySettingsCache = null;
  memorySettingsCacheTime = 0;
}

// GET Mobile App Version Requirement (Force Update Check)
app.get('/api/app-version', async (req, res) => {
  try {
    let settings = {};
    try {
      settings = await getCachedSettings();
    } catch {
      settings = {};
    }

    const minVersionCode = Number(
      settings.android_min_version_code ||
      process.env.ANDROID_MIN_VERSION_CODE ||
      10
    );
    const latestVersionName = String(
      settings.android_latest_version_name ||
      process.env.ANDROID_LATEST_VERSION_NAME ||
      '1.0.9'
    );
    const updateMessage = String(
      settings.android_update_message ||
      process.env.ANDROID_UPDATE_MESSAGE ||
      'Versi terbaru HighlanderStay telah tersedia dengan peningkatan tampilan, keamanan, dan performa. Silakan perbarui aplikasi untuk melanjutkan.'
    );
    const playStoreUrl = String(
      settings.android_playstore_url ||
      process.env.ANDROID_PLAYSTORE_URL ||
      'https://play.google.com/store/apps/details?id=com.highlanderstay.app'
    );

    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json({
      platform: 'android',
      min_version_code: Number.isFinite(minVersionCode) ? minVersionCode : 10,
      latest_version_name: latestVersionName,
      force_update: true,
      message: updateMessage,
      play_store_url: playStoreUrl
    });
  } catch (error) {
    console.error('Error fetching app version:', error);
    res.status(500).json({ error: 'Failed to fetch app version.' });
  }
});

// GET Website Settings
app.get('/api/settings', async (req, res) => {
  try {
    const settings = await getCachedSettings();
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json(settings);
  } catch (error) {
    console.error('Error fetching settings:', error);
    res.status(500).json({ error: 'Failed to fetch settings.' });
  }
});

// GET Specific Banners list & configuration
app.get('/api/banners', async (req, res) => {
  try {
    const settings = await getCachedSettings();
    const bannerConfig = {
      banners: Array.isArray(settings.banners) ? settings.banners : [],
      banner_image: settings.banner_image || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1920&q=80',
      banner_eyebrow: settings.banner_eyebrow || 'Promo Spesial',
      banner_title: settings.banner_title || 'Diskon Early Bird 20%',
      banner_description: settings.banner_description || 'Pesan ruang impian Anda bulan ini dan nikmati potongan harga eksklusif untuk 3 bulan pertama.',
      banner_cta: settings.banner_cta || 'Klaim Promo',
      banner_autoplay_interval: settings.banner_autoplay_interval || 5000,
      banner_enabled: settings.banner_enabled !== undefined ? settings.banner_enabled : true
    };
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json(bannerConfig);
  } catch (error) {
    console.error('Error fetching banners:', error);
    res.status(500).json({ error: 'Failed to fetch banners.' });
  }
});

// PUT (update) Banners configuration
app.put('/api/banners', async (req, res) => {
  try {
    const { banners, banner_image, banner_eyebrow, banner_title, banner_description, banner_cta, banner_autoplay_interval, banner_enabled } = req.body;
    const toUpdate = {};
    if (banners !== undefined) toUpdate.banners = banners;
    if (banner_image !== undefined) toUpdate.banner_image = banner_image;
    if (banner_eyebrow !== undefined) toUpdate.banner_eyebrow = banner_eyebrow;
    if (banner_title !== undefined) toUpdate.banner_title = banner_title;
    if (banner_description !== undefined) toUpdate.banner_description = banner_description;
    if (banner_cta !== undefined) toUpdate.banner_cta = banner_cta;
    if (banner_autoplay_interval !== undefined) toUpdate.banner_autoplay_interval = banner_autoplay_interval;
    if (banner_enabled !== undefined) toUpdate.banner_enabled = banner_enabled;

    const promises = Object.entries(toUpdate).map(([key, val]) => {
      const valStr = JSON.stringify(val);
      return pool.query(
        'INSERT INTO settings (`setting_key`, `setting_value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `setting_value` = ?',
        [key, valStr, valStr]
      );
    });

    await Promise.all(promises);
    invalidateSettingsCache();
    res.json({ success: true, updated: toUpdate });
  } catch (error) {
    console.error('Error updating banners:', error);
    res.status(500).json({ error: 'Failed to update banners.' });
  }
});

// PUT (update) All Website Settings
app.put('/api/settings', async (req, res) => {
  try {
    const settings = req.body;
    if (!settings || typeof settings !== 'object') {
      return res.status(400).json({ error: 'Invalid settings object.' });
    }

    const promises = Object.entries(settings).map(([key, val]) => {
      const valStr = JSON.stringify(val);
      return pool.query(
        'INSERT INTO settings (`setting_key`, `setting_value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `setting_value` = ?',
        [key, valStr, valStr]
      );
    });

    await Promise.all(promises);
    invalidateSettingsCache();
    res.json({ success: true });
  } catch (error) {
    console.error('Error updating settings:', error);
    res.status(500).json({ error: 'Failed to update settings.' });
  }
});

// Dynamic sitemap: automatically follows property and article records.
app.get('/sitemap.xml', async (req, res) => {
  try {
    const siteUrl = 'https://highlanderstay.com';
    const [properties, articles] = await Promise.all([
      pool.query('SELECT id, name, image FROM properties ORDER BY id ASC').then(([rows]) => rows),
      pool.query('SELECT id, title, image, updated_at FROM articles ORDER BY id ASC').then(([rows]) => rows)
    ]);

    const staticEntries = [
      { loc: `${siteUrl}/`, priority: '1.0', changefreq: 'weekly' },
      { loc: `${siteUrl}/resort`, priority: '0.9', changefreq: 'weekly', image: `${siteUrl}/resort-assets/building-main.jpeg`, imageTitle: 'Highlander Resort Bogor' },
      { loc: `${siteUrl}/privacy-policy`, priority: '0.2', changefreq: 'yearly' }
    ];

    const propertyEntries = properties.map(property => ({
      loc: `${siteUrl}/property/${property.id}-${slugifyForUrl(property.name)}`,
      lastmod: toSitemapDate(property.updated_at),
      priority: '0.8',
      changefreq: 'weekly',
      image: property.image
        ? (String(property.image).startsWith('http') ? property.image : `${siteUrl}/${String(property.image).replace(/^\//, '')}`)
        : null,
      imageTitle: property.name
    }));

    const articleEntries = articles.map(article => ({
      loc: `${siteUrl}/panduan/${article.id}-${slugifyForUrl(article.title)}`,
      lastmod: toSitemapDate(article.updated_at),
      priority: '0.6',
      changefreq: 'monthly',
      image: article.image || null,
      imageTitle: article.title
    }));

    const today = new Date().toISOString().slice(0, 10);
    const urls = [...staticEntries, ...propertyEntries, ...articleEntries]
      .map(entry => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(entry.lastmod || today)}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>${entry.image ? `
    <image:image>
      <image:loc>${escapeXml(entry.image)}</image:loc>
      <image:title>${escapeXml(entry.imageTitle || '')}</image:title>
    </image:image>` : ''}
  </url>`)
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls}
</urlset>`;

    res.set('Content-Type', 'application/xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  } catch (error) {
    console.error('Error generating sitemap:', error);
    res.status(500).type('text').send('Failed to generate sitemap.');
  }
});

// Register FCM Device Push Token
app.post('/api/register-push-token', async (req, res) => {
  const { token, phone, email, platform } = req.body;
  if (!token) return res.status(400).json({ error: 'Token is required' });
  try {
    const conn = await pool.getConnection();
    await conn.query(`
      INSERT INTO device_push_tokens (token, phone, email, platform)
      VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE phone = COALESCE(VALUES(phone), phone), email = COALESCE(VALUES(email), email), platform = VALUES(platform), updated_at = NOW()
    `, [token, phone || null, email || null, platform || 'android']);
    conn.release();
    res.json({ success: true });
  } catch (err) {
    console.error('Error registering push token:', err);
    res.status(500).json({ error: err.message });
  }
});

// Chatwoot Webhook to send Push Notification when Admin replies
app.post('/api/chatwoot-webhook', async (req, res) => {
  try {
    const payload = req.body;
    console.log('[Chatwoot Webhook]', payload.event, 'type:', payload.message_type);

    // Only process outgoing messages sent by agents/admins/bots
    if (payload.event === 'message_created' && (payload.message_type === 'outgoing' || payload.message_type === 1)) {
      const channelType = payload.inbox?.channel_type || payload.conversation?.channel || '';
      
      // If message is from WhatsApp channel, WhatsApp already notifies user on their WA app directly
      if (channelType === 'Channel::Whatsapp') {
        console.log('[Chatwoot Webhook] Outgoing message is for WhatsApp inbox; skipping app push.');
        return res.status(200).send('OK');
      }

      const content = payload.content || 'Balasan pesan baru dari admin Highlanderstay';
      const senderName = payload.sender?.name || 'Admin Highlanderstay';

      if (firebaseApp) {
        // Fetch registered push tokens
        const conn = await pool.getConnection();
        const [tokenRows] = await conn.query('SELECT token FROM device_push_tokens ORDER BY updated_at DESC LIMIT 50');
        conn.release();

        if (tokenRows && tokenRows.length > 0) {
          const tokens = tokenRows.map(r => r.token).filter(Boolean);
          console.log(`[FCM] Sending push notification to ${tokens.length} devices...`);

          const message = {
            notification: {
              title: `💬 ${senderName}`,
              body: content,
            },
            data: {
              type: 'livechat',
              sender: senderName,
              content: content,
              click_action: 'OPEN_CHAT',
            },
            android: {
              priority: 'high',
              notification: {
                channelId: 'highlanderstay_livechat',
                sound: 'default',
                icon: 'ic_launcher',
                clickAction: 'OPEN_CHAT',
              },
            },
            tokens: tokens,
          };

          const response = await getMessaging(firebaseApp).sendEachForMulticast(message);
          console.log(`[FCM] Push sent: ${response.successCount} success, ${response.failureCount} failed`);

          // Clean up dead/unregistered tokens
          if (response.failureCount > 0) {
            const badTokens = [];
            response.responses.forEach((resp, idx) => {
              if (!resp.success) {
                const errCode = resp.error?.code;
                if (errCode === 'messaging/invalid-registration-token' || errCode === 'messaging/registration-token-not-registered') {
                  badTokens.push(tokens[idx]);
                }
              }
            });
            if (badTokens.length > 0) {
              const cleanConn = await pool.getConnection();
              await cleanConn.query('DELETE FROM device_push_tokens WHERE token IN (?)', [badTokens]);
              cleanConn.release();
              console.log(`[FCM] Cleaned up ${badTokens.length} stale tokens.`);
            }
          }
        }
      } else {
        console.warn('[FCM] Firebase not initialized; cannot send push notification');
      }
    }

    res.status(200).send('OK');
  } catch (err) {
    console.error('Chatwoot webhook handler error:', err);
    res.status(500).json({ error: err.message });
  }
});

// =========================================================================
// TRANSIT ROOMS & TRANSIT DASHBOARD API (3h / 6h / 12h / 24h)
// =========================================================================
const TRANSIT_TOKEN_SECRET = process.env.TRANSIT_ADMIN_SECRET || process.env.OPENKOS_API_SECRET || 'hs_transit_admin_secret_2026';

function createTransitAdminToken(admin) {
  const payloadObj = {
    id: admin.id,
    username: admin.username,
    name: admin.name || 'Administrator',
    role: admin.role || 'admin',
    branch_id: admin.branch_id ? Number(admin.branch_id) : null,
    branch_name: admin.branch_name || null,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', TRANSIT_TOKEN_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyTransitAdminToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payloadB64, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', TRANSIT_TOKEN_SECRET).update(payloadB64).digest('base64url');
  if (sig !== expectedSig) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function hydrateTransitAdmin(decoded) {
  if (!decoded || !decoded.id) return decoded;
  try {
    const [rows] = await pool.query(
      `SELECT a.id, a.username, a.name, a.email, a.role, a.branch_id, a.is_active, b.name AS branch_name
       FROM admins a
       LEFT JOIN transit_branches b ON b.id = a.branch_id
       WHERE a.id = ?
       LIMIT 1`,
      [decoded.id]
    );
    if (rows.length > 0) {
      const live = rows[0];
      return {
        ...decoded,
        username: live.username || decoded.username,
        name: live.name || decoded.name,
        email: live.email || decoded.email,
        role: live.role || decoded.role,
        branch_id: live.branch_id ? Number(live.branch_id) : null,
        branch_name: live.branch_name || null,
        is_active: live.is_active !== 0,
      };
    }
  } catch {
    // fallback to decoded token if DB lookup fails
  }
  return decoded;
}

async function requireTransitAdmin(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerToken = req.headers['x-transit-admin-token'] || bearerToken;
  const decoded = verifyTransitAdminToken(headerToken);
  if (!decoded) {
    return res.status(401).json({ error: 'Sesi admin tidak valid atau sudah kedaluwarsa. Silakan login kembali.' });
  }
  const hydrated = await hydrateTransitAdmin(decoded);
  if (hydrated && hydrated.is_active === false) {
    return res.status(403).json({ error: 'Akun admin ini sedang dinonaktifkan.' });
  }
  req.transitAdmin = hydrated;
  next();
}

function requireTransitManager(req, res, next) {
  const role = String(req.transitAdmin?.role || '').toLowerCase();
  if (role !== 'owner' && role !== 'admin') {
    return res.status(403).json({ error: 'Akses ditolak. Fitur ini khusus Owner / Admin (tidak tersedia untuk FO / Cashier).' });
  }
  next();
}

function timeToMinutes(t) {
  const parts = String(t || '00:00').split(':');
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  return h * 60 + m;
}

function matchesTimeWindow(timeStr, startStr, endStr) {
  const cur = timeToMinutes(timeStr);
  const start = timeToMinutes(startStr || '00:00');
  const end = timeToMinutes(endStr || '23:59');
  if (start <= end) {
    return cur >= start && cur <= end;
  }
  // Overnight window (e.g., 18:00 to 06:00)
  return cur >= start || cur <= end;
}

function resolveDynamicTransitPrice(room, durationHours, checkInDate, checkInTime, rules) {
  const baseMap = {
    3: Number(room.price_3h || 0),
    6: Number(room.price_6h || 0),
    12: Number(room.price_12h || 0),
    24: Number(room.price_24h || 0),
  };
  let finalPrice = baseMap[Number(durationHours)] || 0;
  let appliedRuleName = null;

  if (!Array.isArray(rules) || rules.length === 0) {
    return { price: finalPrice, appliedRuleName };
  }

  let dayOfWeek = new Date().getDay();
  if (checkInDate) {
    const dt = new Date(`${checkInDate}T12:00:00`);
    if (!isNaN(dt.getTime())) dayOfWeek = dt.getDay();
  }
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const timeVal = checkInTime || '12:00';
  const durField = `price_${Number(durationHours)}h`;

  const matched = rules
    .filter((r) => {
      if (!r.is_active) return false;
      const overrideVal = Number(r[durField] || 0);
      if (overrideVal <= 0) return false;
      if (r.room_id && Number(r.room_id) !== Number(room.id)) return false;
      if (r.branch_id && Number(r.branch_id) !== Number(room.branch_id)) return false;
      if (r.day_type === 'weekend' && !isWeekend) return false;
      if (r.day_type === 'weekday' && isWeekend) return false;
      if (!matchesTimeWindow(timeVal, r.start_time, r.end_time)) return false;
      return true;
    })
    .sort((a, b) => {
      const pDiff = Number(b.priority || 0) - Number(a.priority || 0);
      if (pDiff !== 0) return pDiff;
      const aSpec = (a.room_id ? 2 : 0) + (a.branch_id ? 1 : 0);
      const bSpec = (b.room_id ? 2 : 0) + (b.branch_id ? 1 : 0);
      return bSpec - aSpec;
    });

  if (matched.length > 0) {
    finalPrice = Number(matched[0][durField]);
    appliedRuleName = matched[0].name;
  }

  return { price: finalPrice, appliedRuleName };
}

function resolveEffectiveBranchId(req) {
  if (req.transitAdmin && req.transitAdmin.branch_id) {
    return Number(req.transitAdmin.branch_id);
  }
  const q = req.query?.branch_id ?? req.body?.branch_id;
  if (q !== undefined && q !== null && q !== '' && q !== 'all') {
    const n = Number(q);
    if (!isNaN(n) && n > 0) return n;
  }
  return null;
}

function formatTransitRoomRow(row) {
  let images = [];
  let facilities = [];
  try {
    images = row.images ? (typeof row.images === 'string' ? JSON.parse(row.images) : row.images) : [];
  } catch {
    images = [];
  }
  try {
    facilities = row.facilities ? (typeof row.facilities === 'string' ? JSON.parse(row.facilities) : row.facilities) : [];
  } catch {
    facilities = [];
  }
  const normalizeUrl = (u) => {
    if (!u) return '';
    if (String(u).startsWith('uploads/')) return `/${u}`;
    return String(u);
  };
  const mainImage = normalizeUrl(row.image) || (images[0] ? normalizeUrl(images[0]) : '');
  return {
    id: row.id,
    branch_id: row.branch_id ? Number(row.branch_id) : null,
    branch_name: row.branch_name || null,
    room_code: row.room_code || `TR-${String(row.id).padStart(3, '0')}`,
    room_status: row.room_status || (row.is_available ? 'available' : 'maintenance'),
    name: row.name,
    slug: row.slug || slugifyForUrl(row.name),
    location: row.location || 'Jakarta',
    address: row.address || '',
    room_type: row.room_type || 'Deluxe Transit',
    capacity: Number(row.capacity || 2),
    size_sqm: Number(row.size_sqm || 18),
    price_3h: Number(row.price_3h || 0),
    price_6h: Number(row.price_6h || 0),
    price_12h: Number(row.price_12h || 0),
    price_24h: Number(row.price_24h || 0),
    image: mainImage,
    images: images.map(normalizeUrl).filter(Boolean),
    facilities: Array.isArray(facilities) ? facilities : [],
    description: row.description || '',
    whatsapp_number: row.whatsapp_number || '',
    is_available: Boolean(row.is_available),
    is_featured: Boolean(row.is_featured),
    sort_order: Number(row.sort_order || 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// POST Transit Dashboard Admin Login
app.post('/api/transit/admin/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username dan password wajib diisi.' });
    }
    const [rows] = await pool.query(
      `SELECT a.*, b.name AS branch_name
       FROM admins a
       LEFT JOIN transit_branches b ON b.id = a.branch_id
       WHERE a.username = ? OR a.email = ?
       LIMIT 1`,
      [username, username]
    );
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Username atau password admin salah.' });
    }
    const admin = rows[0];
    if (admin.is_active === 0) {
      return res.status(403).json({ error: 'Akun admin ini sedang dinonaktifkan.' });
    }
    const safeHash = admin.password.startsWith('$2y$')
      ? admin.password.replace(/^\$2y\$/, '$2a$')
      : admin.password;
    const isMatch = bcrypt.compareSync(password, safeHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Username atau password admin salah.' });
    }
    const token = createTransitAdminToken(admin);
    res.json({
      token,
      admin: {
        id: admin.id,
        username: admin.username,
        name: admin.name || 'Administrator',
        email: admin.email || '',
        role: admin.role || 'admin',
        branch_id: admin.branch_id ? Number(admin.branch_id) : null,
        branch_name: admin.branch_name || null,
      }
    });
  } catch (err) {
    console.error('Error in POST /api/transit/admin/login:', err);
    res.status(500).json({ error: 'Gagal memproses login admin.' });
  }
});

// Local-only in-memory fallback when testing on a dev PC without local MySQL running
const localTransitMemory = {
  rooms: [
    {
      id: 101, branch_id: 1, branch_name: 'Cabang Greenville / Mangga', room_code: 'MG-101', room_status: 'available',
      name: 'Transit Mangga 101', slug: 'transit-mangga-101', location: 'Greenville / Mangga, Jakarta Barat',
      address: 'Jl. Mangga, Greenville, Jakarta Barat', room_type: 'Standard Transit', capacity: 2, size_sqm: 18,
      price_3h: 120000, price_6h: 175000, price_12h: 240000, price_24h: 320000,
      image: 'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1000&q=80',
      images: [], facilities: ['AC', 'WiFi Cepat', 'Smart TV', 'Water Heater', 'Kamar Mandi Dalam'],
      description: 'Kamar transit bersih & privat di Cabang Greenville / Mangga.',
      whatsapp_number: '6281234567890', is_available: true, is_featured: true, sort_order: 1,
    },
    {
      id: 102, branch_id: 1, branch_name: 'Cabang Greenville / Mangga', room_code: 'MG-102', room_status: 'available',
      name: 'Transit Mangga 102', slug: 'transit-mangga-102', location: 'Greenville / Mangga, Jakarta Barat',
      address: 'Jl. Mangga, Greenville, Jakarta Barat', room_type: 'Standard Transit', capacity: 2, size_sqm: 18,
      price_3h: 120000, price_6h: 175000, price_12h: 240000, price_24h: 320000,
      image: 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1000&q=80',
      images: [], facilities: ['AC', 'WiFi Cepat', 'Smart TV', 'Water Heater'],
      description: 'Kamar transit nyaman di Cabang Greenville / Mangga.',
      whatsapp_number: '6281234567890', is_available: true, is_featured: false, sort_order: 2,
    },
    {
      id: 201, branch_id: 4, branch_name: 'Cabang Palembang', room_code: 'PLB-A101', room_status: 'available',
      name: 'Transit Palembang A101', slug: 'transit-palembang-a101', location: 'Palembang',
      address: 'Highlanderstay Cabang Palembang', room_type: 'Standard Transit', capacity: 2, size_sqm: 18,
      price_3h: 110000, price_6h: 160000, price_12h: 220000, price_24h: 290000,
      image: 'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=1000&q=80',
      images: [], facilities: ['AC', 'WiFi Cepat', 'Smart TV', 'Water Heater'],
      description: 'Kamar transit nyaman di Cabang Palembang.',
      whatsapp_number: '6281234567890', is_available: true, is_featured: true, sort_order: 3,
    },
    {
      id: 202, branch_id: 4, branch_name: 'Cabang Palembang', room_code: 'PLB-B103', room_status: 'available',
      name: 'Transit Palembang B103', slug: 'transit-palembang-b103', location: 'Palembang',
      address: 'Highlanderstay Cabang Palembang', room_type: 'Standard Transit', capacity: 2, size_sqm: 18,
      price_3h: 110000, price_6h: 160000, price_12h: 220000, price_24h: 290000,
      image: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1000&q=80',
      images: [], facilities: ['AC', 'WiFi Cepat', 'Smart TV', 'Water Heater'],
      description: 'Kamar transit nyaman di Cabang Palembang.',
      whatsapp_number: '6281234567890', is_available: true, is_featured: false, sort_order: 4,
    },
  ],
  bookings: [],
  nextBookingId: 1,
};

function isDbConnRefused(err) {
  return err?.code === 'ECONNREFUSED' || err?.errno === -4078;
}

// GET Current Transit Admin Profile (live role & branch_id from DB)
app.get('/api/transit/admin/me', requireTransitAdmin, (req, res) => {
  res.json({ admin: req.transitAdmin });
});

// GET Public Transit Rooms (or branch-scoped rooms for dashboard if includeAll=1)
app.get('/api/transit/rooms', async (req, res) => {
  try {
    const includeAll = req.query.includeAll === '1' || req.query.includeAll === 'true';
    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerToken = req.headers['x-transit-admin-token'] || bearerToken;
    const decodedAdmin = verifyTransitAdminToken(headerToken);
    if (decodedAdmin) req.transitAdmin = await hydrateTransitAdmin(decodedAdmin);

    const branchId = resolveEffectiveBranchId(req);
    const conditions = [];
    const params = [];
    if (!includeAll) {
      conditions.push('r.is_available = 1');
    }
    if (branchId) {
      conditions.push('r.branch_id = ?');
      params.push(branchId);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderClause = includeAll
      ? 'ORDER BY r.sort_order ASC, r.id DESC'
      : 'ORDER BY r.is_featured DESC, r.sort_order ASC, r.id DESC';
    const [rows] = await pool.query(
      `SELECT r.*, b.name AS branch_name
       FROM transit_rooms r
       LEFT JOIN transit_branches b ON b.id = r.branch_id
       ${whereClause} ${orderClause}`,
      params
    );
    res.json(rows.map(formatTransitRoomRow));
  } catch (err) {
    if (isDbConnRefused(err)) {
      const branchId = resolveEffectiveBranchId(req);
      const fallback = branchId
        ? localTransitMemory.rooms.filter((r) => Number(r.branch_id) === Number(branchId))
        : localTransitMemory.rooms;
      return res.json(fallback);
    }
    console.error('Error in GET /api/transit/rooms:', err);
    res.status(500).json({ error: 'Gagal memuat daftar kamar transit.' });
  }
});

// GET AI-Ready Transit Available Rooms API (OpenKos-compatible schema — all branches OR single branch via /:branch)
app.get([
  '/api/v1/transit/available-rooms',
  '/api/v1/transit/available-rooms/:branch',
  '/api/transit/available-rooms',
  '/api/transit/available-rooms/:branch',
], async (req, res) => {
  try {
    const pathBranch = String(req.params.branch || '').trim().toLowerCase();
    const branchQuery = pathBranch || String(req.query.branch || req.query.branch_id || '').trim().toLowerCase();
    const isSingleBranchEndpoint = Boolean(pathBranch);
    const durationFilter = req.query.duration ? Number(req.query.duration) : null;
    const includeSoldOut = !['0', 'false', 'no'].includes(String(req.query.include_sold_out || 'true').toLowerCase());

    // Current WIB (UTC+7) date & time as default pricing context
    const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    const defaultDate = `${nowWib.getUTCFullYear()}-${pad(nowWib.getUTCMonth() + 1)}-${pad(nowWib.getUTCDate())}`;
    const defaultTime = `${pad(nowWib.getUTCHours())}:${pad(nowWib.getUTCMinutes())}`;
    const checkInDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.check_in_date || ''))
      ? String(req.query.check_in_date)
      : defaultDate;
    const checkInTime = /^\d{2}:\d{2}$/.test(String(req.query.check_in_time || ''))
      ? String(req.query.check_in_time)
      : defaultTime;

    let rooms = [];
    let branches = [];
    let pricingRules = [];
    let activeOccupiedRoomIds = new Set();

    try {
      const [roomRows] = await pool.query(
        `SELECT r.*, b.name AS branch_name, b.city AS branch_city, b.address AS branch_address, b.phone AS branch_phone
         FROM transit_rooms r
         LEFT JOIN transit_branches b ON b.id = r.branch_id
         ORDER BY r.branch_id ASC, r.sort_order ASC, r.room_code ASC, r.id ASC`
      );
      rooms = roomRows.map((r) => ({
        ...formatTransitRoomRow(r),
        branch_city: r.branch_city || '',
        branch_address: r.branch_address || '',
        branch_phone: r.branch_phone || '',
      }));

      const [branchRows] = await pool.query('SELECT * FROM transit_branches WHERE is_active = 1 ORDER BY id ASC');
      branches = branchRows;

      const [ruleRows] = await pool.query('SELECT * FROM transit_pricing_rules WHERE is_active = 1 ORDER BY priority DESC, id DESC');
      pricingRules = ruleRows;

      const [activeRows] = await pool.query(
        "SELECT DISTINCT room_id FROM transit_bookings WHERE status = 'checked_in' AND room_id IS NOT NULL"
      );
      activeOccupiedRoomIds = new Set(activeRows.map((r) => Number(r.room_id)));
    } catch (dbErr) {
      if (!isDbConnRefused(dbErr)) throw dbErr;
      rooms = localTransitMemory.rooms;
    }

    const toSlug = (str) =>
      String(str || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

    const toAbsoluteImage = (img) => {
      if (!img) return null;
      if (/^https?:\/\//i.test(img)) return img;
      return `https://highlanderstay.com/${String(img).replace(/^\/+/, '')}`;
    };

    const buildRates = (room) => {
      const durations = [3, 6, 12, 24];
      return durations
        .filter((h) => !durationFilter || h === durationFilter)
        .map((h) => {
          const resolved = resolveDynamicTransitPrice(room, h, checkInDate, checkInTime, pricingRules);
          return {
            duration_hours: h,
            label: `${h} Jam`,
            amount: Number(resolved.price || 0),
            billing_interval: h,
            billing_unit: 'hour',
            applied_rule: resolved.appliedRuleName || null,
          };
        })
        .filter((rt) => rt.amount > 0);
    };

    // Group rooms by branch
    const branchMap = new Map();

    // Seed from active branches first
    for (const b of branches) {
      branchMap.set(`branch-${b.id}`, {
        id: Number(b.id),
        name: b.name,
        slug: toSlug(b.name),
        canonical_slug: toSlug(b.name),
        canonical_id: `TRANSIT_BRANCH_${b.id}`,
        city: b.city || '',
        address: b.address || '',
        phone: b.phone || '',
        rooms: [],
      });
    }

    for (const r of rooms) {
      const key = r.branch_id ? `branch-${r.branch_id}` : `loc-${toSlug(r.branch_name || r.location || 'umum')}`;
      if (!branchMap.has(key)) {
        const bName = r.branch_name || r.location || 'Highlanderstay Transit';
        branchMap.set(key, {
          id: r.branch_id ? Number(r.branch_id) : 0,
          name: bName,
          slug: toSlug(bName),
          canonical_slug: toSlug(bName),
          canonical_id: r.branch_id ? `TRANSIT_BRANCH_${r.branch_id}` : `TRANSIT_${toSlug(bName).toUpperCase()}`,
          city: r.branch_city || r.location || '',
          address: r.branch_address || r.address || '',
          phone: r.branch_phone || r.whatsapp_number || '',
          rooms: [],
        });
      }
      branchMap.get(key).rooms.push(r);
    }

    let data = Array.from(branchMap.values())
      .filter((b) => b.rooms.length > 0)
      .map((b) => {
        const sample = b.rooms.find((r) => r.is_featured) || b.rooms[0];
        const availableRoomObjs = [];
        let occupiedCount = 0;
        let dirtyCount = 0;
        let maintenanceCount = 0;

        for (const r of b.rooms) {
          const isOccupied = activeOccupiedRoomIds.has(Number(r.id)) || r.room_status === 'occupied';
          const isDirty = !isOccupied && r.room_status === 'dirty';
          const isMaint = !isOccupied && (!r.is_available || r.room_status === 'maintenance');

          if (isOccupied) occupiedCount += 1;
          else if (isDirty) dirtyCount += 1;
          else if (isMaint) maintenanceCount += 1;
          else availableRoomObjs.push(r);
        }

        const branchRates = buildRates(sample);
        const minRate = branchRates.length > 0 ? branchRates[0] : null;
        const activeRule = branchRates.find((rt) => rt.applied_rule)?.applied_rule || null;
        const imageUrls = Array.from(
          new Set(
            [sample.image, ...(Array.isArray(sample.images) ? sample.images : [])]
              .map(toAbsoluteImage)
              .filter(Boolean)
          )
        );

        const availCount = availableRoomObjs.length;
        const availabilityStatus =
          availCount > 0 ? `Ready ${availCount} kamar` : 'Penuh (0 kamar tersedia)';
        const priceRange = minRate
          ? `Mulai Rp ${Number(minRate.amount).toLocaleString('id-ID')}/${minRate.duration_hours} jam`
          : 'Hubungi admin';

        return {
          id: b.id,
          name: b.name,
          slug: b.slug,
          canonical_slug: b.canonical_slug,
          canonical_id: b.canonical_id,
          city: b.city || sample.location || '',
          location: sample.location || b.city || b.name,
          address: b.address || sample.address || '',
          phone: b.phone || sample.whatsapp_number || '',
          booking_url: 'https://highlanderstay.com/transit',
          description: sample.description || `Kamar transit nyaman & privat di ${b.name} (paket 3, 6, 12, dan 24 jam).`,
          image_url: imageUrls[0] || null,
          image_urls: imageUrls,
          total_rooms_count: b.rooms.length,
          available_rooms_count: availCount,
          occupied_rooms_count: occupiedCount,
          dirty_rooms_count: dirtyCount,
          maintenance_rooms_count: maintenanceCount,
          availability_status: availabilityStatus,
          price_range: priceRange,
          active_pricing_rule: activeRule,
          rates: branchRates,
          facilities: Array.isArray(sample.facilities) ? sample.facilities : [],
          available_rooms: availableRoomObjs.map((r) => r.room_code || r.name),
          available_room_details: availableRoomObjs.map((r) => ({
            id: r.id,
            room_code: r.room_code || `TR-${String(r.id).padStart(3, '0')}`,
            name: r.name,
            slug: r.slug,
            room_type: r.room_type,
            capacity: Number(r.capacity || 2),
            size_sqm: Number(r.size_sqm || 18),
            room_status: 'available',
            rates: buildRates(r),
            image_url: toAbsoluteImage(r.image),
          })),
        };
      });

    if (branchQuery) {
      data = data.filter((b) => {
        const hay = `${b.id} ${b.name} ${b.slug} ${b.city} ${b.location}`.toLowerCase();
        return hay.includes(branchQuery);
      });
    }

    if (!includeSoldOut) {
      data = data.filter((b) => b.available_rooms_count > 0);
    }

    const totalRooms = data.reduce((sum, b) => sum + b.total_rooms_count, 0);
    const totalAvailable = data.reduce((sum, b) => sum + b.available_rooms_count, 0);
    const totalOccupied = data.reduce((sum, b) => sum + b.occupied_rooms_count, 0);

    if (isSingleBranchEndpoint) {
      if (data.length === 0) {
        return res.status(404).json({
          success: false,
          error: `Cabang transit "${pathBranch}" tidak ditemukan.`,
          available_endpoints: {
            all: 'https://highlanderstay.com/api/v1/transit/available-rooms',
            greenville: 'https://highlanderstay.com/api/v1/transit/available-rooms/greenville',
            palembang: 'https://highlanderstay.com/api/v1/transit/available-rooms/palembang',
          },
        });
      }
      const branchObj = data[0];
      return res.json({
        success: true,
        generated_at: `${defaultDate}T${defaultTime}:00+07:00`,
        pricing_context: {
          check_in_date: checkInDate,
          check_in_time: checkInTime,
          timezone: 'Asia/Jakarta (WIB)',
        },
        branch: branchObj.name,
        summary: {
          total_rooms: branchObj.total_rooms_count,
          total_available_rooms: branchObj.available_rooms_count,
          total_occupied_rooms: branchObj.occupied_rooms_count,
        },
        data: branchObj,
      });
    }

    res.json({
      success: true,
      generated_at: `${defaultDate}T${defaultTime}:00+07:00`,
      pricing_context: {
        check_in_date: checkInDate,
        check_in_time: checkInTime,
        timezone: 'Asia/Jakarta (WIB)',
      },
      branch_endpoints: {
        greenville: 'https://highlanderstay.com/api/v1/transit/available-rooms/greenville',
        palembang: 'https://highlanderstay.com/api/v1/transit/available-rooms/palembang',
      },
      summary: {
        total_branches: data.length,
        total_rooms: totalRooms,
        total_available_rooms: totalAvailable,
        total_occupied_rooms: totalOccupied,
      },
      data,
    });
  } catch (err) {
    console.error('Error in GET /api/v1/transit/available-rooms:', err);
    res.status(500).json({ success: false, error: 'Gagal memuat data ketersediaan kamar transit.' });
  }
});

// POST Create Transit Room (Manager Only)
app.post('/api/transit/rooms', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const effectiveBranchId = resolveEffectiveBranchId(req);
    const {
      branch_id, room_code, room_status,
      name, location, address, room_type, capacity, size_sqm,
      price_3h, price_6h, price_12h, price_24h,
      image, images, facilities, description, whatsapp_number,
      is_available, is_featured, sort_order
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Nama kamar transit wajib diisi.' });
    }

    const finalBranchId = req.transitAdmin?.branch_id
      ? Number(req.transitAdmin.branch_id)
      : (branch_id ? Number(branch_id) : effectiveBranchId);

    const slug = slugifyForUrl(name);
    const imagesJson = JSON.stringify(Array.isArray(images) ? images.filter(Boolean) : (image ? [image] : []));
    const facilitiesJson = JSON.stringify(Array.isArray(facilities) ? facilities.filter(Boolean) : []);

    const [result] = await pool.query(
      `INSERT INTO transit_rooms
        (branch_id, room_code, room_status, name, slug, location, address, room_type, capacity, size_sqm, price_3h, price_6h, price_12h, price_24h, image, images, facilities, description, whatsapp_number, is_available, is_featured, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        finalBranchId || null,
        room_code ? String(room_code).trim() : null,
        room_status || 'available',
        String(name).trim(),
        slug,
        location || 'Jakarta',
        address || '',
        room_type || 'Deluxe Transit',
        Number(capacity || 2),
        Number(size_sqm || 18),
        Number(price_3h || 0),
        Number(price_6h || 0),
        Number(price_12h || 0),
        Number(price_24h || 0),
        image || (Array.isArray(images) && images[0] ? images[0] : ''),
        imagesJson,
        facilitiesJson,
        description || '',
        whatsapp_number || '',
        is_available === false ? 0 : 1,
        is_featured ? 1 : 0,
        Number(sort_order || 0)
      ]
    );

    const [createdRows] = await pool.query('SELECT * FROM transit_rooms WHERE id = ?', [result.insertId]);
    res.status(201).json(formatTransitRoomRow(createdRows[0]));
  } catch (err) {
    console.error('Error in POST /api/transit/rooms:', err);
    res.status(500).json({ error: 'Gagal menambahkan kamar transit.' });
  }
});

// PUT Update Transit Room (Manager Only)
app.put('/api/transit/rooms/:id', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const roomId = Number(req.params.id);
    if (!roomId) return res.status(400).json({ error: 'ID kamar tidak valid.' });

    const [existing] = await pool.query('SELECT * FROM transit_rooms WHERE id = ?', [roomId]);
    if (existing.length === 0) return res.status(404).json({ error: 'Kamar transit tidak ditemukan.' });
    const prev = formatTransitRoomRow(existing[0]);

    const body = req.body;
    const nextName = body.name !== undefined ? String(body.name).trim() : prev.name;
    const nextImages = body.images !== undefined ? (Array.isArray(body.images) ? body.images.filter(Boolean) : []) : prev.images;
    const nextFacilities = body.facilities !== undefined ? (Array.isArray(body.facilities) ? body.facilities.filter(Boolean) : []) : prev.facilities;
    const nextImage = body.image !== undefined ? body.image : (nextImages[0] || prev.image);

    const nextBranchId = req.transitAdmin?.branch_id
      ? Number(req.transitAdmin.branch_id)
      : (body.branch_id !== undefined ? (body.branch_id ? Number(body.branch_id) : null) : prev.branch_id);

    await pool.query(
      `UPDATE transit_rooms
       SET branch_id = ?, room_code = ?, room_status = ?, name = ?, slug = ?, location = ?, address = ?, room_type = ?, capacity = ?, size_sqm = ?,
           price_3h = ?, price_6h = ?, price_12h = ?, price_24h = ?,
           image = ?, images = ?, facilities = ?, description = ?, whatsapp_number = ?,
           is_available = ?, is_featured = ?, sort_order = ?
       WHERE id = ?`,
      [
        nextBranchId,
        body.room_code !== undefined ? body.room_code : prev.room_code,
        body.room_status !== undefined ? body.room_status : prev.room_status,
        nextName,
        slugifyForUrl(nextName),
        body.location !== undefined ? body.location : prev.location,
        body.address !== undefined ? body.address : prev.address,
        body.room_type !== undefined ? body.room_type : prev.room_type,
        body.capacity !== undefined ? Number(body.capacity) : prev.capacity,
        body.size_sqm !== undefined ? Number(body.size_sqm) : prev.size_sqm,
        body.price_3h !== undefined ? Number(body.price_3h) : prev.price_3h,
        body.price_6h !== undefined ? Number(body.price_6h) : prev.price_6h,
        body.price_12h !== undefined ? Number(body.price_12h) : prev.price_12h,
        body.price_24h !== undefined ? Number(body.price_24h) : prev.price_24h,
        nextImage,
        JSON.stringify(nextImages),
        JSON.stringify(nextFacilities),
        body.description !== undefined ? body.description : prev.description,
        body.whatsapp_number !== undefined ? body.whatsapp_number : prev.whatsapp_number,
        body.is_available !== undefined ? (body.is_available ? 1 : 0) : (prev.is_available ? 1 : 0),
        body.is_featured !== undefined ? (body.is_featured ? 1 : 0) : (prev.is_featured ? 1 : 0),
        body.sort_order !== undefined ? Number(body.sort_order) : prev.sort_order,
        roomId
      ]
    );

    const [updatedRows] = await pool.query('SELECT * FROM transit_rooms WHERE id = ?', [roomId]);
    res.json(formatTransitRoomRow(updatedRows[0]));
  } catch (err) {
    console.error('Error in PUT /api/transit/rooms/:id:', err);
    res.status(500).json({ error: 'Gagal memperbarui kamar transit.' });
  }
});

// DELETE Transit Room (Manager Only)
app.delete('/api/transit/rooms/:id', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const roomId = Number(req.params.id);
    await pool.query('DELETE FROM transit_rooms WHERE id = ?', [roomId]);
    res.json({ success: true });
  } catch (err) {
    console.error('Error in DELETE /api/transit/rooms/:id:', err);
    res.status(500).json({ error: 'Gagal menghapus kamar transit.' });
  }
});

// POST Create Transit Booking (Public Guest Booking)
app.post('/api/transit/bookings', async (req, res) => {
  try {
    const {
      room_id, guest_name, guest_phone, guest_email, guest_id_number,
      duration_hours, check_in_date, check_in_time,
      payment_method, notes
    } = req.body;

    const validDurations = [3, 6, 12, 24];
    const dur = Number(duration_hours);
    const cleanNik = String(guest_id_number || '').replace(/\D/g, '');
    if (!room_id || !guest_name || !guest_phone || !validDurations.includes(dur) || !check_in_date || !check_in_time) {
      return res.status(400).json({ error: 'Mohon lengkapi nama, nomor WhatsApp, kamar, paket durasi (3/6/12/24 jam), dan jadwal check-in.' });
    }
    if (cleanNik.length !== 16) {
      return res.status(400).json({ error: 'NIK KTP wajib diisi lengkap 16 digit angka.' });
    }

    let room = null;
    let pricingRules = [];
    let useMemory = false;
    try {
      const [roomRows] = await pool.query('SELECT * FROM transit_rooms WHERE id = ? LIMIT 1', [Number(room_id)]);
      if (roomRows.length === 0) {
        return res.status(404).json({ error: 'Kamar transit tidak ditemukan.' });
      }
      room = formatTransitRoomRow(roomRows[0]);
      const [rulesRows] = await pool.query('SELECT * FROM transit_pricing_rules WHERE is_active = 1');
      pricingRules = rulesRows;
    } catch (dbErr) {
      if (!isDbConnRefused(dbErr)) throw dbErr;
      useMemory = true;
      room = localTransitMemory.rooms.find((r) => r.id === Number(room_id)) || null;
      if (!room) return res.status(404).json({ error: 'Kamar transit tidak ditemukan.' });
    }
    if (!room.is_available) {
      return res.status(409).json({ error: 'Maaf, kamar transit ini sedang tidak tersedia.' });
    }

    const resolvedPrice = resolveDynamicTransitPrice(room, dur, check_in_date, check_in_time, pricingRules);
    const amount = Number(resolvedPrice.price || 0);
    if (amount <= 0) {
      return res.status(400).json({ error: `Paket ${dur} jam belum tersedia untuk kamar ini.` });
    }

    // Compute check-out time cleanly
    let checkOutAt = '';
    try {
      const startDt = new Date(`${check_in_date}T${check_in_time}:00`);
      if (!isNaN(startDt.getTime())) {
        const endDt = new Date(startDt.getTime() + dur * 60 * 60 * 1000);
        const pad = (n) => String(n).padStart(2, '0');
        checkOutAt = `${endDt.getFullYear()}-${pad(endDt.getMonth() + 1)}-${pad(endDt.getDate())} ${pad(endDt.getHours())}:${pad(endDt.getMinutes())}`;
      }
    } catch {
      checkOutAt = '';
    }

    const dateTag = String(check_in_date).replace(/-/g, '');
    const randTag = Math.random().toString(36).substring(2, 6).toUpperCase();
    const reference = `TRS-${dateTag}-${randTag}`;
    const method = payment_method || 'doku';

    if (useMemory) {
      const memBooking = {
        id: localTransitMemory.nextBookingId++,
        reference,
        room_id: room.id,
        room_name: room.name,
        location: room.location,
        guest_name: String(guest_name).trim(),
        guest_phone: String(guest_phone).trim(),
        guest_email: guest_email ? String(guest_email).trim() : null,
        guest_id_number: cleanNik,
        duration_hours: dur,
        check_in_date: String(check_in_date),
        check_in_time: String(check_in_time),
        check_out_at: checkOutAt,
        amount,
        payment_method: method,
        payment_status: 'unpaid',
        status: 'pending',
        source: 'website',
        notes: notes ? String(notes).trim() : null,
        created_at: new Date().toISOString(),
      };
      localTransitMemory.bookings.unshift(memBooking);
      return res.status(201).json({
        success: true,
        booking: memBooking,
        whatsapp_number: room.whatsapp_number || '6281234567890',
      });
    }

    const [result] = await pool.query(
      `INSERT INTO transit_bookings
        (reference, room_id, room_name, location, guest_name, guest_phone, guest_email, guest_id_number, duration_hours, check_in_date, check_in_time, check_out_at, amount, payment_method, payment_status, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unpaid', 'pending', ?)`,
      [
        reference,
        room.id,
        room.name,
        room.location,
        String(guest_name).trim(),
        String(guest_phone).trim(),
        guest_email ? String(guest_email).trim() : null,
        cleanNik,
        dur,
        String(check_in_date),
        String(check_in_time),
        checkOutAt,
        amount,
        method,
        notes ? String(notes).trim() : null
      ]
    );

    const [created] = await pool.query('SELECT * FROM transit_bookings WHERE id = ?', [result.insertId]);

    // Resolve real branch WhatsApp number (branch.phone -> room.whatsapp_number -> global settings -> fallback)
    let resolvedWa = '';
    const isRealWa = (num) => {
      const d = String(num || '').replace(/\D/g, '');
      return d.length >= 9 && d !== '6281234567890' && d !== '628123456789';
    };
    if (room.branch_id) {
      const [bRows] = await pool.query('SELECT phone FROM transit_branches WHERE id = ? LIMIT 1', [room.branch_id]);
      if (bRows.length > 0 && isRealWa(bRows[0].phone)) {
        resolvedWa = normalizeWaPhone(bRows[0].phone);
      }
    }
    if (!resolvedWa && isRealWa(room.whatsapp_number)) {
      resolvedWa = normalizeWaPhone(room.whatsapp_number);
    }
    if (!resolvedWa) {
      try {
        const [sRows] = await pool.query("SELECT value FROM settings WHERE `key` = 'whatsapp_number' LIMIT 1");
        if (sRows.length > 0 && isRealWa(sRows[0].value)) {
          resolvedWa = normalizeWaPhone(sRows[0].value);
        }
      } catch {}
    }

    res.status(201).json({
      success: true,
      booking: created[0],
      whatsapp_number: resolvedWa || room.whatsapp_number || '6281234567890'
    });
  } catch (err) {
    console.error('Error in POST /api/transit/bookings:', err);
    res.status(500).json({ error: 'Gagal menyimpan pesanan transit.' });
  }
});

// ==================== TRANSIT WHATSAPP OTP AUTHENTICATION ====================
const transitWaOtpStore = new Map(); // normalizedPhone -> { code, expiresAt, lastSentAt, attempts }

function normalizeWaPhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  if (digits.startsWith('8')) digits = '62' + digits;
  return digits;
}

function signWaVerifiedToken(phone) {
  const payload = Buffer.from(
    JSON.stringify({ phone, verified: true, iat: Date.now(), exp: Date.now() + 24 * 60 * 60 * 1000 })
  ).toString('base64url');
  const secret = process.env.JWT_SECRET || process.env.OPENKOS_API_SECRET || 'hs_transit_wa_secret_2026';
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

// POST Send 6-digit OTP to WhatsApp (Fonnte / Wablas / Custom Gateway / Local Sandbox fallback)
app.post('/api/transit/whatsapp/send-otp', async (req, res) => {
  try {
    const rawPhone = String(req.body?.phone || '').trim();
    const phone = normalizeWaPhone(rawPhone);
    if (!phone || phone.length < 10 || phone.length > 15) {
      return res.status(400).json({ error: 'Nomor WhatsApp tidak valid. Contoh: 081234567890' });
    }

    const now = Date.now();
    const existing = transitWaOtpStore.get(phone);
    if (existing && now - existing.lastSentAt < 30 * 1000) {
      const waitSec = Math.ceil((30 * 1000 - (now - existing.lastSentAt)) / 1000);
      return res.status(429).json({ error: `Tunggu ${waitSec} detik sebelum meminta kode OTP baru.` });
    }

    const code = String(crypto.randomInt(100000, 999999));
    transitWaOtpStore.set(phone, {
      code,
      expiresAt: now + 5 * 60 * 1000, // 5 minutes
      lastSentAt: now,
      attempts: 0,
    });

    const messageText = `Kode OTP verifikasi WhatsApp Highlanderstay Transit Anda adalah: *${code}*\n\nBerlaku selama 5 menit. Jangan berikan kode ini kepada siapa pun.`;
    let deliveryChannel = 'sandbox_local';

    // Optional real WhatsApp Gateway integration (Fonnte / Wablas / Generic)
    const fonnteToken = String(process.env.FONNTE_TOKEN || '').trim();
    const waWebhookUrl = String(process.env.WA_GATEWAY_URL || '').trim();
    const waGatewayToken = String(process.env.WA_GATEWAY_TOKEN || '').trim();

    if (fonnteToken) {
      try {
        const fRes = await fetch('https://api.fonnte.com/send', {
          method: 'POST',
          headers: {
            Authorization: fonnteToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ target: phone, message: messageText }),
        });
        if (fRes.ok) deliveryChannel = 'fonnte_whatsapp';
      } catch (gwErr) {
        console.warn('[Transit WA OTP Fonnte Warning]', gwErr.message);
      }
    } else if (waWebhookUrl) {
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (waGatewayToken) headers['Authorization'] = `Bearer ${waGatewayToken}`;
        const gRes = await fetch(waWebhookUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({ phone, message: messageText, code }),
        });
        if (gRes.ok) deliveryChannel = 'custom_whatsapp_gateway';
      } catch (gwErr) {
        console.warn('[Transit WA OTP Gateway Warning]', gwErr.message);
      }
    }

    console.log(`[Transit WA OTP] phone=${phone} code=${code} channel=${deliveryChannel}`);

    const isSandbox = deliveryChannel === 'sandbox_local' && process.env.NODE_ENV !== 'production';
    res.json({
      success: true,
      phone,
      channel: deliveryChannel,
      expires_in_seconds: 300,
      message:
        deliveryChannel === 'sandbox_local'
          ? 'Mode Testing Lokal: Kode OTP WhatsApp berhasil dibuat.'
          : `Kode OTP 6 digit telah dikirim ke WhatsApp +${phone}.`,
      ...(isSandbox ? { debug_otp: code } : {}),
    });
  } catch (err) {
    console.error('Error in POST /api/transit/whatsapp/send-otp:', err);
    res.status(500).json({ error: 'Gagal mengirim kode OTP WhatsApp.' });
  }
});

// POST Verify 6-digit WhatsApp OTP
app.post('/api/transit/whatsapp/verify-otp', async (req, res) => {
  try {
    const phone = normalizeWaPhone(req.body?.phone);
    const code = String(req.body?.code || '').replace(/\D/g, '').trim();
    if (!phone || code.length !== 6) {
      return res.status(400).json({ error: 'Nomor WhatsApp dan kode OTP 6 digit wajib diisi.' });
    }

    const record = transitWaOtpStore.get(phone);
    if (!record) {
      return res.status(400).json({ error: 'Kode OTP tidak ditemukan atau sudah digunakan. Silakan kirim ulang OTP.' });
    }
    if (Date.now() > record.expiresAt) {
      transitWaOtpStore.delete(phone);
      return res.status(400).json({ error: 'Kode OTP sudah kadaluarsa. Silakan minta kode baru.' });
    }
    if (record.attempts >= 5) {
      transitWaOtpStore.delete(phone);
      return res.status(429).json({ error: 'Terlalu banyak percobaan salah. Silakan kirim ulang kode OTP.' });
    }

    if (record.code !== code) {
      record.attempts += 1;
      return res.status(400).json({ error: 'Kode OTP salah. Periksa kembali kode 6 digit Anda.' });
    }

    transitWaOtpStore.delete(phone);
    const waToken = signWaVerifiedToken(phone);
    res.json({
      success: true,
      phone,
      phone_verified: true,
      phone_verified_at: new Date().toISOString(),
      wa_verified_token: waToken,
      message: 'Nomor WhatsApp berhasil diverifikasi!',
    });
  } catch (err) {
    console.error('Error in POST /api/transit/whatsapp/verify-otp:', err);
    res.status(500).json({ error: 'Gagal memverifikasi kode OTP WhatsApp.' });
  }
});

// GET User's Own Transit Bookings (matched by normalized WhatsApp phone and/or email)
app.get('/api/transit/my-bookings', async (req, res) => {
  try {
    const rawPhone = String(req.query.phone || '').trim();
    const rawEmail = String(req.query.email || '').trim().toLowerCase();
    const phoneDigits = rawPhone.replace(/\D/g, '');
    const phoneTail = phoneDigits.length >= 8 ? phoneDigits.slice(-9) : phoneDigits;

    if (!phoneTail && !rawEmail) {
      return res.json([]);
    }

    try {
      const conditions = [];
      const params = [];
      if (phoneTail) {
        conditions.push("REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(tb.guest_phone, ''), '+', ''), '-', ''), ' ', ''), '.', '') LIKE ?");
        params.push(`%${phoneTail}`);
      }
      if (rawEmail) {
        conditions.push('LOWER(COALESCE(tb.guest_email, "")) = ?');
        params.push(rawEmail);
      }
      const [rows] = await pool.query(
        `SELECT tb.*,
                COALESCE(NULLIF(br.phone, ''), NULLIF(tr.whatsapp_number, '')) AS whatsapp_number
         FROM transit_bookings tb
         LEFT JOIN transit_rooms tr ON tr.id = tb.room_id
         LEFT JOIN transit_branches br ON br.id = COALESCE(tb.branch_id, tr.branch_id)
         WHERE ${conditions.join(' OR ')}
         ORDER BY tb.created_at DESC
         LIMIT 100`,
        params
      );
      return res.json(rows);
    } catch (dbErr) {
      if (!isDbConnRefused(dbErr)) throw dbErr;
      const filtered = localTransitMemory.bookings.filter((b) => {
        const bDigits = String(b.guest_phone || '').replace(/\D/g, '');
        const matchPhone = phoneTail && bDigits.endsWith(phoneTail);
        const matchEmail = rawEmail && String(b.guest_email || '').toLowerCase() === rawEmail;
        return Boolean(matchPhone || matchEmail);
      });
      return res.json(filtered);
    }
  } catch (err) {
    console.error('Error in GET /api/transit/my-bookings:', err);
    res.status(500).json({ error: 'Gagal memuat riwayat pesanan transit Anda.' });
  }
});

// ==================== TRANSIT DOKU CHECKOUT (SANDBOX & PRODUCTION) ====================

function getDokuConfig() {
  const clientId = String(process.env.DOKU_CLIENT_ID || '').trim();
  const secretKey = String(process.env.DOKU_SECRET_KEY || '').trim();
  const env = String(process.env.DOKU_ENV || 'production').trim().toLowerCase();
  const baseUrl = env === 'sandbox' ? 'https://api-sandbox.doku.com' : 'https://api.doku.com';
  const allowSimulator = String(process.env.ALLOW_DOKU_SIMULATOR || '').toLowerCase() === 'true';
  return {
    clientId,
    secretKey,
    env,
    baseUrl,
    allowSimulator,
    isConfigured: Boolean(clientId && secretKey),
  };
}

// GET Public Transit Payment Configuration
app.get('/api/transit/payment-config', (req, res) => {
  const doku = getDokuConfig();
  res.json({
    doku_configured: doku.isConfigured,
    doku_env: doku.env,
  });
});

function buildDokuSignature({ clientId, secretKey, requestId, timestamp, targetPath, bodyString }) {
  let digest = '';
  let component = `Client-Id:${clientId}\nRequest-Id:${requestId}\nRequest-Timestamp:${timestamp}\nRequest-Target:${targetPath}`;
  if (typeof bodyString === 'string') {
    digest = crypto.createHash('sha256').update(bodyString, 'utf8').digest('base64');
    component += `\nDigest:${digest}`;
  }
  const hmac = crypto.createHmac('sha256', secretKey).update(component, 'utf8').digest('base64');
  return {
    signature: `HMACSHA256=${hmac}`,
    digest,
  };
}

async function findTransitBookingByRef(reference) {
  try {
    const [rows] = await pool.query('SELECT * FROM transit_bookings WHERE reference = ? LIMIT 1', [reference]);
    return { booking: rows[0] || null, useMemory: false };
  } catch (err) {
    if (!isDbConnRefused(err)) throw err;
    const found = localTransitMemory.bookings.find((b) => b.reference === reference) || null;
    return { booking: found, useMemory: true };
  }
}

async function updateTransitBookingPaymentByRef(reference, { payment_status, status, payment_method }, useMemory) {
  if (useMemory) {
    const b = localTransitMemory.bookings.find((x) => x.reference === reference);
    if (!b) return null;
    if (payment_status) b.payment_status = payment_status;
    if (status) b.status = status;
    if (payment_method) b.payment_method = payment_method;
    return b;
  }
  const fields = [];
  const vals = [];
  if (payment_status) { fields.push('payment_status = ?'); vals.push(payment_status); }
  if (status) { fields.push('status = ?'); vals.push(status); }
  if (payment_method) { fields.push('payment_method = ?'); vals.push(payment_method); }
  if (fields.length > 0) {
    vals.push(reference);
    await pool.query(`UPDATE transit_bookings SET ${fields.join(', ')} WHERE reference = ?`, vals);
  }
  const [rows] = await pool.query('SELECT * FROM transit_bookings WHERE reference = ? LIMIT 1', [reference]);
  return rows[0] || null;
}

// GET Public Active Pricing Rules (for live price display on /transit)
app.get('/api/transit/pricing-rules/public', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM transit_pricing_rules WHERE is_active = 1 ORDER BY priority DESC, id DESC'
    );
    res.json(rows.map((r) => ({ ...r, is_active: Boolean(r.is_active) })));
  } catch (err) {
    if (isDbConnRefused(err)) {
      return res.json([]);
    }
    console.error('Error in GET /api/transit/pricing-rules/public:', err);
    res.status(500).json({ error: 'Gagal memuat aturan harga transit.' });
  }
});

// POST Create DOKU Checkout Session for a Transit Booking
app.post('/api/transit/bookings/:reference/doku-checkout', async (req, res) => {
  try {
    const reference = String(req.params.reference || '').trim();
    if (!reference) {
      return res.status(400).json({ error: 'Referensi booking wajib diisi.' });
    }

    const { booking, useMemory } = await findTransitBookingByRef(reference);
    if (!booking) {
      return res.status(404).json({ error: 'Pesanan transit tidak ditemukan.' });
    }
    if (booking.payment_status === 'paid') {
      return res.json({ success: true, already_paid: true, booking });
    }

    const doku = getDokuConfig();
    const originHeader = req.headers.origin || '';
    const callbackBase = String(process.env.DOKU_CALLBACK_BASE_URL || originHeader || 'http://localhost:5173').replace(/\/$/, '');
    const safeRef = String(booking.reference || '').replace(/[^a-zA-Z0-9_-]/g, '');
    // DOKU Checkout v1 forbids '?' and '&' in request fields — use clean path-based callback URLs
    const returnUrl = `${callbackBase}/transit/payment-return/${safeRef}`;
    const cancelUrl = `${callbackBase}/transit/payment-cancel/${safeRef}`;

    const sanitizeDokuText = (val, fallback, maxLen = 50) => {
      const cleaned = String(val || '')
        .replace(/[^a-zA-Z0-9 .\-/+,=_:'@%()]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return (cleaned || fallback).slice(0, maxLen);
    };

    // Real DOKU Checkout v1 API (Sandbox or Production) when DOKU_CLIENT_ID & DOKU_SECRET_KEY are set
    if (doku.isConfigured) {
      const targetPath = '/checkout/v1/payment';
      const requestId = `REQ-${safeRef}-${Date.now()}`;
      const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const amountInt = Math.round(Number(booking.amount || 0));
      const cleanPhone = String(booking.guest_phone || '08123456789').replace(/[^0-9]/g, '') || '08123456789';

      const payload = {
        order: {
          amount: amountInt,
          invoice_number: safeRef,
          currency: 'IDR',
          callback_url: returnUrl,
          callback_url_cancel: cancelUrl,
          language: 'ID',
          auto_redirect: true,
          disable_retry_payment: false,
          line_items: [
            {
              id: `TRANSIT-${booking.room_id || booking.id}`,
              name: sanitizeDokuText(`${booking.room_name} (${booking.duration_hours} Jam)`, 'Kamar Transit', 100),
              quantity: 1,
              price: amountInt,
            },
          ],
        },
        payment: {
          payment_due_date: 60,
        },
        customer: {
          id: `GUEST-${booking.id}`,
          name: sanitizeDokuText(booking.guest_name, 'Tamu Transit', 50),
          email: sanitizeDokuText(booking.guest_email, 'guest@highlanderstay.com', 80),
          phone: cleanPhone,
          country: 'ID',
        },
      };

      const bodyString = JSON.stringify(payload);
      const { signature } = buildDokuSignature({
        clientId: doku.clientId,
        secretKey: doku.secretKey,
        requestId,
        timestamp,
        targetPath,
        bodyString,
      });

      const dokuRes = await fetch(`${doku.baseUrl}${targetPath}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Client-Id': doku.clientId,
          'Request-Id': requestId,
          'Request-Timestamp': timestamp,
          'Signature': signature,
        },
        body: bodyString,
      });

      const dokuData = await dokuRes.json().catch(() => null);
      if (!dokuRes.ok || !dokuData?.response?.payment?.url) {
        console.error('[DOKU Transit Checkout Error]', dokuRes.status, dokuData);
        return res.status(502).json({
          error: dokuData?.error?.message || dokuData?.message || `DOKU Checkout gagal (HTTP ${dokuRes.status}). Periksa DOKU_CLIENT_ID & DOKU_SECRET_KEY.`,
          doku_response: dokuData,
        });
      }

      await updateTransitBookingPaymentByRef(booking.reference, { payment_method: 'doku' }, useMemory);

      return res.json({
        success: true,
        mode: doku.env,
        payment_url: dokuData.response.payment.url,
        reference: booking.reference,
        amount: amountInt,
        booking,
      });
    }

    // Never show sandbox simulator in production/default mode
    if (!doku.allowSimulator) {
      return res.status(503).json({
        error:
          'Pembayaran online DOKU belum dikonfigurasi di server (DOKU_CLIENT_ID & DOKU_SECRET_KEY belum diisi). Silakan gunakan Konfirmasi WhatsApp atau Bayar di Lokasi.',
      });
    }

    const simulatorUrl = `/api/transit/doku/sandbox-checkout/${encodeURIComponent(booking.reference)}?return_url=${encodeURIComponent(returnUrl)}&cancel_url=${encodeURIComponent(cancelUrl)}`;
    await updateTransitBookingPaymentByRef(booking.reference, { payment_method: 'doku_sandbox' }, useMemory);

    return res.json({
      success: true,
      mode: 'local_simulator',
      payment_url: simulatorUrl,
      reference: booking.reference,
      amount: Number(booking.amount || 0),
      booking,
    });
  } catch (err) {
    console.error('Error in POST /api/transit/bookings/:reference/doku-checkout:', err);
    res.status(500).json({ error: 'Gagal membuat sesi pembayaran DOKU.' });
  }
});

// GET Built-in DOKU Sandbox Checkout Simulator Page (disabled unless ALLOW_DOKU_SIMULATOR=true)
app.get('/api/transit/doku/sandbox-checkout/:reference', async (req, res) => {
  try {
    const doku = getDokuConfig();
    if (!doku.allowSimulator) {
      return res.status(403).send('Sandbox simulator dinonaktifkan.');
    }
    const reference = String(req.params.reference || '').trim();
    const returnUrl = String(req.query.return_url || '/transit');
    const cancelUrl = String(req.query.cancel_url || '/transit');

    const { booking: b } = await findTransitBookingByRef(reference);
    if (!b) {
      return res.status(404).send('Booking tidak ditemukan.');
    }
    const amountFormatted = `Rp ${Number(b.amount || 0).toLocaleString('id-ID')}`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>DOKU Checkout Sandbox — ${b.reference}</title>
  <style>
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
    body { margin: 0; min-height: 100vh; background: #0b1020; color: #f8fafc; display: flex; align-items: center; justify-content: center; padding: 20px; }
    .card { width: 100%; max-width: 460px; background: #12192e; border: 1px solid rgba(255,255,255,0.12); border-radius: 20px; overflow: hidden; box-shadow: 0 24px 60px rgba(0,0,0,0.45); }
    .hdr { background: linear-gradient(135deg, #e11d48, #be123c); padding: 18px 22px; display: flex; justify-content: space-between; align-items: center; }
    .hdr h1 { margin: 0; font-size: 17px; font-weight: 900; letter-spacing: 0.4px; }
    .badge { background: rgba(0,0,0,0.28); padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
    .body { padding: 22px; }
    .summary { background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 14px; margin-bottom: 18px; font-size: 13px; }
    .row { display: flex; justify-content: space-between; margin: 6px 0; color: #cbd5e1; }
    .row strong { color: #fff; }
    .total { border-top: 1px solid rgba(255,255,255,0.1); margin-top: 10px; padding-top: 10px; font-size: 16px; }
    .total strong { color: #fbbf24; font-size: 18px; }
    .channels { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 18px; }
    .ch { background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12); border-radius: 12px; padding: 10px 12px; color: #e2e8f0; cursor: pointer; font-size: 12px; font-weight: 700; text-align: left; }
    .ch.active { border-color: #fbbf24; background: rgba(251,191,36,0.15); color: #fde68a; }
    .btn { width: 100%; padding: 13px; border: none; border-radius: 12px; font-weight: 800; font-size: 13px; cursor: pointer; margin-bottom: 8px; }
    .btn-pay { background: #10b981; color: #052e16; }
    .btn-pay:hover { background: #34d399; }
    .btn-cancel { background: rgba(255,255,255,0.08); color: #cbd5e1; }
    .note { font-size: 11px; color: #94a3b8; text-align: center; margin-top: 10px; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <h1>DOKU Checkout</h1>
      <span class="badge">SANDBOX SIMULATOR</span>
    </div>
    <div class="body">
      <div class="summary">
        <div class="row"><span>Invoice</span><strong>${b.reference}</strong></div>
        <div class="row"><span>Kamar</span><strong>${b.room_name} (${b.duration_hours} Jam)</strong></div>
        <div class="row"><span>Tamu</span><strong>${b.guest_name}</strong></div>
        <div class="row"><span>Check-In</span><strong>${b.check_in_date} ${b.check_in_time}</strong></div>
        <div class="row total"><span>Total Bayar</span><strong>${amountFormatted}</strong></div>
      </div>

      <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;">Pilih Channel Pembayaran Simulasi:</div>
      <div class="channels" id="channels">
        <button type="button" class="ch active" data-ch="qris">QRIS (Instan)</button>
        <button type="button" class="ch" data-ch="bca_va">BCA Virtual Account</button>
        <button type="button" class="ch" data-ch="mandiri_va">Mandiri VA</button>
        <button type="button" class="ch" data-ch="ewallet">OVO / DANA / ShopeePay</button>
      </div>

      <button type="button" class="btn btn-pay" id="payBtn">Simulasi Bayar Sukses (PAID)</button>
      <button type="button" class="btn btn-cancel" id="cancelBtn">Batalkan &amp; Kembali</button>

      <p class="note">
        Mode Simulator Lokal aktif karena <code>DOKU_CLIENT_ID</code> &amp; <code>DOKU_SECRET_KEY</code> belum diisi di <code>.env</code>.<br/>
        Isi kredensial DOKU Sandbox di <code>.env</code> untuk langsung terhubung ke <code>api-sandbox.doku.com</code>.
      </p>
    </div>
  </div>
  <script>
    let selectedChannel = 'qris';
    document.querySelectorAll('.ch').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.ch').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedChannel = btn.dataset.ch;
      });
    });
    document.getElementById('payBtn').addEventListener('click', async () => {
      const btn = document.getElementById('payBtn');
      btn.disabled = true;
      btn.textContent = 'Memverifikasi pembayaran...';
      try {
        const r = await fetch('/api/transit/doku/sandbox-complete/${encodeURIComponent(b.reference)}', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: selectedChannel })
        });
        if (!r.ok) throw new Error('Gagal konfirmasi');
        window.location.href = ${JSON.stringify(returnUrl)};
      } catch (e) {
        alert('Gagal mensimulasikan pembayaran: ' + e.message);
        btn.disabled = false;
        btn.textContent = 'Simulasi Bayar Sukses (PAID)';
      }
    });
    document.getElementById('cancelBtn').addEventListener('click', () => {
      window.location.href = ${JSON.stringify(cancelUrl)};
    });
  </script>
</body>
</html>`);
  } catch (err) {
    console.error('Error in GET /api/transit/doku/sandbox-checkout/:reference:', err);
    res.status(500).send('Terjadi kesalahan pada simulator DOKU.');
  }
});

// POST Complete Local Sandbox Payment (disabled unless ALLOW_DOKU_SIMULATOR=true)
app.post('/api/transit/doku/sandbox-complete/:reference', async (req, res) => {
  try {
    const doku = getDokuConfig();
    if (!doku.allowSimulator) {
      return res.status(403).json({ error: 'Sandbox simulator dinonaktifkan.' });
    }
    const reference = String(req.params.reference || '').trim();
    const channel = String(req.body?.channel || 'qris').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const { booking, useMemory } = await findTransitBookingByRef(reference);
    if (!booking) {
      return res.status(404).json({ error: 'Booking tidak ditemukan.' });
    }
    const nextStatus = booking.status === 'pending' ? 'confirmed' : booking.status;
    const updated = await updateTransitBookingPaymentByRef(
      reference,
      { payment_status: 'paid', status: nextStatus, payment_method: `doku_${channel || 'qris'}` },
      useMemory
    );
    res.json({ success: true, booking: updated });
  } catch (err) {
    console.error('Error in POST /api/transit/doku/sandbox-complete/:reference:', err);
    res.status(500).json({ error: 'Gagal menyelesaikan simulasi pembayaran.' });
  }
});

// POST Official DOKU Notification Webhook for Transit Bookings
app.post('/api/transit/doku/webhook', async (req, res) => {
  try {
    const doku = getDokuConfig();
    const invoiceNumber = String(req.body?.order?.invoice_number || '').trim();
    const txStatus = String(req.body?.transaction?.status || '').trim().toUpperCase();
    const channelId = String(req.body?.channel?.id || 'doku').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');

    console.log('[DOKU Transit Webhook]', { invoiceNumber, txStatus, channelId });

    if (doku.isConfigured && req.headers['signature']) {
      const requestId = String(req.headers['request-id'] || '');
      const timestamp = String(req.headers['request-timestamp'] || '');
      const targetPath = '/api/transit/doku/webhook';
      const { signature: expectedSig } = buildDokuSignature({
        clientId: doku.clientId,
        secretKey: doku.secretKey,
        requestId,
        timestamp,
        targetPath,
        bodyString: JSON.stringify(req.body || {}),
      });
      if (String(req.headers['signature']) !== expectedSig) {
        console.warn('[DOKU Transit Webhook] Signature mismatch for', invoiceNumber);
      }
    }

    if (invoiceNumber && txStatus === 'SUCCESS') {
      const { booking, useMemory } = await findTransitBookingByRef(invoiceNumber);
      if (booking) {
        const nextStatus = booking.status === 'pending' ? 'confirmed' : booking.status;
        await updateTransitBookingPaymentByRef(
          invoiceNumber,
          { payment_status: 'paid', status: nextStatus, payment_method: `doku_${channelId}` },
          useMemory
        );
      }
    }

    res.status(200).json({ status: 'OK' });
  } catch (err) {
    console.error('Error in POST /api/transit/doku/webhook:', err);
    res.status(500).json({ error: 'Webhook error' });
  }
});

// GET Public Booking Status (auto-verifies with DOKU Status API when configured)
app.get('/api/transit/bookings/:reference/status', async (req, res) => {
  try {
    const reference = String(req.params.reference || '').trim();
    let { booking, useMemory } = await findTransitBookingByRef(reference);
    if (!booking) {
      return res.status(404).json({ error: 'Pesanan transit tidak ditemukan.' });
    }
    const doku = getDokuConfig();

    // If still unpaid and real DOKU credentials are configured, query DOKU Order Status API directly
    // (enables localhost testing without requiring a public webhook tunnel!)
    if (booking.payment_status !== 'paid' && doku.isConfigured) {
      try {
        const targetPath = `/orders/v1/status/${encodeURIComponent(reference)}`;
        const requestId = `CHK-${reference}-${Date.now()}`;
        const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
        const { signature } = buildDokuSignature({
          clientId: doku.clientId,
          secretKey: doku.secretKey,
          requestId,
          timestamp,
          targetPath,
        });
        const statusRes = await fetch(`${doku.baseUrl}${targetPath}`, {
          method: 'GET',
          headers: {
            'Client-Id': doku.clientId,
            'Request-Id': requestId,
            'Request-Timestamp': timestamp,
            'Signature': signature,
          },
        });
        const statusData = await statusRes.json().catch(() => null);
        const txStatus = String(statusData?.transaction?.status || '').toUpperCase();
        if (statusRes.ok && txStatus === 'SUCCESS') {
          const channelId = String(statusData?.channel?.id || 'doku').toLowerCase().replace(/[^a-z0-9_]/g, '_');
          const nextStatus = booking.status === 'pending' ? 'confirmed' : booking.status;
          booking = await updateTransitBookingPaymentByRef(
            reference,
            { payment_status: 'paid', status: nextStatus, payment_method: `doku_${channelId}` },
            useMemory
          );
        }
      } catch (checkErr) {
        console.warn('[DOKU Status Sync Warning]', checkErr.message);
      }
    }

    res.json({
      booking,
      doku_configured: doku.isConfigured,
      doku_mode: doku.isConfigured ? doku.env : 'local_simulator',
    });
  } catch (err) {
    console.error('Error in GET /api/transit/bookings/:reference/status:', err);
    res.status(500).json({ error: 'Gagal memeriksa status pembayaran.' });
  }
});

// GET Transit Bookings (Admin Dashboard — branch-scoped automatically)
app.get('/api/transit/bookings', requireTransitAdmin, async (req, res) => {
  try {
    const { status, payment_status, duration_hours, search, promo_reason } = req.query;
    const branchId = resolveEffectiveBranchId(req);
    const conditions = [];
    const params = [];

    if (branchId) {
      conditions.push('(branch_id = ? OR room_id IN (SELECT id FROM transit_rooms WHERE branch_id = ?))');
      params.push(branchId, branchId);
    }
    if (status && status !== 'all') {
      conditions.push('status = ?');
      params.push(status);
    }
    if (payment_status && payment_status !== 'all') {
      conditions.push('payment_status = ?');
      params.push(payment_status);
    }
    if (duration_hours && duration_hours !== 'all') {
      conditions.push('duration_hours = ?');
      params.push(Number(duration_hours));
    }
    if (promo_reason && String(promo_reason).trim() && promo_reason !== 'all') {
      const pr = String(promo_reason).trim();
      if (pr === '__has_promo__') {
        conditions.push("(promo_reason IS NOT NULL AND TRIM(promo_reason) <> '')");
      } else {
        conditions.push('LOWER(COALESCE(promo_reason, "")) LIKE ?');
        params.push(`%${pr.toLowerCase()}%`);
      }
    }
    if (search && String(search).trim()) {
      const q = `%${String(search).trim()}%`;
      conditions.push('(reference LIKE ? OR guest_name LIKE ? OR guest_phone LIKE ? OR room_name LIKE ? OR COALESCE(promo_reason, "") LIKE ?)');
      params.push(q, q, q, q, q);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT * FROM transit_bookings ${whereClause} ORDER BY created_at DESC LIMIT 300`,
      params
    );
    res.json(rows);
  } catch (err) {
    console.error('Error in GET /api/transit/bookings:', err);
    res.status(500).json({ error: 'Gagal memuat pesanan transit.' });
  }
});

// PATCH Update Transit Booking Status / Payment Status / Early Check-In / Extend (Admin Front Office)
app.patch('/api/transit/bookings/:id', requireTransitAdmin, async (req, res) => {
  try {
    const bookingId = Number(req.params.id);
    const {
      status, payment_status, payment_method, notes, guest_id_number, extend_hours,
      check_in_date, check_in_time, check_out_at, adjust_to_checkin_time,
      guest_name, guest_phone, guest_email, amount, duration_hours, promo_reason
    } = req.body;
    const [existing] = await pool.query('SELECT * FROM transit_bookings WHERE id = ?', [bookingId]);
    if (existing.length === 0) return res.status(404).json({ error: 'Pesanan transit tidak ditemukan.' });
    const prev = existing[0];

    // Enforce strict branch scoping for branch-assigned admins/cashiers
    const adminBranchId = req.transitAdmin?.branch_id ? Number(req.transitAdmin.branch_id) : null;
    if (adminBranchId) {
      let bookingBranchId = prev.branch_id ? Number(prev.branch_id) : null;
      if (!bookingBranchId && prev.room_id) {
        const [rRows] = await pool.query('SELECT branch_id FROM transit_rooms WHERE id = ? LIMIT 1', [prev.room_id]);
        if (rRows.length > 0 && rRows[0].branch_id) bookingBranchId = Number(rRows[0].branch_id);
      }
      if (bookingBranchId && bookingBranchId !== adminBranchId) {
        return res.status(403).json({ error: 'Akses ditolak. Anda hanya dapat mengelola pesanan di cabang Anda.' });
      }
    }

    const pad = (n) => String(n).padStart(2, '0');
    const formatDateOnly = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
    const formatTimeOnly = (dt) => `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
    const formatDateTimeShort = (dt) => `${formatDateOnly(dt)} ${formatTimeOnly(dt)}`;
    const formatDateTimeSql = (dt) => `${formatDateTimeShort(dt)}:${pad(dt.getSeconds())}`;

    let nextGuestName = prev.guest_name;
    let nextGuestPhone = prev.guest_phone;
    let nextGuestEmail = prev.guest_email;
    let nextPromoReason = prev.promo_reason;
    let nextDuration = Number(prev.duration_hours);
    let nextAmount = Number(prev.amount);
    let nextCheckInDate = prev.check_in_date;
    let nextCheckInTime = prev.check_in_time;
    let nextCheckOutAt = prev.check_out_at;
    let nextNotes = notes !== undefined ? notes : prev.notes;
    let customActualCheckIn = null;

    const nextStatus = status !== undefined ? status : prev.status;
    const isCashier = String(req.transitAdmin?.role || '').toLowerCase() === 'cashier';
    const hasAdminHistoryFields =
      guest_name !== undefined ||
      guest_phone !== undefined ||
      guest_email !== undefined ||
      amount !== undefined ||
      duration_hours !== undefined ||
      check_out_at !== undefined ||
      promo_reason !== undefined;

    if (isCashier && hasAdminHistoryFields) {
      return res.status(403).json({ error: 'Akses ditolak. Hanya Admin/Owner yang diizinkan mengubah nominal, nama tamu, atau riwayat pembayaran.' });
    }
    if (isCashier && prev.payment_status === 'paid' && payment_status === 'unpaid') {
      return res.status(403).json({ error: 'FO / Cashier tidak diizinkan mengubah status Lunas kembali menjadi Unpaid.' });
    }

    // Apply Admin/Owner direct history & payment edits
    if (!isCashier) {
      if (guest_name !== undefined && String(guest_name).trim()) {
        nextGuestName = String(guest_name).trim();
      }
      if (guest_phone !== undefined && String(guest_phone).trim()) {
        nextGuestPhone = String(guest_phone).trim();
      }
      if (guest_email !== undefined) {
        nextGuestEmail = String(guest_email).trim() || null;
      }
      if (amount !== undefined && amount !== '' && !isNaN(Number(amount)) && Number(amount) >= 0) {
        nextAmount = Math.round(Number(amount));
      }
      if (duration_hours !== undefined && !isNaN(Number(duration_hours)) && Number(duration_hours) > 0) {
        nextDuration = Number(duration_hours);
      }
      if (promo_reason !== undefined) {
        nextPromoReason = String(promo_reason).trim() || null;
      }
    }
    const setCheckInNow = nextStatus === 'checked_in' && prev.status !== 'checked_in';
    const setCheckOutNow = nextStatus === 'checked_out' && prev.status !== 'checked_out';

    // Early Check-In / Custom Check-In Time Adjustment:
    // If guest already paid for a certain duration and checks in early (or FO specifies custom check-in time),
    // shift check_in_date, check_in_time, actual_check_in, and recalculate check_out_at = checkIn + duration_hours.
    const hasCustomTimeInput = Boolean((check_in_date && String(check_in_date).trim()) || (check_in_time && String(check_in_time).trim()));
    let shouldAdjustCheckIn = Boolean(adjust_to_checkin_time || hasCustomTimeInput);

    if (setCheckInNow && !shouldAdjustCheckIn) {
      // Auto-detect early check-in when checking in before scheduled time
      try {
        const scheduledDt = new Date(`${prev.check_in_date}T${prev.check_in_time}:00`);
        const nowDt = new Date();
        if (!isNaN(scheduledDt.getTime()) && nowDt.getTime() < scheduledDt.getTime()) {
          shouldAdjustCheckIn = true;
        }
      } catch {}
    }

    if (shouldAdjustCheckIn) {
      const nowDt = new Date();
      const targetDate = (check_in_date && String(check_in_date).trim()) || formatDateOnly(nowDt);
      const targetTime = (check_in_time && String(check_in_time).trim()) || formatTimeOnly(nowDt);
      const effectiveStart = new Date(`${targetDate}T${targetTime}:00`);
      if (!isNaN(effectiveStart.getTime())) {
        nextCheckInDate = formatDateOnly(effectiveStart);
        nextCheckInTime = formatTimeOnly(effectiveStart);
        const newEnd = new Date(effectiveStart.getTime() + nextDuration * 60 * 60 * 1000);
        nextCheckOutAt = formatDateTimeShort(newEnd);
        customActualCheckIn = formatDateTimeSql(effectiveStart);

        const prevSchedule = `${prev.check_in_date || ''} ${prev.check_in_time || ''}`.trim();
        const nextSchedule = `${nextCheckInDate} ${nextCheckInTime}`.trim();
        if (prevSchedule !== nextSchedule) {
          const auditTag = `[Check-In Disesuaikan: ${prevSchedule} -> ${nextSchedule}, Check-Out ${nextCheckOutAt}]`;
          const baseNote = nextNotes ? String(nextNotes).trim() : '';
          if (!baseNote.includes(auditTag)) {
            nextNotes = baseNote ? `${baseNote}\n${auditTag}` : auditTag;
          }
        }
      }
    }

    // Optional Front Desk Stay Extension (+3h / +6h / +12h / +24h)
    if (extend_hours && Number(extend_hours) > 0) {
      const addHrs = Number(extend_hours);
      nextDuration += addHrs;
      if (prev.room_id) {
        const [roomRows] = await pool.query('SELECT * FROM transit_rooms WHERE id = ? LIMIT 1', [prev.room_id]);
        if (roomRows.length > 0) {
          const r = roomRows[0];
          const extraPrice =
            addHrs === 3 ? Number(r.price_3h || 0) :
            addHrs === 6 ? Number(r.price_6h || 0) :
            addHrs === 12 ? Number(r.price_12h || 0) :
            addHrs === 24 ? Number(r.price_24h || 0) :
            Math.round((Number(r.price_3h || 100000) / 3) * addHrs);
          nextAmount += extraPrice;
        }
      }
      try {
        const baseStr = nextCheckOutAt
          ? String(nextCheckOutAt).replace(' ', 'T')
          : `${nextCheckInDate}T${nextCheckInTime}:00`;
        const baseDt = new Date(baseStr);
        if (!isNaN(baseDt.getTime())) {
          const newEnd = new Date(baseDt.getTime() + addHrs * 60 * 60 * 1000);
          nextCheckOutAt = formatDateTimeShort(newEnd);
        }
      } catch {}
    }

    // If Admin explicitly provided a custom check_out_at string, respect it after auto-adjustments
    if (!isCashier && check_out_at !== undefined && String(check_out_at).trim()) {
      nextCheckOutAt = String(check_out_at).trim();
    }

    await pool.query(
      `UPDATE transit_bookings
       SET status = ?, payment_status = ?, payment_method = ?, notes = ?,
           guest_name = ?, guest_phone = ?, guest_email = ?, guest_id_number = ?, promo_reason = ?,
           duration_hours = ?, amount = ?, check_in_date = ?, check_in_time = ?, check_out_at = ?, handled_by = ?,
           actual_check_in = CASE
             WHEN ? IS NOT NULL THEN ?
             WHEN ? THEN NOW()
             ELSE actual_check_in
           END,
           actual_check_out = CASE WHEN ? THEN NOW() ELSE actual_check_out END
       WHERE id = ?`,
      [
        nextStatus,
        payment_status !== undefined ? payment_status : prev.payment_status,
        payment_method !== undefined ? payment_method : prev.payment_method,
        nextNotes,
        nextGuestName,
        nextGuestPhone,
        nextGuestEmail,
        guest_id_number !== undefined ? guest_id_number : prev.guest_id_number,
        nextPromoReason,
        nextDuration,
        nextAmount,
        nextCheckInDate,
        nextCheckInTime,
        nextCheckOutAt,
        req.transitAdmin?.name || req.transitAdmin?.username || prev.handled_by,
        customActualCheckIn,
        customActualCheckIn,
        setCheckInNow ? 1 : 0,
        setCheckOutNow ? 1 : 0,
        bookingId
      ]
    );

    // Sync room_status automatically for Front Office workflow
    if (prev.room_id) {
      if (setCheckInNow) {
        await pool.query("UPDATE transit_rooms SET room_status = 'occupied' WHERE id = ?", [prev.room_id]);
      } else if (setCheckOutNow) {
        await pool.query("UPDATE transit_rooms SET room_status = 'dirty' WHERE id = ?", [prev.room_id]);
      } else if (nextStatus === 'cancelled' && prev.status === 'checked_in') {
        await pool.query("UPDATE transit_rooms SET room_status = 'available' WHERE id = ?", [prev.room_id]);
      }
    }

    const [updated] = await pool.query('SELECT * FROM transit_bookings WHERE id = ?', [bookingId]);
    res.json(updated[0]);
  } catch (err) {
    console.error('Error in PATCH /api/transit/bookings/:id:', err);
    res.status(500).json({ error: 'Gagal memperbarui status pesanan transit.' });
  }
});

// PATCH Quick Room Housekeeping/Front-Desk Status
app.patch('/api/transit/rooms/:id/status', requireTransitAdmin, async (req, res) => {
  try {
    const roomId = Number(req.params.id);
    const { room_status, is_available } = req.body;
    const allowed = ['available', 'occupied', 'dirty', 'maintenance'];
    if (room_status && !allowed.includes(room_status)) {
      return res.status(400).json({ error: 'Status kamar tidak valid.' });
    }
    const [existingRoom] = await pool.query('SELECT * FROM transit_rooms WHERE id = ? LIMIT 1', [roomId]);
    if (existingRoom.length === 0) return res.status(404).json({ error: 'Kamar tidak ditemukan.' });
    const adminBranchId = req.transitAdmin?.branch_id ? Number(req.transitAdmin.branch_id) : null;
    if (adminBranchId && Number(existingRoom[0].branch_id) !== adminBranchId) {
      return res.status(403).json({ error: 'Akses ditolak. Anda hanya dapat mengubah status kamar di cabang Anda.' });
    }
    const nextAvailable =
      is_available !== undefined
        ? (is_available ? 1 : 0)
        : (room_status === 'maintenance' ? 0 : 1);

    await pool.query(
      'UPDATE transit_rooms SET room_status = COALESCE(?, room_status), is_available = ? WHERE id = ?',
      [room_status || null, nextAvailable, roomId]
    );
    const [rows] = await pool.query('SELECT * FROM transit_rooms WHERE id = ?', [roomId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Kamar tidak ditemukan.' });
    res.json(formatTransitRoomRow(rows[0]));
  } catch (err) {
    console.error('Error in PATCH /api/transit/rooms/:id/status:', err);
    res.status(500).json({ error: 'Gagal memperbarui status kamar.' });
  }
});

// POST Front Desk Walk-In / Manual Reservation (Admin)
app.post('/api/transit/admin/walkin', requireTransitAdmin, async (req, res) => {
  try {
    const {
      room_id, guest_name, guest_phone, guest_email, guest_id_number,
      duration_hours, check_in_date, check_in_time,
      payment_method, payment_status, status, source, notes,
      custom_amount, promo_reason
    } = req.body;

    const validDurations = [3, 6, 12, 24];
    const dur = Number(duration_hours);
    if (!room_id || !guest_name || !guest_phone || !validDurations.includes(dur)) {
      return res.status(400).json({ error: 'Kamar, nama tamu, nomor HP, dan paket durasi (3/6/12/24 jam) wajib diisi.' });
    }

    const [roomRows] = await pool.query('SELECT * FROM transit_rooms WHERE id = ? LIMIT 1', [Number(room_id)]);
    if (roomRows.length === 0) return res.status(404).json({ error: 'Kamar transit tidak ditemukan.' });
    const room = formatTransitRoomRow(roomRows[0]);
    const adminBranchId = req.transitAdmin?.branch_id ? Number(req.transitAdmin.branch_id) : null;
    if (adminBranchId && Number(room.branch_id) !== adminBranchId) {
      return res.status(403).json({ error: 'Akses ditolak. Anda hanya dapat membuat reservasi untuk kamar di cabang Anda.' });
    }

    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const finalDate = check_in_date || `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const finalTime = check_in_time || `${pad(now.getHours())}:${pad(now.getMinutes())}`;

    const [pricingRules] = await pool.query('SELECT * FROM transit_pricing_rules WHERE is_active = 1');
    const resolvedPrice = resolveDynamicTransitPrice(room, dur, finalDate, finalTime, pricingRules);
    const standardAmount = Number(resolvedPrice.price || 0);
    let amount = standardAmount;
    let isCustomPrice = 0;
    let finalPromoReason = promo_reason ? String(promo_reason).trim() : null;

    if (custom_amount !== undefined && custom_amount !== null && String(custom_amount).trim() !== '') {
      const parsedCustom = Number(custom_amount);
      if (isNaN(parsedCustom) || parsedCustom <= 0) {
        return res.status(400).json({ error: 'Harga custom harus berupa angka lebih dari 0.' });
      }
      if (parsedCustom !== standardAmount) {
        if (!finalPromoReason || finalPromoReason.length < 3) {
          return res.status(400).json({ error: 'Alasan promo / harga custom wajib diisi (minimal 3 karakter).' });
        }
        const isCashier = String(req.transitAdmin?.role || '').toLowerCase() === 'cashier';
        const minAllowedForFo = Math.round(standardAmount * 0.7);
        if (isCashier && standardAmount > 0 && parsedCustom < minAllowedForFo) {
          return res.status(403).json({
            error: `FO / Cashier maksimal diskon 30% (harga minimum Rp ${minAllowedForFo.toLocaleString('id-ID')}). Hubungi Admin/Owner untuk diskon lebih besar.`
          });
        }
        amount = parsedCustom;
        isCustomPrice = 1;
      }
    }

    let checkOutAt = '';
    try {
      const startDt = new Date(`${finalDate}T${finalTime}:00`);
      if (!isNaN(startDt.getTime())) {
        const endDt = new Date(startDt.getTime() + dur * 60 * 60 * 1000);
        checkOutAt = `${endDt.getFullYear()}-${pad(endDt.getMonth() + 1)}-${pad(endDt.getDate())} ${pad(endDt.getHours())}:${pad(endDt.getMinutes())}`;
      }
    } catch {}

    const dateTag = String(finalDate).replace(/-/g, '');
    const randTag = Math.random().toString(36).substring(2, 6).toUpperCase();
    const reference = `TRS-${dateTag}-${randTag}`;
    const bookingStatus = status || 'checked_in';
    const payStatus = payment_status || (bookingStatus === 'checked_in' ? 'paid' : 'unpaid');
    const handledBy = req.transitAdmin?.name || req.transitAdmin?.username || 'Admin';

    const [result] = await pool.query(
      `INSERT INTO transit_bookings
        (reference, branch_id, room_id, room_name, location, guest_name, guest_phone, guest_email, guest_id_number, duration_hours, check_in_date, check_in_time, check_out_at, amount, original_amount, is_custom_price, promo_reason, payment_method, payment_status, status, source, handled_by, actual_check_in, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'checked_in' THEN NOW() ELSE NULL END, ?)`,
      [
        reference, room.branch_id || req.transitAdmin?.branch_id || null, room.id, room.name, room.location,
        String(guest_name).trim(), String(guest_phone).trim(),
        guest_email ? String(guest_email).trim() : null,
        guest_id_number ? String(guest_id_number).trim() : null,
        dur, finalDate, finalTime, checkOutAt, amount, standardAmount, isCustomPrice, finalPromoReason,
        payment_method || 'qris', payStatus, bookingStatus,
        source || 'walk_in', handledBy, bookingStatus,
        notes ? String(notes).trim() : null
      ]
    );

    if (bookingStatus === 'checked_in') {
      await pool.query("UPDATE transit_rooms SET room_status = 'occupied' WHERE id = ?", [room.id]);
    }

    const [created] = await pool.query('SELECT * FROM transit_bookings WHERE id = ?', [result.insertId]);
    res.status(201).json(created[0]);
  } catch (err) {
    console.error('Error in POST /api/transit/admin/walkin:', err);
    res.status(500).json({ error: 'Gagal membuat reservasi front office.' });
  }
});

// GET Transit Branches (Admin — strictly scoped to assigned branch if configured)
app.get('/api/transit/admin/branches', requireTransitAdmin, async (req, res) => {
  try {
    const adminBranchId = req.transitAdmin?.branch_id ? Number(req.transitAdmin.branch_id) : null;
    const whereClause = adminBranchId ? 'WHERE b.id = ?' : '';
    const params = adminBranchId ? [adminBranchId] : [];
    const [rows] = await pool.query(
      `SELECT b.*,
        (SELECT COUNT(*) FROM transit_rooms r WHERE r.branch_id = b.id) AS rooms_count,
        (SELECT COUNT(*) FROM admins a WHERE a.branch_id = b.id) AS admins_count
       FROM transit_branches b
       ${whereClause}
       ORDER BY b.id ASC`,
      params
    );
    res.json(rows.map((r) => ({ ...r, is_active: Boolean(r.is_active) })));
  } catch (err) {
    console.error('Error in GET /api/transit/admin/branches:', err);
    res.status(500).json({ error: 'Gagal memuat daftar cabang.' });
  }
});

// POST Create Transit Branch (Manager Only)
app.post('/api/transit/admin/branches', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const { name, city, address, phone } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Nama cabang wajib diisi.' });
    }
    const [result] = await pool.query(
      'INSERT INTO transit_branches (name, city, address, phone, is_active) VALUES (?, ?, ?, ?, 1)',
      [String(name).trim(), city || 'Jakarta', address || '', phone || '']
    );
    const [rows] = await pool.query('SELECT * FROM transit_branches WHERE id = ?', [result.insertId]);
    res.status(201).json({ ...rows[0], is_active: Boolean(rows[0].is_active), rooms_count: 0, admins_count: 0 });
  } catch (err) {
    console.error('Error in POST /api/transit/admin/branches:', err);
    res.status(500).json({ error: 'Gagal menambahkan cabang.' });
  }
});

// PUT Update Transit Branch (Manager Only — syncs WhatsApp number to all rooms in branch)
app.put('/api/transit/admin/branches/:id', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const adminBranchId = req.transitAdmin?.branch_id ? Number(req.transitAdmin.branch_id) : null;
    if (adminBranchId && adminBranchId !== id) {
      return res.status(403).json({ error: 'Akses ditolak. Anda hanya dapat mengubah cabang Anda sendiri.' });
    }
    const [existing] = await pool.query('SELECT * FROM transit_branches WHERE id = ? LIMIT 1', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Cabang tidak ditemukan.' });
    }
    const prev = existing[0];
    const nextName = req.body.name !== undefined && String(req.body.name).trim() ? String(req.body.name).trim() : prev.name;
    const nextCity = req.body.city !== undefined ? String(req.body.city).trim() : prev.city;
    const nextAddress = req.body.address !== undefined ? String(req.body.address).trim() : prev.address;
    const rawPhone = req.body.phone !== undefined ? String(req.body.phone).trim() : prev.phone;
    const nextPhone = rawPhone ? normalizeWaPhone(rawPhone) : '';

    await pool.query(
      'UPDATE transit_branches SET name = ?, city = ?, address = ?, phone = ? WHERE id = ?',
      [nextName, nextCity, nextAddress, nextPhone, id]
    );

    // Automatically sync WhatsApp number to all rooms in this branch
    if (req.body.phone !== undefined && nextPhone) {
      await pool.query(
        'UPDATE transit_rooms SET whatsapp_number = ? WHERE branch_id = ?',
        [nextPhone, id]
      );
    }

    const [rows] = await pool.query(
      `SELECT b.*,
        (SELECT COUNT(*) FROM transit_rooms r WHERE r.branch_id = b.id) AS rooms_count,
        (SELECT COUNT(*) FROM admins a WHERE a.branch_id = b.id) AS admins_count
       FROM transit_branches b WHERE b.id = ? LIMIT 1`,
      [id]
    );
    res.json({ ...rows[0], is_active: Boolean(rows[0].is_active) });
  } catch (err) {
    console.error('Error in PUT /api/transit/admin/branches/:id:', err);
    res.status(500).json({ error: 'Gagal memperbarui cabang.' });
  }
});

// DELETE Transit Branch (Manager Only)
app.delete('/api/transit/admin/branches/:id', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const id = Number(req.params.id);
    await pool.query('UPDATE admins SET branch_id = NULL WHERE branch_id = ?', [id]);
    await pool.query('UPDATE transit_rooms SET branch_id = NULL WHERE branch_id = ?', [id]);
    await pool.query('DELETE FROM transit_branches WHERE id = ?', [id]);
    res.json({ success: true });
  } catch (err) {
    console.error('Error in DELETE /api/transit/admin/branches/:id:', err);
    res.status(500).json({ error: 'Gagal menghapus cabang.' });
  }
});

// GET Transit Pricing Rules (readable by all logged-in staff for live Walk-In price calculation)
app.get('/api/transit/admin/pricing-rules', requireTransitAdmin, async (req, res) => {
  try {
    const branchId = resolveEffectiveBranchId(req);
    const where = branchId ? 'WHERE (pr.branch_id IS NULL OR pr.branch_id = ?)' : '';
    const params = branchId ? [branchId] : [];
    const [rows] = await pool.query(
      `SELECT pr.*, b.name AS branch_name, r.name AS room_name, r.room_code
       FROM transit_pricing_rules pr
       LEFT JOIN transit_branches b ON b.id = pr.branch_id
       LEFT JOIN transit_rooms r ON r.id = pr.room_id
       ${where}
       ORDER BY pr.priority DESC, pr.id DESC`,
      params
    );
    res.json(
      rows.map((row) => ({
        ...row,
        branch_id: row.branch_id ? Number(row.branch_id) : null,
        room_id: row.room_id ? Number(row.room_id) : null,
        price_3h: row.price_3h ? Number(row.price_3h) : null,
        price_6h: row.price_6h ? Number(row.price_6h) : null,
        price_12h: row.price_12h ? Number(row.price_12h) : null,
        price_24h: row.price_24h ? Number(row.price_24h) : null,
        priority: Number(row.priority || 10),
        is_active: Boolean(row.is_active),
      }))
    );
  } catch (err) {
    console.error('Error in GET /api/transit/admin/pricing-rules:', err);
    res.status(500).json({ error: 'Gagal memuat aturan harga dinamis.' });
  }
});

// POST Create Transit Pricing Rule (Manager Only)
app.post('/api/transit/admin/pricing-rules', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const {
      name, branch_id, room_id, day_type, start_time, end_time,
      price_3h, price_6h, price_12h, price_24h, priority, is_active
    } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Nama aturan harga wajib diisi.' });
    }
    const safeDay = ['all', 'weekday', 'weekend'].includes(day_type) ? day_type : 'all';
    const finalBranch = req.transitAdmin?.branch_id ? Number(req.transitAdmin.branch_id) : (branch_id ? Number(branch_id) : null);
    const [result] = await pool.query(
      `INSERT INTO transit_pricing_rules
        (name, branch_id, room_id, day_type, start_time, end_time, price_3h, price_6h, price_12h, price_24h, priority, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(name).trim(),
        finalBranch,
        room_id ? Number(room_id) : null,
        safeDay,
        start_time || '00:00',
        end_time || '23:59',
        price_3h ? Number(price_3h) : null,
        price_6h ? Number(price_6h) : null,
        price_12h ? Number(price_12h) : null,
        price_24h ? Number(price_24h) : null,
        Number(priority || 10),
        is_active === false ? 0 : 1
      ]
    );
    const [rows] = await pool.query('SELECT * FROM transit_pricing_rules WHERE id = ?', [result.insertId]);
    res.status(201).json({ ...rows[0], is_active: Boolean(rows[0].is_active) });
  } catch (err) {
    console.error('Error in POST /api/transit/admin/pricing-rules:', err);
    res.status(500).json({ error: 'Gagal menambahkan aturan harga.' });
  }
});

// PUT Update Transit Pricing Rule (Manager Only)
app.put('/api/transit/admin/pricing-rules/:id', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await pool.query('SELECT * FROM transit_pricing_rules WHERE id = ?', [id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Aturan harga tidak ditemukan.' });
    const prev = existing[0];
    const b = req.body;
    const safeDay = b.day_type && ['all', 'weekday', 'weekend'].includes(b.day_type) ? b.day_type : prev.day_type;
    await pool.query(
      `UPDATE transit_pricing_rules
       SET name = ?, branch_id = ?, room_id = ?, day_type = ?, start_time = ?, end_time = ?,
           price_3h = ?, price_6h = ?, price_12h = ?, price_24h = ?, priority = ?, is_active = ?
       WHERE id = ?`,
      [
        b.name !== undefined ? String(b.name).trim() : prev.name,
        b.branch_id !== undefined ? (b.branch_id ? Number(b.branch_id) : null) : prev.branch_id,
        b.room_id !== undefined ? (b.room_id ? Number(b.room_id) : null) : prev.room_id,
        safeDay,
        b.start_time !== undefined ? b.start_time : prev.start_time,
        b.end_time !== undefined ? b.end_time : prev.end_time,
        b.price_3h !== undefined ? (b.price_3h ? Number(b.price_3h) : null) : prev.price_3h,
        b.price_6h !== undefined ? (b.price_6h ? Number(b.price_6h) : null) : prev.price_6h,
        b.price_12h !== undefined ? (b.price_12h ? Number(b.price_12h) : null) : prev.price_12h,
        b.price_24h !== undefined ? (b.price_24h ? Number(b.price_24h) : null) : prev.price_24h,
        b.priority !== undefined ? Number(b.priority) : prev.priority,
        b.is_active !== undefined ? (b.is_active ? 1 : 0) : prev.is_active,
        id
      ]
    );
    const [rows] = await pool.query('SELECT * FROM transit_pricing_rules WHERE id = ?', [id]);
    res.json({ ...rows[0], is_active: Boolean(rows[0].is_active) });
  } catch (err) {
    console.error('Error in PUT /api/transit/admin/pricing-rules/:id:', err);
    res.status(500).json({ error: 'Gagal memperbarui aturan harga.' });
  }
});

// DELETE Transit Pricing Rule (Manager Only)
app.delete('/api/transit/admin/pricing-rules/:id', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    await pool.query('DELETE FROM transit_pricing_rules WHERE id = ?', [Number(req.params.id)]);
    res.json({ success: true });
  } catch (err) {
    console.error('Error in DELETE /api/transit/admin/pricing-rules/:id:', err);
    res.status(500).json({ error: 'Gagal menghapus aturan harga.' });
  }
});

// GET Transit Admin Users (Manager Only)
app.get('/api/transit/admin/users', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT a.id, a.username, a.name, a.email, a.role, a.branch_id, b.name AS branch_name, a.is_active, a.created_at
       FROM admins a
       LEFT JOIN transit_branches b ON b.id = a.branch_id
       ORDER BY a.id ASC`
    );
    res.json(rows.map((r) => ({ ...r, branch_id: r.branch_id ? Number(r.branch_id) : null, is_active: Boolean(r.is_active) })));
  } catch (err) {
    console.error('Error in GET /api/transit/admin/users:', err);
    res.status(500).json({ error: 'Gagal memuat daftar user admin.' });
  }
});

// POST Create Transit Admin User (Manager Only)
app.post('/api/transit/admin/users', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const { username, password, name, email, role, branch_id } = req.body;
    if (!username || !password || !name) {
      return res.status(400).json({ error: 'Username, nama, dan password wajib diisi.' });
    }
    const safeRole = ['owner', 'admin', 'cashier'].includes(role) ? role : 'admin';
    const safeBranchId = branch_id ? Number(branch_id) : null;
    const hashed = bcrypt.hashSync(String(password), 10);
    const [result] = await pool.query(
      'INSERT INTO admins (username, password, name, email, role, branch_id, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
      [String(username).trim(), hashed, String(name).trim(), email ? String(email).trim() : null, safeRole, safeBranchId]
    );
    const [rows] = await pool.query(
      `SELECT a.id, a.username, a.name, a.email, a.role, a.branch_id, b.name AS branch_name, a.is_active, a.created_at
       FROM admins a LEFT JOIN transit_branches b ON b.id = a.branch_id WHERE a.id = ?`,
      [result.insertId]
    );
    res.status(201).json({ ...rows[0], branch_id: rows[0].branch_id ? Number(rows[0].branch_id) : null, is_active: Boolean(rows[0].is_active) });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Username admin sudah digunakan.' });
    }
    console.error('Error in POST /api/transit/admin/users:', err);
    res.status(500).json({ error: 'Gagal menambahkan user admin.' });
  }
});

// PUT Update Transit Admin User (Manager Only)
app.put('/api/transit/admin/users/:id', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const { name, email, role, branch_id, is_active, password } = req.body;
    const [existing] = await pool.query('SELECT * FROM admins WHERE id = ?', [userId]);
    if (existing.length === 0) return res.status(404).json({ error: 'User admin tidak ditemukan.' });
    const prev = existing[0];

    const safeRole = role && ['owner', 'admin', 'cashier'].includes(role) ? role : prev.role;
    const nextActive = is_active !== undefined ? (is_active ? 1 : 0) : prev.is_active;
    const nextBranchId = branch_id !== undefined ? (branch_id ? Number(branch_id) : null) : prev.branch_id;

    if (password && String(password).trim().length >= 4) {
      const hashed = bcrypt.hashSync(String(password).trim(), 10);
      await pool.query(
        'UPDATE admins SET name = ?, email = ?, role = ?, branch_id = ?, is_active = ?, password = ? WHERE id = ?',
        [name !== undefined ? String(name).trim() : prev.name, email !== undefined ? email : prev.email, safeRole, nextBranchId, nextActive, hashed, userId]
      );
    } else {
      await pool.query(
        'UPDATE admins SET name = ?, email = ?, role = ?, branch_id = ?, is_active = ? WHERE id = ?',
        [name !== undefined ? String(name).trim() : prev.name, email !== undefined ? email : prev.email, safeRole, nextBranchId, nextActive, userId]
      );
    }
    const [rows] = await pool.query(
      `SELECT a.id, a.username, a.name, a.email, a.role, a.branch_id, b.name AS branch_name, a.is_active, a.created_at
       FROM admins a LEFT JOIN transit_branches b ON b.id = a.branch_id WHERE a.id = ?`,
      [userId]
    );
    res.json({ ...rows[0], branch_id: rows[0].branch_id ? Number(rows[0].branch_id) : null, is_active: Boolean(rows[0].is_active) });
  } catch (err) {
    console.error('Error in PUT /api/transit/admin/users/:id:', err);
    res.status(500).json({ error: 'Gagal memperbarui user admin.' });
  }
});

// DELETE Transit Admin User (Manager Only)
app.delete('/api/transit/admin/users/:id', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (req.transitAdmin?.id === userId) {
      return res.status(400).json({ error: 'Anda tidak dapat menghapus akun admin yang sedang digunakan.' });
    }
    await pool.query('DELETE FROM admins WHERE id = ?', [userId]);
    res.json({ success: true });
  } catch (err) {
    console.error('Error in DELETE /api/transit/admin/users/:id:', err);
    res.status(500).json({ error: 'Gagal menghapus user admin.' });
  }
});

// GET Transit Financial & Front Office Reports (Manager Only, branch-scoped)
app.get('/api/transit/admin/reports', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const { start_date, end_date, start_time, end_time } = req.query;
    const branchId = resolveEffectiveBranchId(req);
    const conditions = [];
    const params = [];

    const safeStartTime = /^\d{2}:\d{2}$/.test(String(start_time || '')) ? String(start_time) : '00:00';
    const safeEndTime = /^\d{2}:\d{2}$/.test(String(end_time || '')) ? String(end_time) : '23:59';
    const wibDtExpr = 'DATE_ADD(created_at, INTERVAL 7 HOUR)';

    if (branchId) {
      conditions.push('(branch_id = ? OR room_id IN (SELECT id FROM transit_rooms WHERE branch_id = ?))');
      params.push(branchId, branchId);
    }
    if (start_date) {
      conditions.push(`${wibDtExpr} >= CONCAT(?, ' ', ?, ':00')`);
      params.push(String(start_date), safeStartTime);
    }
    if (end_date) {
      conditions.push(`${wibDtExpr} <= CONCAT(?, ' ', ?, ':59')`);
      params.push(String(end_date), safeEndTime);
    }
    if (!start_date && !end_date && (start_time || end_time)) {
      conditions.push(`DATE_FORMAT(${wibDtExpr}, '%H:%i') >= ? AND DATE_FORMAT(${wibDtExpr}, '%H:%i') <= ?`);
      params.push(safeStartTime, safeEndTime);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const isPaidSql = "LOWER(TRIM(COALESCE(payment_status, ''))) = 'paid' AND LOWER(TRIM(COALESCE(status, ''))) != 'cancelled'";
    const isUnpaidSql = "LOWER(TRIM(COALESCE(payment_status, ''))) != 'paid' AND LOWER(TRIM(COALESCE(status, ''))) != 'cancelled'";

    const [summaryRows] = await pool.query(`
      SELECT
        COUNT(*) AS total_bookings,
        SUM(CASE WHEN ${isPaidSql} THEN 1 ELSE 0 END) AS paid_count,
        SUM(CASE WHEN ${isPaidSql} THEN amount ELSE 0 END) AS paid_revenue,
        SUM(CASE WHEN ${isUnpaidSql} THEN amount ELSE 0 END) AS unpaid_revenue,
        SUM(CASE WHEN status = 'checked_in' THEN 1 ELSE 0 END) AS checked_in_count,
        SUM(CASE WHEN status = 'checked_out' THEN 1 ELSE 0 END) AS checked_out_count,
        SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_count,
        SUM(CASE WHEN source = 'walk_in' THEN 1 ELSE 0 END) AS walk_in_count,
        SUM(CASE WHEN source != 'walk_in' OR source IS NULL THEN 1 ELSE 0 END) AS online_count
      FROM transit_bookings
      ${where}
    `, params);

    const [byDuration] = await pool.query(`
      SELECT
        duration_hours,
        COUNT(*) AS bookings,
        SUM(CASE WHEN ${isPaidSql} THEN 1 ELSE 0 END) AS paid_bookings,
        SUM(CASE WHEN ${isPaidSql} THEN amount ELSE 0 END) AS paid_revenue,
        SUM(amount) AS gross_amount
      FROM transit_bookings
      ${where}
      GROUP BY duration_hours
      ORDER BY duration_hours ASC
    `, params);

    const [byPayment] = await pool.query(`
      SELECT
        COALESCE(NULLIF(payment_method, ''), 'whatsapp') AS payment_method,
        COUNT(*) AS bookings,
        SUM(CASE WHEN ${isPaidSql} THEN 1 ELSE 0 END) AS paid_bookings,
        SUM(CASE WHEN ${isPaidSql} THEN amount ELSE 0 END) AS paid_revenue
      FROM transit_bookings
      ${where}
      GROUP BY COALESCE(NULLIF(payment_method, ''), 'whatsapp')
      ORDER BY paid_revenue DESC
    `, params);

    const [byRoom] = await pool.query(`
      SELECT
        room_name,
        COUNT(*) AS bookings,
        SUM(CASE WHEN ${isPaidSql} THEN 1 ELSE 0 END) AS paid_bookings,
        SUM(CASE WHEN ${isPaidSql} THEN amount ELSE 0 END) AS paid_revenue
      FROM transit_bookings
      ${where}
      GROUP BY room_name
      ORDER BY paid_revenue DESC, bookings DESC
      LIMIT 15
    `, params);

    const [daily] = await pool.query(`
      SELECT
        DATE_FORMAT(${wibDtExpr}, '%Y-%m-%d') AS day,
        COUNT(*) AS bookings,
        SUM(CASE WHEN ${isPaidSql} THEN 1 ELSE 0 END) AS paid_bookings,
        SUM(CASE WHEN ${isPaidSql} THEN amount ELSE 0 END) AS paid_revenue
      FROM transit_bookings
      ${where}
      GROUP BY DATE_FORMAT(${wibDtExpr}, '%Y-%m-%d')
      ORDER BY day DESC
      LIMIT 31
    `, params);

    const [filteredBookings] = await pool.query(`
      SELECT *
      FROM transit_bookings
      ${where}
      ORDER BY created_at DESC
      LIMIT 2000
    `, params);

    const s = summaryRows[0] || {};
    const totalBookings = Number(s.total_bookings || 0);
    const paidCount = Number(s.paid_count || 0);
    const paidRevenue = Number(s.paid_revenue || 0);

    res.json({
      summary: {
        total_bookings: totalBookings,
        paid_count: paidCount,
        paid_revenue: paidRevenue,
        unpaid_revenue: Number(s.unpaid_revenue || 0),
        avg_order_value: paidCount > 0 ? Math.round(paidRevenue / paidCount) : 0,
        checked_in_count: Number(s.checked_in_count || 0),
        checked_out_count: Number(s.checked_out_count || 0),
        cancelled_count: Number(s.cancelled_count || 0),
        walk_in_count: Number(s.walk_in_count || 0),
        online_count: Number(s.online_count || 0),
      },
      by_duration: byDuration.map((r) => ({
        duration_hours: Number(r.duration_hours),
        bookings: Number(r.bookings),
        paid_bookings: Number(r.paid_bookings || 0),
        paid_revenue: Number(r.paid_revenue || 0),
        gross_amount: Number(r.gross_amount || 0),
      })),
      by_payment: byPayment.map((r) => ({
        payment_method: r.payment_method,
        bookings: Number(r.bookings),
        paid_bookings: Number(r.paid_bookings || 0),
        paid_revenue: Number(r.paid_revenue || 0),
      })),
      by_room: byRoom.map((r) => ({
        room_name: r.room_name,
        bookings: Number(r.bookings),
        paid_bookings: Number(r.paid_bookings || 0),
        paid_revenue: Number(r.paid_revenue || 0),
      })),
      daily: daily.map((r) => ({
        day: r.day,
        bookings: Number(r.bookings),
        paid_bookings: Number(r.paid_bookings || 0),
        paid_revenue: Number(r.paid_revenue || 0),
      })),
      bookings: filteredBookings,
    });
  } catch (err) {
    console.error('Error in GET /api/transit/admin/reports:', err);
    res.status(500).json({ error: 'Gagal memuat laporan transit.' });
  }
});

// DELETE Transit Booking (Manager Only)
app.delete('/api/transit/bookings/:id', requireTransitAdmin, requireTransitManager, async (req, res) => {
  try {
    const bookingId = Number(req.params.id);
    await pool.query('DELETE FROM transit_bookings WHERE id = ?', [bookingId]);
    res.json({ success: true });
  } catch (err) {
    console.error('Error in DELETE /api/transit/bookings/:id:', err);
    res.status(500).json({ error: 'Gagal menghapus pesanan transit.' });
  }
});

// GET Transit Dashboard Stats (Admin — branch-scoped)
app.get('/api/transit/admin/stats', requireTransitAdmin, async (req, res) => {
  try {
    const branchId = resolveEffectiveBranchId(req);
    const roomWhere = branchId ? 'WHERE branch_id = ?' : '';
    const roomParams = branchId ? [branchId] : [];
    const bookingWhere = branchId
      ? 'WHERE (branch_id = ? OR room_id IN (SELECT id FROM transit_rooms WHERE branch_id = ?))'
      : '';
    const bookingParams = branchId ? [branchId, branchId] : [];

    const [roomStats] = await pool.query(
      `SELECT COUNT(*) AS total_rooms, SUM(CASE WHEN is_available = 1 THEN 1 ELSE 0 END) AS available_rooms FROM transit_rooms ${roomWhere}`,
      roomParams
    );
    const [bookingStats] = await pool.query(`
      SELECT
        COUNT(*) AS total_bookings,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_bookings,
        SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed_bookings,
        SUM(CASE WHEN status = 'checked_in' THEN 1 ELSE 0 END) AS active_checkins,
        SUM(CASE WHEN status = 'checked_out' THEN 1 ELSE 0 END) AS completed_bookings,
        SUM(CASE WHEN LOWER(TRIM(COALESCE(payment_status, ''))) = 'paid' AND LOWER(TRIM(COALESCE(status, ''))) != 'cancelled' THEN amount ELSE 0 END) AS total_revenue,
        SUM(CASE WHEN DATE(DATE_ADD(created_at, INTERVAL 7 HOUR)) = DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR)) THEN 1 ELSE 0 END) AS today_bookings,
        SUM(CASE WHEN DATE(DATE_ADD(created_at, INTERVAL 7 HOUR)) = DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR)) AND LOWER(TRIM(COALESCE(payment_status, ''))) = 'paid' AND LOWER(TRIM(COALESCE(status, ''))) != 'cancelled' THEN amount ELSE 0 END) AS today_revenue,
        SUM(CASE WHEN duration_hours = 3 THEN 1 ELSE 0 END) AS count_3h,
        SUM(CASE WHEN duration_hours = 6 THEN 1 ELSE 0 END) AS count_6h,
        SUM(CASE WHEN duration_hours = 12 THEN 1 ELSE 0 END) AS count_12h,
        SUM(CASE WHEN duration_hours = 24 THEN 1 ELSE 0 END) AS count_24h
      FROM transit_bookings
      ${bookingWhere}
    `, bookingParams);
    res.json({
      total_rooms: Number(roomStats[0]?.total_rooms || 0),
      available_rooms: Number(roomStats[0]?.available_rooms || 0),
      total_bookings: Number(bookingStats[0]?.total_bookings || 0),
      pending_bookings: Number(bookingStats[0]?.pending_bookings || 0),
      confirmed_bookings: Number(bookingStats[0]?.confirmed_bookings || 0),
      active_checkins: Number(bookingStats[0]?.active_checkins || 0),
      completed_bookings: Number(bookingStats[0]?.completed_bookings || 0),
      total_revenue: Number(bookingStats[0]?.total_revenue || 0),
      today_bookings: Number(bookingStats[0]?.today_bookings || 0),
      today_revenue: Number(bookingStats[0]?.today_revenue || 0),
      breakdown: {
        '3h': Number(bookingStats[0]?.count_3h || 0),
        '6h': Number(bookingStats[0]?.count_6h || 0),
        '12h': Number(bookingStats[0]?.count_12h || 0),
        '24h': Number(bookingStats[0]?.count_24h || 0),
      }
    });
  } catch (err) {
    console.error('Error in GET /api/transit/admin/stats:', err);
    res.status(500).json({ error: 'Gagal memuat statistik transit.' });
  }
});

// Serve static files from the React app in production
if (process.env.NODE_ENV === 'production') {
  app.get(['/resort', '/resort/'], (req, res) => {
    const indexPath = path.join(__dirname, 'dist', 'index.html');
    const resortSchema = {
      '@context': 'https://schema.org',
      '@type': ['Hotel', 'Resort'],
      '@id': 'https://highlanderstay.com/resort#resort',
      name: 'Highlander Resort',
      alternateName: ['Resort Highlander', 'Highlanderstay Resort'],
      url: 'https://highlanderstay.com/resort',
      image: 'https://highlanderstay.com/resort-assets/building-main.jpeg',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Jalan Raya Curug Nangka, Kp. Sinar Wangi RT 05/RW 06, Desa Sukajaya',
        addressLocality: 'Ciapus, Bogor',
        addressRegion: 'Jawa Barat',
        postalCode: '16610',
        addressCountry: 'ID'
      }
    };

    let html = fs.readFileSync(indexPath, 'utf8');
    html = html
      .replace(/<title>.*?<\/title>/, '<title>Highlander Resort Bogor | Highlanderstay Resort Ciapus</title>')
      .replace(/<meta name="description"[^>]*>/, '<meta name="description" content="Pesan Highlander Resort di Ciapus, Bogor melalui Highlanderstay. Pilihan vila keluarga, kolam renang, dan lokasi dekat Curug Nangka." />')
      .replace(/<meta property="og:title"[^>]*>/, '<meta property="og:title" content="Highlander Resort Bogor | Highlanderstay Resort Ciapus" />')
      .replace(/<meta property="og:description"[^>]*>/, '<meta property="og:description" content="Vila keluarga dan kamar Resort Highlander di Ciapus, Bogor, dekat Curug Nangka." />')
      .replace(/<meta property="og:image"[^>]*>/, '<meta property="og:image" content="https://highlanderstay.com/resort-assets/building-main.jpeg" />')
      .replace('</head>', `<link rel="canonical" href="https://highlanderstay.com/resort" />\n    <meta property="og:url" content="https://highlanderstay.com/resort" />\n    <script id="jsonld-seo" type="application/ld+json">${JSON.stringify(resortSchema)}</script>\n  </head>`);

    res.type('html').send(html);
  });

  // Serve static files from dist directory
  app.use(express.static(path.join(__dirname, 'dist')));

  // Handle React routing, return all requests to React app
  app.get('/{*splat}', (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  });
}

// Start Express Server
app.listen(port, () => {
  console.log(`Express Server running on port ${port}`);
});
