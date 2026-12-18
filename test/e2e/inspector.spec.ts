import { expect, test } from "@playwright/test";

const assignedResult = {
  status: "assigned",
  consulted_at: "2026-10-25T12:00:00.000Z",
  from_cache: false,
  resource: {
    type: "gps",
    imei: "000000000000002",
    sim: "SIM-SYN-002",
    gsm: "0000000000",
    status: "Enabled",
    assigned: 1,
    vehicle: {
      name: "VEH-SYN-001",
      plate: '<img src=x onerror="window.__xss=true">',
      brand: "Marca sintética",
      model: "Modelo de prueba",
    },
    customer: { display_name: "Cliente sintético" },
    contracts: [],
  },
  conflicts: [
    {
      type: "vehicle_assignment",
      vehicle_code: "VEH-SYN-001",
      vehicle: { plate: '<img src=x onerror="window.__xss=true">' },
      audit: { modified_by: "fixture-editor" },
    },
  ],
  warnings: [],
  request_id: "synthetic-request-id",
};

test("mobile lookup renders accessible status and inert ERP strings", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const browserPayloads: string[] = [];
  page.on("response", async (response) => {
    try {
      browserPayloads.push(await response.text());
    } catch {
      // Responses that cannot be read are irrelevant to this asset inspection.
    }
  });
  await page.route("**/api/v1/lookups", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().url()).not.toContain("000000000000002");
    expect(route.request().postDataJSON()).toEqual({
      type: "gps",
      value: "000000000000002",
    });
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
      body: JSON.stringify(assignedResult),
    });
  });

  await page.goto("/");
  await page.getByLabel("Buscar por").selectOption("gps");
  await page.getByLabel("IMEI o código GPS").fill("000000000000002");
  const responsePromise = page.waitForResponse("**/api/v1/lookups");
  await page.getByRole("button", { name: "Consultar" }).click();
  const response = await responsePromise;

  await expect(page.getByText("Asignado / bloqueado")).toBeVisible();
  await expect(page.locator("#results")).toHaveAttribute("aria-live", "polite");
  await expect(
    page.getByText('<img src=x onerror="window.__xss=true">').first(),
  ).toBeVisible();
  await page.getByText("Ver detalle del conflicto").click();
  await expect(page.getByText("Última edición por")).toBeVisible();
  await expect(page.locator("#results img")).toHaveCount(0);
  await expect(response.headers()["cache-control"]).toBe("no-store");

  const browserState = await page.evaluate(() => ({
    title: document.title,
    url: location.href,
    storage: Object.keys(localStorage),
    width: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
    xss: (window as Window & { __xss?: boolean }).__xss ?? false,
  }));
  expect(browserState.title).toBe("ERP Quick Inspector");
  expect(browserState.url).not.toContain("000000000000002");
  expect(browserState.storage).toEqual([]);
  expect(browserState.width).toBeLessThanOrEqual(browserState.viewport);
  expect(browserState.xss).toBe(false);
  expect(browserPayloads.join("\n")).not.toContain("test-only-fake-key");
  expect(browserPayloads.join("\n")).not.toContain("ERP_API_KEY");

  const contrast = await page.evaluate(() => {
    const channel = (value: number) => {
      const normalized = value / 255;
      return normalized <= 0.04045
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (color: string) => {
      const values = color
        .match(/[\d.]+/g)
        ?.slice(0, 3)
        .map(Number) ?? [0, 0, 0];
      return (
        0.2126 * channel(values[0]) +
        0.7152 * channel(values[1]) +
        0.0722 * channel(values[2])
      );
    };
    const ratio = (foreground: string, background: string) => {
      const pair = [luminance(foreground), luminance(background)].sort(
        (a, b) => b - a,
      );
      return (pair[0] + 0.05) / (pair[1] + 0.05);
    };
    const bodyStyle = getComputedStyle(document.body);
    const button = document.querySelector("button");
    const status = document.querySelector(".status");
    if (!button || !status) return { body: 0, button: 0, status: 0 };
    const buttonStyle = getComputedStyle(button);
    const statusStyle = getComputedStyle(status);
    return {
      body: ratio(bodyStyle.color, bodyStyle.backgroundColor),
      button: ratio(buttonStyle.color, buttonStyle.backgroundColor),
      status: ratio(statusStyle.color, statusStyle.backgroundColor),
    };
  });
  expect(contrast.body).toBeGreaterThanOrEqual(4.5);
  expect(contrast.button).toBeGreaterThanOrEqual(4.5);
  expect(contrast.status).toBeGreaterThanOrEqual(4.5);
});

test("shows ERP request JSON beside the lookup result", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route("**/api/v1/lookups", async (route) => {
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
      body: JSON.stringify({
        status: "found",
        resource: {
          type: "vehicle",
          name: "VEH-SYN-001",
          plate: "TEST-001",
          vehicle_character_count: 8,
          installed_gps: [
            {
              code: "GPS-SYN-001",
              imei: "000000000000001",
              imei_digit_count: 15,
              imei_format_valid: true,
            },
          ],
        },
        conflicts: [],
        warnings: [],
        erp_requests: [
          {
            method: "GET",
            url: "https://erp.example.test/api/resource/Vehiculo%20V2?limit_page_length=1",
            doctype: "Vehiculo V2",
            input: {
              filters: [["plate", "=", "TEST-001"]],
              fields: ["name", "plate", "customer_name"],
              limit_page_length: 1,
            },
            duration_ms: 18,
            status: 200,
            title: "Vehículo",
            search: "Búsqueda por placa = TEST-001",
            found:
              "Cliente: CLI-SYN-001 · Vehículo: TEST-001 · Código: VEH-SYN-001 · Placa: TEST-001",
            body: [
              {
                name: "VEH-SYN-001",
                plate: "TEST-001",
                customer_name: "Cliente de prueba",
              },
            ],
          },
        ],
      }),
    });
  });

  await page.goto("/");
  await page.getByLabel("Buscar por").selectOption("plate");
  await page.getByLabel("Placa del vehículo").fill("TEST-001");
  await page.getByRole("button", { name: "Consultar" }).click();

  const resultCard = page.locator("#results .result-card");
  const apiLog = page.getByLabel("Registros API ERP");
  await expect(resultCard).toBeVisible();
  await expect(apiLog).toBeVisible();
  await expect(apiLog.locator(".log-title")).toContainText(
    "01 Vehiculo V2 · get",
  );
  await expect(apiLog.locator(".log-filter")).toHaveText("plate = TEST-001");
  await expect(apiLog.locator(".log-input")).toContainText(
    'ErpApi.get( "Vehiculo V2", filters: [["plate", "=", "TEST-001"]]',
  );
  await expect(apiLog.locator(".log-meta")).toHaveText("18 ms · 1 registro");
  await page.getByText("Validación de GPS").click();
  await expect(
    page
      .getByText("Cantidad de caracteres del dispositivo")
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText("15", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await apiLog.getByText("URL HTTP").click();
  await expect(apiLog.locator(".log-http pre")).toContainText(
    "https://erp.example.test/api/resource/Vehiculo%20V2",
  );
  await expect(apiLog.locator(".log-status")).toHaveText("HTTP 200");
  await expect(apiLog.locator(".log-output")).toContainText(
    '"customer_name": "Cliente de prueba"',
  );

  const [cardBounds, logBounds] = await Promise.all([
    resultCard.boundingBox(),
    apiLog.boundingBox(),
  ]);
  if (!cardBounds || !logBounds)
    throw new Error("The result and API log should have visible bounds.");
  expect(logBounds.x).toBeGreaterThan(cardBounds.x + cardBounds.width);
});

test("searches GPS by ERP code", async ({ page }) => {
  await page.route("**/api/v1/lookups", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      type: "gps",
      value: "Gps2-00093819",
    });
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
      body: JSON.stringify({
        ...assignedResult,
        resource: {
          ...assignedResult.resource,
          name: "GPS2-00093819",
          imei: "866557086578491",
          imei_digit_count: 15,
          vehicle: {
            ...assignedResult.resource.vehicle,
            plate: "LALMD4391V3309511",
          },
        },
      }),
    });
  });

  await page.goto("/");
  await page.getByLabel("Buscar por").selectOption("gps");
  await expect(page.getByLabel("IMEI o código GPS")).toBeVisible();
  await page.getByLabel("IMEI o código GPS").fill("Gps2-00093819");
  await page.getByRole("button", { name: "Consultar" }).click();

  await expect(page.getByText("866557086578491").first()).toBeVisible();
  await expect(page.locator(".card-head")).toContainText("15 dígitos");
  await expect(page.getByText("VEH-SYN-001").first()).toBeVisible();
  await expect(page.getByText("LALMD4391V3309511").first()).toBeVisible();
});

test("customer results show sorted contact and fleet cards with their identifiers on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route("**/api/v1/lookups", async (route) => {
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
      body: JSON.stringify({
        status: "found",
        consulted_at: "2026-10-25T12:00:00.000Z",
        from_cache: false,
        resource: {
          type: "customer",
          name: "CLI-SYN-001",
          document_type: "DNI",
          document: "00000000",
          business_name: "Empresa de prueba",
          display_name: "Cliente sintético",
          username: "cliente@example.invalid",
          contacts: [
            {
              name: "CONTACT-SYN-002",
              first_name: "Zoe Contacto",
              primary: false,
              phones: [],
              emails: [],
            },
            {
              name: "CONTACT-SYN-001",
              first_name: "Ana Contacto",
              primary: true,
              phones: [{ value: "000000000" }],
              emails: [{ value: "ana@example.invalid" }],
            },
          ],
          vehicles: [
            {
              name: "VEH-SYN-002",
              plate: "ZZZ-002",
              vehicle_character_count: 7,
              brand: "Marca B",
              model: "Modelo B",
              customer_code: "CLI-SYN-001",
              origin_code: "CONTRACT-SYN-002",
              installed_gps: [
                {
                  code: "GPS-SYN-002",
                  imei: "000000000000002",
                  stored_imei: " 000000000000002",
                  normalized_imei: "000000000000002",
                  imei_digit_count: 15,
                  imei_format_valid: true,
                  imei_issues: "Espacios al inicio o al final",
                  imei_check: "Coincide con ERP (ignorando espacios)",
                  imei_recommendation:
                    "En ERPNext, corrige la fila de tb_gps quitando los espacios del IMEI.",
                },
              ],
              contracts: [],
              annexes: [],
            },
            {
              name: "VEH-SYN-001",
              plate: "AAA-001",
              vehicle_character_count: 7,
              brand: "Marca A",
              model: "Modelo A",
              customer_code: "CLI-SYN-001",
              origin_code: "CONTRACT-SYN-001",
              installed_gps: [{ code: "GPS-SYN-001", imei: "000000000000001" }],
              contracts: [],
              annexes: [],
            },
          ],
        },
        conflicts: [],
        warnings: [],
      }),
    });
  });

  await page.goto("/");
  await page.getByLabel("Buscar por").selectOption("client");
  await page.locator("#lookup-value").fill("cliente@example.invalid");
  await page.getByRole("button", { name: "Consultar" }).click();

  await expect(
    page.getByRole("heading", { name: "Cliente sintético" }),
  ).toBeVisible();
  await expect(page.getByText("cliente@example.invalid").first()).toBeVisible();
  await expect(page.locator(".overview")).toContainText("Ana Contacto");
  await expect(page.locator(".overview")).toContainText("000000000");
  await page.getByText("Contactos", { exact: true }).click();
  await page.getByText("Flota", { exact: true }).click();
  await page.getByRole("button", { name: "Detalle de ZZZ-002" }).click();
  await expect(page.getByText("IMEI guardado en el vehículo")).toBeVisible();
  await expect(
    page
      .getByText("Cantidad de caracteres del vehículo")
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText("7", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page
      .getByText("Cantidad de caracteres del dispositivo")
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText("15", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByText("Espacios al inicio o al final")).toBeVisible();
  await expect(
    page.getByText("Coincide con ERP (ignorando espacios)"),
  ).toBeVisible();
  await expect(
    page.getByText(
      "En ERPNext, corrige la fila de tb_gps quitando los espacios del IMEI.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Contactos" })).toBeVisible();
  const contactTitles = await page
    .locator(".result-section")
    .filter({ has: page.getByRole("heading", { name: "Contactos" }) })
    .locator(".entity-title")
    .allTextContents();
  expect(contactTitles).toEqual(["Ana Contacto", "Zoe Contacto"]);

  const vehicleTitles = await page
    .locator(".fleet td:first-child .cell-value")
    .allTextContents();
  expect(vehicleTitles).toEqual(["AAA-001", "ZZZ-002"]);
  await expect(page.getByText("000000000000001").first()).toBeVisible();
  await expect(page.getByText("000000000000002").first()).toBeVisible();
  await expect(page.getByText("CONTRACT-SYN-001")).toBeVisible();
  await expect(page.getByText("No registrado").first()).toBeVisible();

  const dimensions = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
});

test("authorization failures show a safe message", async ({ page }) => {
  await page.route("**/api/v1/lookups", async (route) => {
    await route.fulfill({
      status: 401,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
      body: JSON.stringify({
        error: { code: "unauthorized", message: "Autenticación requerida." },
        request_id: "synthetic-request-id",
      }),
    });
  });
  await page.goto("/");
  await page.getByLabel("Buscar por").selectOption("plate");
  await page.getByLabel("Placa del vehículo").fill("TEST-001");
  await page.getByRole("button", { name: "Consultar" }).click();

  await expect(
    page.getByText(
      "Tu sesión no está autorizada. Vuelve a ingresar desde Cloudflare Access.",
    ),
  ).toBeVisible();
  await expect(page.locator("#results")).not.toContainText("ERP response");
});

test("shows a textual ready state and keeps lookup identifiers out of browser storage", async ({
  page,
}) => {
  await page.route("**/api/v1/lookups", async (route) => {
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
      body: JSON.stringify({
        status: "available",
        consulted_at: "2026-10-25T12:00:00.000Z",
        from_cache: false,
        resource: {
          type: "gps",
          imei: "000000000000001",
          sim: "SIM-SYN-001",
          assigned: false,
          imei_digit_count: 15,
          imei_format_valid: true,
          imei_check: "Formato de IMEI válido",
          imei_recommendation:
            "IMEI válido (15 dígitos). El GPS está libre y no requiere corrección.",
        },
        conflicts: [],
        warnings: [],
      }),
    });
  });
  await page.goto("/");
  await page.getByLabel("IMEI o código GPS").fill("000000000000001");
  await page.getByRole("button", { name: "Consultar" }).click();

  await expect(page.getByText("Libre / listo")).toBeVisible();
  await page.getByText("Información técnica del GPS").click();
  await expect(
    page
      .getByText("Cantidad de caracteres del dispositivo")
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText("15", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "IMEI válido (15 dígitos). El GPS está libre y no requiere corrección.",
    ),
  ).toBeVisible();
  await expect(page.locator("#results .status-ready")).toBeVisible();
  const state = await page.evaluate(() => ({
    title: document.title,
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
  }));
  expect(state).toEqual({
    title: "ERP Quick Inspector",
    local: [],
    session: [],
  });
});

test("does not present a historical vehicle reference as an active GPS assignment", async ({
  page,
}) => {
  await page.route("**/api/v1/lookups", async (route) => {
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
      body: JSON.stringify({
        status: "available",
        consulted_at: "2026-10-25T12:00:00.000Z",
        from_cache: false,
        resource: {
          type: "gps",
          name: "GPS-SYN-001",
          imei: "000000000000001",
          assigned: false,
          vehicle: null,
          previous_vehicle: {
            name: "VEH-SYN-001",
            plate: "TEST-001",
            brand: "Marca de prueba",
            model: "Modelo anterior",
            installed_gps: [],
            contracts: [],
            annexes: [],
          },
          previous_vehicle_code: "VEH-SYN-001",
          previous_assignment: {
            changed_at: "2026-11-23 10:21:29.801776",
            changed_by: "tecnico@example.test",
            vehicle_code: "VEH-SYN-001",
          },
          customer: null,
          contracts: [],
          annexes: [],
        },
        conflicts: [],
        warnings: [],
      }),
    });
  });

  await page.goto("/");
  await page.getByLabel("IMEI o código GPS").fill("000000000000001");
  await page.getByRole("button", { name: "Consultar" }).click();

  await expect(page.getByText("Libre / listo")).toBeVisible();
  await expect(page.getByText("TEST-001")).toBeHidden();
  await page.getByText("Historial y auditoría").click();
  await expect(
    page.getByText("Vehículo anterior (referencia histórica)"),
  ).toBeVisible();
  await expect(page.getByText("TEST-001")).toBeVisible();
  await expect(page.getByText("Última liberación")).toBeVisible();
  await expect(page.getByText("2026-11-23 10:21:29.801776")).toBeVisible();
  await expect(page.getByText("tecnico@example.test")).toBeVisible();
  await expect(page.locator(".card-head")).not.toContainText("TEST-001");
  await expect(page.getByText("CPN812")).toHaveCount(0);
});

test("shows an unconfirmed vehicle link as a warning, not a blocked assignment", async ({
  page,
}) => {
  await page.route("**/api/v1/lookups", async (route) => {
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
      body: JSON.stringify({
        status: "unknown",
        consulted_at: "2026-10-25T12:00:00.000Z",
        from_cache: false,
        resource: {
          type: "gps",
          imei: "000000000000009",
          vehicle: { name: "VEH-SYN-009" },
        },
        conflicts: [
          {
            type: "vehicle_assignment",
            active: false,
            vehicle_code: "VEH-SYN-009",
          },
        ],
        warnings: ["vehicle_assignment_state_unconfirmed"],
      }),
    });
  });

  await page.goto("/");
  await page.getByLabel("IMEI o código GPS").fill("000000000000009");
  await page.getByRole("button", { name: "Consultar" }).click();

  const status = page.locator("#results .status");
  await expect(status).toHaveText("Relación vinculada · estado por confirmar");
  await expect(status).toHaveClass(/status-warning/);
  await expect(status).not.toHaveClass(/status-blocked/);
  await expect(
    page.getByText(
      "El vínculo con el vehículo no confirma que este GPS esté instalado y activo.",
    ),
  ).toBeVisible();
});

test("shows loading, prevents duplicate submits, and lets the user retry", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/api/v1/lookups", async (route) => {
    requests += 1;
    await new Promise((resolve) => setTimeout(resolve, 150));
    await route.fulfill({
      status: 429,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
      body: JSON.stringify({
        error: { code: "rate_limited", message: "safe message" },
        request_id: "synthetic-request-id",
      }),
    });
  });
  await page.goto("/");
  await page.getByLabel("IMEI o código GPS").fill("000000000000001");
  const submit = page.getByRole("button", { name: "Consultar" });
  await submit.click();
  await expect(page.getByText("Consultando ERPNext…")).toBeVisible();
  await expect(submit).toBeDisabled();
  await expect(
    page.getByText(
      "Alcanzaste el límite temporal de consultas. Inténtalo más tarde.",
    ),
  ).toBeVisible();
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect.poll(() => requests).toBe(2);
  await expect(
    page.getByText(
      "Alcanzaste el límite temporal de consultas. Inténtalo más tarde.",
    ),
  ).toBeVisible();
});

test("search controls are reachable by keyboard with a visible focus", async ({
  page,
}) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "ERP Quick Inspector, inicio" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Buscar por")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("IMEI o código GPS")).toBeFocused();
  await page.keyboard.press("Tab");
  const submit = page.getByRole("button", { name: "Consultar" });
  await expect(submit).toBeFocused();
  expect(
    await submit.evaluate((node) => getComputedStyle(node).outlineStyle),
  ).not.toBe("none");
});

test("selects the exact client from multiple matches and clears the result", async ({
  page,
}) => {
  const matches = [
    {
      name: "CLI-00001",
      display_name: "Transportes Uno",
      document: "00000001",
    },
    {
      name: "CLI-00002",
      display_name: "Transportes Dos",
      document: "00000002",
    },
  ];
  const searches: unknown[] = [];
  await page.route("**/api/v1/lookups", (route) => {
    const payload = route.request().postDataJSON();
    searches.push(payload);
    return route.fulfill({
      json:
        searches.length === 1
          ? {
              status: "partial",
              resource: { type: "customer", matches },
              warnings: ["multiple_customer_matches"],
            }
          : {
              status: "found",
              resource: {
                type: "customer",
                ...matches[1],
                vehicles: [{ plate: "AAA-001", origin_code: "C-001" }],
              },
            },
    });
  });
  await page.goto("/");
  await page.getByLabel("Buscar por").selectOption("client");
  await page.locator("#lookup-value").fill("Transportes");
  await page.getByRole("button", { name: "Consultar" }).click();
  await expect(page.getByText("2 coincidencias")).toBeVisible();
  await expect(page.locator(".result-section")).toHaveCount(0);
  await expect(page.getByText("Transportes Uno")).toBeVisible();
  await page
    .getByRole("button", { name: "Ver cliente CLI-00002" })
    .press("Enter");
  await expect(
    page.getByRole("heading", { name: "Transportes Dos" }),
  ).toBeVisible();
  expect(searches).toEqual([
    { type: "client", value: "Transportes" },
    { type: "client", value: "CLI-00002" },
  ]);
  await expect(page.getByText("Encontrado", { exact: true })).toBeVisible();
  await page.getByText("Flota", { exact: true }).click();
  await expect(
    page.getByRole("cell", { name: "AAA-001", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Nueva búsqueda" }).click();
  await expect(page.locator("#lookup-value")).toHaveValue("");
  await expect(page.locator("#lookup-value")).toBeFocused();
  await expect(page.locator("#empty-state")).toBeVisible();
  await expect(page.locator("#results")).not.toContainText("CLI-00002");
});

test("keeps the GPS summary above the fold with accessible conflict details", async ({
  page,
}) => {
  await page.route("**/api/v1/lookups", (route) =>
    route.fulfill({
      json: {
        ...assignedResult,
        resource: {
          ...assignedResult.resource,
          name: "GPS2-00002",
          vehicle: { name: "VEH-002", plate: "ABC-123" },
          contracts: [{ name: "CON-01" }],
        },
        conflicts: [
          { type: "vehicle_assignment", active: true, vehicle_code: "VEH-002" },
        ],
      },
    }),
  );
  await page.goto("/");
  await page.locator("#lookup-value").fill(assignedResult.resource.imei);
  await page.getByRole("button", { name: "Consultar" }).click();
  for (const [width, height] of [
    [375, 812],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const text of [
      "ABC-123",
      "Cliente sintético",
      "Ver detalle del conflicto",
    ])
      await expect(page.getByText(text).first()).toBeInViewport({ ratio: 1 });
  }
  await expect(
    page
      .locator(".result-card")
      .getByText(assignedResult.resource.imei)
      .filter({ visible: true }),
  ).toHaveCount(1);
  await page.getByText("Ver detalle del conflicto").press("Enter");
  await expect(page.getByText("Asignación confirmada")).toBeVisible();
});

test("distinguishes a missing record from a partial assignment", async ({
  page,
}) => {
  await page.route("**/api/v1/lookups", (route) =>
    route.fulfill({
      json:
        route.request().postDataJSON().value === "GPS-01"
          ? { status: "not_found", resource: null }
          : {
              ...assignedResult,
              status: "partial",
              conflicts: [{ active: true }],
              warnings: ["contract_lookup_failed"],
              truncated: { contracts: true },
            },
    }),
  );
  await page.goto("/");
  await page.locator("#lookup-value").fill("GPS-01");
  await page.getByRole("button", { name: "Consultar" }).click();
  await expect(
    page.getByText("No se encontró un registro con ese dato."),
  ).toBeVisible();
  await expect(page.locator(".status-ready")).toHaveCount(0);
  await page.locator("#lookup-value").fill("GPS-02");
  await page.getByRole("button", { name: "Consultar" }).click();
  await expect(page.locator(".status-warning")).toContainText(
    "Asignación detectada",
  );
  await expect(page.locator(".warning-list")).toContainText(
    "No se pudieron consultar los contratos",
  );
  await expect(page.locator(".warning-list")).toContainText(
    "solo los primeros contratos",
  );
});

test("shows ordered Rails inputs and copies only the chosen trace", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          Object.assign(window, { copied: text });
        },
      },
    });
  });
  const copied = () =>
    page.evaluate(() => (window as Window & { copied?: string }).copied);
  const imei = "000000000000001";
  const payload = { type: "gps", value: imei };
  const doc = {
    name: "GPS2-000001",
    imei,
    assigned: 0,
    vehicle_code: "VEH-001",
    modified: "2026-12-16 10:00:00",
    modified_by: "fixture@example.invalid",
  };
  const gpsInput = {
    filters: [["imei", "=", imei]],
    fields: Object.keys(doc),
    limit_page_length: 2,
  };
  const historyInput = {
    filters: [["docname", "=", doc.name]],
    fields: ["creation", "owner", "data"],
    limit_page_length: 20,
  };
  const base = "https://erp.example.test/api/resource/";
  const requests = [
    {
      method: "GET",
      url:
        base +
        "GPS%20V2?filters=" +
        encodeURIComponent(JSON.stringify(gpsInput.filters)),
      status: 200,
      duration_ms: 52,
      doctype: "GPS V2",
      input: gpsInput,
      body: [doc],
    },
    {
      method: "GET",
      url: `${base}Version`,
      status: 200,
      duration_ms: 27,
      doctype: "Version",
      input: historyInput,
      body: [],
    },
    {
      method: "GET",
      url: `${base}Vehiculo%20V2/VEH-001`,
      status: 200,
      duration_ms: 31,
      doctype: "Vehiculo V2",
      input: { name: "VEH-001" },
      body: { name: "VEH-001", plate: "ABC-123" },
    },
  ];
  await page.route("**/api/v1/lookups", (route) =>
    route.fulfill({
      json: {
        status: "available",
        consulted_at: "2026-12-16T16:10:00Z",
        resource: {
          type: "gps",
          name: doc.name,
          imei,
          imei_digit_count: 15,
          assigned: false,
          previous_vehicle_code: "VEH-001",
        },
        erp_requests: requests,
      },
    }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator("#lookup-value").fill(imei);
  await page.getByRole("button", { name: "Consultar" }).click();
  const log = page.getByLabel("Registros API ERP");
  await expect(log.locator(".log-origin")).toContainText(
    JSON.stringify(payload),
  );
  await expect(log.locator(".api-log-entry")).toHaveCount(3);
  await expect(log.locator(".log-meta").first()).toContainText(
    "assigned=0 · LIBERADO",
  );
  await expect(log.locator(".log-output").first()).toContainText(
    '"assigned": 0',
  );
  await page.screenshot({
    path: info.outputPath("erp-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await log.screenshot({ path: info.outputPath("erp-mobile.png") });
  await log.getByRole("button", { name: "Copiar JSON" }).click();
  expect(JSON.parse((await copied()) ?? "")).toEqual([doc]);
  await log.getByRole("button", { name: "Copiar input" }).click();
  expect(await copied()).toBe(
    'ErpApi.get(\n  "GPS V2",\n  filters: [["imei", "=", "000000000000001"]],\n  fields: ["name", "imei", "assigned", "vehicle_code", "modified", "modified_by"],\n  limit: 2\n)',
  );
  await log.getByRole("button", { name: "Copiar paso" }).click();
  expect(await copied()).toContain("OUTPUT · JSON filtrado");
  expect(await copied()).not.toContain("Version");
  await log.getByRole("button", { name: "Copiar todo" }).click();
  const all = await copied();
  expect(all).toContain('ErpApi.find("Vehiculo V2", "VEH-001")');
  expect(all).toContain('filters: [["docname", "=", "GPS2-000001"]]');
  expect(all).toContain("0 registros");
  expect(all).not.toMatch(/Authorization|token |ERP_API_KEY/);
  await log.getByText("03 Vehiculo V2 · find").click();
  await expect(log.locator(".log-input").last()).toHaveText(
    'ErpApi.find("Vehiculo V2", "VEH-001")',
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.getByRole("button", { name: "Nueva búsqueda" }).click();
  await expect(log).toHaveCount(0);
});

test("keeps OR filters, escapes Ruby interpolation and exposes safe network errors", async ({
  page,
}) => {
  await page.route("**/api/v1/lookups", (route) =>
    route.fulfill({
      status: 503,
      json: {
        error: { code: "erp_unavailable" },
        erp_requests: [
          {
            method: "GET",
            doctype: "Anexo Contrato",
            input: {
              or_filters: [
                ["vehicle_code", "=", "A"],
                ["vehicle_code", "=", "B"],
              ],
              fields: ["name"],
              parent: "ContratoV2",
              limit_page_length: 6,
            },
            url: "https://erp.example.test/api/resource/Anexo%20Contrato",
            status: 200,
            body: [],
          },
          {
            method: "GET",
            doctype: "Contact",
            input: { name: '#{raise "x"}' },
            url: "https://erp.example.test/api/resource/Contact/test",
            status: null,
            error: "unavailable",
          },
        ],
      },
    }),
  );
  await page.goto("/");
  await page.locator("#lookup-value").fill("GPS-001");
  await page.getByRole("button", { name: "Consultar" }).click();
  const log = page.getByLabel("Registros API ERP");
  await expect(log.locator(".log-input").first()).toContainText('"or_filters"');
  await expect(log.locator(".log-input").first()).not.toContainText(
    "ErpApi.get",
  );
  await log.getByText("Sin respuesta").click();
  await expect(log.locator(".log-input").last()).toHaveText(
    'ErpApi.find("Contact", "\\#{raise \\"x\\"}")',
  );
  await expect(log.locator(".log-output").last()).toContainText(
    '"error": "unavailable"',
  );
});
