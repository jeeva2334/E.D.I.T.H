import F1 from "@/assets/models/supertonic/voice_styles/F1.json";
import F2 from "@/assets/models/supertonic/voice_styles/F2.json";
import F3 from "@/assets/models/supertonic/voice_styles/F3.json";
import F4 from "@/assets/models/supertonic/voice_styles/F4.json";
import F5 from "@/assets/models/supertonic/voice_styles/F5.json";
import M1 from "@/assets/models/supertonic/voice_styles/M1.json";
import M2 from "@/assets/models/supertonic/voice_styles/M2.json";
import M3 from "@/assets/models/supertonic/voice_styles/M3.json";
import M4 from "@/assets/models/supertonic/voice_styles/M4.json";
import M5 from "@/assets/models/supertonic/voice_styles/M5.json";

export const VOICE_IDS = [
  "F1",
  "F2",
  "F3",
  "F4",
  "F5",
  "M1",
  "M2",
  "M3",
  "M4",
  "M5",
] as const;

export type VoiceId = (typeof VOICE_IDS)[number];

export type VoicePreset = {
  id: VoiceId;
  label: string;
  gender: "female" | "male";
  subtitle: string;
};

export const VOICE_PRESETS: VoicePreset[] = [
  { id: "F1", label: "Female 1", gender: "female", subtitle: "Bright & clear" },
  { id: "F2", label: "Female 2", gender: "female", subtitle: "Warm & balanced" },
  { id: "F3", label: "Female 3", gender: "female", subtitle: "Soft & conversational" },
  { id: "F4", label: "Female 4", gender: "female", subtitle: "Crisp & expressive" },
  { id: "F5", label: "Female 5", gender: "female", subtitle: "Calm & steady" },
  { id: "M1", label: "Male 1", gender: "male", subtitle: "Natural & articulate" },
  { id: "M2", label: "Male 2", gender: "male", subtitle: "Deep & composed" },
  { id: "M3", label: "Male 3", gender: "male", subtitle: "Energetic & clear" },
  { id: "M4", label: "Male 4", gender: "male", subtitle: "Relaxed & steady" },
  { id: "M5", label: "Male 5", gender: "male", subtitle: "Warm & resonant" },
];

export type VoiceJSON = {
  style_ttl: {
    dims: number[];
    data: number[][][];
  };
  style_dp: {
    dims: number[];
    data: number[][][];
  };
};

const voices: Record<VoiceId, VoiceJSON> = {
  F1: F1 as VoiceJSON,
  F2: F2 as VoiceJSON,
  F3: F3 as VoiceJSON,
  F4: F4 as VoiceJSON,
  F5: F5 as VoiceJSON,
  M1: M1 as VoiceJSON,
  M2: M2 as VoiceJSON,
  M3: M3 as VoiceJSON,
  M4: M4 as VoiceJSON,
  M5: M5 as VoiceJSON,
};

export function isVoiceId(value: unknown): value is VoiceId {
  return typeof value === "string" && (VOICE_IDS as readonly string[]).includes(value);
}

export async function loadVoice(name: VoiceId): Promise<VoiceJSON> {
  const voiceData = voices[name];
  if (!voiceData?.style_ttl?.data || !voiceData?.style_dp?.data) {
    throw new Error(`Voice asset unavailable: ${name}`);
  }
  return voiceData;
}
