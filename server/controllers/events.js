import eventRepository from "../repositories/eventRepository.js";
import logger from "../utils/logger.js";

// @desc    Create a new event
// @route   POST /api/events
// @access  Private
export const createEvent = async (req, res, next) => {
  try {
    const { title, description, date, location } = req.body;
    const currentUid = (req.user.uid || req.user._id).toString();

    const college = req.user.profile?.college || req.user.college || "";
    if (!college) {
      res.status(400);
      throw new Error("You must complete your profile (setup college) to create events");
    }

    const event = await eventRepository.create({
      title,
      description,
      date,
      location,
      organizerId: currentUid,
      college,
      attendees: [currentUid],
    });

    logger.info(`Event created: "${title}" by organizer ${req.user.email}`);
    res.status(201).json(event);
  } catch (error) {
    next(error);
  }
};

// @desc    Get all events for user's college
// @route   GET /api/events
// @access  Private
export const getEvents = async (req, res, next) => {
  try {
    const college = req.user.profile?.college || req.user.college || "";
    if (!college) {
      return res.json([]);
    }

    const events = await eventRepository.findByCollege(college);
    res.json(events);
  } catch (error) {
    next(error);
  }
};

// @desc    Toggle RSVP for an event
// @route   PUT /api/events/:eventId/rsvp
// @access  Private
export const rsvpEvent = async (req, res, next) => {
  try {
    const { eventId } = req.params;
    const currentUid = (req.user.uid || req.user._id).toString();

    if (!eventId) {
      res.status(400);
      throw new Error("Event ID is required");
    }

    const updatedEvent = await eventRepository.toggleRsvp(eventId, currentUid);
    if (!updatedEvent) {
      res.status(404);
      throw new Error("Event not found");
    }

    logger.info(`RSVP toggled for event: ${updatedEvent.title} by user ${req.user.email}`);
    res.json(updatedEvent);
  } catch (error) {
    next(error);
  }
};
