import { Tensor } from "onnxruntime-react-native";

import configAsset from "@/assets/models/supertonic/tts.json";
import indexerAsset from "@/assets/models/supertonic/unicode_indexer.json";

import { ModelLoader } from "./loader";
import { loadVoice, type VoiceId } from "./voices";

type TTSConfig = {
  ae: {
    sample_rate: number;
    base_chunk_size: number;
  };
  ttl: {
    chunk_compress_factor: number;
    latent_dim: number;
  };
};

type VoiceTensors = {
  ttl: Float32Array;
  dp: Float32Array;
};

type PreparedText = {
  ids: BigInt64Array;
  mask: Float32Array;
  length: number;
};

const LANGUAGES = new Set([
  "en", "ko", "ja", "ar", "bg", "cs", "da",
  "de", "el", "es", "et", "fi", "fr", "hi",
  "hr", "hu", "id", "it", "lt", "lv", "nl",
  "pl", "pt", "ro", "ru", "sk", "sl", "sv",
  "tr", "uk", "vi", "na",
]);

function flattenNumbers(value: unknown): number[] {
  if (typeof value === "number") return [value];

  if (Array.isArray(value)) {
    return value.flatMap(flattenNumbers);
  }

  throw new Error("Invalid voice tensor data");
}

function tensor(
  type: "float32" | "int64",
  data: Float32Array | BigInt64Array,
  dims: number[]
) {
  return new Tensor(type, data, dims);
}

function makeMask(length: number): Float32Array {
  const mask = new Float32Array(length);
  mask.fill(1);
  return mask;
}

function randomNormal(size: number): Float32Array {
  const result = new Float32Array(size);

  // Box-Muller transform
  for (let i = 0; i < size; i += 2) {
    const u1 = Math.max(Math.random(), 1e-10);
    const u2 = Math.random();

    const mag = Math.sqrt(-2 * Math.log(u1));

    result[i] = mag * Math.cos(2 * Math.PI * u2);

    if (i + 1 < size) {
      result[i + 1] = mag * Math.sin(2 * Math.PI * u2);
    }
  }

  return result;
}

export class AudioGenerator {
  private loader = new ModelLoader();

  private initialized = false;
  private initPromise: Promise<void> | null = null;

  private models: Awaited<ReturnType<ModelLoader["load"]>> | null = null;

  private config: TTSConfig | null = null;

  private indexer: number[] = [];

  private voiceCache = new Map<VoiceId, VoiceTensors>();

  async initialize() {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const [models] = await Promise.all([
        this.loader.load(),
        this.getVoiceTensors("F1"),
      ]);

      const config = configAsset as unknown as TTSConfig;
      const indexer = indexerAsset as unknown as number[];

      if (!Array.isArray(indexer) || indexer.length === 0) {
        throw new Error("Invalid Unicode indexer");
      }

      this.models = models;
      this.config = config;
      this.indexer = indexer;
      this.initialized = true;

      console.log("Supertonic initialized");
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  async unload(): Promise<void> {
    this.initialized = false;
    this.initPromise = null;
    this.models = null;
    this.config = null;
    this.indexer = [];
    this.voiceCache.clear();
    await this.loader.unload();
  }

  private async getVoiceTensors(voiceId: VoiceId): Promise<VoiceTensors> {
    const cached = this.voiceCache.get(voiceId);
    if (cached) return cached;

    const voiceData = await loadVoice(voiceId);
    const ttlDims = voiceData.style_ttl.dims;
    const dpDims = voiceData.style_dp.dims;

    const parsed: VoiceTensors = {
      ttl: new Float32Array(flattenNumbers(voiceData.style_ttl.data)),
      dp: new Float32Array(flattenNumbers(voiceData.style_dp.data)),
    };

    if (
      parsed.ttl.length !== ttlDims.reduce((a, b) => a * b, 1) ||
      parsed.dp.length !== dpDims.reduce((a, b) => a * b, 1)
    ) {
      throw new Error(`Voice tensor dimensions are invalid for ${voiceId}`);
    }

    this.voiceCache.set(voiceId, parsed);
    return parsed;
  }

  private preprocess(text: string, lang: string): string {
    if (!LANGUAGES.has(lang)) {
      throw new Error(`Unsupported language: ${lang}`);
    }

    // Strip common Markdown syntax so assistant replies read naturally.
    let result = text
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/^>\s?/gm, "")
      .replace(/[*_~]+/g, "")
      .replace(/\n+/g, ". ")
      .normalize("NFKD");

    result = result
      .replace(/[\u{1F600}-\u{1FAFF}\u2600-\u27BF]/gu, "")
      .replace(/[–‑—]/g, "-")
      .replace(/¯/g, " ")
      .replace(/_/g, " ")
      .replace(/[“”]/g, '"')
      .replace(/[‘’´`]/g, "'")
      .replace(/[\[\]|/#→←]/g, " ")
      .replace(/[♥☆♡©\\]/g, "")
      .replace(/@/g, " at ")
      .replace(/e\.g\.,/g, "for example, ")
      .replace(/i\.e\.,/g, "that is, ")
      .replace(/(["'`])\1+/g, "$1")
      .replace(/\s+/g, " ")
      .trim();

    result = result
      .replace(/ ,/g, ",")
      .replace(/ \./g, ".")
      .replace(/ !/g, "!")
      .replace(/ \?/g, "?")
      .replace(/ ;/g, ";")
      .replace(/ :/g, ":")
      .replace(/ '/g, "'");

    if (!result) {
      throw new Error("Text is empty");
    }

    if (!/[.!?;:,'"')\]}…。」』〗〉》›»]$/.test(result)) {
      result += ".";
    }

    return `<${lang}>${result}</${lang}>`;
  }

  private encodeText(text: string, lang: string): PreparedText {
    const processed = this.preprocess(text, lang);
    const chars = Array.from(processed);

    const mappedIds: bigint[] = [];
    for (let i = 0; i < chars.length; i++) {
      const code = chars[i].codePointAt(0);
      if (code === undefined || code >= this.indexer.length) {
        continue;
      }
      const id = this.indexer[code];
      if (id === -1 || id === undefined) {
        continue;
      }
      mappedIds.push(BigInt(id));
    }

    if (mappedIds.length === 0) {
      throw new Error("No speakable characters in text");
    }

    const ids = BigInt64Array.from(mappedIds);

    return {
      ids,
      mask: makeMask(mappedIds.length),
      length: mappedIds.length,
    };
  }

  async generate(
    text: string,
    options?: {
      voice?: VoiceId;
      lang?: string;
      speed?: number;
      steps?: number;
    }
  ): Promise<Float32Array> {
    await this.initialize();

    const models = this.models!;
    const config = this.config!;
    const voiceId = options?.voice ?? "F1";
    const voice = await this.getVoiceTensors(voiceId);

    const lang = options?.lang ?? "en";
    const speed = options?.speed ?? 1.05;
    const steps = options?.steps ?? 5;

    if (speed < 0.7 || speed > 2.0) {
      throw new Error("Speed must be between 0.7 and 2.0");
    }

    if (!Number.isInteger(steps) || steps < 1) {
      throw new Error("Steps must be a positive integer");
    }

    // 1. Unicode text encoding

    const encoded = this.encodeText(text, lang);

    const textIds = tensor("int64", encoded.ids, [1, encoded.length]);

    const textMask = tensor("float32", encoded.mask, [1, 1, encoded.length]);

    const styleDp = tensor("float32", voice.dp, [1, 8, 16]);

    const styleTtl = tensor("float32", voice.ttl, [1, 50, 256]);

    // 2. Duration predictor

    const durationOutput = await models.duration.run({
      text_ids: textIds,
      style_dp: styleDp,
      text_mask: textMask,
    });

    const durationTensor = durationOutput[models.duration.outputNames[0]];

    const duration = Number(durationTensor.data[0]) / speed;

    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error("Invalid predicted speech duration");
    }

    // 3. Text encoder

    const encoderOutput = await models.encoder.run({
      text_ids: textIds,
      style_ttl: styleTtl,
      text_mask: textMask,
    });

    const textEmbedding = encoderOutput[models.encoder.outputNames[0]];

    // 4. Initialize noisy latent

    const sampleRate = config.ae.sample_rate;

    const chunkSize =
      config.ae.base_chunk_size * config.ttl.chunk_compress_factor;

    const latentDim =
      config.ttl.latent_dim * config.ttl.chunk_compress_factor;

    const wavLength = Math.floor(duration * sampleRate);

    const latentLength = Math.max(1, Math.ceil(wavLength / chunkSize));

    const latent = randomNormal(latentDim * latentLength);

    const latentMaskData = makeMask(latentLength);

    for (let i = 0; i < latentDim; i++) {
      for (let j = 0; j < latentLength; j++) {
        latent[i * latentLength + j] *= latentMaskData[j];
      }
    }

    let noisyLatent = tensor("float32", latent, [1, latentDim, latentLength]);

    const latentMask = tensor("float32", latentMaskData, [1, 1, latentLength]);

    // 5. Iterative vector estimator

    const totalStep = tensor("float32", new Float32Array([steps]), [1]);

    for (let step = 0; step < steps; step++) {
      const currentStep = tensor("float32", new Float32Array([step]), [1]);

      const estimatorOutput = await models.estimator.run({
        noisy_latent: noisyLatent,
        text_emb: textEmbedding,
        style_ttl: styleTtl,
        text_mask: textMask,
        latent_mask: latentMask,
        current_step: currentStep,
        total_step: totalStep,
      });

      noisyLatent = estimatorOutput[models.estimator.outputNames[0]];
    }

    // 6. Vocoder

    const vocoderOutput = await models.vocoder.run({
      latent: noisyLatent,
    });

    const waveform = vocoderOutput[models.vocoder.outputNames[0]];

    // 7. Return audio samples

    if (waveform.data instanceof Float32Array) {
      return new Float32Array(waveform.data);
    }

    if (
      Array.isArray(waveform.data) ||
      waveform.data instanceof BigInt64Array ||
      waveform.data instanceof BigUint64Array
    ) {
      throw new Error("Unexpected non-float vocoder output");
    }

    return Float32Array.from(waveform.data);
  }
}
