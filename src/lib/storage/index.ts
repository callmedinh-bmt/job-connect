import { createHmac, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface StoredObject {
    stream: ReadableStream<Uint8Array>;
    size: number;
}

/** Giao diện lưu file. Bản mặc định ghi vào Docker volume, có thêm bản S3. */
export interface StorageDriver {
    put(key: string, data: Buffer, mime: string): Promise<void>;
    get(key: string): Promise<StoredObject | null>;
    read(key: string): Promise<Buffer | null>;
    delete(key: string): Promise<void>;
    /** Đường dẫn có ký và có hạn. Hàm gọi phải kiểm tra quyền TRƯỚC khi ký. */
    signedUrl(key: string, fileName: string, ttlSeconds: number): Promise<string>;
}

const safeKey = (key: string) => {
    if (key.includes("..") || path.isAbsolute(key)) throw new Error("storage key không hợp lệ");
    return key;
};

function sign(secret: string, payload: string): string {
    return createHmac("sha256", secret).update(payload).digest("base64url");
}

export class LocalStorageDriver implements StorageDriver {
    constructor(private readonly root: string, private readonly secret: string, private readonly baseUrl: string) {}

    private abs(key: string) {
        return path.join(path.resolve(this.root), safeKey(key));
    }

    async put(key: string, data: Buffer): Promise<void> {
        const file = this.abs(key);
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, data);
    }

    async get(key: string): Promise<StoredObject | null> {
        const file = this.abs(key);
        try {
            const s = await stat(file);
            return { stream: Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array>, size: s.size };
        } catch {
            return null;
        }
    }

    async read(key: string): Promise<Buffer | null> {
        try {
            return await readFile(this.abs(key));
        } catch {
            return null;
        }
    }

    async delete(key: string): Promise<void> {
        await rm(this.abs(key), { force: true });
    }

    async signedUrl(key: string, fileName: string, ttlSeconds: number): Promise<string> {
        const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
        const payload = `${exp}.${Buffer.from(key).toString("base64url")}.${Buffer.from(fileName).toString("base64url")}`;
        return `${this.baseUrl}/api/v1/files/${payload}.${sign(this.secret, payload)}`;
    }
}

/** Kiểm tra token đã ký; trả về key và tên file nếu còn hạn và đúng chữ ký. */
export function verifyFileToken(secret: string, token: string): { key: string; fileName: string } | null {
    const i = token.lastIndexOf(".");
    if (i < 0) return null;
    const payload = token.slice(0, i);
    const sig = token.slice(i + 1);
    const expected = sign(secret, payload);
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const [exp, k, n] = payload.split(".");
    if (!exp || !k || !n || Number(exp) < Math.floor(Date.now() / 1000)) return null;
    return { key: Buffer.from(k, "base64url").toString(), fileName: Buffer.from(n, "base64url").toString() };
}

export class S3StorageDriver implements StorageDriver {
    private readonly client: S3Client;
    /** Client chỉ dùng để ký URL: endpoint công khai mà trình duyệt truy cập được (khác endpoint nội bộ giữa các container). */
    private readonly signer: S3Client;
    constructor(
        private readonly bucket: string,
        opts: { endpoint?: string; publicEndpoint?: string; region?: string; accessKeyId: string; secretAccessKey: string },
    ) {
        const base = { region: opts.region || "us-east-1", credentials: { accessKeyId: opts.accessKeyId, secretAccessKey: opts.secretAccessKey } };
        this.client = new S3Client({ ...base, endpoint: opts.endpoint || undefined, forcePathStyle: Boolean(opts.endpoint) });
        const signEndpoint = opts.publicEndpoint || opts.endpoint;
        this.signer = signEndpoint === opts.endpoint ? this.client : new S3Client({ ...base, endpoint: signEndpoint, forcePathStyle: true });
    }

    private bucketReady: Promise<void> | null = null;

    /** Tạo bucket (private) nếu chưa có, chỉ chạy một lần mỗi tiến trình; lỗi thì lần ghi sau thử lại. */
    private ensureBucket(): Promise<void> {
        this.bucketReady ??= (async () => {
            try {
                await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
            } catch {
                await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
            }
        })().catch((err: unknown) => {
            this.bucketReady = null;
            throw err;
        });
        return this.bucketReady;
    }

    async put(key: string, data: Buffer, mime: string): Promise<void> {
        await this.ensureBucket();
        await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: safeKey(key), Body: data, ContentType: mime }));
    }

    async get(key: string): Promise<StoredObject | null> {
        try {
            const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }));
            if (!r.Body) return null;
            return { stream: r.Body.transformToWebStream(), size: r.ContentLength ?? 0 };
        } catch {
            return null;
        }
    }

    async read(key: string): Promise<Buffer | null> {
        try {
            const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }));
            return r.Body ? Buffer.from(await r.Body.transformToByteArray()) : null;
        } catch {
            return null;
        }
    }

    async delete(key: string): Promise<void> {
        await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }));
    }

    async signedUrl(key: string, fileName: string, ttlSeconds: number): Promise<string> {
        return getSignedUrl(
            this.signer,
            new GetObjectCommand({
                Bucket: this.bucket,
                Key: safeKey(key),
                ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
            }),
            { expiresIn: ttlSeconds },
        );
    }
}

type G = typeof globalThis & { __storage?: StorageDriver };
const g = globalThis as G;

export function getStorage(): StorageDriver {
    if (g.__storage) return g.__storage;
    const e = process.env;
    if (e.STORAGE_DRIVER === "s3") {
        if (!e.S3_BUCKET || !e.S3_ACCESS_KEY_ID || !e.S3_SECRET_ACCESS_KEY) {
            throw new Error("STORAGE_DRIVER=s3 cần S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY");
        }
        g.__storage = new S3StorageDriver(e.S3_BUCKET, {
            endpoint: e.S3_ENDPOINT, publicEndpoint: e.S3_PUBLIC_ENDPOINT, region: e.S3_REGION, accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY,
        });
    } else {
        g.__storage = new LocalStorageDriver(e.STORAGE_LOCAL_DIR ?? "./storage", e.FILE_SIGN_SECRET ?? "", e.APP_URL ?? "");
    }
    return g.__storage;
}
