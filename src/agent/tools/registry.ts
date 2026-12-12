import type { Tool } from './types';

type RegistryListener = () => void;

export class ToolRegistry {
  private tools = new Map<string, Tool>();
  private listeners = new Set<RegistryListener>();

  private emit() {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Ignore subscriber errors.
      }
    }
  }

  subscribe(listener: RegistryListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  register(tool: Tool) {
    this.tools.set(tool.name, tool);
    this.emit();
  }

  registerMany(tools: Tool[]) {
    if (tools.length === 0) return;
    for (const tool of tools) {
      this.tools.set(tool.name, tool);
    }
    this.emit();
  }

  unregister(name: string): boolean {
    const removed = this.tools.delete(name);
    if (removed) {
      this.emit();
    }
    return removed;
  }

  unregisterByPrefix(prefix: string): number {
    let removed = 0;
    for (const key of Array.from(this.tools.keys())) {
      if (key.startsWith(prefix)) {
        this.tools.delete(key);
        removed += 1;
      }
    }
    if (removed > 0) {
      this.emit();
    }
    return removed;
  }

  get(name: string) {
    return this.tools.get(name);
  }

  listTools(): Tool[] {
    return Array.from(this.tools.values());
  }

  getDefinitions() {
    return Array.from(this.tools.values()).map((tool) => ({
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    }));
  }
}
