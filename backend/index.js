const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const pdfParse = require("pdf-parse");
const mammoth = require("mammoth");
const { createWorker } = require("tesseract.js");
const { randomUUID } = require("crypto");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";

app.use(cors());
app.use(express.json());

const dataDir = path.join(__dirname, "data");
const uploadsDir = path.join(__dirname, "uploads");
const dbPath = path.join(dataDir, "db.json");

if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const defaultDb = {
  users: [
    {
      id: randomUUID(),
      name: "System Admin",
      email: "admin@exitprep.com",
      role: "admin",
      department: "Administration",
      passwordHash: bcrypt.hashSync("admin123", 10),
      createdAt: new Date().toISOString(),
    },
  ],
  departments: [
    { id: "dep-cs", name: "Computer Science" },
    { id: "dep-eng", name: "Engineering" },
    { id: "dep-med", name: "Medical Sciences" },
  ],
  courses: [
    { id: "c-algo", departmentId: "dep-cs", title: "Algorithms", code: "CS301" },
    { id: "c-db", departmentId: "dep-cs", title: "Databases", code: "CS210" },
    { id: "c-circuits", departmentId: "dep-eng", title: "Circuits I", code: "ENG104" },
    { id: "c-anatomy", departmentId: "dep-med", title: "Human Anatomy", code: "MED101" },
  ],
  documents: [],
  examResults: [],
  pastExams: [],
};

const MAX_TEXT_CHARS = 9000;
const imageExtensions = new Set([".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"]);
let ocrWorkerPromise = null;

function safeTrimText(value, max = MAX_TEXT_CHARS) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function extractJsonArrayFromText(raw) {
  const text = String(raw || "").trim();
  if (!text) return "";

  // Strip common fenced code blocks.
  const unfenced = text
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();

  // Prefer the first JSON array in the text.
  const start = unfenced.indexOf("[");
  const end = unfenced.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) return unfenced;
  return unfenced.slice(start, end + 1).trim();
}

function splitIntoSentences(text) {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function buildLocalSummary(text, title) {
  const cleanText = safeTrimText(text, MAX_TEXT_CHARS);
  if (!cleanText) {
    return [
      `- ${title}: No readable text was detected in this file.`,
      "- Ask admin to upload a PDF with selectable text, or TXT/MD/CSV/JSON copy.",
    ].join("\n");
  }

  const sentences = splitIntoSentences(cleanText).slice(0, 6);
  if (sentences.length === 0) {
    return `- ${cleanText.slice(0, 120)}...`;
  }

  return sentences.map((sentence) => `- ${sentence}`).join("\n");
}

async function extractTextFromFile(filePath, originalName) {
  const extension = path.extname(originalName || filePath).toLowerCase();
  const supportedTextExtensions = new Set([
    ".txt",
    ".md",
    ".markdown",
    ".csv",
    ".json",
    ".log",
    ".xml",
    ".html",
    ".htm",
  ]);

  if (extension === ".pdf") {
    try {
      const fileBuffer = fs.readFileSync(filePath);
      const parsed = await pdfParse(fileBuffer);
      return safeTrimText(parsed?.text || "", MAX_TEXT_CHARS);
    } catch {
      return "";
    }
  }

  if (extension === ".docx") {
    try {
      const result = await mammoth.extractRawText({ path: filePath });
      return safeTrimText(result?.value || "", MAX_TEXT_CHARS);
    } catch {
      return "";
    }
  }

  if (imageExtensions.has(extension)) {
    try {
      if (!ocrWorkerPromise) {
        ocrWorkerPromise = createWorker("eng");
      }
      const worker = await ocrWorkerPromise;
      const result = await worker.recognize(filePath);
      return safeTrimText(result?.data?.text || "", MAX_TEXT_CHARS);
    } catch {
      return "";
    }
  }

  if (!supportedTextExtensions.has(extension)) return "";

  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    return safeTrimText(raw, MAX_TEXT_CHARS);
  } catch {
    return "";
  }
}

async function stopOcrWorker() {
  if (!ocrWorkerPromise) return;
  try {
    const worker = await ocrWorkerPromise;
    await worker.terminate();
  } catch {
    // Ignore terminate failures during shutdown
  } finally {
    ocrWorkerPromise = null;
  }
}

async function generateAiNote(text, title, filePath = null) {
  const prompt = `Create deeply detailed, comprehensive exam-focused study notes from the provided course material.
Extract all key concepts, definitions, formulas, and examples.
Use detailed bullet points, sub-bullets, and paragraphs as necessary to fully explain the topics.
Provide extensive explanations and do not limit the length of your notes. Ensure maximum detail.
If details are unclear, say "Not clearly stated in document".

Course material:
${safeTrimText(text, MAX_TEXT_CHARS)}`;

  const token = process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY || process.env.HF_TOKEN;

  if (!token) {
    return {
      note: buildLocalSummary(text, title),
      source: "local-fallback",
    };
  }

  const isOpenAI = token.startsWith("sk-");
  const isGemini = token.startsWith("AIzaSy");

  try {
    let response, clean;

    if (isOpenAI) {
      response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-3.5-turbo",
          messages: [
            { role: "system", content: "You are a helpful study assistant that extracts key exam points." },
            { role: "user", content: prompt }
          ],
          temperature: 0.2,
        }),
      });

      if (!response.ok) throw new Error(`OpenAI request failed with ${response.status}`);
      const payload = await response.json();
      clean = payload.choices?.[0]?.message?.content?.trim();

    } else if (isGemini) {
      const cleanToken = token.trim();
      let parts = [{ text: prompt }];

      if (filePath && fs.existsSync(filePath)) {
        const stats = fs.statSync(filePath);
        if (stats.size < 15 * 1024 * 1024) { // 15MB limit for inline base64
          const ext = path.extname(filePath).toLowerCase();
          let mimeType = null;
          if (ext === ".pdf") mimeType = "application/pdf";
          else if ([".jpg", ".jpeg"].includes(ext)) mimeType = "image/jpeg";
          else if (ext === ".png") mimeType = "image/png";
          else if (ext === ".webp") mimeType = "image/webp";

          if (mimeType) {
            const base64Data = fs.readFileSync(filePath).toString("base64");
            parts.push({
              inlineData: {
                mimeType,
                data: base64Data
              }
            });
          }
        }
      }

      let fetchOptions = {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { temperature: 0.2 }
        }),
      };

      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${cleanToken}`, fetchOptions);
      if (response.status === 429) {
        console.log("Gemini 429 Rate Limit hit. Waiting 5 seconds to retry...");
        await new Promise(r => setTimeout(r, 5000));
        response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${cleanToken}`, fetchOptions);
      }

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Gemini request failed with ${response.status}: ${errText}`);
      }
      const payload = await response.json();
      clean = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    } else {
      const hfModel = process.env.HF_MODEL || "google/flan-t5-base";
      response = await fetch(`https://api-inference.huggingface.co/models/${hfModel}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          inputs: prompt,
          parameters: { max_new_tokens: 1500, temperature: 0.2, return_full_text: false },
        }),
      });

      if (!response.ok) throw new Error(`HF request failed with ${response.status}`);
      const payload = await response.json();
      const generatedText = Array.isArray(payload)
        ? payload[0]?.generated_text || payload[0]?.summary_text || ""
        : payload?.generated_text || payload?.summary_text || "";
      clean = String(generatedText).trim();
    }

    if (!clean) throw new Error("Model returned empty output");

    return {
      note: clean,
      source: isOpenAI ? "openai:gpt-3.5-turbo" : (isGemini ? "google:gemini-2.5-flash-lite" : "huggingface"),
    };
  } catch (err) {
    console.error("AI Generation Error:", err.message);
    if (err.message.includes("429")) throw err;
    return {
      note: buildLocalSummary(text, title),
      source: "local-fallback",
    };
  }
}

function readDb() {
  if (!fs.existsSync(dbPath)) {
    fs.writeFileSync(dbPath, JSON.stringify(defaultDb, null, 2));
  }
  const db = JSON.parse(fs.readFileSync(dbPath, "utf-8"));
  if (!Array.isArray(db.departments)) db.departments = [];
  if (!Array.isArray(db.courses)) db.courses = [];
  if (!Array.isArray(db.documents)) db.documents = [];
  if (!Array.isArray(db.examResults)) db.examResults = [];
  if (!Array.isArray(db.pastExams)) db.pastExams = [];
  const hasAdmin = db.users.some((user) => user.role === "admin");
  if (!hasAdmin) {
    db.users.push({
      id: randomUUID(),
      name: "System Admin",
      email: "admin@exitprep.com",
      role: "admin",
      department: "Administration",
      passwordHash: bcrypt.hashSync("admin123", 10),
      createdAt: new Date().toISOString(),
    });
    writeDb(db);
  }
  return db;
}

function writeDb(db) {
  fs.writeFileSync(dbPath, JSON.stringify(db, null, 2));
}

function signUser(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Missing auth token" });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) {
      return res.status(403).json({ error: "Forbidden for this role" });
    }
    next();
  };
}

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadsDir),
  filename: (_, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
});
const upload = multer({ storage });

app.use("/uploads", express.static(uploadsDir));

app.get("/", (_, res) => {
  res.json({ ok: true, message: "ExitPrep API running" });
});

app.post("/auth/register", async (req, res) => {
  const { name, email, password, department } = req.body;
  if (!name || !email || !password || !department) {
    return res.status(400).json({ error: "name, email, password, department are required" });
  }

  const db = readDb();
  const exists = db.users.some((u) => u.email.toLowerCase() === email.toLowerCase());
  if (exists) return res.status(409).json({ error: "Email already exists" });

  const user = {
    id: randomUUID(),
    name,
    email: email.toLowerCase(),
    role: "student",
    department,
    passwordHash: await bcrypt.hash(password, 10),
    createdAt: new Date().toISOString(),
  };
  db.users.push(user);
  writeDb(db);

  const token = signUser(user);
  return res.status(201).json({
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role, department: user.department },
  });
});

app.post("/auth/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: "email and password are required" });

  const db = readDb();
  const user = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!user) return res.status(401).json({ error: "Invalid email or password" });

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) return res.status(401).json({ error: "Invalid email or password" });

  const token = signUser(user);
  return res.json({
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role, department: user.department },
  });
});

app.get("/auth/me", auth, (req, res) => {
  res.json({ user: req.user });
});

app.get("/departments", auth, (_, res) => {
  const db = readDb();
  res.json({ departments: db.departments });
});

app.post("/admin/departments", auth, requireRole("admin"), (req, res) => {
  const { name } = req.body;
  const cleanName = typeof name === "string" ? name.trim() : "";
  if (!cleanName) return res.status(400).json({ error: "Department name is required" });

  const db = readDb();
  const exists = db.departments.some((department) => department.name.toLowerCase() === cleanName.toLowerCase());
  if (exists) return res.status(409).json({ error: "Department already exists" });

  const department = {
    id: `dep-${randomUUID().slice(0, 8)}`,
    name: cleanName,
  };
  db.departments.push(department);
  writeDb(db);
  res.status(201).json({ message: "Department created", department });
});

app.post("/admin/courses", auth, requireRole("admin"), (req, res) => {
  const { departmentId, title, code } = req.body;
  const cleanDepartmentId = typeof departmentId === "string" ? departmentId.trim() : "";
  const cleanTitle = typeof title === "string" ? title.trim() : "";
  const cleanCode = typeof code === "string" ? code.trim().toUpperCase() : "";
  if (!cleanDepartmentId || !cleanTitle || !cleanCode) {
    return res.status(400).json({ error: "departmentId, title and code are required" });
  }

  const db = readDb();
  const departmentExists = db.departments.some((department) => department.id === cleanDepartmentId);
  if (!departmentExists) return res.status(404).json({ error: "Department not found" });

  const exists = db.courses.some(
    (course) =>
      course.departmentId === cleanDepartmentId &&
      (course.title.toLowerCase() === cleanTitle.toLowerCase() || course.code.toLowerCase() === cleanCode.toLowerCase())
  );
  if (exists) return res.status(409).json({ error: "Course already exists in this department" });

  const course = {
    id: `course-${randomUUID().slice(0, 8)}`,
    departmentId: cleanDepartmentId,
    title: cleanTitle,
    code: cleanCode,
  };
  db.courses.push(course);
  writeDb(db);
  res.status(201).json({ message: "Course created", course });
});

app.get("/courses", auth, (req, res) => {
  const db = readDb();
  const { departmentId } = req.query;
  const filtered = departmentId ? db.courses.filter((c) => c.departmentId === departmentId) : db.courses;
  res.json({ courses: filtered });
});

app.get("/admin/users", auth, requireRole("admin"), (_, res) => {
  const db = readDb();
  const users = db.users.map(({ passwordHash, ...rest }) => rest);
  res.json({ users });
});

app.patch("/admin/users/:id/role", auth, requireRole("admin"), (req, res) => {
  const { role } = req.body;
  if (!["admin", "student"].includes(role)) return res.status(400).json({ error: "Invalid role" });

  const db = readDb();
  const user = db.users.find((u) => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  const adminCount = db.users.filter((u) => u.role === "admin").length;
  if (user.role === "admin" && role === "student" && adminCount <= 1) {
    return res.status(400).json({ error: "Cannot demote the last admin account" });
  }
  user.role = role;
  writeDb(db);
  res.json({ message: "Role updated" });
});

app.delete("/admin/users/:id", auth, requireRole("admin"), (req, res) => {
  const db = readDb();
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: "User not found" });
  if (target.id === req.user.id) return res.status(400).json({ error: "You cannot delete your own account" });
  const adminCount = db.users.filter((u) => u.role === "admin").length;
  if (target.role === "admin" && adminCount <= 1) {
    return res.status(400).json({ error: "Cannot delete the last admin account" });
  }
  const before = db.users.length;
  db.users = db.users.filter((u) => u.id !== req.params.id);
  if (db.users.length === before) return res.status(404).json({ error: "User not found" });
  writeDb(db);
  res.json({ message: "User deleted" });
});

app.post("/admin/documents", auth, requireRole("admin"), upload.single("document"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "document file is required" });
  const { title, departmentId, courseId, aiContext } = req.body;
  if (!title || !departmentId || !courseId) {
    return res.status(400).json({ error: "title, departmentId, and courseId are required" });
  }

  const db = readDb();
  const departmentExists = db.departments.some((department) => department.id === departmentId);
  if (!departmentExists) return res.status(404).json({ error: "Department not found" });

  const course = db.courses.find((item) => item.id === courseId);
  if (!course) return res.status(404).json({ error: "Course not found" });
  if (course.departmentId !== departmentId) {
    return res.status(400).json({ error: "Selected course does not belong to selected department" });
  }

  try {
    const filePath = path.join(uploadsDir, req.file.filename);
    const extractedText = await extractTextFromFile(filePath, req.file.originalname);
    
    // Use manual context if provided, otherwise fallback to extracted text
    const textToProcess = (typeof aiContext === 'string' && aiContext.trim()) 
      ? aiContext.trim() 
      : extractedText;
      
    const ai = await generateAiNote(textToProcess, title, filePath);

    const document = {
      id: randomUUID(),
      title,
      departmentId,
      courseId,
      filename: req.file.filename,
      originalName: req.file.originalname,
      uploadedBy: req.user.id,
      uploadedAt: new Date().toISOString(),
      aiNote: ai.note,
      aiNoteSource: ai.source,
      aiNoteUpdatedAt: new Date().toISOString(),
    };
    db.documents.push(document);
    writeDb(db);
    return res.status(201).json({ message: "Document uploaded", document });
  } catch {
    return res.status(500).json({ error: "Failed to generate AI note" });
  }
});

app.delete("/admin/documents/:id", auth, requireRole("admin"), (req, res) => {
  const db = readDb();
  const doc = db.documents.find((d) => d.id === req.params.id);
  if (!doc) return res.status(404).json({ error: "Document not found" });

  const filePath = path.join(uploadsDir, doc.filename);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  db.documents = db.documents.filter((d) => d.id !== req.params.id);
  writeDb(db);
  res.json({ message: "Document deleted" });
});

app.get("/documents", auth, (req, res) => {
  const db = readDb();
  const { departmentId, courseId } = req.query;
  const docs = db.documents.filter((d) => {
    if (departmentId && d.departmentId !== departmentId) return false;
    if (courseId && d.courseId !== courseId) return false;
    return true;
  });
  res.json({ documents: docs });
});

app.get("/documents/:id/ai-note", auth, async (req, res) => {
  const db = readDb();
  const doc = db.documents.find((item) => item.id === req.params.id);
  if (!doc) return res.status(404).json({ error: "Document not found" });

  // If a real AI note already exists, just return it
  if (doc.aiNote && doc.aiNoteSource && doc.aiNoteSource !== "local-fallback" && !doc.aiNote.includes("No readable text was detected") && !doc.aiNote.includes("Not clearly stated")) {
    return res.json({
      documentId: doc.id,
      title: doc.title,
      aiNote: doc.aiNote,
      aiNoteSource: doc.aiNoteSource,
      aiNoteUpdatedAt: doc.aiNoteUpdatedAt || doc.uploadedAt,
    });
  }

  // Otherwise, try generating it on the fly!
  try {
    const filePath = path.join(uploadsDir, doc.filename);
    let extractedText = "";
    if (fs.existsSync(filePath)) {
      extractedText = await extractTextFromFile(filePath, doc.originalName || doc.filename);
    }

    const ai = await generateAiNote(extractedText, doc.title, filePath);
    
    // Save to database so we don't regenerate it every time, but only if it's not a fallback
    if (ai.source !== "local-fallback") {
      doc.aiNote = ai.note;
      doc.aiNoteSource = ai.source;
      doc.aiNoteUpdatedAt = new Date().toISOString();
      writeDb(db);
    }

    return res.json({
      documentId: doc.id,
      title: doc.title,
      aiNote: doc.aiNote,
      aiNoteSource: doc.aiNoteSource,
      aiNoteUpdatedAt: doc.aiNoteUpdatedAt,
    });
  } catch (err) {
    if (err.message && err.message.includes("429")) {
      return res.status(429).json({ error: "Gemini AI Rate Limit hit. Please wait 1 minute before trying again." });
    }
    return res.json({
      documentId: doc.id,
      title: doc.title,
      aiNote: doc.aiNote || buildLocalSummary(doc.title, doc.title),
      aiNoteSource: doc.aiNoteSource || "local-fallback",
      aiNoteUpdatedAt: doc.aiNoteUpdatedAt || doc.uploadedAt,
    });
  }
});

app.get("/documents/:id/ai-questions", auth, async (req, res) => {
  const db = readDb();
  const doc = db.documents.find((item) => item.id === req.params.id);
  if (!doc) return res.status(404).json({ error: "Document not found" });

  const requestedCount = Number.parseInt(String(req.query.count || ""), 10);
  const desiredCount = Number.isFinite(requestedCount)
    ? Math.min(60, Math.max(5, requestedCount))
    : 30;

  const regenerateRaw = String(req.query.regenerate || "").toLowerCase();
  const shouldRegenerate = regenerateRaw === "1" || regenerateRaw === "true" || regenerateRaw === "yes";

  if (doc.aiQuestions && Array.isArray(doc.aiQuestions)) {
    if (!shouldRegenerate && doc.aiQuestions.length >= desiredCount) {
      return res.json({ questions: doc.aiQuestions.slice(0, desiredCount) });
    }
    // Not enough cached questions: fall through and regenerate.
  }

  async function callGeminiForQuiz({ temperature }) {
    const filePath = path.join(uploadsDir, doc.filename);
    let extractedText = "";
    if (fs.existsSync(filePath)) {
      extractedText = await extractTextFromFile(filePath, doc.originalName || doc.filename);
    }

    // Fallback to the cached AI Note if text extraction failed or the file is missing
    if (!extractedText.trim() && doc.aiNote && !doc.aiNote.includes("No readable text")) {
      extractedText = doc.aiNote;
    }
    
    // If still empty, we can't generate a meaningful quiz
    if (!extractedText.trim() && !(filePath && fs.existsSync(filePath))) {
      return res.status(400).json({ error: "No readable text or file found to generate a quiz." });
    }

    const pastExams = db.pastExams.filter(e => e.departmentId === doc.departmentId);
    let pastQuestionsContext = "No past exam questions available.";
    if (pastExams.length > 0) {
      const latestExam = pastExams[pastExams.length - 1];
      if (latestExam.questions && latestExam.questions.length > 0) {
        pastQuestionsContext = JSON.stringify(latestExam.questions);
      }
    }

    const prompt = `You are an expert tutor creating a practice quiz.
Generate about ${desiredCount} multiple-choice questions based on the following course material.
Additionally, review the provided 'Past Exit Exam Questions'. If any past exit exam questions are highly relevant to the course material, include them in the quiz as well (up to ${Math.min(10, Math.max(0, Math.floor(desiredCount / 3)))} past questions).

Return a single strict JSON array of objects. Each object MUST have this format:
{
  "question": "The question text",
  "options": ["Option A", "Option B", "Option C", "Option D"],
  "answer": "The exact text of the correct option",
  "explanation": "Detailed explanation of why this answer is correct",
  "isPastExam": boolean // true if this question was copied from the Past Exit Exam Questions, false if you generated it from the course material
}
Return ONLY a valid JSON array.

Course Material:
${safeTrimText(extractedText, 5000)}

Past Exit Exam Questions (for potential inclusion):
${safeTrimText(pastQuestionsContext, 3000)}`;

    const token = process.env.GEMINI_API_KEY;
    if (!token) throw new Error("GEMINI_API_KEY required for quiz generation");

    let parts = [{ text: prompt }];

    if (filePath && fs.existsSync(filePath)) {
      const stats = fs.statSync(filePath);
      if (stats.size < 15 * 1024 * 1024) { // 15MB limit
        const ext = path.extname(filePath).toLowerCase();
        let mimeType = null;
        if (ext === ".pdf") mimeType = "application/pdf";
        else if ([".jpg", ".jpeg"].includes(ext)) mimeType = "image/jpeg";
        else if (ext === ".png") mimeType = "image/png";
        else if (ext === ".webp") mimeType = "image/webp";

        if (mimeType) {
          const base64Data = fs.readFileSync(filePath).toString("base64");
          parts.push({
            inlineData: {
              mimeType,
              data: base64Data
            }
          });
        }
      }
    }

    let fetchOptions = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { temperature, responseMimeType: "application/json" }
      }),
    };

    let response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${token}`, fetchOptions);
    if (response.status === 429) {
      await new Promise(r => setTimeout(r, 5000));
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${token}`, fetchOptions);
    }
    
    if (!response.ok) {
       const errText = await response.text();
       throw new Error(`Gemini request failed: ${errText}`);
    }
    
    const payload = await response.json();
    const clean = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    return { clean, filePath };
  }

  try {
    const attempts = [
      { temperature: 0.2 },
      { temperature: 0.0 },
    ];

    let lastParseErr = null;

    for (const attempt of attempts) {
      const { clean } = await callGeminiForQuiz(attempt);
      const jsonText = extractJsonArrayFromText(clean);
      try {
        const parsed = JSON.parse(jsonText);
        const questions = Array.isArray(parsed) ? parsed.slice(0, desiredCount) : [];
        if (questions.length === 0) {
          throw new Error("Model returned an empty questions array");
        }

        doc.aiQuestions = questions;
        writeDb(db);
        return res.json({ questions: doc.aiQuestions });
      } catch (e) {
        lastParseErr = e;
      }
    }

    const message = lastParseErr?.message || "Invalid JSON returned by model";
    return res.status(502).json({
      error: `Failed to generate AI quiz: ${message}`,
    });
  } catch (err) {
    console.error("AI Quiz Generator Error:", err);
    return res.status(500).json({ error: "Failed to generate AI quiz: " + err.message });
  }
});

app.post("/admin/past-exams", auth, requireRole("admin"), upload.single("document"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "document file is required" });
  const { departmentId } = req.body;
  if (!departmentId) return res.status(400).json({ error: "departmentId is required" });

  const db = readDb();
  const departmentExists = db.departments.some((department) => department.id === departmentId);
  if (!departmentExists) return res.status(404).json({ error: "Department not found" });

  try {
    const filePath = path.join(uploadsDir, req.file.filename);
    const extractedText = await extractTextFromFile(filePath, req.file.originalname);
    
    const prompt = `You are an expert exam parser. Convert the following text from a past exit exam into a structured JSON array of multiple-choice questions.
Each object in the array must exactly match this format:
{
  "question": "The question text",
  "options": ["Option A", "Option B", "Option C", "Option D"],
  "answer": "The exact text of the correct option",
  "explanation": "Brief explanation of why this is correct (if available, otherwise explain based on general knowledge)"
}
Return ONLY a valid JSON array. No markdown blocks, no extra text.

Exam text:
${safeTrimText(extractedText, MAX_TEXT_CHARS)}`;

    const token = process.env.GEMINI_API_KEY;
    if (!token) throw new Error("GEMINI_API_KEY required for past exam parsing");

    let parts = [{ text: prompt }];

    if (filePath && fs.existsSync(filePath)) {
      const stats = fs.statSync(filePath);
      if (stats.size < 15 * 1024 * 1024) { // 15MB limit
        const ext = path.extname(filePath).toLowerCase();
        let mimeType = null;
        if (ext === ".pdf") mimeType = "application/pdf";
        else if ([".jpg", ".jpeg"].includes(ext)) mimeType = "image/jpeg";
        else if (ext === ".png") mimeType = "image/png";
        else if (ext === ".webp") mimeType = "image/webp";

        if (mimeType) {
          const base64Data = fs.readFileSync(filePath).toString("base64");
          parts.push({
            inlineData: {
              mimeType,
              data: base64Data
            }
          });
        }
      }
    }

    let fetchOptions = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { temperature: 0.1, responseMimeType: "application/json" }
      }),
    };

    let response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${token}`, fetchOptions);
    if (response.status === 429) {
      await new Promise(r => setTimeout(r, 5000));
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${token}`, fetchOptions);
    }
    
    if (!response.ok) {
       const errText = await response.text();
       throw new Error(`Gemini request failed: ${errText}`);
    }
    
    const payload = await response.json();
    let clean = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    
    if (clean.startsWith("\`\`\`json")) {
       clean = clean.replace(/^\`\`\`json/, "").replace(/\`\`\`$/, "").trim();
    }
    const questions = JSON.parse(clean);

    const pastExam = {
      id: randomUUID(),
      departmentId,
      filename: req.file.filename,
      originalName: req.file.originalname,
      uploadedBy: req.user.id,
      uploadedAt: new Date().toISOString(),
      questions: questions
    };
    db.pastExams.push(pastExam);
    writeDb(db);
    return res.status(201).json({ message: "Past Exam uploaded and parsed", pastExam });
  } catch (err) {
    console.error("Past Exam Parser Error:", err);
    return res.status(500).json({ error: "Failed to parse past exam: " + err.message });
  }
});

app.get("/admin/past-exams", auth, requireRole("admin"), (req, res) => {
  const db = readDb();
  res.json({ pastExams: db.pastExams });
});

app.delete("/admin/past-exams/:id", auth, requireRole("admin"), (req, res) => {
  const db = readDb();
  const exam = db.pastExams.find((e) => e.id === req.params.id);
  if (!exam) return res.status(404).json({ error: "Past exam not found" });

  const filePath = path.join(uploadsDir, exam.filename);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  db.pastExams = db.pastExams.filter((e) => e.id !== req.params.id);
  writeDb(db);
  res.json({ message: "Past exam deleted" });
});

app.get("/exam/questions", auth, requireRole("student"), (req, res) => {
  try {
    const db = readDb();
    const fullUser = db.users.find(u => u.id === req.user.id);
    const userDepartment = fullUser?.department;
    const requestedDeptId = req.query.departmentId;
    
    let matchedDept;
    if (requestedDeptId) {
      matchedDept = db.departments.find(d => d.id === requestedDeptId);
    } else {
      matchedDept = db.departments.find(
        (d) => d.id === userDepartment || (d.name && userDepartment && d.name.toLowerCase() === userDepartment.toLowerCase())
      );
    }

    if (!matchedDept) {
      return res.status(404).json({ error: "Department not found in the system." });
    }

    const pastExams = db.pastExams.filter(e => e.departmentId === matchedDept.id);
    if (pastExams.length === 0) {
      return res.status(404).json({ error: "No exit exam configured for this department yet." });
    }
    const exam = pastExams[pastExams.length - 1];
    
    if (!exam.questions || !Array.isArray(exam.questions)) {
      return res.json({ questions: [], durationMinutes: 180, examId: exam.id });
    }
    
    const questionsWithIds = exam.questions.map((q, idx) => ({ ...q, id: `q-${idx}` }));
    const safeQuestions = questionsWithIds.map(({ answer, explanation, ...q }) => q);
    
    res.json({ questions: safeQuestions, durationMinutes: 180, examId: exam.id });
  } catch (err) {
    console.error("Exam Questions Error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/exam/submit", auth, requireRole("student"), (req, res) => {
  const { answers, examId } = req.body;
  if (!answers || typeof answers !== "object") return res.status(400).json({ error: "answers object is required" });

  const db = readDb();
  const exam = db.pastExams.find(e => e.id === examId);
  if (!exam) return res.status(404).json({ error: "Exam not found" });

  let score = 0;
  exam.questions.forEach((q, idx) => {
    const qId = `q-${idx}`;
    if (answers[qId] === q.answer) score += 1;
  });

  db.examResults.push({
    id: randomUUID(),
    studentId: req.user.id,
    examId: exam.id,
    score,
    total: exam.questions.length,
    submittedAt: new Date().toISOString(),
  });
  writeDb(db);
  res.json({ score, total: exam.questions.length, percent: Math.round((score / exam.questions.length) * 100) });
});

app.listen(PORT, () => {
  console.log(`ExitPrep API listening on http://localhost:${PORT}`);
});

process.on("SIGINT", async () => {
  await stopOcrWorker();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  await stopOcrWorker();
  process.exit(0);
});
