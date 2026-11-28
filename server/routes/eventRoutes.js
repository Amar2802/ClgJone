import express from "express";
import { createEvent, getEvents, rsvpEvent } from "../controllers/eventController.js";
import { protect } from "../middleware/auth.js";
import validate from "../middleware/validate.js";
import { getLiveEvents } from "../services/liveEventsService.js";
import { createEventSchema } from "../validators/eventValidator.js";

const router = express.Router();

// Live college events (Unstop, Devpost, Codeforces) - public info, no login needed
router.get("/live", async (req, res, next) => {
  try {
    const { events, fetchedAt, sources, stale } = await getLiveEvents();
    res.set("Cache-Control", "public, max-age=600");
    res.json({ events, fetchedAt: new Date(fetchedAt).toISOString(), sources, stale: Boolean(stale) });
  } catch (error) {
    next(error);
  }
});

router.use(protect); // All other event routes are protected

router.post("/", validate(createEventSchema), createEvent);
router.get("/", getEvents);
router.put("/:eventId/rsvp", rsvpEvent);

export default router;
