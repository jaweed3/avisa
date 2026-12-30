export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
export type ContractStatus = "SYNC_REQUIRED" | "PLANNED" | "NATIVE_PROTOCOL";

export interface QueryParamSpec {
  name: string;
  value: string;
  description: string;
  required?: boolean;
  disabled?: boolean;
}

export interface ResponseExampleSpec {
  name: string;
  status: number;
  statusText: string;
  description: string;
  code?: string;
  requestBody?: unknown;
  body: unknown;
}

export interface EndpointSpec {
  folder: string;
  folderTitle: string;
  folderSeq: number;
  file: string;
  seq: number;
  name: string;
  method: HttpMethod;
  /** Path OpenAPI, mis. /api/allocations/{id}/approve */
  path: string;
  /** Path Bruno dengan variabel, mis. /api/allocations/{{allocationId}}/approve */
  brunoPath?: string;
  auth: string;
  contractStatus: ContractStatus;
  nativeProtocol?: boolean;
  /** True untuk preset Bruno tambahan pada endpoint yang sudah ada di OpenAPI. */
  skipOpenApi?: boolean;
  proposalRef: string;
  summary: string;
  description: string;
  tags: string[];
  query?: QueryParamSpec[];
  headers?: Array<{ name: string; value: string }>;
  contentType?: "application/json" | "multipart/form-data";
  requestBody?: unknown;
  multipartFields?: Array<{ name: string; description: string }>;
  examples: ResponseExampleSpec[];
  assertions: Array<{ expression: string; operator: string; value: string | number | boolean }>;
}

export interface ServiceSpec {
  id: "backend" | "ai-service";
  title: string;
  version: string;
  description: string;
  serverUrl: string;
  serverDescription: string;
  collectionName: string;
  securitySchemes: Record<string, unknown>;
  environmentVariables: Array<{ name: string; value: string; description?: string }>;
  endpoints: EndpointSpec[];
}

export const ok = (message: string, data: unknown) => ({
  success: true,
  message,
  data,
});

export const fail = (
  message: string,
  code: string,
  errors?: Array<{ field: string; message: string }>,
) => ({
  success: false,
  message,
  code,
  ...(errors ? { errors } : {}),
});
