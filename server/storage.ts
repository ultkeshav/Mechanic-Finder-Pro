import {
  type User,
  type InsertUser,
  type Mechanic,
  type ServiceRequest,
  type Rating,
  users,
  mechanics,
  serviceRequests,
  ratings,
} from "@shared/schema";
import { eq, and, ne, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

const db = drizzle(pool);

export { db };

export async function getUser(id: string): Promise<User | undefined> {
  const result = await db.select().from(users).where(eq(users.id, id));
  return result[0];
}

export async function getUserByEmail(email: string): Promise<User | undefined> {
  const result = await db.select().from(users).where(eq(users.email, email));
  return result[0];
}

export async function getUserByUsername(username: string): Promise<User | undefined> {
  const result = await db.select().from(users).where(eq(users.username, username));
  return result[0];
}

export async function createUser(insertUser: InsertUser & { role?: string }): Promise<User> {
  const result = await db.insert(users).values(insertUser).returning();
  return result[0];
}

export async function updateUser(
  id: string,
  data: Partial<Pick<User, "fullName" | "phone" | "username" | "latitude" | "longitude">>
): Promise<User | undefined> {
  const result = await db.update(users).set(data).where(eq(users.id, id)).returning();
  return result[0];
}

export async function getMechanicByUserId(userId: string): Promise<Mechanic | undefined> {
  const result = await db.select().from(mechanics).where(eq(mechanics.userId, userId));
  return result[0];
}

export async function getMechanicById(id: string): Promise<Mechanic | undefined> {
  const result = await db.select().from(mechanics).where(eq(mechanics.id, id));
  return result[0];
}

export async function createMechanic(data: Omit<Mechanic, "id" | "createdAt">): Promise<Mechanic> {
  const result = await db.insert(mechanics).values(data as any).returning();
  return result[0];
}

export async function updateMechanic(
  id: string,
  data: Partial<Mechanic>
): Promise<Mechanic | undefined> {
  const result = await db.update(mechanics).set(data as any).where(eq(mechanics.id, id)).returning();
  return result[0];
}

export async function getNearbyMechanics(
  lat: number,
  lng: number,
  radiusKm: number = 5
): Promise<(Mechanic & { distance: number })[]> {
  const allMechanics = await db
    .select()
    .from(mechanics)
    .where(eq(mechanics.status, "available"));

  const nearbyMechanics = allMechanics
    .map((m) => {
      const mLat = parseFloat(String(m.latitude));
      const mLng = parseFloat(String(m.longitude));
      const dist = haversineDistance(lat, lng, mLat, mLng);
      return { ...m, distance: dist };
    })
    .filter((m) => m.distance <= radiusKm)
    .sort((a, b) => a.distance - b.distance);

  return nearbyMechanics;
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

export async function createServiceRequest(data: {
  customerId: string;
  customerLatitude: number;
  customerLongitude: number;
  description?: string;
}): Promise<ServiceRequest> {
  const result = await db
    .insert(serviceRequests)
    .values({
      customerId: data.customerId,
      customerLatitude: String(data.customerLatitude),
      customerLongitude: String(data.customerLongitude),
      description: data.description || null,
      status: "pending",
    })
    .returning();
  return result[0];
}

export async function getServiceRequest(id: string): Promise<ServiceRequest | undefined> {
  const result = await db.select().from(serviceRequests).where(eq(serviceRequests.id, id));
  return result[0];
}

export async function getActiveRequestForCustomer(customerId: string): Promise<ServiceRequest | undefined> {
  const result = await db
    .select()
    .from(serviceRequests)
    .where(
      and(
        eq(serviceRequests.customerId, customerId),
        ne(serviceRequests.status, "completed"),
        ne(serviceRequests.status, "cancelled")
      )
    );
  return result[0];
}

export async function getActiveRequestForMechanic(mechanicId: string): Promise<ServiceRequest | undefined> {
  const result = await db
    .select()
    .from(serviceRequests)
    .where(
      and(
        eq(serviceRequests.mechanicId, mechanicId),
        ne(serviceRequests.status, "completed"),
        ne(serviceRequests.status, "cancelled")
      )
    );
  return result[0];
}

export async function updateServiceRequest(
  id: string,
  data: Partial<ServiceRequest>
): Promise<ServiceRequest | undefined> {
  const result = await db
    .update(serviceRequests)
    .set({ ...data, updatedAt: new Date() } as any)
    .where(eq(serviceRequests.id, id))
    .returning();
  return result[0];
}

export async function getRequestHistory(customerId: string): Promise<ServiceRequest[]> {
  return await db
    .select()
    .from(serviceRequests)
    .where(eq(serviceRequests.customerId, customerId));
}

export async function getMechanicJobHistory(mechanicId: string): Promise<ServiceRequest[]> {
  return await db
    .select()
    .from(serviceRequests)
    .where(eq(serviceRequests.mechanicId, mechanicId));
}

export async function createRating(data: {
  requestId: string;
  customerId: string;
  mechanicId: string;
  rating: number;
  review?: string;
}): Promise<Rating> {
  const result = await db.insert(ratings).values(data).returning();

  const mechRatings = await db
    .select()
    .from(ratings)
    .where(eq(ratings.mechanicId, data.mechanicId));

  const avgRating =
    mechRatings.reduce((sum, r) => sum + r.rating, 0) / mechRatings.length;

  await db
    .update(mechanics)
    .set({ rating: avgRating.toFixed(1), totalJobs: sql`total_jobs + 1` } as any)
    .where(eq(mechanics.id, data.mechanicId));

  return result[0];
}

export async function getMechanicCount(): Promise<number> {
  const result = await db.select({ count: sql<number>`count(*)` }).from(mechanics);
  return Number(result[0].count);
}
