/**
 * GrapeVine Language IR & Plugin SDK Type Definitions (grapevine/1.0)
 *
 * A GrapeVine program ("Vineyard") is a graph of Nodes ("Bunches").
 * Each Bunch holds one or more "Grapes" (flow ports, data ports, inline
 * properties, or actions), each carrying its own configurable properties.
 * Grapes are connected by "Vines" (directed edges).
 */

export type GrapeKind = "flow" | "data" | "property" | "action";

export type GrapeDirection = "in" | "out" | "local";

export type GrapeDataType =
  | "flow"
  | "any"
  | "number"
  | "int"
  | "float"
  | "string"
  | "bool"
  | "vec3";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type GrapeValue = number | string | boolean | Vec3 | null;

export interface GrapeProperties {
  color?: string;
  description?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  enum?: string[];
  exposed?: boolean;
  readonly?: boolean;
  required?: boolean;
  [customKey: string]: unknown;
}

export interface Grape {
  id: string;
  name: string;
  kind: GrapeKind;
  direction: GrapeDirection;
  dataType: GrapeDataType;
  value?: GrapeValue;
  properties?: GrapeProperties;
}

export interface BunchNode {
  id: string;
  type: string;
  title: string;
  category: string;
  position: { x: number; y: number };
  grapes: Grape[];
  metadata?: Record<string, unknown>;
}

export interface VineEndpoint {
  nodeId: string;
  grapeId: string;
}

export interface VineEdge {
  id: string;
  from: VineEndpoint;
  to: VineEndpoint;
  kind: "flow" | "data";
}

export interface GraphVariable {
  id: string;
  name: string;
  dataType: Exclude<GrapeDataType, "flow">;
  defaultValue: GrapeValue;
  exposed?: boolean;
  description?: string;
}

export interface VineyardMetadata {
  author?: string;
  version?: string;
  tags?: string[];
  namespace?: string;
  className?: string;
  baseClass?: string;
  [key: string]: unknown;
}

export type TargetLanguage =
  | "csharp"
  | "gdscript"
  | "unreal_cpp"
  | "vscode_ext"
  | "roblox_luau"
  | "love2d"
  | "c"
  | "python"
  | "typescript"
  | "javascript";

export interface VineyardGraph {
  format: "grapevine/1.0";
  name: string;
  description?: string;
  target: TargetLanguage;
  metadata?: VineyardMetadata;
  variables: GraphVariable[];
  nodes: BunchNode[];
  vines: VineEdge[];
}

export interface BunchTemplate {
  type: string;
  title: string;
  category: string;
  description: string;
  accent?: string;
  grapes: Omit<Grape, "id">[];
}

export interface NodePackPlugin {
  name: string;
  version: string;
  description?: string;
  nodes: BunchTemplate[];
}

export interface TranspilerPlugin {
  id: string;
  label: string;
  extension: string;
  transpile: (graph: VineyardGraph) => string;
}

export interface TraceEntry {
  step: number;
  nodeId: string;
  nodeTitle: string;
  nodeType: string;
  grapeId?: string;
  detail?: string;
  tick?: number;
}

export interface ExecutionResult {
  logs: { level: "info" | "warn" | "error"; message: string; tick?: number }[];
  trace: TraceEntry[];
  visitedNodes: string[];
  visitedVines: string[];
  variables: Record<string, GrapeValue>;
  errors: string[];
}
