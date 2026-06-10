import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import nodemailer from "nodemailer";

export const app = express();
const PORT = 3000;

app.use(express.json());

// In-memory store for OTPs (in production, use Redis or a database)
export const otpStore = new Map<string, { otp: string, expiresAt: number }>();

// API route to send OTP
app.post("/api/send-otp", async (req, res) => {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }

    // Generate a 6-digit alternating OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    
    // Store OTP for 10 minutes
    otpStore.set(email.toLowerCase(), {
      otp,
      expiresAt: Date.now() + 10 * 60 * 1000
    });

    try {
      const isConfigured = 
        process.env.SMTP_HOST && 
        process.env.SMTP_USER && 
        process.env.SMTP_PASS && 
        process.env.SMTP_USER !== 'your_email@gmail.com';

      // Use configured SMTP credentials if available, otherwise just log it
      if (isConfigured) {
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: parseInt(process.env.SMTP_PORT || "587"),
          secure: process.env.SMTP_SECURE === "true",
          auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
          },
          tls: {
            rejectUnauthorized: false
          },
          connectionTimeout: 10000 // 10 seconds timeout
        });

        await transporter.sendMail({
          from: `"AFMOZ Security" <${process.env.SMTP_FROM || process.env.SMTP_USER}>`,
          to: email,
          subject: "Your AFMOZ Login Passcode",
          text: `Your AFMOZ gateway passcode is: ${otp}\nDo not share this code with anyone. It expires in 10 minutes.`,
          html: `
            <div style="font-family: sans-serif; padding: 20px;">
              <h2>AFMOZ Login Passcode</h2>
              <p>Your one-time passcode is:</p>
              <h1 style="background: #f4f4f4; padding: 10px; display: inline-block; letter-spacing: 2px;">${otp}</h1>
              <p>Do not share this code with anyone. It expires in 10 minutes.</p>
            </div>
          `
        });
        console.log(`Sent real OTP to ${email}`);
        res.json({ success: true, message: "OTP sent successfully" });
      } else {
        console.log(`[SIMULATED EMAIL] To: ${email} | OTP is: ${otp}`);
        console.log(`Instructions: Please configure SMTP_HOST, SMTP_USER, and SMTP_PASS in your environment to send actual emails.`);
        // Note: For preview purposes we are still sending success to UI so they can log in
        // if they look at the simulated log in terminal. To actually send real email
        // we'll guide the user to configure.
        res.json({ success: true, message: "OTP simulated (check server console)" });
      }
      
    } catch (err: any) {
      console.log("--------------------------------------------------");
      console.log("SMTP EMAIL DELIVERY TIMEOUT OR FAILURE");
      console.log("Reason: " + err.message);
      console.log("To send emails to your real email address, please configure:");
      console.log("- SMTP_HOST");
      console.log("- SMTP_USER");
      console.log("- SMTP_PASS");
      console.log("in the AI Studio API Keys & Secrets menu (bottom left).");
      console.log("--------------------------------------------------");
      console.log(`[FALLBACK] For preview purposes, your passcode is: ${otp}`);
      console.log("--------------------------------------------------");
      // return success so they're not locked out during dev when SMTP connection gets blocked or times out
      res.json({ success: true, message: "Network timeout with SMTP, check console for fallback pass", fallback: true });
    }
});

// API route to verify OTP
app.post("/api/verify-otp", (req, res) => {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ error: "Email and OTP are required" });
    }
    
    const record = otpStore.get(email.toLowerCase());
    
    // For robust testing without email config, we can have a master fallback during preview
    if (!record || record.expiresAt < Date.now()) {
      return res.status(400).json({ error: "OTP expired or not found" });
    }
    
    if (record.otp === otp) {
      otpStore.delete(email.toLowerCase());
      return res.json({ success: true });
    }
    
    return res.status(400).json({ error: "Invalid OTP" });
});

async function startServer() {
  if (process.env.NODE_ENV !== "test") {
    if (process.env.NODE_ENV !== "production") {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.join(process.cwd(), 'dist');
      app.use(express.static(distPath));
      app.get('*', (req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on port ${PORT}`);
    });
  }
}

if (process.env.NODE_ENV !== "test") {
  startServer();
}
