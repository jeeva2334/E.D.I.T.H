
import { NativeModules, PermissionsAndroid, Platform } from "react-native";

const { FileReaderModule } = NativeModules;

export interface FileInfo {
    name: string;
    extension: string;
    size: number;
}

export interface ReadFileResult {
    fileName: string;
    content: string;
    characterCount: number;
}

export interface FileSearchResult {
    fileName: string;
    matches: {
        line: number;
        text: string;
    }[];
    matchCount: number;
}

export async function hasFileAccessPermission(): Promise<boolean> {
    if (Platform.OS !== "android") return false;
    if (FileReaderModule?.hasFileAccessPermission) {
        return FileReaderModule.hasFileAccessPermission();
    }
    if (Number(Platform.Version) < 30) {
        return PermissionsAndroid.check(
            PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE
        );
    }
    return false;
}

export async function requestFileAccessPermission(): Promise<boolean> {
    if (Platform.OS !== "android") return false;
    if (Number(Platform.Version) >= 30) {
        if (!FileReaderModule?.openFileAccessSettings) {
            throw new Error(
                'FileReaderModule is unavailable in this build. Rebuild the Android app with "npx expo run:android".'
            );
        }
        await FileReaderModule.openFileAccessSettings();
        return hasFileAccessPermission();
    }
    const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE
    );
    return result === PermissionsAndroid.RESULTS.GRANTED;
}

export async function getFileInfo(
    uri: string
): Promise<FileInfo> {
    return FileReaderModule.getFileInfo(uri);
}

export async function readFile(
    uri: string
): Promise<ReadFileResult> {
    return FileReaderModule.readFile(uri);
}

export async function readPdf(uri: string) {
    return readFile(uri);
}

export async function readDocx(uri: string) {
    return readFile(uri);
}

export async function readXlsx(uri: string) {
    return readFile(uri);
}

export async function readCsv(uri: string) {
    return readFile(uri);
}

export async function readTxt(uri: string) {
    return readFile(uri);
}

export async function searchFileContent(
    uri: string,
    query: string
): Promise<FileSearchResult> {
    return FileReaderModule.searchFileContent(uri, query);
}