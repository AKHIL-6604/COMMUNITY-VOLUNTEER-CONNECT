import express from "express";
import mysql from "mysql2";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import path from "path";
import { fileURLToPath } from "url";
import multer from "multer";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const JWT_SECRET = "mysupersecretjwtkey";

//DB Connection
const db = mysql.createConnection({
  host: "localhost",
  user: "root",
  password: "Root@123",
  database: "volunteers_db"
});

db.connect(err => {
  if (err) console.error("DB Connection Error:", err);
  else console.log("✅ MySQL Connected");
});

// Middleware 
function authenticateNGO(req, res, next) {
  const token = req.headers["authorization"]?.split(" ")[1];
  if (!token) return res.status(401).json({ message: "No token" });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role !== "ngo") return res.status(403).json({ message: "NGO only" });
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ message: "Invalid token" });
  }
}

function authenticateVolunteer(req, res, next) {
  const token = req.headers["authorization"]?.split(" ")[1];
  if (!token) return res.status(401).json({ message: "No token" });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role !== "volunteer") return res.status(403).json({ message: "Volunteer only" });
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ message: "Invalid token" });
  }
}

// Register 
app.post("/register", (req, res) => {
  const { name, email, password, role, location, skills } = req.body;
  const hashed = bcrypt.hashSync(password, 10);

  db.query(
    "INSERT INTO Users (name, email, password, role, location, skills) VALUES (?,?,?,?,?,?)",
    [name, email, hashed, role.toLowerCase(), location, skills],
    err => {
      if (err) return res.status(500).json({ message: "Registration failed", error: err });
      res.json({ message: "User registered successfully!" });
    }
  );
});

// Login 
app.post("/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: "Email and password required" });

  const sql = "SELECT * FROM Users WHERE email = ?";
  db.query(sql, [email], async (err, results) => {
    if (err) return res.status(500).json({ message: "DB error", error: err });
    if (results.length === 0) return res.status(400).json({ message: "User not found" });

    const user = results[0];
  
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ message: "Invalid password" });

    const token = jwt.sign(
      { id: user.id, role: user.role },
      JWT_SECRET,
      { expiresIn: "7d" }
    );

    // Return token AND role
    res.json({ token, role: user.role, name: user.name });
  });
});

// Opportunities creation
app.post("/opportunities", authenticateNGO, (req, res) => {
  const { title, description, location, skillsRequired, event_date, seats } = req.body;

  db.query(
    `INSERT INTO Opportunities (ngo_id, title, description, location, skills_required, event_date, seats)
     VALUES (?,?,?,?,?,?,?)`,
    [req.user.id, title, description, location, skillsRequired, event_date, seats],
    err => {
      if (err) return res.status(500).json({ message: "DB error", error: err });
      res.json({ message: "Opportunity created successfully" });
    }
  );
});

app.get("/opportunities", (req, res) => {
  db.query(
    `SELECT o.id, o.title, o.description, o.location, o.event_date, o.seats, u.name AS ngo_name
     FROM Opportunities o JOIN Users u ON o.ngo_id = u.id ORDER BY o.id DESC`,
    (err, result) => {
      if (err) return res.status(500).json({ message: "DB error" });
      res.json(result);
    }
  );
});

// Volunteer Apply
app.post("/apply", authenticateVolunteer, (req, res) => {
  const { opportunity_id, notes } = req.body;
  const volunteer_id = req.user.id;

  db.query(
    "SELECT id FROM Applications WHERE volunteer_id=? AND opportunity_id=?",
    [volunteer_id, opportunity_id],
    (err, existing) => {
      if (existing.length) return res.status(400).json({ message: "Already applied" });

      db.query(
        "INSERT INTO Applications (volunteer_id, opportunity_id, notes) VALUES (?,?,?)",
        [volunteer_id, opportunity_id, notes],
        err2 => {
          if (err2) return res.status(500).json({ message: "DB error", error: err2 });
          res.json({ message: "Application submitted successfully" });
        }
      );
    }
  );
});

// Volunteer: My Applications 
app.get("/my-applications", authenticateVolunteer, (req, res) => {
  db.query(
    `SELECT a.*, o.title, o.event_date, o.location 
     FROM Applications a 
     JOIN Opportunities o ON a.opportunity_id = o.id 
     WHERE a.volunteer_id=? ORDER BY a.applied_at DESC`,
    [req.user.id],
    (err, result) => {
      if (err) return res.status(500).json({ message: "DB error" });
      res.json(result);
    }
  );
});

// NGO: View Applications
app.get("/ngo-applications", authenticateNGO, (req, res) => {
  db.query(
    `SELECT a.id AS application_id, a.notes, a.status, a.applied_at,
            u.name AS volunteer_name, u.email, u.skills,
            o.title AS opportunity_title
     FROM Applications a
     JOIN Opportunities o ON a.opportunity_id = o.id
     JOIN Users u ON a.volunteer_id = u.id
     WHERE o.ngo_id=? ORDER BY a.applied_at DESC`,
    [req.user.id],
    (err, result) => {
      if (err) return res.status(500).json({ message: "DB error" });
      res.json(result);
    }
  );
});

// NGO:Update Status 
app.patch("/applications/:id/status", authenticateNGO, (req, res) => {
  const { status } = req.body;

  db.query(
    `UPDATE Applications a 
     JOIN Opportunities o ON a.opportunity_id=o.id 
     SET a.status=? WHERE a.id=? AND o.ngo_id=?`,
    [status, req.params.id, req.user.id],
    (err, result) => {
      if (err) return res.status(500).json({ message: "DB error" });
      res.json({ message: `Application ${status}` });
    }
  );
});

app.get("/ngos/opportunities", authenticateNGO, (req, res) => {
  const ngoId = req.user.id;

  db.query(
    `SELECT * FROM Opportunities WHERE ngo_id = ? ORDER BY id DESC`,
    [ngoId],
    (err, result) => {
      if (err) {
        console.error("NGO Opportunities DB Error:", err);
        return res.status(500).json({ message: "DB error", error: err });
      }
      res.json(result);
    }
  );
});


// Delete opportunity (NGO only)
app.delete("/opportunities/:id", authenticateNGO, (req, res) => {
  const id = req.params.id;

  db.query(
    "DELETE FROM Opportunities WHERE id = ? AND ngo_id = ?",
    [id, req.user.id],
    (err, result) => {
      if (err) {
        console.error("Delete DB error:", err);
        return res.status(500).json({ message: "DB error", error: err });
      }

      if (result.affectedRows === 0) {
        return res.status(403).json({ message: "Not authorized or opportunity not found" });
      }

      res.json({ message: "Opportunity deleted successfully" });
    }
  );
});
     
//opportunities

app.put("/opportunities/:id", authenticateNGO, (req, res) => {
  const id = req.params.id;
  const { title, description, location, skillsRequired, event_date, seats } = req.body;

  db.query(
    `UPDATE Opportunities SET title=?, description=?, location=?, skills_required=?, event_date=?, seats=? 
     WHERE id=? AND ngo_id=?`,
    [title, description, location, skillsRequired, event_date, seats, id, req.user.id],
    (err, result) => {
      if (err) return res.status(500).json({ message: "DB error", error: err });
      if (result.affectedRows === 0) return res.status(403).json({ message: "Not authorized or opportunity not found" });
      res.json({ message: "Opportunity updated successfully" });
    }
  );
});



// Get profile (volunteer or NGO)
app.get("/me", (req, res) => {
  const token = req.headers["authorization"]?.split(" ")[1];
  if (!token) return res.status(401).json({ message: "No token" });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const sql = decoded.role === "volunteer"
      ? "SELECT id, name, email, phone, age, gender, location, address,skills FROM Users WHERE id=?"
      : "SELECT id, name, email, phone, address, description, website FROM Users WHERE id=?";

    db.query(sql, [decoded.id], (err, results) => {
      if (err) return res.status(500).json({ message: "DB error", error: err });
      if (!results.length) return res.status(404).json({ message: "User not found" });
      res.json(results[0]);
    });
  } catch {
    res.status(401).json({ message: "Invalid token" });
  }
});

// Update profile (volunteer or NGO)
app.put("/me", (req, res) => {
  const token = req.headers["authorization"]?.split(" ")[1];
  if (!token) return res.status(401).json({ message: "No token provided" });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    if (decoded.role === "volunteer") {
     
      const { name, phone, age, gender, location, address, skills } = req.body;

      const sql = `
        UPDATE Users 
        SET name=?, phone=?, age=?, gender=?, location=?, address=?, skills=? 
        WHERE id=?
      `;

      db.query(sql, [name, phone, age, gender, location, address, skills, decoded.id], (err, result) => {
        if (err) return res.status(500).json({ message: "Database error", error: err });
        return res.json({ message: "Volunteer profile updated successfully" });
      });

    } else if (decoded.role === "ngo") {
      const { name, phone, address, description, website } = req.body;

      const sql = `
        UPDATE Users 
        SET name=?, phone=?, address=?, description=?, website=? 
        WHERE id=?
      `;

      db.query(sql, [name, phone, address, description, website, decoded.id], (err, result) => {
        if (err) return res.status(500).json({ message: "Database error", error: err });
        return res.json({ message: "NGO profile updated successfully" });
      });

    } else {
      return res.status(403).json({ message: "Invalid role" });
    }

  } catch (err) {
    console.error(err);
    return res.status(401).json({ message: "Invalid token" });
  }
});










// Get all applications volunteer info directly
app.get("/ngo-applications", authenticate, (req, res) => {
  if (req.user.role !== "ngo") {
    return res.status(403).json({ message: "Access denied" });
  }

  const sql = `
    SELECT 
      Applications.id AS application_id,
      Applications.status,
      Applications.notes,
      Applications.applied_at,
      Opportunities.title AS opportunity_title,
      Users.id AS volunteer_id,
      Users.name AS volunteer_name,
      Users.email,
      
      Users.skills,
      
    FROM Applications
    JOIN Opportunities ON Applications.opportunity_id = Opportunities.id
    JOIN Users ON Applications.volunteer_id = Users.id
    WHERE Opportunities.ngo_id = ?
    ORDER BY Applications.
applied_at DESC
  `;

  db.query(sql, [req.user.id], (err, results) => {
    if (err) {
      console.error("Error fetching applications:", err);
      return res.status(500).json({ message: "Server error" });
    }
    res.json(results);
  });
});










//multer

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, "uploads/events"));
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({ storage });

// Middleware to verify JWT token

function authenticate(req, res, next) {
  const authHeader = req.headers["authorization"];
  if (!authHeader) return res.status(401).json({ message: "No token provided" });

  const token = authHeader.split(" ")[1]; // Bearer <token>
  if (!token) return res.status(401).json({ message: "Invalid token" });

  jwt.verify(token, "YOUR_SECRET_KEY", (err, decoded) => {
    if (err) return res.status(403).json({ message: "Token invalid" });
    req.user = decoded; // save decoded user info
    next();
  });
}





//admin user
app.post("/admin/register", async (req, res) => {
  const { name, email, phone, password } = req.body;

  if (!name || !email || !phone || !password)
    return res.status(400).json({ message: "All fields are required" });

  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    const sql = `
      INSERT INTO Users (name, email, phone, password, role)
      VALUES (?, ?, ?, ?, 'admin')
    `;

    db.query(sql, [name, email, phone, hashedPassword], (err, result) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ message: "Database error" });
      }
      res.json({ message: "Admin registered successfully", adminId: result.insertId });
    });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
});

//admin login
app.post("/admin/login", (req, res) => {
  const { email, password } = req.body;

  if (!email || !password)
    return res.status(400).json({ message: "Email and password are required" });

  const sql = `SELECT * FROM Users WHERE email = ? AND role = 'admin'`;

  db.query(sql, [email], async (err, results) => {
    if (err) return res.status(500).json({ message: "Database error" });
    if (results.length === 0)
      return res.status(400).json({ message: "Admin not found" });

    const admin = results[0];
    const valid = await bcrypt.compare(password, admin.password);
    if (!valid)
      return res.status(400).json({ message: "Invalid password" });

    const token = jwt.sign({ id: admin.id, role: 'admin' }, "secretkey", { expiresIn: "2h" });
    res.json({
      message: "Admin login successful",
      token,
      admin: { id: admin.id, name: admin.name, email: admin.email }
    });
  });
});





// Upload event photo
app.post("/upload-event-photo", authenticateNGO, upload.single("photo"), (req, res) => {
  if (!req.file) return res.status(400).json({ message: "No file uploaded" });

  const sql = "INSERT INTO EventPhotos (ngo_id, filename, uploaded_at) VALUES (?, ?, NOW())";
  db.query(sql, [req.user.id, req.file.filename], (err) => {
    if (err) return res.status(500).json({ message: "DB error", error: err });
    res.json({ message: "Photo uploaded successfully", filename: req.file.filename });
  });
});

// Get NGO event photos
app.get("/ngo-event-photos", authenticateNGO, (req, res) => {
  const sql = "SELECT filename FROM EventPhotos WHERE ngo_id=? ORDER BY uploaded_at DESC";
  db.query(sql, [req.user.id], (err, results) => {
    if (err) return res.status(500).json({ message: "DB error", error: err });
    res.json(results); // [{ filename: "photo.jpg" }, ...]
  });
});

// Serve uploaded photos statically
app.use("/uploads/events", express.static(path.join(__dirname, "uploads/events")));


// General authentication middleware (for any logged-in user)
function authenticateToken(req, res, next) {
  const token = req.headers["authorization"]?.split(" ")[1];
  if (!token) return res.status(401).json({ message: "No token provided" });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded; // { id, role }
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}


app.get('/all-users', (req, res) => {
  const sql = "SELECT id, name, role FROM Users ORDER BY role, name";
  db.query(sql, (err, results) => {
    if(err) return res.status(500).json({message:"DB error"});
    res.json(results);
  });
});

//Get all users for admin 
app.get('/all-users-admin', (req, res) => {
  const query = "SELECT id, name, role, email, phone, address, created_at FROM Users ORDER BY role, name";
  db.query(query, (err, results) => {
    if(err) return res.status(500).json({ message: err.message });
    res.json(results);
  });
});

// Get full user profile 
app.get('/user-profile/:id', (req, res) => {
  const userId = req.params.id;

  db.query("SELECT * FROM Users WHERE id = ?", [userId], (err, users) => {
    if(err) return res.status(500).json({ message: err.message });
    if(users.length === 0) return res.status(404).json({ message: "User not found" });

    const user = users[0];

    // Feedback received
    db.query(`
      SELECT f.rating, f.comment, f.created_at, u_from.name AS from_name, u_from.role AS from_role
      FROM Feedback f
      JOIN Users u_from ON f.from_user = u_from.id
      WHERE f.to_user = ?
      ORDER BY f.created_at DESC
    `, [userId], (err2, feedbackReceived) => {
      if(err2) return res.status(500).json({ message: err2.message });

      // Feedback given
      db.query(`
        SELECT f.rating, f.comment, f.created_at, u_to.name AS to_name, u_to.role AS to_role
        FROM Feedback f
        JOIN Users u_to ON f.to_user = u_to.id
        WHERE f.from_user = ?
        ORDER BY f.created_at DESC
      `, [userId], (err3, feedbackGiven) => {
        if(err3) return res.status(500).json({ message: err3.message });

        res.json({ user, feedbackReceived, feedbackGiven });
      });
    });
  });
});

// Delete a user 
app.delete('/user/:id', (req, res) => {
  const userId = req.params.id;
  db.query("DELETE FROM Users WHERE id = ?", [userId], (err, result) => {
    if(err) return res.status(500).json({ message: err.message });
    res.json({ message: 'User deleted successfully' });
  });
});

// Get all feedbacks for admin 
app.get('/feedback-admin', (req, res) => {
  const query = `
    SELECT f.id, f.rating, f.comment, f.created_at,
           u_from.name AS from_name, u_from.role AS from_role,
           u_to.name AS to_name, u_to.role AS to_role
    FROM Feedback f
    JOIN Users u_from ON f.from_user = u_from.id
    JOIN Users u_to ON f.to_user = u_to.id
    ORDER BY f.created_at DESC
  `;
  db.query(query, (err, results) => {
    if(err) return res.status(500).json({ message: err.message });
    res.json(results);
  });
});

app.get("/all-users", (req, res) => {
  db.query("SELECT id, name, role FROM Users", (err, results) => {
    if(err) return res.status(500).json({ message: err.message });
    res.json(results);
  });
});


// Get current logged-in user
app.get("/me", authenticateToken, (req, res) => {
  const userId = req.user.id;
  db.query("SELECT id, name, email, role FROM Users WHERE id = ?", [userId], (err, result) => {
    if (err || result.length === 0)
      return res.status(404).json({ message: "User not found" });
    res.json(result[0]);
  });
});



// Get users for feedback 
app.get("/all-users", authenticateToken, (req, res) => {
  const role = req.query.role;
  if (!role) return res.status(400).json({ message: "Role is required" });

  const sql = "SELECT id, name, email FROM Users WHERE role = ?";
  db.query(sql, [role], (err, results) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ message: "DB error" });
    }
    res.json(results);
  });
});


// Post feedback

app.post("/feedback", authenticateToken, (req, res) => {
  const { toUserId, rating, comment } = req.body;
  const fromUserId = req.user.id;

  if (!toUserId || !rating)
    return res.status(400).json({ message: "toUserId and rating are required" });

  const sql = "INSERT INTO Feedback (from_user, to_user, rating, comment) VALUES (?, ?, ?, ?)";
  db.query(sql, [fromUserId, toUserId, rating, comment], (err) => {
    if (err) {
      console.error("Feedback insert error:", err);
      return res.status(500).json({ message: "Database error", error: err });
    }
    res.json({ message: "Feedback submitted successfully" });
  });
});

app.get("/api/counts", (req, res) => {
  const volunteerQuery = "SELECT COUNT(*) AS count FROM Users WHERE role='volunteer'";
  const ngoQuery = "SELECT COUNT(*) AS count FROM Users WHERE role='ngo'";
  const feedbackQuery = "SELECT COUNT(*) AS count FROM Feedback"; // separate table

  let counts = {};

  db.query(volunteerQuery, (err, volRes) => {
    if (err) return res.status(500).json({ error: err });
    counts.volunteers = volRes[0].count;

    db.query(ngoQuery, (err, ngoRes) => {
      if (err) return res.status(500).json({ error: err });
      counts.ngos = ngoRes[0].count;

      db.query(feedbackQuery, (err, fbRes) => {
        if (err) return res.status(500).json({ error: err });
        counts.feedback = fbRes[0].count;

        res.json(counts);
      });
    });
  });
});





// Static Files

app.use(express.static(path.join(__dirname, "../FRONTEND")));
app.get("*", (_, res) => res.sendFile(path.join(__dirname, "../FRONTEND/index.html")));

app.listen(5000, () => console.log("🚀 Server running on http://localhost:5000"));
     