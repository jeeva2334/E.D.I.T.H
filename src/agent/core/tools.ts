import { checkAppInstalledTool, createCalendarEventTool, createNotificationTool, createReminderTool, dismissNotificationTool, getAppInfoTool, getBatteryStatus, getCalendarEventsTool, getContactInfoTool, getContactsTool, getDeviceInfoTool, getFileInfoTool, getInstalledAppsTool, getNotificationHistoryTool, getNotificationTools, getUpcomingEventsTool, makePhoneCallTool, openAppTool, openUrl, pickFileTool, readCsvTool, readDocxTool, readPdfTool, readTxtTool, readXlsxTool, searchFileContentTool, sendEmailTool, sendSmsTool, setAlarmTool, setBrightnessTool, setTimerTool, setVolumeTool, shareContactTool, shareContentTool, toggleFlashlightTool } from "../tools/apps";
import { ToolRegistry } from "../tools/registry";

const registry = new ToolRegistry();

//Installed App tools
registry.register(openAppTool);
registry.register(getInstalledAppsTool);
registry.register(getAppInfoTool);
registry.register(checkAppInstalledTool);

// Device tools
registry.register(getDeviceInfoTool);
registry.register(getBatteryStatus);
registry.register(shareContentTool);
registry.register(setAlarmTool);
registry.register(setTimerTool);
registry.register(setBrightnessTool);
registry.register(setVolumeTool);
registry.register(toggleFlashlightTool);

// browser tools
registry.register(openUrl);

// action tools
registry.register(getContactsTool);
registry.register(getContactInfoTool);
registry.register(makePhoneCallTool);
registry.register(sendSmsTool);
registry.register(shareContactTool);
registry.register(sendEmailTool);

// notification tools
registry.register(getNotificationTools);
registry.register(dismissNotificationTool);
registry.register(createNotificationTool);
registry.register(getNotificationHistoryTool);

// calendar tools
registry.register(getCalendarEventsTool);
registry.register(createCalendarEventTool);
registry.register(createReminderTool);
registry.register(getUpcomingEventsTool);

// file tools
registry.register(pickFileTool);
registry.register(getFileInfoTool);
registry.register(readPdfTool);
registry.register(readDocxTool);
registry.register(readXlsxTool);
registry.register(readCsvTool);
registry.register(readTxtTool);
registry.register(searchFileContentTool);

export { registry };
