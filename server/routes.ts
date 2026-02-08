import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "node:http";
import { storage } from "./storage";
import { insertUserSchema, loginSchema } from "@shared/schema";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.SESSION_SECRET || "mechanic-finder-secret-key";

function generateToken(userId: string): string {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: "7d" });
}

function authenticateToken(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
    (req as any).userId = decoded.userId;
    next();
  } catch {
    return res.status(403).json({ message: "Invalid or expired token" });
  }
}

export async function registerRoutes(app: Express): Promise<Server> {
  app.post("/api/auth/register", async (req: Request, res: Response) => {
    try {
      const parsed = insertUserSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid input", errors: parsed.error.flatten() });
      }

      const { email, username, password, fullName, phone } = parsed.data;

      const existingEmail = await storage.getUserByEmail(email);
      if (existingEmail) {
        return res.status(409).json({ message: "Email already registered" });
      }

      const existingUsername = await storage.getUserByUsername(username);
      if (existingUsername) {
        return res.status(409).json({ message: "Username already taken" });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const user = await storage.createUser({
        email,
        username,
        password: hashedPassword,
        fullName,
        phone: phone || null,
      });

      const token = generateToken(user.id);

      return res.status(201).json({
        token,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
        },
      });
    } catch (error) {
      console.error("Registration error:", error);
      return res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid input" });
      }

      const { email, password } = parsed.data;
      const user = await storage.getUserByEmail(email);

      if (!user) {
        return res.status(401).json({ message: "Invalid email or password" });
      }

      const validPassword = await bcrypt.compare(password, user.password);
      if (!validPassword) {
        return res.status(401).json({ message: "Invalid email or password" });
      }

      const token = generateToken(user.id);

      return res.json({
        token,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
        },
      });
    } catch (error) {
      console.error("Login error:", error);
      return res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get("/api/user/profile", authenticateToken, async (req: Request, res: Response) => {
    try {
      const userId = (req as any).userId;
      const user = await storage.getUser(userId);

      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      return res.json({
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        createdAt: user.createdAt,
      });
    } catch (error) {
      console.error("Profile error:", error);
      return res.status(500).json({ message: "Internal server error" });
    }
  });

  app.put("/api/user/profile", authenticateToken, async (req: Request, res: Response) => {
    try {
      const userId = (req as any).userId;
      const { fullName, phone, username } = req.body;

      const updated = await storage.updateUser(userId, { fullName, phone, username });

      if (!updated) {
        return res.status(404).json({ message: "User not found" });
      }

      return res.json({
        id: updated.id,
        username: updated.username,
        email: updated.email,
        fullName: updated.fullName,
        phone: updated.phone,
        createdAt: updated.createdAt,
      });
    } catch (error) {
      console.error("Update profile error:", error);
      return res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get("/api/mechanics/nearby", authenticateToken, async (req: Request, res: Response) => {
    try {
      const { latitude, longitude } = req.query;

      if (!latitude || !longitude) {
        return res.status(400).json({ message: "Latitude and longitude required" });
      }

      const lat = parseFloat(latitude as string);
      const lng = parseFloat(longitude as string);

      const mechanics = generateMechanicListings(lat, lng);

      return res.json({ mechanics });
    } catch (error) {
      console.error("Nearby mechanics error:", error);
      return res.status(500).json({ message: "Internal server error" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}

function generateMechanicListings(lat: number, lng: number) {
  const shopNames = [
    "AutoFix Pro",
    "QuickWrench Garage",
    "PrecisionAuto Care",
    "TurboTech Motors",
    "Elite Auto Repair",
    "FastLane Mechanics",
    "GearShift Auto",
    "ProDrive Service",
    "AllStar Auto Works",
    "SpeedMaster Garage",
    "RoadReady Repair",
    "CityAuto Clinic",
  ];

  const specialties = [
    "General Repair",
    "Engine Specialist",
    "Brake & Suspension",
    "Transmission",
    "Electrical Systems",
    "Oil Change & Tune-Up",
    "Body & Paint",
    "Tire & Alignment",
    "AC & Heating",
    "Diagnostics",
  ];

  return shopNames.map((name, i) => {
    const offset = (i + 1) * 0.003;
    const angle = (i * 30 * Math.PI) / 180;
    return {
      id: `mech_${i + 1}`,
      name,
      specialty: specialties[i % specialties.length],
      rating: (3.5 + Math.random() * 1.5).toFixed(1),
      reviewCount: Math.floor(20 + Math.random() * 200),
      distance: (0.3 + i * 0.4).toFixed(1),
      latitude: lat + offset * Math.cos(angle),
      longitude: lng + offset * Math.sin(angle),
      address: `${100 + i * 23} Main Street`,
      phone: `+1 (555) ${String(100 + i * 11).padStart(3, '0')}-${String(1000 + i * 111).padStart(4, '0')}`,
      isOpen: Math.random() > 0.3,
      openHours: "8:00 AM - 6:00 PM",
    };
  });
}
