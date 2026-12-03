const mongoose = require("mongoose");
const Event = require("../models/Event");
const { errorHandler } = require("../auth");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// `express.json()` leaves req.body undefined for non-JSON content types, so
// every handler reads through this instead of touching req.body directly.
const bodyOf = (req) => req.body || {};

// Reject malformed Mongo ids before they reach a query, which would otherwise
// surface as a 500 CastError instead of a clean 400.
const hasValidId = (value) => mongoose.isObjectIdOrHexString(value);

// Escape user input before it is embedded in a MongoDB $regex.
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Sum of every ticket tier's quantity — the number of seats an event can sell.
// A tier's real footprint is whichever is larger: the declared quantity or the
// number of seat documents actually attached, so a client cannot understate
// `quantity` to slip past the venue cap while still storing the seats.
const totalAllocatedSeats = (event) =>
    event.tickets.reduce(
        (sum, ticket) => sum + Math.max(ticket.quantity || 0, ticket.seats.length),
        0
    );

// The admin form lets you exceed the venue, so the server re-checks it.
const assertWithinCapacity = (event) => {
    const allocated = totalAllocatedSeats(event);

    if (allocated > event.venueCapacity) {
        return {
            allocated,
            message: `Ticket tiers allocate ${allocated} seats but the venue only holds ${event.venueCapacity}.`
        };
    }

    return null;
};

// Build a seat code such as "A-1" from a row letter and number.
const buildSeatCode = (row, number) => `${String(row).toUpperCase()}-${number}`;

// Expand a tier into concrete seat documents (used by the "generate seats" route).
const buildSeats = (section, row, from, to) => {
    const seats = [];

    for (let number = from; number <= to; number += 1) {
        seats.push({
            seatSection: String(section).trim(),
            seatRow: String(row).toUpperCase(),
            seatNumber: number,
            code: buildSeatCode(row, number),
            status: "available"
        });
    }

    return seats;
};

// Only these keys may be written through the generic update endpoints.
const WRITABLE_EVENT_FIELDS = [
    "name",
    "artist",
    "artistDescription",
    "category",
    "description",
    "image",
    "date",
    "status",
    "venueName",
    "address",
    "venueCapacity",
    "tickets"
];

// Ticket tier fields a client may change. An explicit allowlist keeps
// `__proto__` / `constructor` keys out of the subdocument.
const WRITABLE_TICKET_FIELDS = [
    "ticketType",
    "ticketDescription",
    "ticketPerks",
    "price",
    "quantity",
    "seats"
];

// Pick the writable subset out of a request body.
const pickEventFields = (body) => {
    const picked = {};

    WRITABLE_EVENT_FIELDS.forEach((field) => {
        if (body[field] !== undefined) {
            picked[field] = body[field];
        }
    });

    return picked;
};

// ---------------------------------------------------------------------------
// Event CRUD
// ---------------------------------------------------------------------------

// GET /admin/events — paginated, searchable, filterable list
module.exports.getEvents = (req, res) => {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));

    const filter = {};

    if (req.query.search) {
        // Escape so a query like "(" cannot produce an invalid regex (or ReDoS)
        const search = escapeRegex(req.query.search.trim());
        filter.$or = [
            { name: { $regex: search, $options: "i" } },
            { artist: { $regex: search, $options: "i" } },
            { venueName: { $regex: search, $options: "i" } },
            { category: { $regex: search, $options: "i" } }
        ];
    }

    if (req.query.status) {
        filter.status = req.query.status;
    }

    if (req.query.category) {
        filter.category = req.query.category;
    }

    return Promise.all([
        Event.countDocuments(filter),
        Event.find(filter)
            .sort({ date: -1, createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
    ])
        .then(([total, events]) =>
            res.status(200).send({
                success: true,
                message: "Events retrieved successfully.",
                events,
                pagination: {
                    page,
                    limit,
                    total,
                    totalPages: Math.ceil(total / limit) || 1
                }
            })
        )
        .catch((error) => errorHandler(error, req, res));
};

// GET /admin/events/:id — single event with its ticket tiers and seats
module.exports.getEvent = (req, res) => {
    if (!hasValidId(req.params.id)) {
        return res.status(400).send({ success: false, message: "Invalid event id." });
    }

    return Event.findById(req.params.id)
        .then((event) => {
            if (!event) {
                return res.status(404).send({
                    success: false,
                    message: "Event not found."
                });
            }

            return res.status(200).send({
                success: true,
                message: "Event retrieved successfully.",
                event
            });
        })
        .catch((error) => errorHandler(error, req, res));
};

// POST /admin/events — create an event
module.exports.createEvent = (req, res) => {
    const payload = bodyOf(req);

    if (!payload.name || !payload.artist || !payload.category || !payload.date) {
        return res.status(400).send({
            success: false,
            message: "Event name, artist, category, and date are required."
        });
    }

    if (!payload.venueName || !payload.address || !payload.venueCapacity) {
        return res.status(400).send({
            success: false,
            message: "Venue name, address, and capacity are required."
        });
    }

    const event = new Event({
        ...pickEventFields(payload),
        createdBy: req.user ? req.user.id : undefined
    });

    const capacityError = assertWithinCapacity(event);

    if (capacityError) {
        return res.status(400).send({ success: false, message: capacityError.message });
    }

    return event
        .save()
        .then((saved) =>
            res.status(201).send({
                success: true,
                message: "Event created successfully.",
                event: saved
            })
        )
        .catch((error) => errorHandler(error, req, res));
};

// PUT /admin/events/:id — replace the writable fields of an event
module.exports.updateEvent = (req, res) => {
    if (!hasValidId(req.params.id)) {
        return res.status(400).send({ success: false, message: "Invalid event id." });
    }

    const payload = bodyOf(req);

    return Event.findById(req.params.id)
        .then((event) => {
            if (!event) {
                return res.status(404).send({
                    success: false,
                    message: "Event not found."
                });
            }

            // Overwrite every writable field so a PUT behaves like a replace
            WRITABLE_EVENT_FIELDS.forEach((field) => {
                if (payload[field] !== undefined) {
                    event[field] = payload[field];
                }
            });

            const capacityError = assertWithinCapacity(event);

            if (capacityError) {
                return res.status(400).send({ success: false, message: capacityError.message });
            }

            return event
                .save()
                .then((saved) =>
                    res.status(200).send({
                        success: true,
                        message: "Event updated successfully.",
                        event: saved
                    })
                );
        })
        .catch((error) => errorHandler(error, req, res));
};

// DELETE /admin/events/:id — remove an event and its embedded tiers/seats
module.exports.deleteEvent = (req, res) => {
    if (!hasValidId(req.params.id)) {
        return res.status(400).send({ success: false, message: "Invalid event id." });
    }

    return Event.findByIdAndDelete(req.params.id)
        .then((event) => {
            if (!event) {
                return res.status(404).send({
                    success: false,
                    message: "Event not found."
                });
            }

            return res.status(200).send({
                success: true,
                message: "Event deleted successfully.",
                event
            });
        })
        .catch((error) => errorHandler(error, req, res));
};

// ---------------------------------------------------------------------------
// Ticket tier management (nested under an event)
// ---------------------------------------------------------------------------

// POST /admin/events/:eventId/tickets — add a ticket tier
module.exports.addTicket = (req, res) => {
    if (!hasValidId(req.params.eventId)) {
        return res.status(400).send({ success: false, message: "Invalid event id." });
    }

    const payload = bodyOf(req);

    if (!payload.ticketType) {
        return res.status(400).send({
            success: false,
            message: "Ticket type is required."
        });
    }

    if (payload.price === undefined || payload.quantity === undefined) {
        return res.status(400).send({
            success: false,
            message: "Price and quantity are required."
        });
    }

    // Never let a client pin the subdocument _id — Mongoose 9 will not cast a
    // string _id supplied at push time and the save would fail
    const { _id, id, ...tier } = payload;

    return Event.findById(req.params.eventId)
        .then((event) => {
            if (!event) {
                return res.status(404).send({
                    success: false,
                    message: "Event not found."
                });
            }

            event.tickets.push(tier);

            const capacityError = assertWithinCapacity(event);

            if (capacityError) {
                return res.status(400).send({ success: false, message: capacityError.message });
            }

            return event
                .save()
                .then((saved) =>
                    res.status(201).send({
                        success: true,
                        message: "Ticket tier added successfully.",
                        event: saved
                    })
                );
        })
        .catch((error) => errorHandler(error, req, res));
};

// PUT /admin/events/:eventId/tickets/:ticketId — update a ticket tier
module.exports.updateTicket = (req, res) => {
    if (!hasValidId(req.params.eventId)) {
        return res.status(400).send({ success: false, message: "Invalid event id." });
    }

    const payload = bodyOf(req);

    return Event.findById(req.params.eventId)
        .then((event) => {
            if (!event) {
                return res.status(404).send({
                    success: false,
                    message: "Event not found."
                });
            }

            const ticket = event.tickets.id(req.params.ticketId);

            if (!ticket) {
                return res.status(404).send({
                    success: false,
                    message: "Ticket tier not found."
                });
            }

            // Assign only allowlisted fields onto the subdocument so Mongoose
            // casts and validates them
            WRITABLE_TICKET_FIELDS.forEach((field) => {
                if (payload[field] !== undefined) {
                    ticket[field] = payload[field];
                }
            });

            const capacityError = assertWithinCapacity(event);

            if (capacityError) {
                return res.status(400).send({ success: false, message: capacityError.message });
            }

            return event
                .save()
                .then((saved) =>
                    res.status(200).send({
                        success: true,
                        message: "Ticket tier updated successfully.",
                        event: saved
                    })
                );
        })
        .catch((error) => errorHandler(error, req, res));
};

// DELETE /admin/events/:eventId/tickets/:ticketId — remove a ticket tier and its seats
module.exports.deleteTicket = (req, res) => {
    if (!hasValidId(req.params.eventId)) {
        return res.status(400).send({ success: false, message: "Invalid event id." });
    }

    return Event.findById(req.params.eventId)
        .then((event) => {
            if (!event) {
                return res.status(404).send({
                    success: false,
                    message: "Event not found."
                });
            }

            const ticket = event.tickets.id(req.params.ticketId);

            if (!ticket) {
                return res.status(404).send({
                    success: false,
                    message: "Ticket tier not found."
                });
            }

            ticket.deleteOne();

            return event
                .save()
                .then((saved) =>
                    res.status(200).send({
                        success: true,
                        message: "Ticket tier deleted successfully.",
                        event: saved
                    })
                );
        })
        .catch((error) => errorHandler(error, req, res));
};

// ---------------------------------------------------------------------------
// Seat management (nested under a ticket tier)
// ---------------------------------------------------------------------------

// GET /admin/events/:eventId/tickets/:ticketId/seats — list seats, optionally filtered by status
module.exports.getSeats = (req, res) => {
    if (!hasValidId(req.params.eventId)) {
        return res.status(400).send({ success: false, message: "Invalid event id." });
    }

    return Event.findById(req.params.eventId)
        .then((event) => {
            if (!event) {
                return res.status(404).send({
                    success: false,
                    message: "Event not found."
                });
            }

            const ticket = event.tickets.id(req.params.ticketId);

            if (!ticket) {
                return res.status(404).send({
                    success: false,
                    message: "Ticket tier not found."
                });
            }

            const seats = req.query.status
                ? ticket.seats.filter((seat) => seat.status === req.query.status)
                : ticket.seats;

            return res.status(200).send({
                success: true,
                message: "Seats retrieved successfully.",
                seats,
                counts: {
                    total: ticket.seats.length,
                    available: ticket.seats.filter((s) => s.status === "available").length,
                    hold: ticket.seats.filter((s) => s.status === "hold").length,
                    sold: ticket.seats.filter((s) => s.status === "sold").length,
                    blocked: ticket.seats.filter((s) => s.status === "blocked").length
                }
            });
        })
        .catch((error) => errorHandler(error, req, res));
};

// POST /admin/events/:eventId/tickets/:ticketId/seats — generate a seat range
// Body: { seatRow: "A", from: 1, to: 20 } or { seats: [ ...seat objects ] }
module.exports.addSeats = (req, res) => {
    if (!hasValidId(req.params.eventId)) {
        return res.status(400).send({ success: false, message: "Invalid event id." });
    }

    const payload = bodyOf(req);

    return Event.findById(req.params.eventId)
        .then((event) => {
            if (!event) {
                return res.status(404).send({
                    success: false,
                    message: "Event not found."
                });
            }

            const ticket = event.tickets.id(req.params.ticketId);

            if (!ticket) {
                return res.status(404).send({
                    success: false,
                    message: "Ticket tier not found."
                });
            }

            let newSeats;

            if (Array.isArray(payload.seats)) {
                // The admin UI caps generation at 500 seats per batch
                if (payload.seats.length > 500) {
                    return res.status(400).send({
                        success: false,
                        message: "A single batch can generate at most 500 seats."
                    });
                }

                newSeats = payload.seats.map((seat) => {
                    const seatSection = String(seat.seatSection || "").trim();
                    const seatRow = String(seat.seatRow || "").trim().toUpperCase();
                    const seatNumber = Number(seat.seatNumber);

                    // Flag unusable seats so the whole batch is rejected below
                    if (
                        !seatSection ||
                        !seatRow ||
                        !Number.isInteger(seatNumber) ||
                        seatNumber < 1
                    ) {
                        return null;
                    }

                    return {
                        seatSection,
                        seatRow,
                        seatNumber,
                        code: String(seat.code || buildSeatCode(seatRow, seatNumber))
                            .trim()
                            .toUpperCase(),
                        status: seat.status || "available"
                    };
                });

                if (newSeats.some((seat) => seat === null)) {
                    return res.status(400).send({
                        success: false,
                        message:
                            "Every seat needs a seatSection, a seatRow, and a whole seatNumber of at least 1."
                    });
                }
            } else {
                const { seatSection, seatRow, from, to } = payload;

                if (!seatSection || !seatRow || from === undefined || to === undefined) {
                    return res.status(400).send({
                        success: false,
                        message: "Provide seatSection, seatRow, and from/to, or a seats array."
                    });
                }

                const start = Number(from);
                const end = Number(to);

                if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) {
                    return res.status(400).send({
                        success: false,
                        message: "Seat range must be whole numbers with from <= to."
                    });
                }

                // The admin UI caps generation at 500 seats per batch
                if (end - start + 1 > 500) {
                    return res.status(400).send({
                        success: false,
                        message: "A single batch can generate at most 500 seats."
                    });
                }

                newSeats = buildSeats(seatSection, seatRow, start, end);
            }

            // Reject codes that already exist in this tier, or that repeat
            // within the same request
            const existingCodes = new Set(ticket.seats.map((seat) => seat.code));
            const seen = new Set();
            const duplicate = newSeats.find((seat) => {
                if (existingCodes.has(seat.code) || seen.has(seat.code)) {
                    return true;
                }

                seen.add(seat.code);
                return false;
            });

            if (duplicate) {
                return res.status(409).send({
                    success: false,
                    message: `Seat ${duplicate.code} already exists in this ticket tier.`
                });
            }

            // Push one at a time — a spread of a very large array can exceed
            // the engine's maximum argument count
            newSeats.forEach((seat) => ticket.seats.push(seat));
            // Keep the tier's declared quantity in step with the generated seats
            ticket.quantity = ticket.seats.length;

            const capacityError = assertWithinCapacity(event);

            if (capacityError) {
                return res.status(400).send({ success: false, message: capacityError.message });
            }

            return event
                .save()
                .then((saved) =>
                    res.status(201).send({
                        success: true,
                        message: `${newSeats.length} seat(s) added successfully.`,
                        seats: newSeats,
                        event: saved
                    })
                );
        })
        .catch((error) => errorHandler(error, req, res));
};

// PUT /admin/events/:eventId/tickets/:ticketId/seats — bulk status update
// Body: { codes: ["A-1", "A-2"], status: "hold" }
module.exports.updateSeatsStatus = (req, res) => {
    if (!hasValidId(req.params.eventId)) {
        return res.status(400).send({ success: false, message: "Invalid event id." });
    }

    const { codes, status } = bodyOf(req);

    if (!Array.isArray(codes) || codes.length === 0 || !status) {
        return res.status(400).send({
            success: false,
            message: "A non-empty codes array and a status are required."
        });
    }

    if (!["available", "hold", "sold", "blocked"].includes(status)) {
        return res.status(400).send({
            success: false,
            message: "Status must be one of available, hold, sold, or blocked."
        });
    }

    return Event.findById(req.params.eventId)
        .then((event) => {
            if (!event) {
                return res.status(404).send({
                    success: false,
                    message: "Event not found."
                });
            }

            const ticket = event.tickets.id(req.params.ticketId);

            if (!ticket) {
                return res.status(404).send({
                    success: false,
                    message: "Ticket tier not found."
                });
            }

            const wanted = new Set(codes.map((code) => String(code).trim()));
            let updated = 0;

            ticket.seats.forEach((seat) => {
                if (wanted.has(seat.code)) {
                    seat.status = status;
                    updated += 1;
                }
            });

            if (updated === 0) {
                return res.status(404).send({
                    success: false,
                    message: "None of the supplied seat codes exist in this ticket tier."
                });
            }

            return event
                .save()
                .then((saved) =>
                    res.status(200).send({
                        success: true,
                        message: `${updated} seat(s) updated to ${status}.`,
                        updated,
                        event: saved
                    })
                );
        })
        .catch((error) => errorHandler(error, req, res));
};

// PATCH /admin/events/:eventId/tickets/:ticketId/seats/:seatCode — update one seat
module.exports.updateSeat = (req, res) => {
    if (!hasValidId(req.params.eventId)) {
        return res.status(400).send({ success: false, message: "Invalid event id." });
    }

    const payload = bodyOf(req);

    return Event.findById(req.params.eventId)
        .then((event) => {
            if (!event) {
                return res.status(404).send({
                    success: false,
                    message: "Event not found."
                });
            }

            const ticket = event.tickets.id(req.params.ticketId);

            if (!ticket) {
                return res.status(404).send({
                    success: false,
                    message: "Ticket tier not found."
                });
            }

            const seat = ticket.seats.find((s) => s.code === req.params.seatCode);

            if (!seat) {
                return res.status(404).send({
                    success: false,
                    message: "Seat not found."
                });
            }

            if (payload.status !== undefined) {
                if (!["available", "hold", "sold", "blocked"].includes(payload.status)) {
                    return res.status(400).send({
                        success: false,
                        message: "Status must be one of available, hold, sold, or blocked."
                    });
                }

                seat.status = payload.status;
            }

            if (payload.seatNumber !== undefined) {
                const seatNumber = Number(payload.seatNumber);

                if (!Number.isInteger(seatNumber) || seatNumber < 1) {
                    return res.status(400).send({
                        success: false,
                        message: "Seat number must be a whole number of at least 1."
                    });
                }

                seat.seatNumber = seatNumber;
            }

            if (payload.seatSection !== undefined) {
                const seatSection = String(payload.seatSection).trim();

                if (!seatSection) {
                    return res.status(400).send({
                        success: false,
                        message: "Seat section cannot be empty."
                    });
                }

                seat.seatSection = seatSection;
            }

            if (payload.seatRow !== undefined) {
                seat.seatRow = String(payload.seatRow).trim().toUpperCase();
            }

            // Keep the public code in step with the row/number it identifies,
            // otherwise later lookups by code would target a stale identity
            seat.code = buildSeatCode(seat.seatRow, seat.seatNumber);

            // A code that now collides with a sibling seat is a conflict
            const clash = ticket.seats.find((s) => s !== seat && s.code === seat.code);

            if (clash) {
                return res.status(409).send({
                    success: false,
                    message: `Seat ${seat.code} already exists in this ticket tier.`
                });
            }

            return event
                .save()
                .then((saved) =>
                    res.status(200).send({
                        success: true,
                        message: "Seat updated successfully.",
                        seat,
                        event: saved
                    })
                );
        })
        .catch((error) => errorHandler(error, req, res));
};

// DELETE /admin/events/:eventId/tickets/:ticketId/seats/:seatCode — remove one seat
module.exports.deleteSeat = (req, res) => {
    if (!hasValidId(req.params.eventId)) {
        return res.status(400).send({ success: false, message: "Invalid event id." });
    }

    return Event.findById(req.params.eventId)
        .then((event) => {
            if (!event) {
                return res.status(404).send({
                    success: false,
                    message: "Event not found."
                });
            }

            const ticket = event.tickets.id(req.params.ticketId);

            if (!ticket) {
                return res.status(404).send({
                    success: false,
                    message: "Ticket tier not found."
                });
            }

            const index = ticket.seats.findIndex((s) => s.code === req.params.seatCode);

            if (index === -1) {
                return res.status(404).send({
                    success: false,
                    message: "Seat not found."
                });
            }

            ticket.seats.splice(index, 1);
            ticket.quantity = ticket.seats.length;

            return event
                .save()
                .then((saved) =>
                    res.status(200).send({
                        success: true,
                        message: "Seat deleted successfully.",
                        event: saved
                    })
                );
        })
        .catch((error) => errorHandler(error, req, res));
};