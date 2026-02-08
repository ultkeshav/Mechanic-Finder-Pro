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

      const mechanics = await fetchNearbyMechanics(lat, lng);

      return res.json({ mechanics });
    } catch (error) {
      console.error("Nearby mechanics error:", error);
      return res.status(500).json({ message: "Internal server error" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}

function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

async function fetchNearbyMechanics(lat: number, lng: number) {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    console.error("GOOGLE_PLACES_API_KEY not configured");
    return [];
  }

  const radius = 5000;
  const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}&radius=${radius}&type=car_repair&key=${apiKey}`;

  try {
    const response = await fetch(url);
    const data = await response.json() as any;

    if (data.status !== "OK" && data.status !== "ZERO_RESULTS") {
      console.error("Google Places API error:", data.status, data.error_message);
      return [];
    }

    if (!data.results || data.results.length === 0) {
      return [];
    }

    const mechanics = data.results.map((place: any) => {
      const placeLat = place.geometry.location.lat;
      const placeLng = place.geometry.location.lng;
      const distance = haversineDistance(lat, lng, placeLat, placeLng);

      return {
        id: place.place_id,
        name: place.name,
        specialty: deriveSpecialty(place.types || []),
        rating: place.rating ? place.rating.toFixed(1) : "N/A",
        reviewCount: place.user_ratings_total || 0,
        distance: distance.toFixed(1),
        latitude: placeLat,
        longitude: placeLng,
        address: place.vicinity || "Address unavailable",
        phone: "",
        isOpen: place.opening_hours?.open_now ?? false,
        openHours: place.opening_hours ? (place.opening_hours.open_now ? "Open now" : "Closed") : "Hours unavailable",
        placeId: place.place_id,
        businessStatus: place.business_status || "OPERATIONAL",
      };
    });

    return mechanics
      .filter((m: any) => parseFloat(m.distance) <= 5)
      .sort((a: any, b: any) => parseFloat(a.distance) - parseFloat(b.distance));
  } catch (error) {
    console.error("Failed to fetch from Google Places API:", error);
    return [];
  }
}

function deriveSpecialty(types: string[]): string {
  if (types.includes("car_repair")) return "Auto Repair";
  if (types.includes("car_dealer")) return "Car Dealer";
  if (types.includes("gas_station")) return "Gas Station";
  if (types.includes("car_wash")) return "Car Wash";
  return "General Mechanic";
}
