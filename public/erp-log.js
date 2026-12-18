// The Remote Rails client uses get for lists and find for a single document.
// Escape interpolation as well as quotes when copying values into Ruby strings.
function ruby(value) {
  if (Array.isArray(value)) return `[${value.map(ruby).join(", ")}]`;
  return JSON.stringify(value).replaceAll("#", "\\#");
}

function formatInput({ doctype, input, method, url }) {
  const http = `${method} ${url}`;
  if (!doctype || !input) return { label: "HTTP", text: http };
  if (input.name)
    return {
      label: "Rails",
      text: `ErpApi.find(${ruby(doctype)}, ${ruby(input.name)})`,
    };
  // Remote does not accept or_filters. Never translate OR into an AND.
  if (!input.filters || input.or_filters)
    return {
      label: "HTTP",
      text: `${http.split("?")[0]}\n${JSON.stringify(input, null, 2)}`,
    };
  const args = [
    ruby(doctype),
    `filters: ${ruby(input.filters)}`,
    `fields: ${ruby(input.fields)}`,
    `limit: ${input.limit_page_length}`,
  ];
  if (input.parent) args.push(`parent: ${ruby(input.parent)}`);
  return { label: "Rails", text: `ErpApi.get(\n  ${args.join(",\n  ")}\n)` };
}

function formatStep(request, index) {
  const { input, body, status, duration_ms, error, doctype } = request;
  const operation = input?.name ? "find" : input?.filters ? "get" : "GET";
  const title = `${String(index + 1).padStart(2, "0")}  ${doctype || request.title || "ERP"} · ${operation}`;
  const criteria = input?.filters ?? input?.or_filters;
  const filter = input?.name
    ? `name = ${input.name}`
    : criteria
        ?.map(([field, op, value]) => `${field} ${op} ${value}`)
        .join(input.or_filters ? " OR " : " AND ") || request.search;
  const code = status == null ? "Sin respuesta" : `HTTP ${status}`;
  const count = Array.isArray(body) ? body.length : body ? 1 : 0;
  const assigned =
    Array.isArray(body) && body.length === 1 ? body[0]?.assigned : undefined;
  const state = [0, "0", false].includes(assigned)
    ? "LIBERADO"
    : [1, "1", true].includes(assigned)
      ? "OCUPADO"
      : null;
  const meta = [
    Number.isFinite(duration_ms) && `${duration_ms} ms`,
    body !== undefined && `${count} ${count === 1 ? "registro" : "registros"}`,
    state && `assigned=${assigned} · ${state}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const entry = formatInput(request);
  const output = JSON.stringify(
    body ?? { error: error || "unavailable" },
    null,
    2,
  );
  const http = `${request.method} ${request.url}`;
  const text = [
    [title, code, meta].filter(Boolean).join(" · "),
    `INPUT · ${entry.label}\n${entry.text}`,
    `OUTPUT · JSON filtrado\n${output}`,
  ].join("\n");
  const failed =
    status == null || status < 200 || status >= 300 || Boolean(error);
  return {
    title,
    filter,
    code,
    meta,
    entry,
    http,
    url: request.url,
    output,
    text,
    failed,
  };
}

export function renderApiRequests(requests, payload, status, element) {
  if (!Array.isArray(requests)) return null;
  const steps = requests
    .filter(
      (request) => request?.method === "GET" && typeof request.url === "string",
    )
    .map(formatStep);
  if (!steps.length) return null;

  const panel = element("aside", "api-log");
  panel.setAttribute("aria-label", "Registros API ERP");
  const original = `POST /api/v1/lookups · HTTP ${status}\n${JSON.stringify(payload)}`;
  const heading = element("header", "log-toolbar");
  heading.append(
    element("h2", "", `ERP API · ${steps.length}`),
    copyButton("Copiar todo", () =>
      [original, ...steps.map((step) => step.text)].join("\n\n"),
    ),
  );
  panel.append(heading, element("pre", "log-origin", original));

  function copyButton(label, read) {
    const button = element("button", "log-copy", label);
    button.type = "button";
    button.addEventListener("click", async () => {
      const text = read();
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = "Copiado";
        window.setTimeout(() => {
          button.textContent = label;
        }, 1600);
      } catch {
        panel.querySelector("textarea")?.remove();
        const manual = element("textarea", "log-manual");
        manual.readOnly = true;
        manual.setAttribute("aria-label", "Selecciona y copia el texto");
        manual.value = text;
        button.parentElement.after(manual);
        manual.focus();
        manual.select();
        manual.addEventListener("blur", () => manual.remove(), { once: true });
      }
    });
    return button;
  }

  for (const [index, step] of steps.entries()) {
    const details = element("details", "api-log-entry");
    details.open = index === 0;
    const summary = element("summary");
    summary.append(
      element("strong", "log-title", step.title),
      element(
        "span",
        step.failed ? "log-status failed" : "log-status",
        step.code,
      ),
      element("code", "log-filter", step.filter),
    );
    if (step.meta) summary.append(element("span", "log-meta", step.meta));
    details.append(summary);
    const inputBar = element("div", "log-toolbar");
    inputBar.append(
      element("h3", "", `Input · ${step.entry.label}`),
      copyButton("Copiar input", () => step.entry.text),
    );
    const outputBar = element("div", "log-toolbar");
    outputBar.append(
      element("h3", "", "Output · JSON filtrado"),
      copyButton("Copiar JSON", () => step.output),
    );
    details.append(
      inputBar,
      element("pre", "log-input", step.entry.text),
      outputBar,
      element("pre", "log-output", step.output),
    );
    const actions = element("div", "log-actions");
    if (step.entry.text !== step.http) {
      const raw = element("details", "log-http");
      const bar = element("div", "log-toolbar");
      bar.append(
        element("strong", "", "GET"),
        copyButton("Copiar URL", () => step.url),
      );
      raw.append(
        element("summary", "", "URL HTTP"),
        bar,
        element("pre", "", step.url),
      );
      actions.append(raw);
    }
    actions.append(copyButton("Copiar paso", () => step.text));
    details.append(actions);
    panel.append(details);
  }
  return panel;
}
