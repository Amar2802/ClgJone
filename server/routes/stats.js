import express from "express";
import { getPlatformStats } from "../controllers/stats.js";

const router = express.Router();

router.get("/", getPlatformStats);

export default router;
