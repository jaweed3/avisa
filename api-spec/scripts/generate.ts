import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { aiServiceSpec } from "./specs/ai-service";
import { backendSpec } from "./specs/backend";
import type { EndpointSpec, ServiceSpec } from "./types";

const API_SPEC_ROOT = join(import.meta.dir, "..");

function toOpenApi(service: ServiceSpec): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const ep of service.endpoints) {
    if (ep.skipOpenApi) continue;
    const method = ep.method.toLowerCase();
    const responses: Record<string, Record<string, unknown>> = {};

    // Kelompokkan examples berdasarkan HTTP status code untuk OpenAPI 3.1.0.
    const byStatus = new Map<number, EndpointSpec["examples"]>();
    for (const ex of ep.examples) {
      const list = byStatus.get(ex.status) ?? [];
      list.push(ex);
      byStatus.set(ex.status, list);
    }

    for (const [status, list] of byStatus) {
      const examplesObj: Record<string, unknown> = {};
      for (const ex of list) {
        const key = ex.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_|_$/g, "");
        examplesObj[key] = {
          summary: ex.name,
          description: ex.description,
          value: ex.body,
        };
      }
      responses[String(status)] = {
        description: list[0]?.description ?? String(status),
        content: {
          "application/json": {
            examples: examplesObj,
          },
        },
      };
    }

    const parameters: Array<Record<string, unknown>> = [];
    for (const match of ep.path.matchAll(/\{([^}]+)\}/g)) {
      parameters.push({
        name: match[1],
        in: "path",
        required: true,
        schema: { type: "string" },
      });
    }
    for (const qp of ep.query ?? []) {
      parameters.push({
        name: qp.name,
        in: "query",
        required: Boolean(qp.required),
        description: qp.description,
        schema: { type: "string" },
      });
    }

    const operation: Record<string, unknown> = {
      operationId: `${ep.method.toLowerCase()}_${ep.path.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "")}`,
      summary: `${ep.name} [${ep.contractStatus}]`,
      description: `${ep.description}\n\n- **Status Kontrak:** \`${ep.contractStatus}\`\n- **Autentikasi / Akses:** ${ep.auth}\n- **Referensi Proposal:** ${ep.proposalRef}`,
      tags: ep.tags,
      responses,
    };
    if (parameters.length > 0) operation.parameters = parameters;

    if (ep.contentType === "multipart/form-data" && ep.multipartFields) {
      const properties: Record<string, unknown> = {};
      for (const f of ep.multipartFields) {
        properties[f.name] = { type: "string", format: "binary", description: f.description };
      }
      operation.requestBody = {
        required: true,
        content: {
          "multipart/form-data": {
            schema: {
              type: "object",
              required: ep.multipartFields.map((f) => f.name),
              properties,
            },
          },
        },
      };
    } else if (ep.requestBody !== undefined) {
      operation.requestBody = {
        required: true,
        content: {
          "application/json": {
            example: ep.requestBody,
          },
        },
      };
    }

    const existingPath = paths[ep.path] ?? {};
    existingPath[method] = operation;
    paths[ep.path] = existingPath;
  }

  return {
    openapi: "3.1.0",
    info: {
      title: service.title,
      version: service.version,
      description: service.description,
    },
    servers: [{ url: service.serverUrl, description: service.serverDescription }],
    components: {
      securitySchemes: service.securitySchemes,
    },
    paths,
  };
}

function buildDocs(ep: EndpointSpec): string {
  const rows = ep.examples
    .map((ex) => `| \`${ex.status}\` | ${ex.code ? `\`${ex.code}\`` : "—"} | ${ex.description} |`)
    .join("\n");

  return [
    `## ${ep.name}`,
    "",
    `- **Endpoint:** \`${ep.method} ${ep.path}\``,
    `- **Status Kontrak:** \`${ep.contractStatus}\``,
    `- **Autentikasi / Akses:** ${ep.auth}`,
    `- **Referensi Proposal:** ${ep.proposalRef}`,
    "",
    ep.description,
    "",
    "### Daftar Kode Response",
    "| HTTP | Kode (`code`) | Keterangan |",
    "|---|---|---|",
    rows,
  ].join("\n");
}

function yamlScalar(value: string | number | boolean): string {
  if (typeof value !== "string") return String(value);
  if (
    value === "" ||
    /[:#{}[\],&*?|>!%@`"'\\]|^\s|\s$/.test(value) ||
    /^(true|false|null|yes|no|on|off|\d+(\.\d+)?)$/i.test(value)
  ) {
    return JSON.stringify(value);
  }
  return value;
}

function toYaml(value: unknown, indent = 0): string {
  const pad = " ".repeat(indent);
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean" || typeof value === "number") return String(value);
  if (typeof value === "string") {
    if (value.includes("\n")) {
      return `|-\n${value
        .split("\n")
        .map((line) => `${pad}  ${line}`)
        .join("\n")}`;
    }
    return yamlScalar(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    return value
      .map((item) => {
        if (item && typeof item === "object" && !Array.isArray(item)) {
          const entries = Object.entries(item);
          if (entries.length === 0) return `${pad}- {}`;
          return entries
            .map(([k, v], idx) => {
              const prefix = idx === 0 ? `${pad}- ` : `${pad}  `;
              if (v && typeof v === "object" && !(Array.isArray(v) && v.length === 0)) {
                return `${prefix}${k}:\n${toYaml(v, indent + 4)}`;
              }
              return `${prefix}${k}: ${toYaml(v, indent + 2)}`;
            })
            .join("\n");
        }
        return `${pad}- ${toYaml(item, indent + 2)}`;
      })
      .join("\n");
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return "{}";
  return entries
    .map(([k, v]) => {
      if (v && typeof v === "object" && !(Array.isArray(v) && v.length === 0)) {
        return `${pad}${k}:\n${toYaml(v, indent + 2)}`;
      }
      return `${pad}${k}: ${toYaml(v, indent)}`;
    })
    .join("\n");
}

function buildBrunoRequest(ep: EndpointSpec): Record<string, unknown> {
  const pathTpl = ep.brunoPath ?? ep.path.replace(/\{([^}]+)\}/g, "{{$1}}");
  const url = `{{baseUrl}}${pathTpl}`;
  const headers: Array<{ name: string; value: string }> = [...(ep.headers ?? [])];
  if (ep.contentType === "application/json" || (!ep.contentType && ep.requestBody !== undefined)) {
    if (!headers.some((h) => h.name.toLowerCase() === "content-type")) {
      headers.push({ name: "Content-Type", value: "application/json" });
    }
  }

  const http: Record<string, unknown> = {
    method: ep.method,
    url,
    ...(headers.length > 0 ? { headers } : {}),
  };

  if (ep.query && ep.query.length > 0) {
    http.params = ep.query.map((q) => ({
      name: q.name,
      value: q.value,
      type: "query",
      ...(q.disabled ? { disabled: true } : {}),
    }));
  }

  if (ep.contentType === "multipart/form-data" && ep.multipartFields) {
    http.body = {
      type: "multipart-form",
      data: ep.multipartFields.map((f) => ({
        name: f.name,
        type: "file",
        value: [],
        description: f.description,
      })),
    };
  } else if (ep.requestBody !== undefined) {
    http.body = {
      type: "json",
      data: JSON.stringify(ep.requestBody, null, 2),
    };
  }

  const examples = ep.examples.map((ex) => {
    const exampleBody = ex.requestBody !== undefined ? ex.requestBody : ep.requestBody;
    const reqObj: Record<string, unknown> = {
      url,
      method: ep.method,
      ...(exampleBody !== undefined
        ? {
            headers: [{ name: "Content-Type", value: "application/json" }],
            body: { type: "json", data: JSON.stringify(exampleBody, null, 2) },
          }
        : {}),
    };
    return {
      name: ex.name,
      description: ex.description,
      request: reqObj,
      response: {
        status: ex.status,
        statusText: ex.statusText,
        headers: [{ name: "Content-Type", value: "application/json" }],
        body: {
          type: "json",
          data: JSON.stringify(ex.body, null, 2),
        },
      },
    };
  });

  return {
    info: {
      name: ep.name,
      type: "http",
      seq: ep.seq,
      tags: ep.tags,
    },
    http,
    settings: {
      encodeUrl: true,
      timeout: 0,
      followRedirects: true,
      maxRedirects: 5,
    },
    examples,
    runtime: {
      assertions: ep.assertions,
    },
    docs: buildDocs(ep),
  };
}

function generateService(service: ServiceSpec): void {
  const dir = join(API_SPEC_ROOT, service.id);
  const brunoDir = join(dir, "bruno");
  rmSync(brunoDir, { recursive: true, force: true });
  mkdirSync(join(brunoDir, "environments"), { recursive: true });

  // OpenAPI 3.1.0 single file
  const openApiYaml = Bun.YAML.stringify(toOpenApi(service), null, 2);
  writeFileSync(join(dir, "openapi.yaml"), `${openApiYaml}\n`);

  // Bruno root opencollection.yml
  const openCollection = {
    opencollection: "1.0.0",
    info: { name: service.collectionName },
    extensions: {
      bruno: {
        defaultEnvironment: "local",
        ignore: ["node_modules", ".git"],
      },
    },
  };
  writeFileSync(join(brunoDir, "opencollection.yml"), `${toYaml(openCollection)}\n`);

  // Environment local.yml
  const envDoc = {
    name: "local",
    variables: service.environmentVariables.map((v) => ({
      name: v.name,
      value: v.value,
      enabled: true,
      ...(v.description ? { description: v.description } : {}),
    })),
  };
  writeFileSync(join(brunoDir, "environments", "local.yml"), `${toYaml(envDoc)}\n`);

  // Folder & request YAML files
  const seenFolders = new Set<string>();
  for (const ep of service.endpoints) {
    const folderDir = join(brunoDir, ep.folder);
    mkdirSync(folderDir, { recursive: true });
    if (!seenFolders.has(ep.folder)) {
      seenFolders.add(ep.folder);
      const folderMeta = {
        info: {
          name: ep.folderTitle,
          type: "folder",
          seq: ep.folderSeq,
        },
      };
      writeFileSync(join(folderDir, "folder.yml"), `${toYaml(folderMeta)}\n`);
    }
    const reqDoc = buildBrunoRequest(ep);
    writeFileSync(join(folderDir, ep.file), `${toYaml(reqDoc)}\n`);
  }

  console.log(
    `Generated ${service.id}: ${service.endpoints.length} endpoints -> openapi.yaml + bruno/`,
  );
}

const targets = new Set(process.argv.slice(2));
const all: ServiceSpec[] = [backendSpec, aiServiceSpec];
for (const spec of all) {
  if (targets.size === 0 || targets.has(spec.id)) {
    generateService(spec);
  }
}
