import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, Play, Plug, Wrench } from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { registry } from '@/agent/core/tools';
import type { Tool } from '@/agent/tools/types';
import { Colors, MaxContentWidth } from '@/constants/theme';
import { useIsDark, useTheme } from '@/hooks/use-theme';

type ToolRunResult = {
  ok: boolean;
  output: string;
  durationMs: number;
};

type ToolParamField = {
  key: string;
  type?: string;
  description?: string;
  required: boolean;
  minimum?: number;
  maximum?: number;
};

type ToolListItem = {
  tool: Tool;
  fields: ToolParamField[];
};

type AppTheme = (typeof Colors)['light'] | (typeof Colors)['dark'];
type ToolsStyles = ReturnType<typeof createStyles>;

const EMPTY_VALUES: Record<string, string> = {};

function extractToolParams(tool: Tool): ToolParamField[] {
  const schema = tool.parameters as {
    properties?: Record<
      string,
      { type?: string; description?: string; minimum?: number; maximum?: number }
    >;
    required?: string[];
  };
  const props = schema?.properties;
  if (!props || typeof props !== 'object') return [];
  const requiredSet = new Set(Array.isArray(schema.required) ? schema.required : []);
  return Object.entries(props).map(([key, def]) => ({
    key,
    type: typeof def?.type === 'string' ? def.type : undefined,
    description: typeof def?.description === 'string' ? def.description : undefined,
    required: requiredSet.has(key),
    minimum: typeof def?.minimum === 'number' ? def.minimum : undefined,
    maximum: typeof def?.maximum === 'number' ? def.maximum : undefined,
  }));
}

function formatParamPlaceholder(field: ToolParamField): string {
  if (field.description) return field.description;
  if (field.type === 'boolean') return 'true or false';
  if (
    (field.type === 'integer' || field.type === 'number') &&
    field.minimum !== undefined &&
    field.maximum !== undefined
  ) {
    return `${field.type} (${field.minimum}-${field.maximum})`;
  }
  if (field.type === 'integer' || field.type === 'number') {
    return `Enter ${field.type}`;
  }
  return `Enter ${field.key}`;
}

function parseToolParamValue(field: ToolParamField, rawValue: string): unknown {
  if (field.type === 'integer') {
    const num = Number(rawValue);
    if (!Number.isInteger(num)) {
      throw new Error(`${field.key} must be an integer.`);
    }
    return num;
  }
  if (field.type === 'number') {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) {
      throw new Error(`${field.key} must be a valid number.`);
    }
    return num;
  }
  if (field.type === 'boolean') {
    const normalized = rawValue.toLowerCase();
    if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
    if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
    throw new Error(`${field.key} must be true or false.`);
  }
  if (field.type === 'array' || field.type === 'object') {
    try {
      return JSON.parse(rawValue);
    } catch {
      throw new Error(`${field.key} must be valid JSON.`);
    }
  }
  return rawValue;
}

function formatToolOutput(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

const ToolCard = memo(function ToolCard({
  item,
  values,
  isRunning,
  result,
  theme,
  isDark,
  styles,
  onParamChange,
  onTest,
  onClearResult,
}: {
  item: ToolListItem;
  values: Record<string, string>;
  isRunning: boolean;
  result?: ToolRunResult;
  theme: AppTheme;
  isDark: boolean;
  styles: ToolsStyles;
  onParamChange: (toolName: string, key: string, value: string) => void;
  onTest: (item: ToolListItem) => void;
  onClearResult: (toolName: string) => void;
}) {
  const { tool, fields } = item;

  return (
    <View style={styles.card}>
      <View style={styles.toolHeaderRow}>
        <View style={styles.toolInfo}>
          <Text style={styles.toolName}>{tool.name}</Text>
          <Text style={styles.toolDesc}>{tool.description}</Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Test ${tool.name}`}
          disabled={isRunning}
          onPress={() => onTest(item)}
          style={({ pressed }) => [
            styles.testButton,
            pressed && styles.pressed,
            isRunning && styles.disabled,
          ]}>
          {isRunning ? (
            <ActivityIndicator size="small" color={theme.onPrimary} />
          ) : (
            <Play size={13} color={theme.onPrimary} fill={theme.onPrimary} strokeWidth={2} />
          )}
          <Text style={styles.testButtonText}>{isRunning ? 'Running' : 'Test'}</Text>
        </Pressable>
      </View>

      {fields.length > 0 ? (
        <View style={styles.paramsBlock}>
          {fields.map((field) => (
            <View key={field.key} style={styles.paramField}>
              <Text style={styles.paramLabel}>
                {field.key}
                {field.required ? ' *' : ''}
              </Text>
              <TextInput
                style={styles.paramInput}
                value={values[field.key] ?? ''}
                onChangeText={(text) => onParamChange(tool.name, field.key, text)}
                placeholder={formatParamPlaceholder(field)}
                placeholderTextColor={theme.placeholder}
                keyboardType={
                  field.type === 'integer' || field.type === 'number' ? 'numeric' : 'default'
                }
                keyboardAppearance={isDark ? 'dark' : 'light'}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel={`${tool.name} ${field.key}`}
              />
            </View>
          ))}
        </View>
      ) : null}

      {result ? (
        <View
          style={[
            styles.responseBox,
            result.ok ? styles.responseBoxOk : styles.responseBoxError,
          ]}>
          <View style={styles.responseHeader}>
            <Text
              style={[
                styles.responseStatus,
                result.ok ? styles.responseStatusOk : styles.responseStatusError,
              ]}>
              {result.ok ? 'Response' : 'Error'} • {result.durationMs} ms
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Clear ${tool.name} response`}
              onPress={() => onClearResult(tool.name)}
              hitSlop={6}>
              <Text style={styles.clearText}>Clear</Text>
            </Pressable>
          </View>
          <ScrollView
            style={styles.responseScroll}
            nestedScrollEnabled
            showsVerticalScrollIndicator>
            <Text style={styles.responseText} selectable>
              {result.output}
            </Text>
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
});

export default function ToolsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const isDark = useIsDark();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [registryTick, setRegistryTick] = useState(0);

  useEffect(() => {
    return registry.subscribe(() => {
      setRegistryTick((prev) => prev + 1);
    });
  }, []);

  const toolItems = useMemo<ToolListItem[]>(() => {
    void registryTick;
    return registry.listTools().map((tool) => ({
      tool,
      fields: extractToolParams(tool),
    }));
  }, [registryTick]);

  const [toolInputs, setToolInputs] = useState<Record<string, Record<string, string>>>({});
  const [runningTools, setRunningTools] = useState<Record<string, boolean>>({});
  const [toolResults, setToolResults] = useState<Record<string, ToolRunResult>>({});

  const toolInputsRef = useRef(toolInputs);
  toolInputsRef.current = toolInputs;
  const runningToolsRef = useRef(runningTools);
  runningToolsRef.current = runningTools;

  const handleParamChange = useCallback((toolName: string, key: string, value: string) => {
    setToolInputs((prev) => ({
      ...prev,
      [toolName]: {
        ...(prev[toolName] ?? {}),
        [key]: value,
      },
    }));
  }, []);

  const handleClearResult = useCallback((toolName: string) => {
    setToolResults((prev) => {
      const next = { ...prev };
      delete next[toolName];
      return next;
    });
  }, []);

  const handleTestTool = useCallback(async ({ tool, fields }: ToolListItem) => {
    if (runningToolsRef.current[tool.name]) return;
    setRunningTools((prev) => ({ ...prev, [tool.name]: true }));
    const startedAt = Date.now();

    try {
      const rawMap = toolInputsRef.current[tool.name] ?? {};
      const args: Record<string, unknown> = {};
      for (const field of fields) {
        const val = rawMap[field.key]?.trim() ?? '';
        if (!val) {
          if (field.required) {
            throw new Error(`${field.key} is required.`);
          }
          continue;
        }
        args[field.key] = parseToolParamValue(field, val);
      }
      const response = await tool.execute(args);
      setToolResults((prev) => ({
        ...prev,
        [tool.name]: {
          ok: true,
          output: formatToolOutput(response),
          durationMs: Date.now() - startedAt,
        },
      }));
    } catch (err) {
      setToolResults((prev) => ({
        ...prev,
        [tool.name]: {
          ok: false,
          output: err instanceof Error ? err.message : String(err),
          durationMs: Date.now() - startedAt,
        },
      }));
    } finally {
      setRunningTools((prev) => ({ ...prev, [tool.name]: false }));
    }
  }, []);

  const listHeader = useMemo(
    () => (
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleRow}>
          <Wrench size={15} color={theme.primaryText} strokeWidth={2.1} />
          <Text style={styles.sectionTitle}>Tools ({toolItems.length})</Text>
        </View>
      </View>
    ),
    [styles.sectionHeader, styles.sectionTitle, styles.sectionTitleRow, theme.primaryText, toolItems.length],
  );

  const renderToolItem = useCallback(
    ({ item }: { item: ToolListItem }) => (
      <ToolCard
        item={item}
        values={toolInputs[item.tool.name] ?? EMPTY_VALUES}
        isRunning={Boolean(runningTools[item.tool.name])}
        result={toolResults[item.tool.name]}
        theme={theme}
        isDark={isDark}
        styles={styles}
        onParamChange={handleParamChange}
        onTest={(target) => {
          void handleTestTool(target);
        }}
        onClearResult={handleClearResult}
      />
    ),
    [
      handleClearResult,
      handleParamChange,
      handleTestTool,
      isDark,
      runningTools,
      styles,
      theme,
      toolInputs,
      toolResults,
    ],
  );

  return (
    <View style={styles.screen}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        style={styles.keyboardWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.frame}>
          <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={() => router.back()}
              style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}>
              <ArrowLeft size={20} color={theme.text} strokeWidth={2} />
            </Pressable>

            <Text style={styles.headerTitle}>Tools List</Text>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open MCP Servers"
              onPress={() => router.push('/mcp')}
              style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}>
              <Plug size={19} color={theme.primaryText} strokeWidth={2} />
            </Pressable>
          </View>

          <FlatList
            data={toolItems}
            keyExtractor={(item) => item.tool.name}
            renderItem={renderToolItem}
            ListHeaderComponent={listHeader}
            style={styles.list}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: Math.max(insets.bottom, 20) + 12 },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            initialNumToRender={8}
            maxToRenderPerBatch={6}
            windowSize={7}
            removeClippedSubviews={Platform.OS === 'android'}
          />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.screen,
      alignItems: 'center',
    },
    keyboardWrap: {
      flex: 1,
      width: '100%',
      alignItems: 'center',
    },
    frame: {
      flex: 1,
      width: '100%',
      maxWidth: MaxContentWidth,
    },
    header: {
      paddingHorizontal: 18,
      paddingBottom: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    circleButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: theme.surface,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    headerSpacer: {
      width: 44,
      height: 44,
    },
    headerTitle: {
      fontSize: 18,
      fontWeight: '600',
      letterSpacing: -0.3,
      color: theme.text,
    },
    list: {
      flex: 1,
    },
    listContent: {
      paddingHorizontal: 16,
      paddingTop: 4,
      gap: 10,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 2,
    },
    sectionTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    sectionTitle: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    card: {
      backgroundColor: theme.surface,
      borderRadius: 20,
      padding: 15,
      gap: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    toolHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    toolInfo: {
      flex: 1,
      gap: 3,
    },
    toolName: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.text,
    },
    toolDesc: {
      fontSize: 12.5,
      lineHeight: 17,
      color: theme.textSecondary,
    },
    testButton: {
      height: 34,
      paddingHorizontal: 12,
      borderRadius: 17,
      backgroundColor: theme.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    testButtonText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.onPrimary,
    },
    paramsBlock: {
      gap: 8,
    },
    paramField: {
      gap: 4,
    },
    paramLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.textChip,
    },
    paramInput: {
      height: 38,
      borderRadius: 12,
      backgroundColor: theme.surfaceMuted,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.borderStrong,
      paddingHorizontal: 12,
      fontSize: 13.5,
      color: theme.text,
    },
    responseBox: {
      borderRadius: 14,
      padding: 10,
      gap: 6,
      borderWidth: StyleSheet.hairlineWidth,
    },
    responseBoxOk: {
      backgroundColor: theme.successBg,
      borderColor: theme.successBorder,
    },
    responseBoxError: {
      backgroundColor: theme.errorBg,
      borderColor: theme.errorBorder,
    },
    responseHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    responseStatus: {
      fontSize: 11.5,
      fontWeight: '600',
    },
    responseStatusOk: {
      color: theme.primaryText,
    },
    responseStatusError: {
      color: theme.errorText,
    },
    clearText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.textSecondary,
    },
    responseScroll: {
      maxHeight: 170,
    },
    responseText: {
      fontSize: 12,
      lineHeight: 17,
      color: theme.text,
      fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    },
    pressed: {
      opacity: 0.82,
    },
    disabled: {
      opacity: 0.5,
    },
  });
}
