const express = require("express");
const pool = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");
const { notify } = require("../notify");

const router = express.Router();

// Student applies for a catalogue internship or project
router.post("/", authenticate, requireRole("student"), async (req, res) => {
  try {
    const { course_id, item_type } = req.body;

    if (!Number.isInteger(course_id) || course_id < 1) {
      return res.status(400).json({
        success: false,
        message: "A valid course_id is required",
      });
    }

    if (!["internship", "project"].includes(item_type)) {
      return res.status(400).json({
        success: false,
        message: "item_type must be 'internship' or 'project'",
      });
    }

    // Verify the course exists, is published, and matches the item_type
    const [courses] = await pool.execute(
      `SELECT id, title, item_type FROM courses
       WHERE id = ? AND status = 'published' AND item_type = ?`,
      [course_id, item_type]
    );

    if (!courses.length) {
      return res.status(404).json({
        success: false,
        message: "Catalogue item not found or not available for application",
      });
    }

    // Check for duplicate application
    const [existing] = await pool.execute(
      "SELECT id FROM catalogue_applications WHERE student_id = ? AND course_id = ?",
      [req.user.id, course_id]
    );

    if (existing.length) {
      return res.status(409).json({
        success: false,
        message: `You have already applied for ${courses[0].title}`,
      });
    }

    const [result] = await pool.execute(
      `INSERT INTO catalogue_applications (student_id, course_id, item_type, status)
       VALUES (?, ?, ?, 'pending')`,
      [req.user.id, course_id, item_type]
    );

    notify(
      req.user.id,
      "application",
      `Application submitted: ${courses[0].title}`,
      `Your ${item_type} application has been received and is pending review.`,
      "/student-dashboard"
    );

    return res.status(201).json({
      success: true,
      message: `${item_type.charAt(0).toUpperCase() + item_type.slice(1)} application submitted`,
      application: {
        id: result.insertId,
        student_id: req.user.id,
        course_id,
        item_type,
        status: "pending",
      },
    });
  } catch (error) {
    console.error("Catalogue application error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Unable to submit application",
    });
  }
});

// Student views their own catalogue applications
router.get("/my", authenticate, requireRole("student"), async (req, res) => {
  try {
    const [applications] = await pool.execute(
      `SELECT ca.id, ca.status, ca.applied_at, ca.updated_at,
              c.id AS course_id, c.title, c.item_type, c.source_category,
              c.language, c.duration, c.credits, c.skills, c.delivery_mode
       FROM catalogue_applications ca
       JOIN courses c ON c.id = ca.course_id
       WHERE ca.student_id = ?
       ORDER BY ca.id DESC`,
      [req.user.id]
    );

    res.json({ success: true, applications });
  } catch (error) {
    console.error("Get student catalogue applications:", error.message);
    res.status(500).json({
      success: false,
      message: "Unable to fetch applications",
    });
  }
});

// Admin views all catalogue applications with optional status filter
router.get("/admin/all", authenticate, requireRole("admin"), async (req, res) => {
  try {
    const clauses = [];
    const values = [];

    if (req.query.status && ["pending", "approved", "rejected"].includes(req.query.status)) {
      clauses.push("ca.status = ?");
      values.push(req.query.status);
    }

    if (req.query.item_type && ["internship", "project"].includes(req.query.item_type)) {
      clauses.push("ca.item_type = ?");
      values.push(req.query.item_type);
    }

    const search = String(req.query.search || "").trim();
    if (search) {
      clauses.push("(c.title LIKE ? OR u.full_name LIKE ?)");
      const like = `%${search}%`;
      values.push(like, like);
    }

    const [applications] = await pool.execute(
      `SELECT ca.id, ca.status, ca.applied_at, ca.updated_at,
              c.id AS course_id, c.title, c.item_type, c.source_category,
              c.language, c.duration, c.credits, c.skills,
              u.id AS student_id, u.full_name, u.email, u.phone
       FROM catalogue_applications ca
       JOIN courses c ON c.id = ca.course_id
       JOIN users u ON u.id = ca.student_id
       ${clauses.length ? "WHERE " + clauses.join(" AND ") : ""}
       ORDER BY ca.id DESC`,
      values
    );

    res.json({ success: true, applications });
  } catch (error) {
    console.error("Admin catalogue applications:", error.message);
    res.status(500).json({
      success: false,
      message: "Unable to fetch applications",
    });
  }
});

// Admin approves or rejects a catalogue application
router.patch(
  "/:id/status",
  authenticate,
  requireRole("admin"),
  async (req, res) => {
    try {
      const { status } = req.body;

      if (!["pending", "approved", "rejected"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Status must be pending, approved, or rejected",
        });
      }

      const applicationId = Number(req.params.id);
      if (!Number.isSafeInteger(applicationId) || applicationId < 1) {
        return res.status(400).json({
          success: false,
          message: "Invalid application id",
        });
      }

      const [rows] = await pool.execute(
        `SELECT ca.id, ca.status, ca.student_id, ca.course_id, ca.item_type,
                c.title AS course_title, u.full_name, u.email
         FROM catalogue_applications ca
         JOIN courses c ON c.id = ca.course_id
         JOIN users u ON u.id = ca.student_id
         WHERE ca.id = ?`,
        [applicationId]
      );

      if (!rows.length) {
        return res.status(404).json({
          success: false,
          message: "Application not found",
        });
      }

      const current = rows[0];

      await pool.execute(
        "UPDATE catalogue_applications SET status = ? WHERE id = ?",
        [status, applicationId]
      );

      notify(
        current.student_id,
        "application",
        `Application status updated: ${current.course_title}`,
        `Your ${current.item_type} application has been ${status}.`,
        "/student-dashboard"
      );

      res.json({
        success: true,
        message: `Application ${status}`,
        status,
        application: {
          id: current.id,
          course_id: current.course_id,
          item_type: current.item_type,
          student_id: current.student_id,
        },
      });
    } catch (error) {
      console.error("Update catalogue application status:", error.message);
      res.status(500).json({
        success: false,
        message: "Unable to update application status",
      });
    }
  }
);

module.exports = router;
