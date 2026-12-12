import { Asset } from "expo-asset";
import { InferenceSession } from "onnxruntime-react-native";

/* eslint-disable @typescript-eslint/no-require-imports */
const models = {
  duration: require("@/assets/models/supertonic/duration_predictor.onnx"),
  encoder: require("@/assets/models/supertonic/text_encoder.onnx"),
  estimator: require("@/assets/models/supertonic/vector_estimator.onnx"),
  vocoder: require("@/assets/models/supertonic/vocoder.onnx"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

export type TTSModels = {
  duration: InferenceSession;
  encoder: InferenceSession;
  estimator: InferenceSession;
  vocoder: InferenceSession;
};

export class ModelLoader {
  private loadedModels: TTSModels | null = null;
  private loadingPromise: Promise<TTSModels> | null = null;

  async load(): Promise<TTSModels> {
    if (this.loadedModels) return this.loadedModels;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      const sessions: Partial<TTSModels> = {};

      for (const [name, module] of Object.entries(models)) {
        const asset = Asset.fromModule(module);
        await asset.downloadAsync();

        if (!asset.localUri) {
          throw new Error(`Unable to locate ${name} model`);
        }

        const session = await InferenceSession.create(asset.localUri);
        sessions[name as keyof TTSModels] = session;
      }

      this.loadedModels = sessions as TTSModels;
      return this.loadedModels;
    })();

    try {
      return await this.loadingPromise;
    } catch (err) {
      this.loadingPromise = null;
      throw err;
    }
  }

  async unload(): Promise<void> {
    const pending = this.loadingPromise;
    this.loadingPromise = null;

    let modelsToRelease = this.loadedModels;
    this.loadedModels = null;

    if (!modelsToRelease && pending) {
      try {
        modelsToRelease = await pending;
      } catch {
        modelsToRelease = null;
      }
    }

    if (!modelsToRelease) return;

    await Promise.allSettled(
      Object.values(modelsToRelease).map((session) => session.release()),
    );
  }
}
