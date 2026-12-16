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
  await expect(page.getByText("IMEI guardado en el vehículo")).toBeVisible();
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
    .locator(".result-section")
    .filter({ has: page.getByRole("heading", { name: "Flota" }) })
    .locator(
      ":scope > .entity-list > .entity-card > .entity-head > .entity-title",
    )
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
  await expect(page.getByText("Cantidad de dígitos")).toBeVisible();
  await expect(page.getByText("15", { exact: true })).toBeVisible();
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
  await expect(
    page.getByText("Vehículo anterior (referencia histórica)"),
  ).toBeVisible();
  await expect(page.getByText("TEST-001")).toBeVisible();
  await expect(page.getByText("Última liberación")).toBeVisible();
  await expect(page.getByText("2026-11-23 10:21:29.801776")).toBeVisible();
  await expect(page.getByText("tecnico@example.test")).toBeVisible();
  await expect(
    page.getByText(
      "El GPS consultado está libre actualmente. Este vehículo figura en su historial de ERPNext.",
    ),
  ).toBeVisible();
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
