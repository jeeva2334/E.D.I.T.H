
import * as DocumentPicker from "expo-document-picker";

export interface PickedFile {
  uri: string;
  name: string;
  size: number | null;
  mimeType: string | null;
}

export async function pickFile(): Promise<PickedFile | null> {
    const result = await DocumentPicker.getDocumentAsync({
        type: [
            "application/pdf",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "text/csv",
            "text/plain",
        ],
        copyToCacheDirectory: true,
        multiple: false,
    });

    if (result.canceled || !result.assets.length) {
        return null;
    }

    const file = result.assets[0];

    return {
        uri: file.uri,
        name: file.name,
        size: file.size ?? null,
        mimeType: file.mimeType ?? null,
    };
}
