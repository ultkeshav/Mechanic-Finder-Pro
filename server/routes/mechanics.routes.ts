import { Router } from "express";
import {
  getNearbyMechanics,
  getMechanicProfile,
  updateMechanicStatus,
  updateMechanicProfile,
} from "../controllers/mechanics.controller";
import { authenticateToken } from "../middleware/auth";

const router = Router();

router.get("/nearby", authenticateToken, getNearbyMechanics);
router.get("/profile", authenticateToken, getMechanicProfile);
router.put("/status", authenticateToken, updateMechanicStatus);
router.put("/profile", authenticateToken, updateMechanicProfile);

export default router;
