export interface Tool {
  name: string;
  description: string;
  parameters: object;

  execute(args: any): Promise<any>;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

export type ToolCallRecord = {
  id: string;
  name: string;
  input: string;
  output: string;
  isError?: boolean;
  durationMs?: number;
};