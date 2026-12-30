/** Parameter JSON-schema satu tool: properti dan field wajibnya. */
export const obj = (properties: Record<string, unknown>, required: string[]) => ({
  type: "object",
  properties,
  required,
});
