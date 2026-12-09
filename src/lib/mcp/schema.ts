import "server-only";

import { isRecord } from "@/lib/server/workbenchRequest";

type Schema = {
  type?: "object" | "array" | "string" | "boolean" | "integer" | "number" | "null";
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: false;
  minProperties?: number;
  const?: unknown;
  not?: Schema;
  allOf?: Schema[];
  items?: Schema;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  pattern?: string;
  enum?: string[];
  default?: string | boolean | number;
  anyOf?: Schema[];
  oneOf?: Schema[];
  description?: string;
};

export const object = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: "object", properties, required, additionalProperties: false });
export const str = (maxLength: number): Schema => ({ type: "string", maxLength, pattern: "\\S" });
export const integer = (minimum: number, maximum = Number.MAX_SAFE_INTEGER): Schema => ({ type: "integer", minimum, maximum });
export const number = (minimum: number, maximum: number): Schema => ({ type: "number", minimum, maximum });
export const boolean: Schema = { type: "boolean" };
export const nullable = (value: Schema): Schema => ({ anyOf: [value, { type: "null" }] });
export const choice = (...values: string[]): Schema => ({ type: "string", enum: values });
export const array = (items: Schema, minItems: number, maxItems: number): Schema => ({ type: "array", items, minItems, maxItems });

export function validate(schema: Schema, value: unknown, path = "arguments"): string | null {
  if (Object.hasOwn(schema, "const") && schema.const !== value) return `${path} 必须为 ${JSON.stringify(schema.const)}`;
  if (schema.not && !validate(schema.not, value, path)) return `${path} 包含不兼容的参数`;
  for (const branch of schema.allOf ?? []) {
    const error = validate(branch, value, path);
    if (error) return error;
  }
  if (schema.anyOf && !schema.anyOf.some((branch) => !validate(branch, value, path))) return `${path} 类型或取值无效`;
  if (schema.oneOf && schema.oneOf.filter((branch) => !validate(branch, value, path)).length !== 1) return `${path} 必须且只能匹配一种参数组合`;
  switch (schema.type) {
    case "object": {
      if (!isRecord(value)) return `${path} 必须为对象`;
      if (Object.keys(value).length < (schema.minProperties ?? 0)) return `${path} 不能为空`;
      for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) return `${path}.${key} 必填`;
      for (const [key, item] of Object.entries(value)) {
        const child = schema.properties && Object.hasOwn(schema.properties, key) ? schema.properties[key] : undefined;
        if (!child && schema.additionalProperties === false) return `${path}.${key} 不是受支持的参数`;
        const error = child && validate(child, item, `${path}.${key}`);
        if (error) return error;
      }
      return null;
    }
    case "array": {
      if (!Array.isArray(value) || value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? Infinity)) return `${path} 数组长度无效`;
      for (const [index, item] of value.entries()) {
        const error = schema.items && validate(schema.items, item, `${path}[${index}]`);
        if (error) return error;
      }
      return null;
    }
    case "integer":
    case "number":
      return typeof value === "number" && Number.isFinite(value) && (schema.type === "number" || Number.isSafeInteger(value)) &&
        value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity) ? null : `${path} 数值无效`;
    case "string":
      return typeof value === "string" && value.length <= (schema.maxLength ?? Infinity) && (!schema.enum || schema.enum.includes(value)) &&
        (!schema.pattern || new RegExp(schema.pattern).test(value)) ? null : `${path} 文本或取值无效`;
    case "boolean": return typeof value === "boolean" ? null : `${path} 必须为布尔值`;
    case "null": return value === null ? null : `${path} 必须为 null`;
    default: return null;
  }
}
