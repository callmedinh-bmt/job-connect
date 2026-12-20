import sanitizeHtml from "sanitize-html";

const HAS_HTML_TAG = /<\/?(?:p|div|br|ul|ol|li|h[1-6]|blockquote|pre|code|table|strong|em|b|i|a|hr)\b/i;

function escapePlainText(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

/**
 * Làm sạch nội dung HTML do doanh nghiệp soạn thảo trước khi hiển thị.
 * Nếu nội dung là văn bản thuần (chưa có thẻ HTML), tự chuyển xuống dòng thành đoạn văn.
 */
export function sanitizeChallengeHtml(raw: string | null | undefined): string {
    if (!raw || !raw.trim()) return "";
    const input = HAS_HTML_TAG.test(raw)
        ? raw
        : raw
              .trim()
              .split(/\n{2,}/)
              .map((paragraph) => `<p>${escapePlainText(paragraph).replace(/\n/g, "<br />")}</p>`)
              .join("");

    return sanitizeHtml(input, {
        allowedTags: [
            "p",
            "br",
            "ul",
            "ol",
            "li",
            "strong",
            "b",
            "em",
            "i",
            "u",
            "h2",
            "h3",
            "h4",
            "blockquote",
            "code",
            "pre",
            "a",
            "table",
            "thead",
            "tbody",
            "tr",
            "th",
            "td",
            "hr",
        ],
        allowedAttributes: {
            a: ["href", "target", "rel"],
        },
        allowedSchemes: ["https", "http", "mailto"],
        transformTags: {
            a: (_tagName, attribs) => ({
                tagName: "a",
                attribs: {
                    href: attribs.href ?? "#",
                    target: "_blank",
                    rel: "noopener noreferrer",
                },
            }),
        },
    });
}
