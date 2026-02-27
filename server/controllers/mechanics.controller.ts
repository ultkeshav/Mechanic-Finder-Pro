import type { Request, Response } from "express";
import * as storage from "../storage";

export async function getNearbyMechanics(req: Request, res: Response) {
  try {
    const { latitude, longitude } = req.query;

    if (!latitude || !longitude) {
      return res.status(400).json({ message: "Latitude and longitude required" });
    }

    const lat = parseFloat(latitude as string);
    const lng = parseFloat(longitude as string);

    const nearbyMechanics = await storage.getNearbyMechanics(lat, lng, 5);

    const formatted = nearbyMechanics.map((m) => ({
      id: m.id,
      userId: m.userId,
      shopName: m.shopName,
      specialty: m.specialty,
      phone: m.phone,
      status: m.status,
      rating: m.rating,
      totalJobs: m.totalJobs,
      workingHours: m.workingHours,
      latitude: parseFloat(String(m.latitude)),
      longitude: parseFloat(String(m.longitude)),
      address: m.address,
      distance: m.distance.toFixed(1),
    }));

    return res.json({ mechanics: formatted });
  } catch (error) {
    console.error("Nearby mechanics error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getMechanicProfile(req: Request, res: Response) {
  try {
    const userId = (req as any).userId;
    const mechanic = await storage.getMechanicByUserId(userId);

    if (!mechanic) {
      return res.status(404).json({ message: "Mechanic profile not found" });
    }

    return res.json(mechanic);
  } catch (error) {
    console.error("Mechanic profile error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function updateMechanicStatus(req: Request, res: Response) {
  try {
    const userId = (req as any).userId;
    const { status, latitude, longitude } = req.body;

    const mechanic = await storage.getMechanicByUserId(userId);
    if (!mechanic) {
      return res.status(404).json({ message: "Mechanic profile not found" });
    }

    const updateData: any = { status };
    if (latitude !== undefined) updateData.latitude = String(latitude);
    if (longitude !== undefined) updateData.longitude = String(longitude);

    const updated = await storage.updateMechanic(mechanic.id, updateData);
    return res.json(updated);
  } catch (error) {
    console.error("Update mechanic status error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function updateMechanicProfile(req: Request, res: Response) {
  try {
    const userId = (req as any).userId;
    const { shopName, specialty, phone, workingHours, address } = req.body;

    const mechanic = await storage.getMechanicByUserId(userId);
    if (!mechanic) {
      return res.status(404).json({ message: "Mechanic profile not found" });
    }

    const updated = await storage.updateMechanic(mechanic.id, {
      shopName,
      specialty,
      phone,
      workingHours,
      address,
    });

    return res.json(updated);
  } catch (error) {
    console.error("Update mechanic profile error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}
