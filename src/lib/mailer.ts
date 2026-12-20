import nodemailer, { type Transporter } from "nodemailer";
import { moduleLogger } from "./logger";

const log = moduleLogger("mailer");
let transport: Transporter | undefined;

function getTransport(): Transporter {
    transport ??= nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT ?? 1025),
        secure: false,
        ignoreTLS: process.env.NODE_ENV !== "production",
        connectionTimeout: 10_000,
        socketTimeout: 15_000,
    });
    return transport;
}

/** Gửi mail thật. Chỉ worker gọi hàm này; web đưa job vào hàng đợi. */
export async function sendMailNow(msg: { to: string; subject: string; html: string; text: string }): Promise<void> {
    const info = await getTransport().sendMail({ from: process.env.MAIL_FROM, ...msg });
    log.info({ messageId: info.messageId, subject: msg.subject }, "mail sent");
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

/** Khung email thống nhất, nội dung được escape. */
export function renderMail(opts: { title: string; body: string; actionUrl?: string; actionLabel?: string }) {
    const name = process.env.NEXT_PUBLIC_APP_NAME || "JobConnect";
    const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#101828">
<h2 style="color:#c8102e;margin:0 0 16px">${esc(name)}</h2>
<h3 style="margin:0 0 12px">${esc(opts.title)}</h3>
<p style="line-height:1.6;white-space:pre-line">${esc(opts.body)}</p>
${opts.actionUrl ? `<p><a href="${esc(opts.actionUrl)}" style="display:inline-block;background:#c8102e;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">${esc(opts.actionLabel ?? "Mở")}</a></p>` : ""}
<hr style="border:none;border-top:1px solid #eaecf0;margin:24px 0"/>
<p style="font-size:12px;color:#667085">Đồ án môn Quản lý dự án phần mềm, không phải trang chính thức của Học viện.</p></div>`;
    const text = `${opts.title}\n\n${opts.body}${opts.actionUrl ? `\n\n${opts.actionLabel ?? "Mở"}: ${opts.actionUrl}` : ""}`;
    return { html, text };
}
