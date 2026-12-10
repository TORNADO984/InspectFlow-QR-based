import "dotenv/config";
import nodemailer from "nodemailer";
import { enqueueDue, deliverOne } from "./jobs";
import { db } from "../src/lib/db";
const mail = nodemailer.createTransport({
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 60_000,
  disableFileAccess: true,
  disableUrlAccess: true,
  host: process.env.SMTP_HOST ?? "localhost",
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: false,
  ...(process.env.SMTP_USER
    ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } }
    : {}),
});
let stopping = false;
process.on("SIGINT", () => {
  stopping = true;
});
process.on("SIGTERM", () => {
  stopping = true;
});
async function main() {
  console.log("InspectFlow reminder worker started");
  while (!stopping) {
    try {
      await enqueueDue();
      while (
        !stopping &&
        (await deliverOne((m) =>
          mail.sendMail({ ...m, from: process.env.MAIL_FROM }),
        ))
      ) {} // Terminalize exhausted leases after a worker crash.
      await db.reminderJob.updateMany({
        where: {
          status: "PROCESSING",
          attempts: { gte: 8 },
          lockedAt: { lt: new Date(Date.now() - 600_000) },
        },
        data: {
          status: "FAILED",
          lastError: "Worker lease exhausted; inspect before replaying.",
        },
      });
    } catch (e) {
      console.error("Worker tick failed", e);
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  await db.$disconnect();
  mail.close();
}
void main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
