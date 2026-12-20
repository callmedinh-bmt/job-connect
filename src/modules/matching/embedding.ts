import path from "node:path";
import type { FeatureExtractionPipeline } from "@huggingface/transformers";
import { moduleLogger } from "@/lib/logger";

const log = moduleLogger("matching.embedding");

export const MODEL_ID = "Xenova/multilingual-e5-small";
export const EMBEDDING_DIM = 384;
const DEFAULT_REVISION = "e5-small-v1";
const CHUNK_TOKENS = 480;
const CHUNK_OVERLAP = 48;

export interface TextEmbedder {
    readonly modelVersion: string;
    embed(text: string): Promise<Float32Array>;
}

export function resolveModelVersion(config?: Record<string, unknown> | null): string {
    const rawRev = config?.revision ?? config?._commit_hash ?? process.env.MODEL_REVISION;
    const rev = typeof rawRev === "string" && rawRev.trim().length > 0 ? rawRev.trim() : DEFAULT_REVISION;
    return `${MODEL_ID}@${rev}`;
}

export const MODEL_VERSION = resolveModelVersion();

function l2Normalize(vec: Float32Array): Float32Array {
    let normSq = 0;
    for (let i = 0; i < vec.length; i++) {
        const v = vec[i]!;
        normSq += v * v;
    }
    const norm = Math.sqrt(normSq);
    if (norm > 0) {
        for (let i = 0; i < vec.length; i++) {
            vec[i] = vec[i]! / norm;
        }
    }
    return vec;
}

function buildPrefixedChunks(extractor: FeatureExtractionPipeline, rawText: string): string[] {
    const clean = rawText.trim();
    if (!clean) return ["query: "];

    const tokenizer = extractor.tokenizer;
    const maxPos = typeof tokenizer.model_max_length === "number" && tokenizer.model_max_length > 64 ? tokenizer.model_max_length : 512;
    const maxTokens = Math.min(CHUNK_TOKENS, maxPos - 32);
    const step = Math.max(1, maxTokens - CHUNK_OVERLAP);

    const tokenIds = tokenizer.encode(clean, { add_special_tokens: false });
    if (tokenIds.length <= maxTokens) {
        return [`query: ${clean}`];
    }

    const chunks: string[] = [];
    for (let start = 0; start < tokenIds.length; start += step) {
        const slice = tokenIds.slice(start, start + maxTokens);
        const decoded = tokenizer.decode(slice, { skip_special_tokens: true }).trim();
        if (decoded.length > 0) {
            chunks.push(`query: ${decoded}`);
        }
        if (start + maxTokens >= tokenIds.length) break;
    }
    return chunks.length > 0 ? chunks : [`query: ${clean.slice(0, 1000)}`];
}

/**
 * Bộ tạo vector 384 chiều bằng Xenova/multilingual-e5-small (singleton, nạp lười).
 * Hỗ trợ cắt đoạn theo giới hạn 512 token của tokenizer, mean pooling + normalize mỗi đoạn rồi gộp.
 */
export class Embedder implements TextEmbedder {
    private static instance: Embedder | null = null;
    private extractorPromise: Promise<FeatureExtractionPipeline> | null = null;
    private _modelVersion: string = MODEL_VERSION;

    private constructor() {}

    static getInstance(): Embedder {
        if (!Embedder.instance) {
            Embedder.instance = new Embedder();
        }
        return Embedder.instance;
    }

    get modelVersion(): string {
        return this._modelVersion;
    }

    private async loadPipeline(): Promise<FeatureExtractionPipeline> {
        if (!this.extractorPromise) {
            this.extractorPromise = this.initPipeline().catch((err) => {
                this.extractorPromise = null;
                throw err;
            });
        }
        return this.extractorPromise;
    }

    private async initPipeline(): Promise<FeatureExtractionPipeline> {
        const cacheDir = path.resolve(/*turbopackIgnore: true*/ process.env.MODEL_CACHE_DIR ?? "./.cache/models");
        const allowDownload = process.env.HF_HUB_OFFLINE !== "1" && process.env.MODEL_DOWNLOAD === "1";

        // Nạp lười: container web không có onnxruntime-node, chỉ worker mới thật sự tạo embedding.
        const { env, pipeline } = await import("@huggingface/transformers");
        env.cacheDir = cacheDir;
        env.useFSCache = true;
        env.allowRemoteModels = allowDownload;

        const started = Date.now();
        try {
            const extractor = await pipeline("feature-extraction", MODEL_ID, {
                cache_dir: cacheDir,
                local_files_only: !allowDownload,
            });
            const cfg = (extractor.model as unknown as { config?: Record<string, unknown> } | undefined)?.config;
            this._modelVersion = resolveModelVersion(cfg);
            log.info({ modelVersion: this._modelVersion, cacheDir, allowDownload, ms: Date.now() - started }, "embedding model ready");
            return extractor;
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            log.error({ model: MODEL_ID, cacheDir, allowDownload, err: msg }, "failed to load embedding model");
            throw new Error(`Không thể nạp mô hình embedding ${MODEL_ID} từ ${cacheDir}: ${msg}`);
        }
    }

    async embed(text: string): Promise<Float32Array> {
        const extractor = await this.loadPipeline();
        const chunks = buildPrefixedChunks(extractor, text);

        try {
            const sum = new Float64Array(EMBEDDING_DIM);
            for (const chunk of chunks) {
                const tensor = await extractor(chunk, { pooling: "mean", normalize: true });
                const data = tensor.data as Float32Array;
                if (data.length !== EMBEDDING_DIM) {
                    throw new Error(`Kích thước vector không hợp lệ: nhận ${data.length}, kỳ vọng ${EMBEDDING_DIM}`);
                }
                for (let i = 0; i < EMBEDDING_DIM; i++) {
                    sum[i] = sum[i]! + data[i]!;
                }
                if (typeof (tensor as unknown as { dispose?: () => void }).dispose === "function") {
                    (tensor as unknown as { dispose: () => void }).dispose();
                }
            }

            const result = new Float32Array(EMBEDDING_DIM);
            for (let i = 0; i < EMBEDDING_DIM; i++) {
                result[i] = sum[i]! / chunks.length;
            }
            return l2Normalize(result);
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            log.error({ modelVersion: this._modelVersion, chunks: chunks.length, err: msg }, "embedding inference failed");
            throw new Error(`Lỗi suy luận embedding (${this._modelVersion}): ${msg}`);
        }
    }
}

let testEmbedder: TextEmbedder | null = null;

/** Tiêm embedder giả cho unit/integration test; truyền null để dùng lại Embedder thật. */
export function setEmbedderForTests(mock: TextEmbedder | null): void {
    testEmbedder = mock;
}

export function getEmbedder(): TextEmbedder {
    return testEmbedder ?? Embedder.getInstance();
}
