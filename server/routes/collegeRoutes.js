import express from "express";
import { searchColleges, listStates } from "../services/collegesService.js";

const router = express.Router();

// Public data (official AISHE directory) - no login needed
// GET /api/colleges?q=gl bajaj&state=Uttar Pradesh&limit=20
router.get("/", (req, res, next) => {
  try {
    const q = String(req.query.q || "").slice(0, 80);
    const limit = parseInt(req.query.limit, 10) || 20;
    res.set("Cache-Control", "public, max-age=3600");
    res.json({ results: searchColleges(q, { state: req.query.state, limit }) });
  } catch (e) {
    next(e);
  }
});

router.get("/states", (req, res, next) => {
  try {
    res.set("Cache-Control", "public, max-age=86400");
    res.json({ states: listStates() });
  } catch (e) {
    next(e);
  }
});

export default router;
