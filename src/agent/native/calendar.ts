
import {
    NativeModules,
    PermissionsAndroid,
    Platform,
} from "react-native";

import { ensureNotificationPermission } from "./notifications";

const { CalendarModule } = NativeModules;

export interface CalendarEvent {
    id: string;
    title: string;
    description: string;
    startTime: number;
    endTime: number;
    location: string;
    calendarId: string;
}

export interface CreatedEvent {
    eventId: string | null;
    title: string;
    startTime: number;
}

export interface CreatedReminder {
    id: number;
    title: string;
    message: string;
    triggerAt: number;
}

const CALENDAR_PERMISSIONS = [
    PermissionsAndroid.PERMISSIONS.READ_CALENDAR,
    PermissionsAndroid.PERMISSIONS.WRITE_CALENDAR,
];

export async function hasCalendarPermission(): Promise<boolean> {
    if (Platform.OS !== "android") return false;
    const checks = await Promise.all(
        CALENDAR_PERMISSIONS.map(permission =>
            PermissionsAndroid.check(permission)
        )
    );
    return checks.every(Boolean);
}

export async function requestCalendarPermission(): Promise<boolean> {
    if (Platform.OS !== "android") return false;
    const result = await PermissionsAndroid.requestMultiple(
        CALENDAR_PERMISSIONS
    );
    return CALENDAR_PERMISSIONS.every(
        permission =>
            result[permission] === PermissionsAndroid.RESULTS.GRANTED
    );
}

async function ensureCalendarPermission(): Promise<void> {
    if (Platform.OS !== "android") {
        throw new Error("Android only");
    }

    if (!(await requestCalendarPermission())) {
        throw new Error("Calendar permissions denied");
    }
}

// 1. Get calendar events
export async function getCalendarEvents(
    startTime: number,
    endTime: number
): Promise<CalendarEvent[]> {
    await ensureCalendarPermission();

    return CalendarModule.getCalendarEvents(startTime, endTime);
}

// 2. Create calendar event
export async function createCalendarEvent(
    title: string,
    description: string,
    location: string,
    startTime: number,
    endTime: number
): Promise<CreatedEvent> {
    await ensureCalendarPermission();

    return CalendarModule.createCalendarEvent(
        title,
        description,
        location,
        startTime,
        endTime
    );
}

// 3. Create reminder
export async function createReminder(
    title: string,
    message: string,
    triggerAt: number
): Promise<CreatedReminder> {
    if (triggerAt <= Date.now()) {
        throw new Error("Reminder time must be in the future");
    }

    await ensureNotificationPermission();

    return CalendarModule.createReminder(
        title,
        message,
        triggerAt
    );
}

// 4. Get upcoming events
export async function getUpcomingEvents(
    limit = 10
): Promise<CalendarEvent[]> {
    await ensureCalendarPermission();
    return CalendarModule.getUpcomingEvents(limit);
}