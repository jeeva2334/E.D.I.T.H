
import {
    NativeModules,
    type Permission,
    PermissionsAndroid,
    Platform,
} from "react-native";

type CommunicationNativeModule = {
    makePhoneCall: (number: string) => Promise<boolean>;
    sendSms: (number: string, message: string) => Promise<boolean>;
    getContacts: (query: string) => Promise<Contact[]>;
    getContactInfo: (contactId: string) => Promise<Contact>;
    shareContact: (name: string, details: string) => Promise<boolean>;
    sendEmail: (recipient: string, subject: string, body: string) => Promise<boolean>;
};

const communicationNative = NativeModules.CommunicationModule as
    | CommunicationNativeModule
    | undefined;

function getCommunicationModule(): CommunicationNativeModule {
    if (Platform.OS !== "android") {
        throw new Error("Android only");
    }
    if (!communicationNative) {
        throw new Error(
            'CommunicationModule is not registered in this build. Rebuild the Android app with "npx expo run:android".',
        );
    }
    return communicationNative;
}

export interface ContactPhone {
    number: string;
    type: number;
}

export interface Contact {
    id: string;
    name: string;
    phones: ContactPhone[];
    emails: string[];
}

async function ensurePermission(
    permission: Permission,
    deniedMessage: string
): Promise<void> {
    if (Platform.OS !== "android") {
        throw new Error("Android only");
    }

    const granted = await PermissionsAndroid.check(permission);

    if (!granted) {
        const result = await PermissionsAndroid.request(permission);

        if (result !== PermissionsAndroid.RESULTS.GRANTED) {
            throw new Error(deniedMessage);
        }
    }
}

// 1. Make phone call directly
export async function makePhoneCall(number: string): Promise<boolean> {
    await ensurePermission(
        PermissionsAndroid.PERMISSIONS.CALL_PHONE,
        "Phone call permission denied"
    );

    return getCommunicationModule().makePhoneCall(number);
}

// 2. Send SMS directly
export async function sendSms(
    number: string,
    message: string
): Promise<boolean> {
    await ensurePermission(
        PermissionsAndroid.PERMISSIONS.SEND_SMS,
        "SMS permission denied"
    );

    return getCommunicationModule().sendSms(number, message);
}

// 3. Search contacts
export async function getContacts(query = ""): Promise<Contact[]> {
    await ensurePermission(
        PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
        "Contacts permission denied"
    );

    return getCommunicationModule().getContacts(query);
}

// 4. Get contact details
export async function getContactInfo(
    contactId: string
): Promise<Contact> {
    await ensurePermission(
        PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
        "Contacts permission denied"
    );

    return getCommunicationModule().getContactInfo(contactId);
}

// 5. Share contact
export async function shareContact(
    name: string,
    details: string
): Promise<boolean> {
    return getCommunicationModule().shareContact(name, details);
}

// 6. Send email (opens email composer)
export async function sendEmail(
    recipient: string,
    subject: string,
    body: string
): Promise<boolean> {
    return getCommunicationModule().sendEmail(
        recipient,
        subject,
        body
    );
}